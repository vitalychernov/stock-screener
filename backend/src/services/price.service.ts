import axios from 'axios';
import { PriceData } from '../types';
import { toGicsSector } from '../data/industry-sectors';

const YAHOO_BASE = 'https://query1.finance.yahoo.com/v8/finance/chart';

// SPX and sector ETF returns cached for 1 hour
const CACHE_TTL_MS = 60 * 60 * 1000;
let spxCache: { return20d: number; fetchedAt: number } | null = null;
const sectorCache = new Map<string, { return20d: number; fetchedAt: number }>();

// GICS sector → ETF ticker mapping
const SECTOR_ETF: Record<string, string> = {
  'Technology':             'XLK',
  'Information Technology': 'XLK',
  'Financials':             'XLF',
  'Health Care':            'XLV',
  'Healthcare':             'XLV',
  'Consumer Discretionary': 'XLY',
  'Consumer Staples':       'XLP',
  'Industrials':            'XLI',
  'Energy':                 'XLE',
  'Materials':              'XLB',
  'Utilities':              'XLU',
  'Real Estate':            'XLRE',
  'Communication Services': 'XLC',
  'Communications':         'XLC',
};

async function getReturn20d(symbol: string): Promise<number> {
  try {
    const url = `${YAHOO_BASE}/${encodeURIComponent(symbol)}`;
    const res = await axios.get(url, {
      params: { interval: '1d', range: '3mo' },
      headers: { 'User-Agent': 'Mozilla/5.0' },
    });
    const closes: number[] = res.data?.chart?.result?.[0]?.indicators?.quote?.[0]?.close ?? [];
    const valid = closes.filter((c) => c != null);
    if (valid.length < 21) return 1;
    return valid[valid.length - 1] / valid[valid.length - 21];
  } catch {
    return 1;
  }
}

async function getSpxReturn20d(): Promise<number> {
  if (spxCache && Date.now() - spxCache.fetchedAt < CACHE_TTL_MS) {
    return spxCache.return20d;
  }
  const return20d = await getReturn20d('%5EGSPC');
  spxCache = { return20d, fetchedAt: Date.now() };
  return return20d;
}

async function getSectorReturn20d(sector: string): Promise<number | null> {
  const etf = SECTOR_ETF[toGicsSector(sector)];
  if (!etf) return null; // unknown sector — caller treats RS vs sector as neutral

  const cached = sectorCache.get(etf);
  if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return cached.return20d;
  }
  const return20d = await getReturn20d(etf);
  sectorCache.set(etf, { return20d, fetchedAt: Date.now() });
  return return20d;
}

function sma(data: number[], period: number): number {
  if (data.length < period) return data.reduce((a, b) => a + b, 0) / data.length;
  const slice = data.slice(-period);
  return slice.reduce((a, b) => a + b, 0) / period;
}

// Wilder's RSI (same as broker charts / TradingView): seed with a simple average, then smooth over the full history
function rsi(closes: number[], period = 14): number {
  if (closes.length < period + 1) return 50;

  let avgGain = 0;
  let avgLoss = 0;
  for (let i = 1; i <= period; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff > 0) avgGain += diff; else avgLoss -= diff;
  }
  avgGain /= period;
  avgLoss /= period;

  for (let i = period + 1; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    avgGain = (avgGain * (period - 1) + Math.max(diff, 0)) / period;
    avgLoss = (avgLoss * (period - 1) + Math.max(-diff, 0)) / period;
  }

  if (avgLoss === 0) return 100;
  const rs = avgGain / avgLoss;
  return 100 - 100 / (1 + rs);
}

/**
 * Вычисляет ADX(14), +DI(14), -DI(14) по сглаживанию Уайлдера.
 * Возвращает { adx, plusDI, minusDI } — все значения в диапазоне 0–100.
 *
 * Заменяет определение аптренда через HH/HL (давало ложные отрицания на CTRA, CF, NEM).
 * isUptrend = MA20>MA50>MA200 И наклон МА20>0 И ADX(14)>20
 */
function computeADX(
  highs: number[],
  lows: number[],
  closes: number[],
  period = 14,
): { adx: number; plusDI: number; minusDI: number } {
  const n = highs.length;
  if (n < period * 2 + 1) return { adx: 0, plusDI: 0, minusDI: 0 };

  // Шаг 1: сырые TR, +DM, -DM для каждого бара
  const trs: number[] = [];
  const plusDMs: number[] = [];
  const minusDMs: number[] = [];

  for (let i = 1; i < n; i++) {
    const tr = Math.max(
      highs[i] - lows[i],
      Math.abs(highs[i] - closes[i - 1]),
      Math.abs(lows[i] - closes[i - 1]),
    );
    const upMove   = highs[i]  - highs[i - 1];
    const downMove = lows[i - 1] - lows[i];
    const plusDM  = upMove > downMove && upMove > 0 ? upMove  : 0;
    const minusDM = downMove > upMove && downMove > 0 ? downMove : 0;

    trs.push(tr);
    plusDMs.push(plusDM);
    minusDMs.push(minusDM);
  }

  // Шаг 2: начальное сглаживание Уайлдера (сумма первых `period` значений)
  let smoothTR    = trs.slice(0, period).reduce((a, b) => a + b, 0);
  let smoothPlus  = plusDMs.slice(0, period).reduce((a, b) => a + b, 0);
  let smoothMinus = minusDMs.slice(0, period).reduce((a, b) => a + b, 0);

  const dxValues: number[] = [];

  for (let i = period; i < trs.length; i++) {
    // Сглаживание Уайлдера: prev * (n-1)/n + current
    smoothTR    = smoothTR    - smoothTR / period    + trs[i];
    smoothPlus  = smoothPlus  - smoothPlus / period  + plusDMs[i];
    smoothMinus = smoothMinus - smoothMinus / period + minusDMs[i];

    const plusDI  = smoothTR > 0 ? 100 * smoothPlus  / smoothTR : 0;
    const minusDI = smoothTR > 0 ? 100 * smoothMinus / smoothTR : 0;
    const diSum   = plusDI + minusDI;
    const dx      = diSum > 0 ? 100 * Math.abs(plusDI - minusDI) / diSum : 0;
    dxValues.push(dx);
  }

  if (dxValues.length < period) return { adx: 0, plusDI: 0, minusDI: 0 };

  // Шаг 3: ADX = сглаженный DX по Уайлдеру
  let adxVal = dxValues.slice(0, period).reduce((a, b) => a + b, 0) / period;
  for (let i = period; i < dxValues.length; i++) {
    adxVal = (adxVal * (period - 1) + dxValues[i]) / period;
  }

  // Финальные +DI / -DI из последних сглаженных значений
  const finalPlusDI  = smoothTR > 0 ? 100 * smoothPlus  / smoothTR : 0;
  const finalMinusDI = smoothTR > 0 ? 100 * smoothMinus / smoothTR : 0;

  return { adx: adxVal, plusDI: finalPlusDI, minusDI: finalMinusDI };
}

function detectUptrend(
  ma20: number,
  ma50: number,
  ma200: number,
  ma20Slope: number,
  adx: number,
): boolean {
  // Требуем выравнивание МА: все три МА направлены вверх
  if (!(ma20 > ma50 && ma50 > ma200)) return false;
  // МА20 должна расти (не выравниваться)
  if (ma20Slope <= 0) return false;
  // ADX подтверждает тренд (не боковик). +DI > −DI не требуем: на откате −DI временно сильнее по определению,
  // а направление тренда уже задают выравнивание МА и наклон МА20
  return adx > 20;
}

function atr(highs: number[], lows: number[], closes: number[], period = 14): number {
  if (highs.length < 2) return 0;
  const trs: number[] = [];

  for (let i = 1; i < highs.length; i++) {
    const tr = Math.max(
      highs[i] - lows[i],
      Math.abs(highs[i] - closes[i - 1]),
      Math.abs(lows[i] - closes[i - 1]),
    );
    trs.push(tr);
  }

  const last = trs.slice(-period);
  return last.reduce((a, b) => a + b, 0) / last.length;
}

export type SessionBar = { date: string; open: number; high: number; low: number; close: number };

// The latest regular session so far, from 1-minute bars. In the first minutes of a session the daily series can still
// carry the previous day's open (seen on CRM 29.10: 237.52 instead of 230.16), so fills are judged on this bar instead
export async function fetchSessionBar(ticker: string): Promise<SessionBar | null> {
  const res = await axios.get(`${YAHOO_BASE}/${encodeURIComponent(ticker)}`, {
    params: { interval: '1m', range: '1d' },
    headers: { 'User-Agent': 'Mozilla/5.0' },
  });
  const result = res.data?.chart?.result?.[0];
  const timestamps: number[] = result?.timestamp ?? [];
  const q = result?.indicators?.quote?.[0] ?? {};
  const bars = timestamps
    .map((t, i) => ({ t, open: q.open?.[i], high: q.high?.[i], low: q.low?.[i], close: q.close?.[i] }))
    .filter((b) => b.open != null && b.high != null && b.low != null && b.close != null);
  if (bars.length === 0) return null;
  return {
    date:  new Date(bars[0].t * 1000).toLocaleDateString('en-CA', { timeZone: 'America/New_York' }),
    open:  bars[0].open,
    high:  Math.max(...bars.map((b) => b.high)),
    low:   Math.min(...bars.map((b) => b.low)),
    close: bars[bars.length - 1].close,
  };
}

// Last trade of today's pre-market session (null when there was none yet)
export async function fetchPremarketPrice(ticker: string): Promise<number | null> {
  const res = await axios.get(`${YAHOO_BASE}/${encodeURIComponent(ticker)}`, {
    params: { interval: '1m', range: '1d', includePrePost: true },
    headers: { 'User-Agent': 'Mozilla/5.0' },
  });
  const result = res.data?.chart?.result?.[0];
  const pre = result?.meta?.currentTradingPeriod?.pre;
  const timestamps: number[] = result?.timestamp ?? [];
  const closes: (number | null)[] = result?.indicators?.quote?.[0]?.close ?? [];
  if (!pre) return null;
  for (let i = timestamps.length - 1; i >= 0; i--) {
    if (timestamps[i] >= pre.start && timestamps[i] < pre.end && closes[i] != null) return closes[i];
  }
  return null;
}

export async function fetchPriceData(ticker: string, fetchSpx = true, sector = ''): Promise<PriceData> {
  const url = `${YAHOO_BASE}/${encodeURIComponent(ticker)}`;
  const res = await axios.get(url, {
    params: { interval: '1d', range: '1y' },
    headers: { 'User-Agent': 'Mozilla/5.0' },
  });

  const result = res.data?.chart?.result?.[0];
  if (!result) throw new Error(`No price data for ${ticker}`);

  const timestamps: number[] = result.timestamp ?? [];
  const quote = result.indicators.quote[0];
  const rawOpens:  (number | null)[] = quote.open  ?? [];
  const rawCloses: (number | null)[] = quote.close ?? [];
  const rawHighs:  (number | null)[] = quote.high  ?? [];
  const rawLows:   (number | null)[] = quote.low   ?? [];
  const rawVolumes: (number | null)[] = quote.volume ?? [];

  // Yahoo sometimes leaves the latest bar's close null (seen for ~10% of tickers, also after the close) while
  // meta has the last price; without this the whole bar is dropped and the ticker is analysed on yesterday's data.
  // Only filled when the meta price is from the same day as that bar.
  const last = timestamps.length - 1;
  const metaPrice: number | undefined = result.meta?.regularMarketPrice;
  const metaTime: number | undefined = result.meta?.regularMarketTime;
  const utcDay = (sec: number) => new Date(sec * 1000).toISOString().split('T')[0];
  if (last >= 0 && rawCloses[last] == null && metaPrice != null && metaTime != null && utcDay(metaTime) === utcDay(timestamps[last])) {
    rawCloses[last] = metaPrice;
  }

  // Filter nulls
  const valid = timestamps
    .map((t, i) => ({
      date:   new Date(t * 1000).toISOString().split('T')[0],
      open:   rawOpens[i],
      close:  rawCloses[i],
      high:   rawHighs[i],
      low:    rawLows[i],
      volume: rawVolumes[i],
    }))
    .filter(
      (d): d is { date: string; open: number; close: number; high: number; low: number; volume: number } =>
        d.open != null && d.close != null && d.high != null && d.low != null && d.volume != null,
    );

  if (valid.length === 0) throw new Error(`Empty price data for ${ticker}`);

  const [spxReturn20d, sectorReturn20d] = fetchSpx
    ? await Promise.all([getSpxReturn20d(), getSectorReturn20d(sector)])
    : [1, 1];
  return buildPriceData(ticker, valid, spxReturn20d, sectorReturn20d);
}

export type DailyBar = { date: string; open: number; high: number; low: number; close: number; volume: number };

// Indicators from daily bars (oldest first, last bar = the evaluated session); shared with the backtest
export function buildPriceData(ticker: string, valid: DailyBar[], spxReturn20d: number, sectorReturn20d: number | null): PriceData {
  const closes = valid.map((d) => d.close);
  const highs = valid.map((d) => d.high);
  const lows = valid.map((d) => d.low);
  const volumes = valid.map((d) => d.volume);

  const price = closes[closes.length - 1];
  const currentVolume = volumes[volumes.length - 1];

  // Exclude today's candle so breakout = close > previous session highs
  const high20d = Math.max(...highs.slice(-21, -1));
  const high50d = Math.max(...highs.slice(-51, -1));
  const high63d = Math.max(...highs.slice(-64, -1)); // 3-month high for breakout detection
  const high52w = highs.length >= 253 ? Math.max(...highs.slice(-253, -1)) : Math.max(...highs);
  const ma20 = sma(closes, 20);
  const ma50 = sma(closes, 50);
  const ma200 = sma(closes, 200);
  const rsiValue = rsi(closes);
  const atrValue = atr(highs, lows, closes);
  const avgVolume20d = sma(volumes, 20);
  const volumeRatio = avgVolume20d > 0 ? currentVolume / avgVolume20d : 1;

  // MA20 slope: % change over last 5 bars (positive = rising, confirms uptrend momentum)
  const ma20_5ago = sma(closes.slice(0, -5), 20);
  const ma20Slope = ma20_5ago > 0 ? ((ma20 - ma20_5ago) / ma20_5ago) * 100 : 0;

  // isUptrend: MA stack + rising MA20 + ADX(14) > 20 (replaces HH/HL swing detection)
  const { adx } = computeADX(highs, lows, closes);
  const isUptrend = detectUptrend(ma20, ma50, ma200, ma20Slope, adx);

  // Breakout confirmation: last 2 closes both above the 3-month high that preceded them (avoids 1-day false breakouts).
  // The level excludes the last 2 bars — high63d includes yesterday's bar, whose close can never exceed its own high.
  const breakoutLevel = Math.max(...highs.slice(-65, -2));
  const breakoutConfirmed = closes.slice(-2).every((c) => c > breakoutLevel);

  // Relative strength vs SPX and sector ETF over last 20 days
  const stockReturn20d = closes.length >= 21
    ? closes[closes.length - 1] / closes[closes.length - 21]
    : 1;
  // RS slope: compare current RS vs RS 10 days ago (positive = RS line is rising)
  const stockReturn20d_10ago = closes.length >= 31
    ? closes[closes.length - 11] / closes[closes.length - 31]
    : stockReturn20d;
  const rsVsSpx    = spxReturn20d    > 0 ? stockReturn20d / spxReturn20d    : 1;
  const rsVsSpxSlope = spxReturn20d  > 0 ? rsVsSpx - stockReturn20d_10ago / spxReturn20d : 0;
  const rsVsSector = sectorReturn20d != null && sectorReturn20d > 0 ? stockReturn20d / sectorReturn20d : 1;

  // Recent swing low (wing=3) for structural stop placement
  let recentSwingLow = lows[lows.length - 1];
  const swingWing = 3;
  for (let i = lows.length - swingWing - 1; i >= swingWing; i--) {
    let isLow = true;
    for (let j = 1; j <= swingWing; j++) {
      if (lows[i] >= lows[i - j] || lows[i] >= lows[i + j]) { isLow = false; break; }
    }
    if (isLow) { recentSwingLow = lows[i]; break; }
  }

  const priceHistory = valid.slice(-60).map((d) => ({
    date:   d.date,
    open:   d.open,
    high:   d.high,
    low:    d.low,
    close:  d.close,
    volume: d.volume,
  }));

  return {
    ticker,
    price,
    high20d,
    high50d,
    high63d,
    high52w,
    ma20,
    ma50,
    ma200,
    rsi: rsiValue,
    atr: atrValue,
    avgVolume20d,
    currentVolume,
    volumeRatio,
    adx,
    isUptrend,
    ma20Slope,
    recentSwingLow,
    rsVsSpx,
    rsVsSpxSlope,
    rsVsSector,
    breakoutConfirmed,
    priceHistory,
    updatedAt: new Date().toISOString(),
  };
}
