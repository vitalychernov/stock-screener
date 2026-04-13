import { FundamentalData, MacroState, PriceData, Signal, SignalType, EntryType } from '../types';
import { computeScore } from './scoring.service';
import { calcPositionSize } from './position.service';
import { config } from '../config';
import { isNearEarnings } from './earnings.service';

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
  // HH/HL uptrend structure confirmed (falls back to MA20>MA50 if insufficient swing points)
  const inUptrend = price.isUptrend;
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
    inUptrend &&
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

function buildWaitFor(price: PriceData, earningsDate: string | null): string | null {
  if (earningsDate) return `Отчёт ${earningsDate} — смотрим реакцию рынка после публикации`;

  const nearMa20    = Math.abs(price.price - price.ma20) / price.ma20 < 0.03;
  const nearMa50    = Math.abs(price.price - price.ma50) / price.ma50 < 0.03;
  const masAligned  = price.ma20 > price.ma50 && price.ma50 > price.ma200;
  const trendRising = price.ma20Slope > 0;
  const volumeDecay = price.volumeRatio < 0.9;
  const rsOk        = price.rsVsSpx >= 0.97;

  // — Что мешает входу по откату —
  const pbMissing: string[] = [];
  if (!masAligned) {
    if (price.ma20 < price.ma50)
      pbMissing.push(`МА20 < МА50 — тренд не выровнен`);
    else
      pbMissing.push(`МА50 < МА200 — долгосрочный тренд вниз`);
  }
  if (price.price <= price.ma200)
    pbMissing.push(`Цена под МА200 ($${price.ma200.toFixed(2)})`);
  if (!price.isUptrend)
    pbMissing.push('Тренд не подтверждён (нет роста максимумов и минимумов)');
  if (!nearMa20 && !nearMa50) {
    const distMa20 = Math.abs((price.price - price.ma20) / price.price * 100).toFixed(1);
    const distMa50 = Math.abs((price.price - price.ma50) / price.price * 100).toFixed(1);
    if (price.price > price.ma20)
      pbMissing.push(`Ждём отката к МА20 $${price.ma20.toFixed(2)} (−${distMa20}%) или МА50 $${price.ma50.toFixed(2)} (−${distMa50}%)`);
    else
      pbMissing.push(`Цена ниже МА20 — ждём восстановления к МА20 $${price.ma20.toFixed(2)}`);
  }
  if (!trendRising)
    pbMissing.push('МА20 падает — тренд теряет силу');
  if (!volumeDecay)
    pbMissing.push(`Объём активный (${price.volumeRatio.toFixed(1)}x) — нужна тихая консолидация`);
  if (!rsOk)
    pbMissing.push(`Акция слабее рынка (RS ${price.rsVsSpx.toFixed(2)}x)`);
  if (price.rsi > config.rsiPullbackMax)
    pbMissing.push(`RSI ${price.rsi.toFixed(0)} — перегрет, ждём снижения до ${config.rsiPullbackMax}`);
  if (price.rsi < config.rsiPullbackMin)
    pbMissing.push(`RSI ${price.rsi.toFixed(0)} — слишком низкий, ждём отскока`);

  // — Что мешает входу по пробою —
  const bkMissing: string[] = [];
  const breakoutLevel = Math.max(price.high20d, price.high50d);
  if (!price.breakoutConfirmed)
    bkMissing.push(`Нужен пробой $${breakoutLevel.toFixed(2)} и закрытие выше 2 дня`);
  if (price.volumeRatio < config.volumeSpikeMultiplier)
    bkMissing.push(`Объём слабый (${price.volumeRatio.toFixed(1)}x) — нужен всплеск до ${config.volumeSpikeMultiplier}x`);
  if (price.rsi >= config.rsiOverbought)
    bkMissing.push(`RSI ${price.rsi.toFixed(0)} — перекуплен`);
  if (price.rsVsSpx < 1.0)
    bkMissing.push(`Акция слабее рынка (RS ${price.rsVsSpx.toFixed(2)}x)`);

  // Выбираем ближайший сетап (меньше условий не выполнено)
  const usePullback = pbMissing.length <= bkMissing.length;
  const chosen = usePullback ? pbMissing : bkMissing;
  const label  = usePullback ? 'Откат' : 'Пробой';

  if (chosen.length === 0) return null;
  return `${label}: ${chosen.slice(0, 2).join(' · ')}`;
}

function buildReasons(
  fund: FundamentalData,
  price: PriceData,
  macro: MacroState,
  entryType: EntryType,
  signal: SignalType,
  earningsDate: string | null,
): string[] {
  const reasons: string[] = [];

  if (!macro.riskOn) reasons.push(`Risk OFF: VIX=${macro.vix.toFixed(1)}`);
  if (macro.riskOn) reasons.push(`Risk ON: VIX=${macro.vix.toFixed(1)}`);

  if (fund.roe != null) reasons.push(`ROE: ${fund.roe.toFixed(1)}%`);
  if (fund.revenueGrowth != null) reasons.push(`Rev growth: ${fund.revenueGrowth.toFixed(1)}%`);
  if (fund.pe != null) reasons.push(`P/E: ${fund.pe.toFixed(1)}`);

  reasons.push(`RSI: ${price.rsi.toFixed(0)}`);
  reasons.push(`Price vs MA50: ${((price.price / price.ma50 - 1) * 100).toFixed(1)}%`);
  reasons.push(`RS vs SPX: ${price.rsVsSpx.toFixed(2)}x`);
  if (price.rsVsSector !== 1.0) reasons.push(`RS vs Sector: ${price.rsVsSector.toFixed(2)}x`);

  if (entryType === 'BREAKOUT') reasons.push(`Volume spike: ${price.volumeRatio.toFixed(1)}x avg`);
  if (entryType === 'PULLBACK') reasons.push(`Near MA support`);

  if (earningsDate) reasons.push(`Earnings ${earningsDate} — no new entry`);
  if (signal === 'SKIP') reasons.push('Does not meet entry criteria');

  return reasons;
}

export async function generateSignal(
  fund: FundamentalData,
  price: PriceData,
  macro: MacroState,
): Promise<Signal> {
  const score = computeScore(fund, price, macro);

  const breakout = detectBreakout(price);
  const pullback = detectPullback(price);

  // Structural stop placement:
  // Pullback  → below recent swing low with 0.5×ATR buffer (support-based)
  // Breakout  → below prior resistance level with 0.25×ATR buffer
  //             only valid when price is above the breakout level; otherwise fall back to atrStop
  // HOLD/SKIP → atrStop (2×ATR below price) — breakout level is above current price, nonsensical as stop
  // Both structural stops floored at 2.0×ATR so stop is never wider than allowed
  const atrStop = price.price - config.stopLossAtrMultiplier * price.atr;
  const structuralStop = Math.max(price.recentSwingLow - 0.5 * price.atr, atrStop);
  const breakoutLevel  = Math.min(price.high20d, price.high50d) - 0.25 * price.atr;
  const breakoutStop   = breakoutLevel < price.price
    ? Math.max(breakoutLevel, atrStop) // price above breakout level — stop under it
    : atrStop;                          // price below breakout level — use ATR stop

  const stopLoss   = pullback ? structuralStop : breakoutStop;
  const takeProfit = price.price + config.takeProfitAtrMultiplier * price.atr;
  const riskRewardRatio = price.atr > 0
    ? (takeProfit - price.price) / (price.price - stopLoss)
    : 0;

  // Earnings check: don't open new entries within 7 days of report
  const { nearEarnings, earningsDate } = await isNearEarnings(
    fund.ticker, config.fmpApiKey, 7,
  );

  let signal: SignalType = 'SKIP';
  let entryType: EntryType = null;

  if (macro.riskOn && fund.passesScreen && score.total >= config.buyScoreMin) {
    if (nearEarnings) {
      // Downgrade to HOLD — setup may be valid but entering before earnings is gambling
      signal = 'HOLD';
    } else if (breakout) {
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

  const waitFor = signal === 'HOLD' && entryType === null
    ? buildWaitFor(price, earningsDate)
    : null;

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
    atr: price.atr,
    reasons: buildReasons(fund, price, macro, entryType, signal, earningsDate),
    earningsDate,
    waitFor,
    updatedAt: new Date().toISOString(),
  };
}
