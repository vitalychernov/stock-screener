import { FundamentalData, MacroState, PriceData, Signal, SignalType, EntryType } from '../types';
import { computeScore } from './scoring.service';
import { calcPositionSize } from './position.service';
import { config } from '../config';
import { isNearEarnings } from './earnings.service';

// Default portfolio for position sizing display ($10k — user can override via API)
const DEFAULT_PORTFOLIO = 10_000;

function detectRecovery(price: PriceData): boolean {
  // 1. Long-term structure intact: MA50 still above MA200
  if (price.ma50 <= price.ma200) return false;
  // 2. Price currently above MA200 (not a total breakdown)
  if (price.price <= price.ma200) return false;
  // 3. Price has just reclaimed MA50 (currently above it)
  if (price.price <= price.ma50) return false;

  // 4. Crossover confirmation: price was below MA50 recently (actual correction happened)
  //    Use priceHistory to check last 20 bars vs current MA50 (approximation)
  const recent20 = price.priceHistory.slice(-21, -1);  // last 20 closed bars
  const barsBelowMa50 = recent20.filter((b) => b.close < price.ma50).length;
  if (barsBelowMa50 < config.recoveryBarsBelow) return false;

  // 5. Crossover just happened: at least 1 of last N bars was below MA50 (price came from below)
  const crossoverWindow = price.priceHistory.slice(-(config.recoveryCrossoverWindow + 1), -1);
  const wasBelowRecently = crossoverWindow.some((b) => b.close < price.ma50);
  if (!wasBelowRecently) return false;

  // 6. Volume returning (demand picking up)
  if (price.volumeRatio < config.recoveryVolumeMin) return false;

  // 7. RSI in healthy recovery zone (not oversold, not overbought)
  if (price.rsi < config.recoveryRsiMin || price.rsi > config.recoveryRsiMax) return false;

  // 8. Recovering at least as fast as the market
  if (price.rsVsSpx < config.recoveryRsMin) return false;

  return true;
}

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
  const volumeDecay = price.volumeRatio < 1.2;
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
  if (earningsDate) return `Ждём отчёт ${earningsDate}`;

  const nearMa20    = Math.abs(price.price - price.ma20) / price.ma20 < 0.03;
  const nearMa50    = Math.abs(price.price - price.ma50) / price.ma50 < 0.03;
  const masAligned  = price.ma20 > price.ma50 && price.ma50 > price.ma200;
  const trendRising = price.ma20Slope > 0;
  const volumeDecay = price.volumeRatio < 1.2;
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
    pbMissing.push(`Объём высокий (${price.volumeRatio.toFixed(1)}x) — нужна консолидация ниже 1.2x`);
  if (!rsOk)
    pbMissing.push(`Акция слабее рынка (RS ${price.rsVsSpx.toFixed(2)}x)`);
  if (price.rsi > config.rsiPullbackMax)
    pbMissing.push(`RSI ${price.rsi.toFixed(0)} — перегрет, ждём снижения до ${config.rsiPullbackMax}`);
  if (price.rsi < config.rsiPullbackMin)
    pbMissing.push(`RSI ${price.rsi.toFixed(0)} — слишком низкий, ждём отскока`);

  // — Что мешает входу по пробою —
  const bkMissing: string[] = [];
  const breakoutLevel = price.high63d;
  if (!price.breakoutConfirmed)
    bkMissing.push(`Нужен пробой 3М хая $${price.high63d.toFixed(2)} и закрытие выше 2 дня`);
  if (price.volumeRatio < config.volumeSpikeMultiplier)
    bkMissing.push('Низкие объёмы — нужен всплеск на пробое');
  if (price.rsi >= config.rsiOverbought)
    bkMissing.push(`RSI ${price.rsi.toFixed(0)} — перекуплен`);
  if (price.rsVsSpx < 1.0)
    bkMissing.push(`Акция слабее рынка (RS ${price.rsVsSpx.toFixed(2)}x)`);

  // — Что мешает входу по восстановлению —
  const recMissing: string[] = [];
  if (price.ma50 <= price.ma200)
    recMissing.push(`МА50 < МА200 — долгосрочный тренд сломан`);
  if (price.price <= price.ma200)
    recMissing.push(`Цена под МА200 ($${price.ma200.toFixed(2)}) — структура не восстановлена`);
  if (price.price <= price.ma50) {
    const distMa50 = ((price.ma50 - price.price) / price.price * 100).toFixed(1);
    recMissing.push(`Ждём отвоёвывания МА50 $${price.ma50.toFixed(2)} (+${distMa50}%)`);
  }
  if (price.volumeRatio < config.recoveryVolumeMin)
    recMissing.push(`Объём ${price.volumeRatio.toFixed(2)}x — нужен возврат спроса (≥${config.recoveryVolumeMin}x)`);
  if (price.rsi < config.recoveryRsiMin)
    recMissing.push(`RSI ${price.rsi.toFixed(0)} — перепродан, ждём отскока`);
  if (price.rsi > config.recoveryRsiMax)
    recMissing.push(`RSI ${price.rsi.toFixed(0)} — перегрет для восстановления`);
  if (price.rsVsSpx < config.recoveryRsMin)
    recMissing.push(`Акция слабее рынка (RS ${price.rsVsSpx.toFixed(2)}x)`);

  // Выбираем ближайший сетап (меньше условий не выполнено)
  const candidates = [
    { label: 'Откат',         missing: pbMissing },
    { label: 'Пробой',        missing: bkMissing },
    { label: 'Восстановление', missing: recMissing },
  ].sort((a, b) => a.missing.length - b.missing.length);

  const best = candidates[0];
  if (best.missing.length === 0) return null;
  return `${best.label}: ${best.missing.slice(0, 2).join(' · ')}`;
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
  if (entryType === 'RECOVERY') reasons.push(`MA50 reclaim after correction (volume ${price.volumeRatio.toFixed(1)}x)`);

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
  const recovery = detectRecovery(price);

  // Structural stop placement:
  // Pullback  → below recent swing low with 0.5×ATR buffer (support-based)
  // Breakout  → below prior resistance level with 0.25×ATR buffer
  // Recovery  → below MA200 − 0.5×ATR OR swing low − 0.3×ATR (whichever is higher = tighter)
  //             MA200 acts as the last line of defense: if price falls back below it, trend is broken
  // HOLD/SKIP → atrStop (2×ATR below price)
  // All structural stops floored at 2.0×ATR so stop is never wider than allowed
  const atrStop = price.price - config.stopLossAtrMultiplier * price.atr;
  const structuralStop = Math.max(price.recentSwingLow - 0.5 * price.atr, atrStop);
  const breakoutLevel  = price.high63d - 0.25 * price.atr;
  const breakoutStop   = breakoutLevel < price.price
    ? Math.max(breakoutLevel, atrStop)
    : atrStop;
  const recoveryStop   = Math.max(
    Math.min(price.ma200 - 0.5 * price.atr, price.recentSwingLow - 0.3 * price.atr),
    atrStop,
  );

  const stopLoss = pullback ? structuralStop
    : recovery   ? recoveryStop
    : breakoutStop;

  const takeProfit = recovery
    ? price.price + config.recoveryTakeProfitMultiplier * price.atr   // 3×ATR — more conservative
    : price.price + config.takeProfitAtrMultiplier * price.atr;       // 4×ATR — standard
  const riskRewardRatio = price.atr > 0
    ? (takeProfit - price.price) / (price.price - stopLoss)
    : 0;

  // Earnings check: don't open new entries within 7 days of report
  const { nearEarnings, earningsDate } = await isNearEarnings(
    fund.ticker, config.fmpApiKey, 7,
  );

  let signal: SignalType = 'SKIP';
  let entryType: EntryType = null;

  if (macro.riskOn && fund.passesScreen) {
    if (nearEarnings && score.total >= config.recoveryScoreMin) {
      // Downgrade to HOLD — setup may be valid but entering before earnings is gambling
      signal = 'HOLD';
    } else if (score.total >= config.buyScoreMin && breakout) {
      signal = 'BUY';
      entryType = 'BREAKOUT';
    } else if (score.total >= config.buyScoreMin && pullback) {
      signal = 'BUY';
      entryType = 'PULLBACK';
    } else if (score.total >= config.recoveryScoreMin && recovery) {
      // Recovery: MA50 reclaim after correction — slightly lower score bar
      signal = 'BUY';
      entryType = 'RECOVERY';
    } else if (score.total >= config.recoveryScoreMin) {
      signal = 'HOLD';
    }
  } else if (score.total >= 50 && fund.passesScreen) {
    signal = 'HOLD';
  }

  const positionSize = calcPositionSize(
    { price: price.price, stopLoss } as Signal,
    DEFAULT_PORTFOLIO,
  );

  const waitFor = (signal === 'HOLD' || signal === 'SKIP') && entryType === null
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
