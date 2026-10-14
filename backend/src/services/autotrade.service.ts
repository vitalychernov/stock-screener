import { cache } from '../cache/store';
import { config } from '../config';
import { OpenPosition } from '../types/positions';
import { checkExitSignal, computeAdvisory } from './exit.service';
import { calcPositionSize } from './position.service';
import { openPosition, closePosition, savePositions } from './portfolio.service';
import { notifyAutoBuy, notifyAutoSell, notifyTrailUpdate } from './telegram.service';

const COOLDOWN_DAYS = 5;
const DAY_MS = 24 * 60 * 60 * 1000;

const autoPositions = () => cache.positions.filter((p) => p.source === 'auto');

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
    if (!price) continue;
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

export async function runAutoBuy(): Promise<void> {
  const macro = cache.macro;
  if (!macro) return;

  const candidates = new Map<string, (typeof cache.signals)[number]>();
  for (const s of [...cache.signals, ...cache.screener.signals]) {
    if (s.signal === 'BUY' && !candidates.has(s.ticker)) candidates.set(s.ticker, s);
  }
  const sorted = [...candidates.values()].sort((a, b) => b.score.total - a.score.total);

  const held     = new Set(cache.positions.map((p) => p.ticker));
  const cooldown = new Set(
    cache.trades.filter((t) => Date.now() - new Date(t.exitDate).getTime() < COOLDOWN_DAYS * DAY_MS).map((t) => t.ticker),
  );

  for (const signal of sorted) {
    if (held.has(signal.ticker) || cooldown.has(signal.ticker)) continue;

    const state = portfolioState();
    if (state.open.length >= config.maxPositions) break;

    const sector = signal.sector || 'Unknown';
    if (state.open.filter((p) => (p.sector || 'Unknown') === sector).length >= config.maxPerSector) continue;

    const sized  = calcPositionSize(signal, state.equity, 0.01, macro.vix);
    const shares = Math.min(sized.shares, Math.floor(state.cash / signal.price));
    if (shares < 1) continue;

    const newRisk = (signal.price - signal.stopLoss) * shares;
    if (((state.openRisk + newRisk) / state.equity) * 100 > config.maxOpenRiskPct) continue;

    const position: OpenPosition = {
      ticker:          signal.ticker,
      entryPrice:      signal.price,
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
    await notifyAutoBuy(position, signal.score.total);
    console.log(`[autotrade] BUY ${signal.ticker} x${shares} @ ${signal.price}`);
  }
}

export async function runAutoTrade(): Promise<void> {
  if (config.autoTrade !== 'paper') return;
  try {
    await runAutoSell();
    await runAutoTrail();
    await runAutoBuy();
  } catch (err: any) {
    console.error('[autotrade] Error:', err.message);
  }
}
