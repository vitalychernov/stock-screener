import { Signal } from '../types';

export interface PositionSize {
  shares: number;           // how many shares to buy
  dollarAmount: number;     // total position value
  riskAmount: number;       // max loss in dollars
  portfolioRiskPct: number; // % of portfolio at risk
}

/**
 * Корректировка размера позиции по волатильности (VIX).
 * При высоком VIX рынок нестабилен — снижаем риск на сделку.
 *   VIX < 15 → 1.0× (спокойный рынок, полный размер)
 *   VIX 15–20 → 0.85× (умеренная тревога)
 *   VIX > 20  → 0.7×  (Risk ON ещё активен, но стрессовый режим)
 */
export function vixRiskMultiplier(vix: number): number {
  if (vix < 15) return 1.0;
  if (vix < 20) return 0.85;
  return 0.7;
}

/**
 * Classic fixed-fractional position sizing с корректировкой по VIX:
 *   shares = (portfolio × riskPerTrade% × vixMultiplier) / (price − stopLoss)
 *
 * @param signal    - generated signal with price and stopLoss
 * @param portfolio - total portfolio value in USD
 * @param riskPct   - base fraction of portfolio to risk per trade (default 1%)
 * @param vix       - current VIX level for volatility adjustment
 */
export function calcPositionSize(
  signal: Signal,
  portfolio: number,
  riskPct = 0.01,
  vix = 15,
): PositionSize {
  const riskPerShare = signal.price - signal.stopLoss;

  if (riskPerShare <= 0 || portfolio <= 0) {
    return { shares: 0, dollarAmount: 0, riskAmount: 0, portfolioRiskPct: 0 };
  }

  const adjustedRiskPct = riskPct * vixRiskMultiplier(vix);
  const riskAmount = portfolio * adjustedRiskPct;
  const shares = Math.floor(riskAmount / riskPerShare);
  const dollarAmount = shares * signal.price;
  const portfolioRiskPct = (riskAmount / portfolio) * 100;

  return {
    shares,
    dollarAmount: parseFloat(dollarAmount.toFixed(2)),
    riskAmount: parseFloat(riskAmount.toFixed(2)),
    portfolioRiskPct: parseFloat(portfolioRiskPct.toFixed(2)),
  };
}
