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
import { notifyAutoBuy, notifyAutoSell, notifyTrailUpdate } from './telegram.service';

const TZ = 'America/New_York';
const COOLDOWN_DAYS = 5;
const DAY_MS = 24 * 60 * 60 * 1000;

const autoPositions = () => cache.positions.filter((p) => p.source === 'auto');

// Last daily bar must be today's — otherwise the market is closed (holiday) and the price is stale
const marketOpenToday = (p: PriceData) =>
  p.priceHistory[p.priceHistory.length - 1]?.date === new Date().toLocaleDateString('en-CA', { timeZone: TZ });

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

    const trade = await closePosition(pos.ticker, price.price, `auto: ${exit.exitReason}`);
    if (trade) await notifyAutoSell(trade, exit.exitReason);
    console.log(`[autotrade] SELL ${pos.ticker} @ ${price.price} (${exit.exitReason})`);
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

// BUY signals from the evening run are stored (DB / file) and executed at the next market open
export async function queueAutoBuys(): Promise<void> {
  const candidates = new Map<string, Signal>();
  for (const s of [...cache.signals, ...cache.screener.signals]) {
    if (s.signal === 'BUY' && !candidates.has(s.ticker)) candidates.set(s.ticker, s);
  }
  const queue = [...candidates.values()].sort((a, b) => b.score.total - a.score.total);
  await savePending(queue);
  console.log(`[autotrade] Queued ${queue.length} BUY signals for next open`);
}

export async function executePendingBuys(
  quote: (ticker: string) => Promise<PriceData> = (t) => fetchPriceData(t, false),
): Promise<void> {
  const macro = cache.macro;
  if (!macro) return;
  const queue = await loadPending();
  if (queue.length === 0) return;
  await savePending([]);

  const held     = new Set(cache.positions.map((p) => p.ticker));
  const cooldown = new Set(
    cache.trades.filter((t) => Date.now() - new Date(t.exitDate).getTime() < COOLDOWN_DAYS * DAY_MS).map((t) => t.ticker),
  );

  for (const signal of queue) {
    if (held.has(signal.ticker) || cooldown.has(signal.ticker)) continue;

    let price: PriceData;
    try {
      price = await quote(signal.ticker);
    } catch (err: any) {
      console.warn(`[autotrade] ${signal.ticker} quote failed: ${err.message}`);
      continue;
    }
    if (!marketOpenToday(price)) continue;
    cache.prices.set(signal.ticker, price);

    // Fill at the live price; the signal's stop/target stay, so R:R must still hold after a gap
    const fill = price.price;
    if (fill <= signal.stopLoss) continue;
    if ((signal.takeProfit - fill) / (fill - signal.stopLoss) < 2) continue;

    const state = portfolioState();
    if (state.open.length >= config.maxPositions) break;

    const sector = toGicsSector(signal.sector || 'Unknown');
    if (state.open.filter((p) => (p.sector || 'Unknown') === sector).length >= config.maxPerSector) continue;

    const sized  = calcPositionSize({ ...signal, price: fill }, state.equity, 0.01, macro.vix);
    const shares = Math.min(
      sized.shares,
      Math.floor(state.cash / fill),
      Math.floor((state.equity * config.maxPositionPct) / 100 / fill),
    );
    if (shares < 1) continue;

    const newRisk = (fill - signal.stopLoss) * shares;
    if (((state.openRisk + newRisk) / state.equity) * 100 > config.maxOpenRiskPct) continue;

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
    };

    await openPosition(position);
    await notifyAutoBuy(position, signal.score.total, signal.price);
    console.log(`[autotrade] BUY ${signal.ticker} x${shares} @ ${fill} (signal ${signal.price})`);
  }
}

// Intraday exits: refresh prices of open auto positions only (1 Yahoo request each), then apply stop / take profit
export async function runIntradayMonitor(
  quote: (ticker: string) => Promise<PriceData> = (t) => fetchPriceData(t, false),
): Promise<void> {
  for (const pos of autoPositions()) {
    try {
      cache.prices.set(pos.ticker, await quote(pos.ticker));
    } catch (err: any) {
      console.warn(`[autotrade] ${pos.ticker} quote failed: ${err.message}`);
    }
  }
  await runAutoSell();
}

// Evening run (after the close): trail stops on the final bar and queue tomorrow's buys
export async function runAutoTrade(): Promise<void> {
  if (config.autoTrade !== 'paper') return;
  try {
    await runAutoTrail();
    await queueAutoBuys();
  } catch (err: any) {
    console.error('[autotrade] Error:', err.message);
  }
}

export function startAutoTradeJobs(): void {
  if (config.autoTrade !== 'paper') return;
  console.log(`[autotrade] Paper mode: execute ${config.executeCron}, monitor ${config.monitorCron} (${TZ})`);
  cron.schedule(config.executeCron, () => executePendingBuys().catch((err) => console.error('[autotrade] Execute error:', err.message)), { timezone: TZ });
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
