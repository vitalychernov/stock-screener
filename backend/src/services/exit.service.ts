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
    recommendation = `Цена достигла стоп-лосса $${position.stopLoss.toFixed(2)}. Закрой позицию для ограничения убытка.`;
  }
  // 2. Take profit hit
  else if (currentPrice >= position.takeProfit) {
    exitReason = 'TAKE_PROFIT';
    recommendation = `Цель достигнута $${position.takeProfit.toFixed(2)} (+${pnlPct.toFixed(1)}%). Рассмотри фиксацию прибыли.`;
  }
  // 3. Structural breakdown: price below MA200
  else if (currentPrice < price.ma200 && pnlPct < -5) {
    exitReason = 'STRUCTURAL_BREAKDOWN';
    recommendation = `Цена пробила MA200, убыток ${pnlPct.toFixed(1)}%. Тренд сломан — рассмотри выход.`;
  }
  // 4. Time-based exit: позиция не даёт +1R за 6 недель (42 дня) — капитал работает впустую
  else if (position.entryDate) {
    const daysHeld = Math.floor(
      (Date.now() - new Date(position.entryDate).getTime()) / (1000 * 60 * 60 * 24),
    );
    const oneR = position.entryPrice - position.originalStop;
    const gain = currentPrice - position.entryPrice;
    if (daysHeld >= 42 && gain < oneR) {
      exitReason = 'TIME_EXIT';
      recommendation = `Позиция держится ${daysHeld} дней без достижения +1R. Капитал работает впустую — рассмотри выход.`;
    }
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
 * Trailing logic (R milestones, R = the trade's real initial risk):
 *   oneR   = entryPrice − originalStop
 *   trail  = currentPrice − max(oneR, entryAtr × stopLossAtrMultiplier)  (never tighter than the initial risk)
 *   +1R hit → trail = max(trail, entryPrice)   (raise to breakeven)
 *   +2R hit → trail = max(trail, entry + oneR) (lock in +1R profit)
 *
 * Only recommend if the new stop is meaningfully (>0.5% of entry) above the current stop.
 */
export function computeAdvisory(
  position: OpenPosition,
  currentPrice: number,
): PositionAdvisory {
  const oneR = position.entryPrice - position.originalStop;

  // Legacy positions without entryAtr — no trailing available
  if (position.entryAtr <= 0 || oneR <= 0) {
    return { recommendedStop: null, stopReason: null, partialAvailable: false };
  }

  const gain = currentPrice - position.entryPrice;

  // Start with pure ATR trail — never tighter than the initial risk, otherwise a structural stop wider than
  // 2×ATR would be pulled in on the first evening without any gain
  let trailing = currentPrice - Math.max(oneR, position.entryAtr * config.stopLossAtrMultiplier);
  let stopReason: string | null = null;

  if (gain >= 2 * oneR) {
    // +2R reached: lock in at least +1R
    trailing = Math.max(trailing, position.entryPrice + oneR);
    stopReason = `+2R достигнуто — фиксируем +1R прибыли`;
  } else if (gain >= 1.5 * oneR) {
    // +1.5R reached: raise to breakeven minimum
    // (not +1R — gives price room to retest entry before continuation)
    trailing = Math.max(trailing, position.entryPrice);
    stopReason = `+1.5R достигнуто — стоп в безубыток`;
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
