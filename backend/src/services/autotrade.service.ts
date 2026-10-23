import cron from 'node-cron';
import { cache } from '../cache/store';
import { config } from '../config';
import { PriceData, Signal } from '../types';
import { OpenPosition } from '../types/positions';
import { checkExitSignal, computeAdvisory } from './exit.service';
import { calcPositionSize } from './position.service';
import { fetchPriceData } from './price.service';
import { toGicsSector } from '../data/industry-sectors';
import { openPosition, closePosition, savePositions, loadPending, savePending } from './portfolio.service';
import { notifyAutoBuy, notifyAutoSell, notifyTrailUpdate, notifyBuyOrders } from './telegram.service';
import { recordOrders, resolveOrder } from './order-log.service';
import { isNearEarnings } from './earnings.service';

const TZ = 'America/New_York';
const COOLDOWN_DAYS = 5;
const EARNINGS_GUARD_DAYS = 4;
const DAY_MS = 24 * 60 * 60 * 1000;

const autoPositions = () => cache.positions.filter((p) => p.source === 'auto');

// Last daily bar must be today's — otherwise the market is closed (holiday) and the price is stale
const marketOpenToday = (p: PriceData) =>
  p.priceHistory[p.priceHistory.length - 1]?.date === new Date().toLocaleDateString('en-CA', { timeZone: TZ });

type Bar = PriceData['priceHistory'][number];
const barInfo = (b?: Bar) => (b ? { day: b.date, open: b.open, high: b.high, low: b.low } : {});

// 1% risk (VIX-adjusted) of the account, capped by free cash and the per-position share of the account
function sharesFor(signal: Signal, price: number, state: { equity: number; cash: number }, vix: number): number {
  return Math.min(
    calcPositionSize({ ...signal, price }, state.equity, 0.01, vix).shares,
    Math.floor(state.cash / price),
    Math.floor((state.equity * config.maxPositionPct) / 100 / price),
  );
}

function portfolioState() {
  const open     = autoPositions();
  const realized = cache.trades.filter((t) => t.source === 'auto').reduce((sum, t) => sum + t.pnlDollar, 0);
  const invested = open.reduce((sum, p) => sum + p.entryPrice * p.sharesRemaining, 0);
  const openRisk = open.reduce((sum, p) => sum + Math.max(0, p.entryPrice - p.stopLoss) * p.sharesRemaining, 0);
  const equity   = config.paperCapital + realized;
  return { open, equity, cash: equity - invested, openRisk };
}

export async function runAutoSell(): Promise<void> {
  const macro = cache.macro;
  if (!macro) return;

  for (const pos of autoPositions()) {
    const price = cache.prices.get(pos.ticker);
    if (!price || !marketOpenToday(price)) continue;
    const exit = checkExitSignal(pos, price, macro);
    if (!exit || (exit.exitReason !== 'STOP_LOSS' && exit.exitReason !== 'TAKE_PROFIT')) continue;

    // The target works like a resting sell limit: filled at the open on a gap above it, otherwise at the target itself
    const open = price.priceHistory[price.priceHistory.length - 1].open;
    const fill = exit.exitReason === 'TAKE_PROFIT' ? Math.max(open, pos.takeProfit) : price.price;
    const trade = await closePosition(pos.ticker, fill, `auto: ${exit.exitReason}`);
    if (trade) await notifyAutoSell(trade, exit.exitReason);
    console.log(`[autotrade] SELL ${pos.ticker} @ ${fill} (${exit.exitReason})`);
  }
}

export async function runAutoTrail(): Promise<void> {
  for (const pos of autoPositions()) {
    const price = cache.prices.get(pos.ticker);
    if (!price) continue;
    const { recommendedStop, stopReason } = computeAdvisory(pos, price.price);
    if (!recommendedStop || recommendedStop <= pos.stopLoss) continue;

    const oldStop = pos.stopLoss;
    pos.stopLoss = recommendedStop;
    await savePositions(cache.positions);
    await notifyTrailUpdate(pos.ticker, oldStop, recommendedStop, stopReason ?? '');
    console.log(`[autotrade] TRAIL ${pos.ticker} ${oldStop} -> ${recommendedStop}`);
  }
}

// Weekdays after today up to and including the given date (holidays are not counted out)
function tradingDaysUntil(date: string): number {
  const d = new Date(`${new Date().toLocaleDateString('en-CA', { timeZone: TZ })}T12:00:00Z`);
  let n = 0;
  while (d.toISOString().slice(0, 10) < date) {
    d.setUTCDate(d.getUTCDate() + 1);
    if (d.getUTCDay() % 6 !== 0) n += 1;
  }
  return n;
}

// Evening: a stop does not protect from a gap on the report. With a report within EARNINGS_GUARD_DAYS trading days
// a position that is not yet at +1R is closed, a stronger one keeps running with the stop at breakeven.
export async function runEarningsGuard(
  quote: (ticker: string) => Promise<PriceData> = (t) => fetchPriceData(t, false),
): Promise<void> {
  for (const pos of autoPositions()) {
    const { earningsDate } = await isNearEarnings(pos.ticker, config.fmpApiKey, 7);
    if (!earningsDate || tradingDaysUntil(earningsDate) > EARNINGS_GUARD_DAYS) continue;

    let price: PriceData;
    try {
      price = await quote(pos.ticker);
    } catch (err: any) {
      console.warn(`[autotrade] ${pos.ticker} quote failed: ${err.message}`);
      continue;
    }
    if (!marketOpenToday(price)) continue;
    cache.prices.set(pos.ticker, price);

    const oneR = pos.entryPrice - pos.originalStop;
    if (price.price - pos.entryPrice < oneR) {
      const trade = await closePosition(pos.ticker, price.price, `auto: EARNINGS ${earningsDate}`, earningsDate);
      if (trade) await notifyAutoSell(trade, 'EARNINGS');
      console.log(`[autotrade] SELL ${pos.ticker} @ ${price.price} (EARNINGS ${earningsDate})`);
    } else if (pos.stopLoss < pos.entryPrice) {
      const oldStop = pos.stopLoss;
      pos.stopLoss = pos.entryPrice;
      await savePositions(cache.positions);
      await notifyTrailUpdate(pos.ticker, oldStop, pos.entryPrice, `отчёт ${earningsDate.slice(8, 10)}.${earningsDate.slice(5, 7)} — стоп в безубыток`);
      console.log(`[autotrade] EARNINGS ${pos.ticker} ${earningsDate}: stop ${oldStop} -> ${pos.entryPrice}`);
    }
  }
}

// Limit order for the next session: the highest price that still gives R:R >= 2 against the signal's stop and
// target, but no more than 0.5 ATR above the signal close (a bigger gap up means a different setup)
export function limitPrice(signal: Signal): number {
  // Rounded down to cents like a real order price, so R:R stays >= 2
  return Math.floor(Math.min((signal.takeProfit + 2 * signal.stopLoss) / 3, signal.price + 0.5 * signal.atr) * 100) / 100;
}

// Evening: BUY signals become day limit orders for the next session (stored in DB / file, survives restarts).
// Orders that were not filled today are dropped here and replaced by the new ones.
export async function queueAutoBuys(): Promise<void> {
  for (const old of await loadPending()) {
    console.log(`[autotrade] EXPIRED ${old.ticker}: limit $${limitPrice(old).toFixed(2)} not reached`);
    const bars = cache.prices.get(old.ticker)?.priceHistory;
    await resolveOrder(old.ticker, { status: 'EXPIRED', reason: 'limit not reached', ...barInfo(bars?.[bars.length - 1]) });
  }
  const candidates = new Map<string, Signal>();
  for (const s of [...cache.signals, ...cache.screener.signals]) {
    if (s.signal === 'BUY' && !candidates.has(s.ticker)) candidates.set(s.ticker, s);
  }
  const queue = [...candidates.values()].sort((a, b) => b.score.total - a.score.total);
  await savePending(queue);
  await recordOrders(
    new Date().toLocaleDateString('en-CA', { timeZone: TZ }),
    queue.map((s) => ({ ticker: s.ticker, setup: s.entryType, limit: limitPrice(s), close: s.price, stop: s.stopLoss, target: s.takeProfit, status: 'PENDING' as const })),
  );
  for (const s of queue) {
    console.log(`[autotrade] ORDER ${s.ticker}: limit $${limitPrice(s).toFixed(2)} (close $${s.price.toFixed(2)}, stop $${s.stopLoss.toFixed(2)}, target $${s.takeProfit.toFixed(2)})`);
  }
  console.log(`[autotrade] Queued ${queue.length} BUY orders for next session`);
  const state = portfolioState();
  await notifyBuyOrders(queue.map((s) => ({ signal: s, limit: limitPrice(s), shares: sharesFor(s, limitPrice(s), state, cache.macro?.vix ?? 20) })));
}

// Runs at 9:40 ET and with every intraday monitor run. An order fills like a resting day limit order:
// at the open if the session opened at or below the limit, otherwise at the limit once the day's low reaches it.
export async function fillPendingOrders(
  quote: (ticker: string) => Promise<PriceData> = (t) => fetchPriceData(t, false),
): Promise<void> {
  const macro = cache.macro;
  if (!macro) return;
  const queue = await loadPending();
  if (queue.length === 0) return;

  const held     = new Set(cache.positions.map((p) => p.ticker));
  const cooldown = new Set(
    cache.trades.filter((t) => Date.now() - new Date(t.exitDate).getTime() < COOLDOWN_DAYS * DAY_MS).map((t) => t.ticker),
  );
  const working: Signal[] = [];
  const skip = async (s: Signal, reason: string, bar?: Bar) => {
    console.log(`[autotrade] SKIP ${s.ticker}: ${reason}`);
    await resolveOrder(s.ticker, { status: 'SKIPPED', reason, ...barInfo(bar) });
  };

  for (const signal of queue) {
    if (held.has(signal.ticker)) { await skip(signal, 'already in positions'); continue; }
    if (cooldown.has(signal.ticker)) { await skip(signal, `closed less than ${COOLDOWN_DAYS} days ago`); continue; }

    let price: PriceData;
    try {
      price = await quote(signal.ticker);
    } catch (err: any) {
      console.warn(`[autotrade] ${signal.ticker} quote failed: ${err.message}`);
      working.push(signal);
      continue;
    }
    if (!marketOpenToday(price)) { working.push(signal); continue; }   // holiday or no bar yet
    cache.prices.set(signal.ticker, price);

    const bar   = price.priceHistory[price.priceHistory.length - 1];
    const limit = limitPrice(signal);
    if (bar.open <= signal.stopLoss) { await skip(signal, `opened $${bar.open.toFixed(2)} below stop $${signal.stopLoss.toFixed(2)}`, bar); continue; }
    const fill = bar.open <= limit ? bar.open : bar.low <= limit ? limit : null;
    if (fill === null) { working.push(signal); continue; }

    const state = portfolioState();
    if (state.open.length >= config.maxPositions) { await skip(signal, `max ${config.maxPositions} positions`, bar); continue; }

    const sector = toGicsSector(signal.sector || 'Unknown');
    if (state.open.filter((p) => (p.sector || 'Unknown') === sector).length >= config.maxPerSector) {
      await skip(signal, `already ${config.maxPerSector} positions in ${sector}`, bar);
      continue;
    }

    const shares = sharesFor(signal, fill, state, macro.vix);
    if (shares < 1) { await skip(signal, `not enough cash for one share at $${fill.toFixed(2)}`, bar); continue; }

    const newRisk = (fill - signal.stopLoss) * shares;
    if (((state.openRisk + newRisk) / state.equity) * 100 > config.maxOpenRiskPct) {
      await skip(signal, `open risk would exceed ${config.maxOpenRiskPct}%`, bar);
      continue;
    }

    const position: OpenPosition = {
      ticker:          signal.ticker,
      entryPrice:      fill,
      entryDate:       new Date().toISOString(),
      stopLoss:        signal.stopLoss,
      originalStop:    signal.stopLoss,
      takeProfit:      signal.takeProfit,
      takeProfit2:     signal.takeProfit2,
      shares,
      sharesRemaining: shares,
      entryAtr:        signal.atr,
      partialExits:    [],
      source:          'auto',
      sector,
      entryType:       signal.entryType ?? undefined,
    };

    await openPosition(position);
    await resolveOrder(signal.ticker, { status: 'FILLED', fill, ...barInfo(bar) });
    held.add(signal.ticker);
    await notifyAutoBuy(position, signal.score.total, signal.price);
    console.log(`[autotrade] BUY ${signal.ticker} x${shares} @ ${fill.toFixed(2)} (limit ${limit.toFixed(2)}, signal ${signal.price.toFixed(2)})`);
  }

  await savePending(working);
}

// Intraday: fill resting buy orders, then refresh prices of open auto positions (1 Yahoo request each) and apply stop / take profit
export async function runIntradayMonitor(
  quote: (ticker: string) => Promise<PriceData> = (t) => fetchPriceData(t, false),
): Promise<void> {
  await fillPendingOrders(quote);
  for (const pos of autoPositions()) {
    try {
      cache.prices.set(pos.ticker, await quote(pos.ticker));
    } catch (err: any) {
      console.warn(`[autotrade] ${pos.ticker} quote failed: ${err.message}`);
    }
  }
  await runAutoSell();
}

// Evening run (after the close): earnings guard, trail stops on the final bar and queue tomorrow's buys
export async function runAutoTrade(): Promise<void> {
  if (config.autoTrade !== 'paper') return;
  try {
    await runEarningsGuard();
    await runAutoTrail();
    await queueAutoBuys();
  } catch (err: any) {
    console.error('[autotrade] Error:', err.message);
  }
}

export function startAutoTradeJobs(): void {
  if (config.autoTrade !== 'paper') return;
  console.log(`[autotrade] Paper mode: execute ${config.executeCron}, monitor ${config.monitorCron} (${TZ})`);
  cron.schedule(config.executeCron, () => fillPendingOrders().catch((err) => console.error('[autotrade] Execute error:', err.message)), { timezone: TZ });
  cron.schedule(config.monitorCron, () => runIntradayMonitor().catch((err) => console.error('[autotrade] Monitor error:', err.message)), { timezone: TZ });
}

// Balance of the virtual paper account (auto positions only)
export function paperPortfolio() {
  const { open, equity, cash, openRisk } = portfolioState();
  const unrealized = open.reduce((sum, p) => {
    const price = cache.prices.get(p.ticker)?.price ?? p.entryPrice;
    return sum + (price - p.entryPrice) * p.sharesRemaining;
  }, 0);
  const closed = cache.trades.filter((t) => t.source === 'auto');
  const r2 = (n: number) => parseFloat(n.toFixed(2));
  return {
    enabled:       config.autoTrade === 'paper',
    capital:       config.paperCapital,
    realizedPnl:   r2(equity - config.paperCapital),
    unrealizedPnl: r2(unrealized),
    equity:        r2(equity + unrealized),
    cash:          r2(cash),
    invested:      r2(equity - cash),
    openRisk:      r2(openRisk),
    openRiskPct:   r2((openRisk / equity) * 100),
    maxOpenRiskPct: config.maxOpenRiskPct,
    positions:     open.length,
    closedTrades:  closed.length,
    wins:          closed.filter((t) => t.pnlDollar > 0).length,
  };
}
