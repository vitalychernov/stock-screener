import { FundamentalData, MacroState, PriceData, Signal, SignalType, EntryType } from '../types';
import { computeScore } from './scoring.service';
import { calcPositionSize } from './position.service';
import { config } from '../config';

// Default portfolio for position sizing display ($10k — user can override via API)
const DEFAULT_PORTFOLIO = 10_000;

function detectBreakout(price: PriceData): boolean {
  return (
    (price.price > price.high20d || price.price > price.high50d) &&
    price.volumeRatio >= config.volumeSpikeMultiplier &&
    price.rsi < config.rsiOverbought
  );
}

function detectPullback(price: PriceData): boolean {
  const nearMa20 = Math.abs(price.price - price.ma20) / price.ma20 < 0.03;
  const nearMa50 = Math.abs(price.price - price.ma50) / price.ma50 < 0.03;
  // All MAs aligned upward — confirmed structural uptrend (per backtest)
  const masAligned = price.ma20 > price.ma50 && price.ma50 > price.ma200;
  // Price was above MA20 recently — confirms pullback from strength, not drift down
  const wasAboveMa20Recently = price.priceHistory.slice(-6, -1).some((d) => d.close > price.ma20);

  return (
    masAligned &&
    price.price > price.ma200 &&
    (nearMa20 || nearMa50) &&
    wasAboveMa20Recently &&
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

  const stopLoss = price.price - config.stopLossAtrMultiplier * price.atr;
  const takeProfit = price.price + config.takeProfitAtrMultiplier * price.atr;
  const riskRewardRatio =
    price.atr > 0
      ? (takeProfit - price.price) / (price.price - stopLoss)
      : 0;

  let signal: SignalType = 'SKIP';
  let entryType: EntryType = null;

  const breakout = detectBreakout(price);
  const pullback = detectPullback(price);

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
