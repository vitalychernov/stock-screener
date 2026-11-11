import cron from 'node-cron';
import { cache } from '../cache/store';
import { config } from '../config';
import { OrderRecord, PriceData, Signal } from '../types';
import { OpenPosition } from '../types/positions';
import { checkExitSignal, computeAdvisory } from './exit.service';
import { calcPositionSize } from './position.service';
import { fetchPriceData, fetchPremarketPrice, fetchSessionBar, SessionBar } from './price.service';
import { toGicsSector } from '../data/industry-sectors';
import { openPosition, closePosition, savePositions, loadPending, savePending } from './portfolio.service';
import { notifyAutoBuy, notifyAutoSell, notifyTrailUpdate, notifyBuyOrders, notifyPremarket } from './telegram.service';
import { recordOrders, resolveOrder } from './order-log.service';
import { isNearEarnings } from './earnings.service';

const TZ = 'America/New_York';
const COOLDOWN_DAYS = 5;
const EARNINGS_GUARD_DAYS = 4;
const DAY_MS = 24 * 60 * 60 * 1000;

const autoPositions = () => cache.positions.filter((p) => p.source === 'auto');

// Shadow: an order skipped by the account limits (cash, positions, sector, open risk) is still filled and managed by
// the same rules outside the account (messages marked SHADOW), to see how the skipped trades would have played out
const managedPositions = () => cache.positions.filter((p) => p.source === 'auto' || p.source === 'shadow');
type PendingOrder = Signal & { shadow?: boolean };
type PlannedOrder = { signal: Signal; limit: number; shares: number; shadow?: boolean };

// Last daily bar must be today's — otherwise the market is closed (holiday) and the price is stale
const marketOpenToday = (p: PriceData) =>
  p.priceHistory[p.priceHistory.length - 1]?.date === new Date().toLocaleDateString('en-CA', { timeZone: TZ });

type Bar = SessionBar;
const nyToday = () => new Date().toLocaleDateString('en-CA', { timeZone: TZ });
const barInfo = (b?: Bar) => (b ? { day: b.date, open: b.open, high: b.high, low: b.low } : {});

// 1% risk (VIX-adjusted) of the account, capped by free cash and the per-position share of the account
function sharesFor(signal: Signal, price: number, state: { equity: number; cash: number }, vix: number): number {
  return Math.min(
    calcPositionSize({ ...signal, price }, state.equity, 0.01, vix).shares,
    Math.floor(state.cash / price),
    Math.floor((state.equity * config.maxPositionPct) / 100 / price),
  );
}

// Shadow orders are sized like real ones, only without the free cash cap
const shadowShares = (signal: Signal, price: number, state: { equity: number }, vix: number) =>
  sharesFor(signal, price, { equity: state.equity, cash: state.equity }, vix);

// Ticker already held or closed within the cooldown
function tickerBlock(ticker: string): string | null {
  if (cache.positions.some((p) => p.ticker === ticker)) return 'already in positions';
  const cooling = cache.trades.some((t) => t.ticker === ticker && Date.now() - new Date(t.exitDate).getTime() < COOLDOWN_DAYS * DAY_MS);
  return cooling ? `closed less than ${COOLDOWN_DAYS} days ago` : null;
}

// Portfolio limits for a new position at `price`: positions, sector, cash, total open risk
function entryCheck(signal: Signal, price: number, state: PortfolioState, vix: number) {
  const sector = toGicsSector(signal.sector || 'Unknown');
  const shares = sharesFor(signal, price, state, vix);
  const reason =
    state.open.length >= config.maxPositions ? `max ${config.maxPositions} positions`
    : state.open.filter((p) => (p.sector || 'Unknown') === sector).length >= config.maxPerSector ? `already ${config.maxPerSector} positions in ${sector}`
    : shares < 1 ? `not enough cash for one share at $${price.toFixed(2)}`
    : ((state.openRisk + (price - signal.stopLoss) * shares) / state.equity) * 100 > config.maxOpenRiskPct ? `open risk would exceed ${config.maxOpenRiskPct}%`
    : null;
  return { reason, shares, sector };
}

type PortfolioState = ReturnType<typeof portfolioState>;

function portfolioState() {
  const open     = autoPositions();
  const realized = cache.trades.filter((t) => t.source === 'auto').reduce((sum, t) => sum + t.pnlDollar, 0);
  const invested = open.reduce((sum, p) => sum + p.entryPrice * p.sharesRemaining, 0);
  const openRisk = open.reduce((sum, p) => sum + Math.max(0, p.entryPrice - p.stopLoss) * p.sharesRemaining, 0);
  const equity   = config.paperCapital + realized;
  return { open, equity, cash: equity - invested, openRisk };
}

export async function runAutoSell(session: (ticker: string) => Promise<SessionBar | null> = fetchSessionBar): Promise<void> {
  const macro = cache.macro;
  if (!macro) return;

  for (const pos of managedPositions()) {
    const price = cache.prices.get(pos.ticker);
    if (!price || !marketOpenToday(price)) continue;
    const exit = checkExitSignal(pos, price, macro);
    if (!exit || (exit.exitReason !== 'STOP_LOSS' && exit.exitReason !== 'TAKE_PROFIT')) continue;

    // The target works like a resting sell limit: filled at the open on a gap above it, otherwise at the target itself
    let fill = price.price;
    if (exit.exitReason === 'TAKE_PROFIT') {
      const bar = await session(pos.ticker).catch(() => null);
      fill = Math.max(bar?.date === nyToday() ? bar.open : pos.takeProfit, pos.takeProfit);
    }
    const trade = await closePosition(pos.ticker, fill, `auto: ${exit.exitReason}`);
    if (trade) await notifyAutoSell(trade, exit.exitReason);
    console.log(`[autotrade] SELL ${pos.ticker} @ ${fill} (${exit.exitReason}, ${pos.source})`);
  }
}

export async function runAutoTrail(): Promise<void> {
  for (const pos of managedPositions()) {
    const price = cache.prices.get(pos.ticker);
    if (!price) continue;
    const { recommendedStop, stopReason } = computeAdvisory(pos, price.price);
    if (!recommendedStop || recommendedStop <= pos.stopLoss) continue;

    const oldStop = pos.stopLoss;
    pos.stopLoss = recommendedStop;
    await savePositions(cache.positions);
    await notifyTrailUpdate(pos.ticker, oldStop, recommendedStop, stopReason ?? '', pos.source === 'shadow');
    console.log(`[autotrade] TRAIL ${pos.ticker} ${oldStop} -> ${recommendedStop} (${pos.source})`);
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
  for (const pos of managedPositions()) {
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
      console.log(`[autotrade] SELL ${pos.ticker} @ ${price.price} (EARNINGS ${earningsDate}, ${pos.source})`);
    } else if (pos.stopLoss < pos.entryPrice) {
      const oldStop = pos.stopLoss;
      pos.stopLoss = pos.entryPrice;
      await savePositions(cache.positions);
      await notifyTrailUpdate(pos.ticker, oldStop, pos.entryPrice, `отчёт ${earningsDate.slice(8, 10)}.${earningsDate.slice(5, 7)} — стоп в безубыток`, pos.source === 'shadow');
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
  for (const old of (await loadPending()) as PendingOrder[]) {
    console.log(`[autotrade] EXPIRED ${old.ticker}${old.shadow ? ' (shadow)' : ''}: limit $${limitPrice(old).toFixed(2)} not reached`);
    if (old.shadow) continue;
    const bars = cache.prices.get(old.ticker)?.priceHistory;
    await resolveOrder(old.ticker, { status: 'EXPIRED', reason: 'limit not reached', ...barInfo(bars?.[bars.length - 1]) });
  }
  const candidates = new Map<string, Signal>();
  for (const s of [...cache.signals, ...cache.screener.signals]) {
    if (s.signal === 'BUY' && !candidates.has(s.ticker)) candidates.set(s.ticker, s);
  }
  const { orders, records, shadow } = planOrders([...candidates.values()].sort((a, b) => b.score.total - a.score.total), true);
  await savePending([...orders, ...shadow].map((o) => ({ ...o.signal, shadow: o.shadow })));
  await recordOrders(new Date().toLocaleDateString('en-CA', { timeZone: TZ }), records);
  console.log(`[autotrade] Queued ${orders.length} BUY orders for next session`);
  await notifyBuyOrders([...orders, ...shadow]);
}

// Portfolio limits are checked as if every earlier order fills, so the evening and pre-market messages list orders
// that can be placed at a broker as they are, with the same share count (orders over the limits are listed as shadow);
// the morning fill checks them again on real fills
function planOrders(signals: PendingOrder[], log = false) {
  const state = portfolioState();
  const vix   = cache.macro?.vix ?? 20;
  const orders: PlannedOrder[] = [];
  const records: OrderRecord[] = [];
  const shadow: PlannedOrder[] = [];
  for (const s of signals) {
    const limit = limitPrice(s);
    const record: OrderRecord = { ticker: s.ticker, setup: s.entryType, limit, close: s.price, stop: s.stopLoss, target: s.takeProfit, status: 'PENDING' };
    const check   = entryCheck(s, limit, state, vix);
    const blocked = tickerBlock(s.ticker);
    const reason  = blocked ?? check.reason;
    if (reason || s.shadow) {
      if (reason && log) console.log(`[autotrade] SKIP ${s.ticker}: ${reason}`);
      if (reason) records.push({ ...record, status: 'SKIPPED', reason });
      const shares = shadowShares(s, limit, state, vix);
      if (!blocked && shares >= 1) shadow.push({ signal: s, limit, shares, shadow: true });
      continue;
    }
    if (log) console.log(`[autotrade] ORDER ${s.ticker}: limit $${limit.toFixed(2)} (close $${s.price.toFixed(2)}, stop $${s.stopLoss.toFixed(2)}, target $${s.takeProfit.toFixed(2)})`);
    orders.push({ signal: s, limit, shares: check.shares });
    records.push(record);
    state.open.push({ ticker: s.ticker, sector: check.sector } as OpenPosition);
    state.cash     -= check.shares * limit;
    state.openRisk += check.shares * (limit - s.stopLoss);
  }
  return { orders, records, shadow };
}

// 9:15 ET: one message with a verdict for every order. A stock trading below its stop before the open would fill the
// resting limit order at a broken open (paper skips it at 9:40), so such an order must not be placed or must be cancelled.
export async function checkPremarket(premarket: (ticker: string) => Promise<number | null> = fetchPremarketPrice): Promise<void> {
  const checks: (PlannedOrder & { premarket: number | null })[] = [];
  const { orders, shadow } = planOrders((await loadPending()) as PendingOrder[]);
  for (const order of [...orders, ...shadow]) {
    const s = order.signal;
    let pre: number | null = null;
    try {
      pre = await premarket(s.ticker);
    } catch (err: any) {
      console.warn(`[autotrade] ${s.ticker} pre-market quote failed: ${err.message}`);
    }
    console.log(`[autotrade] PREMARKET ${s.ticker} ${pre == null ? 'no trades' : `$${pre.toFixed(2)}`} (stop $${s.stopLoss.toFixed(2)})`);
    checks.push({ ...order, premarket: pre });
  }
  await notifyPremarket(checks);
}

// Runs at 9:40 ET and with every intraday monitor run. An order fills like a resting day limit order:
// at the open if the session opened at or below the limit, otherwise at the limit once the day's low reaches it.
export async function fillPendingOrders(
  quote: (ticker: string) => Promise<PriceData> = (t) => fetchPriceData(t, false),
  session: (ticker: string) => Promise<SessionBar | null> = fetchSessionBar,
): Promise<void> {
  const macro = cache.macro;
  if (!macro) return;
  const queue = (await loadPending()) as PendingOrder[];
  if (queue.length === 0) return;

  const working: PendingOrder[] = [];
  const skip = async (s: PendingOrder, reason: string, bar?: Bar) => {
    console.log(`[autotrade] SKIP ${s.ticker}${s.shadow ? ' (shadow)' : ''}: ${reason}`);
    if (!s.shadow) await resolveOrder(s.ticker, { status: 'SKIPPED', reason, ...barInfo(bar) });
  };

  for (const signal of queue) {
    const blocked = tickerBlock(signal.ticker);
    if (blocked) { await skip(signal, blocked); continue; }

    let price: PriceData;
    let bar: SessionBar | null;
    try {
      [price, bar] = await Promise.all([quote(signal.ticker), session(signal.ticker)]);
    } catch (err: any) {
      console.warn(`[autotrade] ${signal.ticker} quote failed: ${err.message}`);
      working.push(signal);
      continue;
    }
    if (!bar || bar.date !== nyToday()) { working.push(signal); continue; }   // holiday or session not open yet
    cache.prices.set(signal.ticker, price);

    const limit = limitPrice(signal);
    if (bar.open <= signal.stopLoss) { await skip(signal, `opened $${bar.open.toFixed(2)} below stop $${signal.stopLoss.toFixed(2)}`, bar); continue; }
    const fill = bar.open <= limit ? bar.open : bar.low <= limit ? limit : null;
    if (fill === null) { working.push(signal); continue; }

    const state = portfolioState();
    const check = entryCheck(signal, fill, state, macro.vix);
    if (check.reason && !signal.shadow) await skip(signal, check.reason, bar);
    const shadow = !!signal.shadow || !!check.reason;
    const shares = shadow ? shadowShares(signal, fill, state, macro.vix) : check.shares;
    if (shares < 1) continue;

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
      source:          shadow ? 'shadow' : 'auto',
      sector:          check.sector,
      entryType:       signal.entryType ?? undefined,
    };

    await openPosition(position);
    if (!shadow) await resolveOrder(signal.ticker, { status: 'FILLED', fill, ...barInfo(bar) });
    await notifyAutoBuy(position, signal.score.total, signal.price);
    console.log(`[autotrade] BUY ${signal.ticker} x${shares} @ ${fill.toFixed(2)} (limit ${limit.toFixed(2)}, signal ${signal.price.toFixed(2)}, ${position.source})`);
  }

  await savePending(working);
}

// Intraday: fill resting buy orders, then refresh prices of open auto positions (1 Yahoo request each) and apply stop / take profit
export async function runIntradayMonitor(
  quote: (ticker: string) => Promise<PriceData> = (t) => fetchPriceData(t, false),
  session: (ticker: string) => Promise<SessionBar | null> = fetchSessionBar,
): Promise<void> {
  await fillPendingOrders(quote, session);
  for (const pos of managedPositions()) {
    try {
      cache.prices.set(pos.ticker, await quote(pos.ticker));
    } catch (err: any) {
      console.warn(`[autotrade] ${pos.ticker} quote failed: ${err.message}`);
    }
  }
  await runAutoSell(session);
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
  console.log(`[autotrade] Paper mode: pre-market ${config.premarketCron}, execute ${config.executeCron}, monitor ${config.monitorCron} (${TZ})`);
  cron.schedule(config.premarketCron, () => checkPremarket().catch((err) => console.error('[autotrade] Pre-market error:', err.message)), { timezone: TZ });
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
