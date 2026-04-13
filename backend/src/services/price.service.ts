import axios from 'axios';
import { PriceData } from '../types';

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

async function getSectorReturn20d(sector: string): Promise<number> {
  const etf = SECTOR_ETF[sector];
  if (!etf) return 1; // unknown sector — neutral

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

function rsi(closes: number[], period = 14): number {
  if (closes.length < period + 1) return 50;

  const gains: number[] = [];
  const losses: number[] = [];

  for (let i = closes.length - period; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    gains.push(diff > 0 ? diff : 0);
    losses.push(diff < 0 ? Math.abs(diff) : 0);
  }

  const avgGain = gains.reduce((a, b) => a + b, 0) / period;
  const avgLoss = losses.reduce((a, b) => a + b, 0) / period;

  if (avgLoss === 0) return 100;
  const rs = avgGain / avgLoss;
  return 100 - 100 / (1 + rs);
}

/**
 * Detect uptrend using Higher Highs / Higher Lows structure.
 * A swing high is a bar whose high is greater than `wing` bars on each side.
 * A swing low is a bar whose low is less than `wing` bars on each side.
 * Returns true if last 2+ swing highs are ascending AND last 2+ swing lows are ascending.
 * Falls back to MA20 > MA50 if insufficient swing points found.
 */
function detectUptrend(
  highs: number[],
  lows: number[],
  ma20: number,
  ma50: number,
  wing = 3,
  lookback = 90,
): boolean {
  const slice = Math.min(lookback, highs.length);
  const h = highs.slice(-slice);
  const l = lows.slice(-slice);
  const n = h.length;

  const swingHighs: number[] = [];
  const swingLows: number[] = [];

  // Only check bars that have `wing` bars after them (exclude last `wing` bars)
  for (let i = wing; i < n - wing; i++) {
    let isHigh = true;
    let isLow = true;
    for (let j = 1; j <= wing; j++) {
      if (h[i] <= h[i - j] || h[i] <= h[i + j]) isHigh = false;
      if (l[i] >= l[i - j] || l[i] >= l[i + j]) isLow = false;
    }
    if (isHigh) swingHighs.push(h[i]);
    if (isLow) swingLows.push(l[i]);
  }

  // Need at least 2 of each to determine trend
  if (swingHighs.length < 2 || swingLows.length < 2) {
    return ma20 > ma50; // fallback
  }

  // Check last 2 swing highs and lows
  const lastTwoHighs = swingHighs.slice(-2);
  const lastTwoLows = swingLows.slice(-2);

  const higherHighs = lastTwoHighs[1] > lastTwoHighs[0];
  const higherLows = lastTwoLows[1] > lastTwoLows[0];

  return higherHighs && higherLows;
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
  const rawCloses: (number | null)[] = quote.close ?? [];
  const rawHighs: (number | null)[] = quote.high ?? [];
  const rawLows: (number | null)[] = quote.low ?? [];
  const rawVolumes: (number | null)[] = quote.volume ?? [];

  // Filter nulls
  const valid = timestamps
    .map((t, i) => ({
      date: new Date(t * 1000).toISOString().split('T')[0],
      close: rawCloses[i],
      high: rawHighs[i],
      low: rawLows[i],
      volume: rawVolumes[i],
    }))
    .filter(
      (d): d is { date: string; close: number; high: number; low: number; volume: number } =>
        d.close != null && d.high != null && d.low != null && d.volume != null,
    );

  if (valid.length === 0) throw new Error(`Empty price data for ${ticker}`);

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
  const ma20 = sma(closes, 20);
  const ma50 = sma(closes, 50);
  const ma200 = sma(closes, 200);
  const rsiValue = rsi(closes);
  const atrValue = atr(highs, lows, closes);
  const avgVolume20d = sma(volumes, 20);
  const volumeRatio = avgVolume20d > 0 ? currentVolume / avgVolume20d : 1;
  const isUptrend = detectUptrend(highs, lows, ma20, ma50);

  // MA20 slope: % change over last 5 bars (positive = rising, confirms uptrend momentum)
  const ma20_5ago = sma(closes.slice(0, -5), 20);
  const ma20Slope = ma20_5ago > 0 ? ((ma20 - ma20_5ago) / ma20_5ago) * 100 : 0;

  // Breakout confirmation: last 2 closes both above 3-month high (avoids 1-day false breakouts)
  const last2closes = closes.slice(-2);
  const breakoutConfirmed = last2closes.every((c) => c > high63d);

  // Relative strength vs SPX and sector ETF over last 20 days
  const stockReturn20d = closes.length >= 21
    ? closes[closes.length - 1] / closes[closes.length - 21]
    : 1;
  // RS slope: compare current RS vs RS 10 days ago (positive = RS line is rising)
  const stockReturn20d_10ago = closes.length >= 31
    ? closes[closes.length - 11] / closes[closes.length - 31]
    : stockReturn20d;
  const [spxReturn20d, sectorReturn20d] = fetchSpx
    ? await Promise.all([getSpxReturn20d(), getSectorReturn20d(sector)])
    : [1, 1];
  const rsVsSpx    = spxReturn20d    > 0 ? stockReturn20d / spxReturn20d    : 1;
  const rsVsSpxSlope = spxReturn20d  > 0 ? rsVsSpx - stockReturn20d_10ago / spxReturn20d : 0;
  const rsVsSector = sectorReturn20d > 0 ? stockReturn20d / sectorReturn20d : 1;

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
    date: d.date,
    close: d.close,
    volume: d.volume,
  }));

  return {
    ticker,
    price,
    high20d,
    high50d,
    high63d,
    ma20,
    ma50,
    ma200,
    rsi: rsiValue,
    atr: atrValue,
    avgVolume20d,
    currentVolume,
    volumeRatio,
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
