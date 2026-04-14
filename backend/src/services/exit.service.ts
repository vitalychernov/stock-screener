import { MacroState, PriceData } from '../types';
import { config } from '../config';
import { OpenPosition, ExitSignal, ExitReason, PositionAdvisory } from '../types/positions';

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
  // 5. Time-based exit: позиция не даёт +1R за 6 недель (42 дня) — капитал работает впустую
  else if (position.entryDate) {
    const daysHeld = Math.floor(
      (Date.now() - new Date(position.entryDate).getTime()) / (1000 * 60 * 60 * 24),
    );
    const oneR = position.entryAtr > 0
      ? position.entryAtr * config.stopLossAtrMultiplier
      : (position.entryPrice - position.originalStop);
    const gain = currentPrice - position.entryPrice;
    if (daysHeld >= 42 && gain < oneR) {
      exitReason = 'TIME_EXIT';
      recommendation = `Position held ${daysHeld} days without reaching +1R. Consider closing to free capital.`;
    }
  }

  // 6. RS decay: акция начала отставать от рынка после входа — ранний сигнал слабости
  if (!exitReason && price.rsVsSpx < 0.93 && pnlPct < 0) {
    exitReason = 'RS_DECAY';
    recommendation = `RS vs SPX dropped to ${price.rsVsSpx.toFixed(2)}x — stock losing relative strength. Consider exiting.`;
  }

  if (!exitReason) return null;

  return {
    ticker:      position.ticker,
    exitReason,
    entryPrice:  position.entryPrice,
    currentPrice,
    pnlPct:      parseFloat(pnlPct.toFixed(2)),
    recommendation,
  };
}

/**
 * Compute trailing stop recommendation and partial-exit availability.
 *
 * Trailing logic (ATR-based with R milestones):
 *   oneR   = entryAtr × stopLossAtrMultiplier  (distance from entry to original stop)
 *   trail  = currentPrice − oneR               (pure ATR trail)
 *   +1R hit → trail = max(trail, entryPrice)   (raise to breakeven)
 *   +2R hit → trail = max(trail, entry + oneR) (lock in +1R profit)
 *
 * Only recommend if the new stop is meaningfully (>0.5% of entry) above the current stop.
 */
export function computeAdvisory(
  position: OpenPosition,
  currentPrice: number,
): PositionAdvisory {
  const oneR = position.entryAtr * config.stopLossAtrMultiplier;

  // Legacy positions without entryAtr — no trailing available
  if (oneR <= 0) {
    return { recommendedStop: null, stopReason: null, partialAvailable: false };
  }

  const gain = currentPrice - position.entryPrice;

  // Start with pure ATR trail
  let trailing = currentPrice - oneR;
  let stopReason: string | null = null;

  if (gain >= 2 * oneR) {
    // +2R reached: lock in at least +1R
    trailing = Math.max(trailing, position.entryPrice + oneR);
    stopReason = `+2R reached — lock in +1R profit`;
  } else if (gain >= 1.5 * oneR) {
    // +1.5R reached: raise to breakeven minimum
    // (not +1R — gives price room to retest entry before continuation)
    trailing = Math.max(trailing, position.entryPrice);
    stopReason = `+1.5R reached — raise to breakeven`;
  }

  // Must be above current stop by at least 0.5% of entry price to be worth showing
  const threshold = position.entryPrice * 0.005;
  const recommendedStop = trailing > position.stopLoss + threshold
    ? parseFloat(trailing.toFixed(2))
    : null;

  if (!recommendedStop) stopReason = null;

  // Partial exit available when price ≥ entry + 1.5R and there are still shares to split
  const partialAvailable = gain >= 1.5 * oneR && position.sharesRemaining > 1;

  return { recommendedStop, stopReason, partialAvailable };
}
