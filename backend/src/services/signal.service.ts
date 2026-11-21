import { FundamentalData, MacroState, PriceData, Signal, SignalType, EntryType, SetupBlock } from '../types';
import { computeScore, volumeScore, MOMENTUM_MAX } from './scoring.service';
import { calcPositionSize } from './position.service';
import { config } from '../config';
import { isNearEarnings } from './earnings.service';

// Размер портфеля по умолчанию для расчёта позиции ($10k — пользователь может задать через API)
const DEFAULT_PORTFOLIO = 10_000;

function detectRecovery(price: PriceData): boolean {
  // 1. Долгосрочная структура цела: МА50 всё ещё выше МА200
  if (price.ma50 <= price.ma200) return false;
  // 2. Цена выше МА200 — полный пробой структуры не произошёл
  if (price.price <= price.ma200) return false;
  // 3. Цена только что отвоевала МА50 (сейчас выше неё)
  if (price.price <= price.ma50) return false;

  // 4. Подтверждение коррекции: цена была ниже МА50 в последние 20 свечей
  //    Используем priceHistory для проверки (приближение по текущему MA50)
  const recent20 = price.priceHistory.slice(-21, -1);  // последние 20 закрытых свечей
  const barsBelowMa50 = recent20.filter((b) => b.close < price.ma50).length;
  if (barsBelowMa50 < config.recoveryBarsBelow) return false;

  // 5. Пересечение только что произошло: хотя бы 1 из последних N свечей была ниже МА50
  const crossoverWindow = price.priceHistory.slice(-(config.recoveryCrossoverWindow + 1), -1);
  const wasBelowRecently = crossoverWindow.some((b) => b.close < price.ma50);
  if (!wasBelowRecently) return false;

  // 6. Объём возвращается — спрос восстанавливается
  if (price.volumeRatio < config.recoveryVolumeMin) return false;

  // 7. RSI в зоне здорового восстановления (не перепродан и не перекуплен)
  if (price.rsi < config.recoveryRsiMin || price.rsi > config.recoveryRsiMax) return false;

  // 8. Акция восстанавливается не хуже рынка
  if (price.rsVsSpx < config.recoveryRsMin) return false;

  // 9. Базовая структура тренда: МА50 > МА200 уже проверена (п.1),
  //    но дополнительно требуем что долгосрочный тренд не в боковике (ADX > 20).
  //    isUptrend требует MA20>MA50>MA200 — для Recovery это слишком строго (MA20 может быть ниже MA50).
  //    Используем только ADX-часть через ma20Slope > 0 как прокси направленного движения.
  if (price.ma20Slope <= 0) return false;

  return true;
}

/**
 * Подтверждение свечой для Отката.
 * Проверяем последний бар: бычье закрытие в верхней части диапазона.
 *
 * Hammer: нижний хвост ≥ 2× тело, закрытие в верхней трети диапазона.
 * Bullish engulfing: тело текущего бара полностью перекрывает тело предыдущего (медвежьего).
 * Close strength: закрытие в верхних 55% диапазона high-low (менее строго, но достаточно).
 *
 * Достаточно одного из трёх условий.
 */
function hasBullishCandle(price: PriceData): boolean {
  const bars = price.priceHistory;
  if (bars.length < 2) return true; // нет данных — не блокируем

  const cur  = bars[bars.length - 1];
  const prev = bars[bars.length - 2];

  const range     = cur.high - cur.low;
  if (range <= 0) return true; // нулевой диапазон — игнорируем

  const body       = Math.abs(cur.close - cur.open);
  const lowerWick  = Math.min(cur.open, cur.close) - cur.low;
  const closePos   = (cur.close - cur.low) / range; // 0=закрылся на минимуме, 1=на максимуме

  // Hammer: нижний хвост ≥ 2× тело И закрытие в верхней трети
  const isHammer = body > 0 && lowerWick >= 2 * body && closePos > 0.6;

  // Bullish engulfing: предыдущая свеча медвежья, текущая перекрывает её тело снизу вверх
  const prevBearish  = prev.close < prev.open;
  const isEngulfing  = prevBearish
    && cur.close > prev.open
    && cur.open  < prev.close;

  // Close strength: закрытие в верхних 55% дневного диапазона (слабее, но фильтрует явно медвежьи бары)
  const isStrongClose = closePos > 0.55;

  return isHammer || isEngulfing || isStrongClose;
}

// Всплеск объёма бывает в день пробоя или в день подтверждения — берём сильнейший из двух
function breakoutVolumeRatio(price: PriceData): number {
  const last2 = price.priceHistory.slice(-2).map((b) => b.volume);
  return price.avgVolume20d > 0 ? Math.max(...last2) / price.avgVolume20d : price.volumeRatio;
}

function detectBreakout(price: PriceData): boolean {
  return (
    price.breakoutConfirmed &&                       // 2 закрытия выше уровня — защита от ложного пробоя
    breakoutVolumeRatio(price) >= config.volumeSpikeMultiplier &&
    price.rsi < config.rsiOverbought &&
    price.rsVsSpx >= 1.0
  );
}

function detectPullback(price: PriceData): boolean {
  const nearMa20 = Math.abs(price.price - price.ma20) / price.ma20 < 0.03;
  const nearMa50 = Math.abs(price.price - price.ma50) / price.ma50 < 0.03;
  // Все три МА выровнены вверх — подтверждённый структурный аптренд
  const masAligned = price.ma20 > price.ma50 && price.ma50 > price.ma200;
  // Аптренд по ADX: MA20>MA50>MA200 + наклон МА20 > 0 + ADX(14)>20 + +DI>-DI
  const inUptrend = price.isUptrend;
  // Цена была выше МА20 недавно — откат от силы, а не сползание вниз
  const wasAboveMa20Recently = price.priceHistory.slice(-6, -1).some((d) => d.close > price.ma20);
  // Наклон МА20 положительный — тренд ещё растёт, не выравнивается
  const trendRising = price.ma20Slope > 0;
  // Объём снижается во время отката — продавцы иссякают (здоровая консолидация)
  const volumeDecay = price.volumeRatio < 1.2;
  // Акция не хуже рынка — слабость не секторная
  const relativeStrength = price.rsVsSpx >= 0.97;

  // Подтверждение свечой: последний бар должен быть бычьим (hammer / engulfing / strong close)
  // Защита от входа в продолжающееся снижение к MA20
  const bullishCandle = hasBullishCandle(price);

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
    price.rsi <= config.rsiPullbackMax &&
    bullishCandle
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
  if (!price.priceHistory.slice(-6, -1).some((d) => d.close > price.ma20))
    pbMissing.push('Цена не была выше МА20 за последние 5 дней — это не откат от силы');
  if (!hasBullishCandle(price))
    pbMissing.push('Нет бычьей свечи (молот, поглощение или закрытие в верхней части дня)');

  // — Что мешает входу по пробою —
  const bkMissing: string[] = [];
  const breakoutLevel = price.high63d;
  if (!price.breakoutConfirmed)
    bkMissing.push(`Нужен пробой 3М хая $${price.high63d.toFixed(2)} и закрытие выше 2 дня`);
  if (breakoutVolumeRatio(price) < config.volumeSpikeMultiplier)
    bkMissing.push('Низкие объёмы — нужен всплеск на пробое');
  if (price.rsi >= config.rsiOverbought)
    bkMissing.push(`RSI ${price.rsi.toFixed(0)} — перекуплен`);
  if (price.rsVsSpx < 1.0)
    bkMissing.push(`Акция слабее рынка (RS ${price.rsVsSpx.toFixed(2)}x)`);

  // — Что мешает входу по отскоку (recovery) —
  const recMissing: string[] = [];
  if (price.ma50 <= price.ma200)
    recMissing.push(`МА50 < МА200 — долгосрочный тренд сломан`);
  // Price position counts as ONE condition (else-if avoids double-counting)
  if (price.price <= price.ma200) {
    const distMa200 = ((price.ma200 - price.price) / price.price * 100).toFixed(1);
    recMissing.push(`Цена под МА200 $${price.ma200.toFixed(2)} (+${distMa200}%) — сначала нужно отвоевать МА200`);
  } else if (price.price <= price.ma50) {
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
  if (price.ma20Slope <= 0)
    recMissing.push('МА20 падает — тренд не восстановился');
  // Correction / fresh-crossover checks only make sense once the price is back above MA50
  if (price.ma50 > price.ma200 && price.price > price.ma50) {
    const barsBelow = price.priceHistory.slice(-21, -1).filter((b) => b.close < price.ma50).length;
    if (barsBelow < config.recoveryBarsBelow)
      recMissing.push(`Коррекции не было: ниже МА50 только ${barsBelow} из 20 баров (нужно ≥${config.recoveryBarsBelow})`);
    const crossedRecently = price.priceHistory.slice(-(config.recoveryCrossoverWindow + 1), -1).some((b) => b.close < price.ma50);
    if (!crossedRecently)
      recMissing.push('Пересечение МА50 не свежее — цена уже давно выше');
  }

  // Distance to entry trigger — used as tiebreaker when missing counts are equal
  // Prefer the setup that requires the smallest price move to trigger
  const breakoutDist = price.price < price.high63d
    ? (price.high63d - price.price) / price.price : 0;
  const recoveryDist = price.price < price.ma50
    ? (price.ma50 - price.price) / price.price : 0;
  const pullbackDist = price.price > price.ma20
    ? (price.price - price.ma20) / price.price
    : price.price > price.ma50 ? (price.price - price.ma50) / price.price : 0;

  // Выбираем ближайший сетап: сначала по числу условий, при ничьей — по дистанции до триггера
  const candidates = [
    { label: 'Откат',  missing: pbMissing,  dist: pullbackDist },
    { label: 'Пробой', missing: bkMissing,  dist: breakoutDist },
    { label: 'Отскок', missing: recMissing, dist: recoveryDist },
  ].sort((a, b) =>
    a.missing.length !== b.missing.length
      ? a.missing.length - b.missing.length
      : a.dist - b.dist,   // tiebreaker: closer trigger wins
  );

  // Pattern name is dropped on purpose: the pattern is not confirmed, so only what is missing is shown
  const best = candidates[0];
  if (best.missing.length === 0) return null;
  return best.missing.slice(0, 2).join(' · ');
}

const SETUP_LABEL: Record<NonNullable<EntryType>, string> = {
  BREAKOUT: 'Пробой',
  PULLBACK: 'Откат',
  RECOVERY: 'Отскок',
};

function blockedReason(
  blockedBy: NonNullable<SetupBlock>,
  setup: NonNullable<EntryType>,
  rr: number,
  score: number,
  earningsDate: string | null,
): string {
  if (blockedBy === 'rr') {
    // Round down so 1.97 shows as 1.9, not a confusing "2.0 < 2"
    return `R:R ${(Math.max(0, Math.floor(rr * 10)) / 10).toFixed(1)} < 2`;
  }
  if (blockedBy === 'score') {
    return `score ${score} < ${setup === 'RECOVERY' ? config.recoveryScoreMin : config.buyScoreMin}`;
  }
  if (blockedBy === 'earnings') {
    return earningsDate ? `отчёт ${earningsDate.slice(8, 10)}.${earningsDate.slice(5, 7)}` : 'скоро отчёт';
  }
  return 'не прошла фильтр';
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

  reasons.push(`VIX: ${macro.vix.toFixed(1)}`);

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
  earnings?: { nearEarnings: boolean; earningsDate: string | null },
): Promise<Signal> {
  const score = computeScore(fund, price, macro);

  const breakout = detectBreakout(price);
  const pullback = detectPullback(price);
  const recovery = detectRecovery(price);

  // Structural stop: recentSwingLow − 0.3×ATR, kept within 1–3×ATR of price.
  // Closer than 1 ATR sits inside daily noise; farther than 3 ATR turns the R:R gate into a lottery on the swing low.
  const atrStop = price.price - config.stopLossAtrMultiplier * price.atr;
  const swingStop = price.recentSwingLow - 0.3 * price.atr;
  const stopLoss = swingStop < price.price
    ? Math.min(price.price - config.stopMinAtr * price.atr, Math.max(price.price - config.stopMaxAtr * price.atr, swingStop))
    : atrStop;

  // Take profit anchored to real resistance levels, with 0.2×ATR buffer below level
  // (don't sit exactly at resistance — exit just before it)
  const tpBuf = 0.2 * price.atr;
  const measuredMove = price.price + (price.price - price.recentSwingLow);
  const atYearHigh = price.high52w <= price.high63d * 1.02;
  // No resistance above (year-high breakout, recovery above the 3-month high): target by risk multiple,
  // measuredMove here would give R:R < 1 by construction
  const risk = price.price - stopLoss;
  const tp63d  = price.high63d  - tpBuf;
  const tp52w  = price.high52w  - tpBuf;
  const takeProfit = breakout
    ? (atYearHigh ? price.price + 2.001 * risk : tp52w)  // 2R plus a hair so float rounding stays above the R:R >= 2 gate
    : pullback
    ? (tp63d > price.price ? tp63d : tp52w)
    : recovery
    ? (tp63d > price.price ? tp63d : price.price + 2.001 * risk)
    : (tp63d > price.price ? tp63d : tp52w);

  // TP2: extended target with same buffer
  const takeProfit2: number | undefined = breakout
    ? (atYearHigh ? price.price + 3 * risk : measuredMove)
    : pullback
    ? (tp52w > takeProfit ? tp52w : undefined)
    : recovery
    ? (tp52w > takeProfit ? tp52w : price.price + 3 * risk)
    : (tp52w > takeProfit ? tp52w : undefined);

  const riskRewardRatio = price.atr > 0
    ? (takeProfit - price.price) / (price.price - stopLoss)
    : 0;

  // Earnings check: don't open new entries within 7 days of report
  const { nearEarnings, earningsDate } = earnings ?? await isNearEarnings(
    fund.ticker, config.fmpApiKey, 7,
  );

  // Volume points reward a spike; for a pullback the healthy pattern is the dry-up (< 1.2x) that detectPullback
  // already requires, so it gets the full volume points instead of being penalised for low volume
  const pullbackScore = score.total - score.momentum
    + Math.min(MOMENTUM_MAX, score.momentum - volumeScore(price.volumeRatio) + 5);

  let signal: SignalType = 'SKIP';
  let entryType: EntryType = null;

  if (fund.passesScreen) {
    if (nearEarnings && score.total >= config.recoveryScoreMin) {
      signal = 'HOLD';
    } else if (score.total >= config.buyScoreMin && breakout && riskRewardRatio >= 2.0) {
      signal = 'BUY';
      entryType = 'BREAKOUT';
    } else if (pullbackScore >= config.buyScoreMin && pullback && riskRewardRatio >= 2.0) {
      signal = 'BUY';
      entryType = 'PULLBACK';
    } else if (score.total >= config.recoveryScoreMin && recovery && riskRewardRatio >= 2.0) {
      signal = 'BUY';
      entryType = 'RECOVERY';
    } else if (score.total >= config.recoveryScoreMin) {
      signal = 'HOLD';
    }
  }

  const positionSize = calcPositionSize(
    { price: price.price, stopLoss } as Signal,
    DEFAULT_PORTFOLIO,
    0.01,
    macro.vix,
  );

  // Same priority as the take-profit choice above
  const setup: EntryType = breakout ? 'BREAKOUT' : pullback ? 'PULLBACK' : recovery ? 'RECOVERY' : null;
  const blockedBy: SetupBlock = !setup || signal === 'BUY' ? null
    : !fund.passesScreen ? 'screen'
    : nearEarnings ? 'earnings'
    : riskRewardRatio < 2.0 ? 'rr'
    : 'score';

  // A pattern that formed but was stopped says so ("Откат · R:R 1.3 < 2"); otherwise hint what to wait for
  const waitFor = setup && blockedBy
    ? `${SETUP_LABEL[setup]} · ${blockedReason(blockedBy, setup, riskRewardRatio, score.total, earningsDate)}`
    : (signal === 'HOLD' || signal === 'SKIP') && entryType === null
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
    takeProfit2,
    riskRewardRatio,
    positionSize,
    atr: price.atr,
    reasons: buildReasons(fund, price, macro, entryType, signal, earningsDate),
    earningsDate,
    waitFor,
    setup,
    blockedBy,
    updatedAt: new Date().toISOString(),
  };
}
