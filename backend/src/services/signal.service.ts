import { FundamentalData, MacroState, PriceData, Signal, SignalType, EntryType } from '../types';
import { computeScore } from './scoring.service';
import { calcPositionSize } from './position.service';
import { config } from '../config';

// Default portfolio for position sizing display ($10k — user can override via API)
const DEFAULT_PORTFOLIO = 10_000;

function detectBreakout(price: PriceData): boolean {
  return (
    price.breakoutConfirmed &&                       // 2 closes above level (no false breakout)
    price.volumeRatio >= config.volumeSpikeMultiplier &&
    price.rsi < config.rsiOverbought &&
    price.rsVsSpx >= 1.0
  );
}

function detectPullback(price: PriceData): boolean {
  const nearMa20 = Math.abs(price.price - price.ma20) / price.ma20 < 0.03;
  const nearMa50 = Math.abs(price.price - price.ma50) / price.ma50 < 0.03;
  // All MAs aligned upward — confirmed structural uptrend (per backtest)
  const masAligned = price.ma20 > price.ma50 && price.ma50 > price.ma200;
  // Price was above MA20 recently — confirms pullback from strength, not drift down
  const wasAboveMa20Recently = price.priceHistory.slice(-6, -1).some((d) => d.close > price.ma20);
  // MA20 slope positive — trend still rising, not flattening out
  const trendRising = price.ma20Slope > 0;
  // Volume declining during pullback — sellers exhausting (healthy consolidation)
  const volumeDecay = price.volumeRatio < 0.9;
  // Stock outperforming or in-line with SPX — not a sector-wide weakness
  const relativeStrength = price.rsVsSpx >= 0.97;

  return (
    masAligned &&
    price.price > price.ma200 &&
    (nearMa20 || nearMa50) &&
    wasAboveMa20Recently &&
    trendRising &&
    volumeDecay &&
    relativeStrength &&
    price.rsi >= config.rsiPullbackMin &&
    price.rsi <= config.rsiPullbackMax
  );
}

function buildReasons(
  fund: FundamentalData,
  price: PriceData,
  macro: MacroState,
  entryType: EntryType,
  signal: SignalType,
): string[] {
  const reasons: string[] = [];

  if (!macro.riskOn) reasons.push(`Risk OFF: VIX=${macro.vix.toFixed(1)}`);
  if (macro.riskOn) reasons.push(`Risk ON: VIX=${macro.vix.toFixed(1)}`);

  if (fund.roe != null) reasons.push(`ROE: ${fund.roe.toFixed(1)}%`);
  if (fund.revenueGrowth != null) reasons.push(`Rev growth: ${fund.revenueGrowth.toFixed(1)}%`);
  if (fund.pe != null) reasons.push(`P/E: ${fund.pe.toFixed(1)}`);

  reasons.push(`RSI: ${price.rsi.toFixed(0)}`);
  reasons.push(`Price vs MA50: ${((price.price / price.ma50 - 1) * 100).toFixed(1)}%`);

  if (entryType === 'BREAKOUT') reasons.push(`Volume spike: ${price.volumeRatio.toFixed(1)}x avg`);
  if (entryType === 'PULLBACK') reasons.push(`Near MA support`);

  if (signal === 'SKIP') reasons.push('Does not meet entry criteria');

  return reasons;
}

export function generateSignal(
  fund: FundamentalData,
  price: PriceData,
  macro: MacroState,
): Signal {
  const score = computeScore(fund, price, macro);

  const breakout = detectBreakout(price);
  const pullback = detectPullback(price);

  // Structural stop placement:
  // Pullback → below recent swing low with 0.5×ATR buffer (support-based)
  // Breakout → below prior resistance level with 0.25×ATR buffer
  // Both floored at 2.0×ATR so stop is never wider than allowed
  const atrStop = price.price - config.stopLossAtrMultiplier * price.atr;
  const structuralStop = Math.max(price.recentSwingLow - 0.5 * price.atr, atrStop);
  const breakoutStop   = Math.max(Math.min(price.high20d, price.high50d) - 0.25 * price.atr, atrStop);

  const stopLoss   = pullback ? structuralStop : breakoutStop;
  const takeProfit = price.price + config.takeProfitAtrMultiplier * price.atr;
  const riskRewardRatio = price.atr > 0
    ? (takeProfit - price.price) / (price.price - stopLoss)
    : 0;

  let signal: SignalType = 'SKIP';
  let entryType: EntryType = null;

  if (macro.riskOn && fund.passesScreen && score.total >= config.buyScoreMin) {
    if (breakout) {
      signal = 'BUY';
      entryType = 'BREAKOUT';
    } else if (pullback) {
      signal = 'BUY';
      entryType = 'PULLBACK';
    } else {
      signal = 'HOLD';
    }
  } else if (score.total >= 50 && fund.passesScreen) {
    signal = 'HOLD';
  }

  const positionSize = calcPositionSize(
    { price: price.price, stopLoss } as Signal,
    DEFAULT_PORTFOLIO,
  );

  return {
    ticker: fund.ticker,
    companyName: fund.companyName,
    sector: fund.sector,
    signal,
    entryType,
    score,
    price: price.price,
    stopLoss,
    takeProfit,
    riskRewardRatio,
    positionSize,
    reasons: buildReasons(fund, price, macro, entryType, signal),
    updatedAt: new Date().toISOString(),
  };
}
