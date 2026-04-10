import { Signal } from '../types';

export interface PositionSize {
  shares: number;           // how many shares to buy
  dollarAmount: number;     // total position value
  riskAmount: number;       // max loss in dollars
  portfolioRiskPct: number; // % of portfolio at risk
}

/**
 * Classic fixed-fractional position sizing:
 *   shares = (portfolio × riskPerTrade%) / (price − stopLoss)
 *
 * @param signal   - generated signal with price and stopLoss
 * @param portfolio - total portfolio value in USD
 * @param riskPct   - fraction of portfolio to risk per trade (default 1%)
 */
export function calcPositionSize(
  signal: Signal,
  portfolio: number,
  riskPct = 0.01,
): PositionSize {
  const riskPerShare = signal.price - signal.stopLoss;

  if (riskPerShare <= 0 || portfolio <= 0) {
    return { shares: 0, dollarAmount: 0, riskAmount: 0, portfolioRiskPct: 0 };
  }

  const riskAmount = portfolio * riskPct;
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
