import { MacroState, PriceData } from '../types';
import { OpenPosition, ExitSignal, ExitReason } from '../types/positions';

export function checkExitSignal(
  position: OpenPosition,
  price: PriceData,
  macro: MacroState,
): ExitSignal | null {
  const currentPrice = price.price;
  const pnlPct = ((currentPrice - position.entryPrice) / position.entryPrice) * 100;

  let exitReason: ExitReason | null = null;
  let recommendation = '';

  // 1. Stop loss hit
  if (currentPrice <= position.stopLoss) {
    exitReason = 'STOP_LOSS';
    recommendation = `Price hit stop loss at $${position.stopLoss.toFixed(2)}. Exit to limit loss.`;
  }
  // 2. Take profit hit
  else if (currentPrice >= position.takeProfit) {
    exitReason = 'TAKE_PROFIT';
    recommendation = `Target reached at $${position.takeProfit.toFixed(2)} (+${pnlPct.toFixed(1)}%). Consider taking profits.`;
  }
  // 3. Macro turned Risk OFF
  else if (!macro.riskOn) {
    exitReason = 'MACRO_RISK_OFF';
    recommendation = `Market regime turned Risk OFF (VIX=${macro.vix.toFixed(1)}). Consider exiting all positions.`;
  }
  // 4. Structural breakdown: price below MA200
  else if (currentPrice < price.ma200 && pnlPct < -5) {
    exitReason = 'STRUCTURAL_BREAKDOWN';
    recommendation = `Price broke below MA200 with ${pnlPct.toFixed(1)}% loss. Structural breakdown.`;
  }

  if (!exitReason) return null;

  return {
    ticker: position.ticker,
    exitReason,
    entryPrice: position.entryPrice,
    currentPrice,
    pnlPct: parseFloat(pnlPct.toFixed(2)),
    recommendation,
  };
}
