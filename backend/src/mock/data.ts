import { MacroState, FundamentalData, PriceData } from '../types';
import { getSectorPeMedian } from '../data/sector-pe-medians';

export const mockMacro: MacroState = {
  vix: 16.4,
  fedRate: 5.33,
  fedRateChange: 0.0,
  treasury10y: 4.28,
  treasury10yChange: 0.12,
  cpi: 312.1,
  spxPrice: 5200,
  spxMa200: 4850,
  spxAboveMa200: true,
  riskOn: true,
  updatedAt: new Date().toISOString(),
};

type PricePattern = 'breakout' | 'pullback' | 'sideways' | 'downtrend';

function makePriceHistory(
  basePrice: number,
  pattern: PricePattern,
  days = 60,
): { date: string; close: number; volume: number; high: number; low: number }[] {
  const history: { date: string; close: number; volume: number; high: number; low: number }[] = [];
  const now = new Date();
  const baseVolume = 10_000_000;

  // Collect calendar days first, skip weekends
  const tradingDays: Date[] = [];
  for (let i = days; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    if (d.getDay() !== 0 && d.getDay() !== 6) tradingDays.push(d);
  }

  const n = tradingDays.length;

  for (let idx = 0; idx < n; idx++) {
    const progress = idx / (n - 1); // 0 → 1
    let close: number;
    let volumeMult = 1;

    switch (pattern) {
      case 'breakout': {
        // Phase 1 (0–60%): gradual uptrend 0.88 → 0.94 × base
        // Phase 2 (60–n-1): choppy consolidation at ~0.94 — normalises RSI to 50–65
        // Phase 3 (last bar only): single breakout candle ~4% above consolidation
        const isBreakoutDay = idx === n - 1;
        if (isBreakoutDay) {
          // Definitively above all consolidation highs (which top out ~0.955 × base)
          close = basePrice * (0.98 + Math.random() * 0.02);
          volumeMult = 2.5 + Math.random() * 1.0;
        } else if (progress < 0.60) {
          const t = progress / 0.60;
          close = basePrice * (0.88 + t * 0.06) * (1 + (Math.random() - 0.5) * 0.012);
        } else {
          // Alternating chop around 0.94 × base (highs cap at ~0.955)
          const chopIdx = Math.round((progress - 0.60) / 0.05);
          const chopDir = chopIdx % 2 === 0 ? 1 : -1;
          close = basePrice * 0.94 * (1 + chopDir * (0.004 + Math.random() * 0.004));
          volumeMult = 0.7;
        }
        break;
      }
      case 'pullback': {
        // Phase 1 (0–80%): strong uptrend from 0.80 to 1.05 × base
        // Phase 2 (80–100%): brief 3–4% dip back toward MA20
        if (progress < 0.80) {
          const t = progress / 0.80;
          close = basePrice * (0.80 + t * 0.25) * (1 + (Math.random() - 0.5) * 0.012);
        } else {
          const dipProgress = (progress - 0.80) / 0.20;
          close = basePrice * (1.05 - dipProgress * 0.04) * (1 + (Math.random() - 0.5) * 0.008);
          volumeMult = 0.6 + Math.random() * 0.4;
        }
        break;
      }
      case 'sideways': {
        close = basePrice * (0.97 + Math.sin(progress * Math.PI * 3) * 0.03)
          * (1 + (Math.random() - 0.5) * 0.01);
        break;
      }
      case 'downtrend': {
        close = basePrice * (1.12 - progress * 0.18) * (1 + (Math.random() - 0.5) * 0.012);
        break;
      }
    }

    const volume = Math.floor(baseVolume * volumeMult * (0.7 + Math.random() * 0.6));
    const spread = close * 0.004;

    history.push({
      date: tradingDays[idx].toISOString().split('T')[0],
      close: parseFloat(close.toFixed(2)),
      high: parseFloat((close + spread + Math.random() * spread).toFixed(2)),
      low: parseFloat((close - spread - Math.random() * spread).toFixed(2)),
      volume,
    });
  }

  return history;
}

interface MockStock {
  ticker: string;
  companyName: string;
  sector: string;
  marketCap: number;
  price: number;
  pe: number | null;
  pb: number | null;
  roe: number;
  revenueGrowth: number;
  fcf: number;
  avgVolume: number;
  pattern: PricePattern;
}

const MOCK_STOCKS: MockStock[] = [
  // --- BUY candidates (pass screen, high score, breakout pattern) ---
  { ticker: 'JPM',   companyName: 'JPMorgan Chase',        sector: 'Financial',     marketCap: 590_000_000_000, price: 198.60, pe: 12.1, pb: 1.9,  roe: 17.0,  revenueGrowth: 7.5,   fcf: 18_000_000_000, avgVolume: 9_000_000,  pattern: 'breakout' },
  { ticker: 'V',     companyName: 'Visa Inc.',              sector: 'Financial',     marketCap: 550_000_000_000, price: 272.50, pe: 14.8, pb: 2.6,  roe: 46.0,  revenueGrowth: 10.2,  fcf: 19_000_000_000, avgVolume: 6_000_000,  pattern: 'breakout' },
  { ticker: 'UNH',   companyName: 'UnitedHealth Group',     sector: 'Healthcare',    marketCap: 470_000_000_000, price: 500.20, pe: 18.4, pb: 2.8,  roe: 27.0,  revenueGrowth: 8.5,   fcf: 22_000_000_000, avgVolume: 3_500_000,  pattern: 'breakout' },
  { ticker: 'MA',    companyName: 'Mastercard Inc.',        sector: 'Financial',     marketCap: 430_000_000_000, price: 459.80, pe: 16.2, pb: 2.1,  roe: 19.0,  revenueGrowth: 12.0,  fcf: 11_000_000_000, avgVolume: 4_000_000,  pattern: 'breakout' },
  { ticker: 'MRK',   companyName: 'Merck & Co.',            sector: 'Healthcare',    marketCap: 320_000_000_000, price: 125.40, pe: 14.1, pb: 2.4,  roe: 17.5,  revenueGrowth: 7.0,   fcf: 12_000_000_000, avgVolume: 8_000_000,  pattern: 'breakout' },

  // --- BUY candidates (pullback pattern) ---
  { ticker: 'GOOGL', companyName: 'Alphabet Inc.',          sector: 'Communication', marketCap: 2_000_000_000_000, price: 162.30, pe: 17.4, pb: 2.2, roe: 28.5, revenueGrowth: 14.0,  fcf: 58_000_000_000, avgVolume: 25_000_000, pattern: 'pullback' },
  { ticker: 'MSFT',  companyName: 'Microsoft Corp.',        sector: 'Technology',    marketCap: 3_100_000_000_000, price: 415.20, pe: 19.5, pb: 2.7, roe: 38.1, revenueGrowth: 17.6,  fcf: 72_000_000_000, avgVolume: 22_000_000, pattern: 'pullback' },
  { ticker: 'AMGN',  companyName: 'Amgen Inc.',             sector: 'Healthcare',    marketCap: 163_000_000_000, price: 278.60, pe: 15.8, pb: 2.5,  roe: 16.0,  revenueGrowth: 6.5,   fcf: 9_000_000_000,  avgVolume: 3_000_000,  pattern: 'pullback' },
  { ticker: 'CSCO',  companyName: 'Cisco Systems',          sector: 'Technology',    marketCap: 210_000_000_000, price: 52.30,  pe: 13.4, pb: 2.8,  roe: 20.0,  revenueGrowth: 6.0,   fcf: 14_000_000_000, avgVolume: 14_000_000, pattern: 'pullback' },

  // --- HOLD (pass screen, good score, no breakout/pullback trigger) ---
  { ticker: 'AAPL',  companyName: 'Apple Inc.',             sector: 'Technology',    marketCap: 2_900_000_000_000, price: 189.50, pe: 17.2, pb: 2.3, roe: 147.0, revenueGrowth: 8.1,  fcf: 99_000_000_000, avgVolume: 55_000_000, pattern: 'sideways' },
  { ticker: 'PG',    companyName: 'Procter & Gamble',       sector: 'Consumer',      marketCap: 390_000_000_000, price: 163.20, pe: 19.8, pb: 2.9,  roe: 32.0,  revenueGrowth: 3.0,   fcf: 14_000_000_000, avgVolume: 6_000_000,  pattern: 'sideways' },
  { ticker: 'KO',    companyName: 'Coca-Cola Co.',          sector: 'Consumer',      marketCap: 265_000_000_000, price: 61.40,  pe: 22.1, pb: 2.6,  roe: 38.0,  revenueGrowth: 2.5,   fcf: 9_000_000_000,  avgVolume: 12_000_000, pattern: 'sideways' },
  { ticker: 'PEP',   companyName: 'PepsiCo Inc.',           sector: 'Consumer',      marketCap: 205_000_000_000, price: 148.30, pe: 21.4, pb: 2.4,  roe: 48.0,  revenueGrowth: 3.5,   fcf: 8_000_000_000,  avgVolume: 5_000_000,  pattern: 'sideways' },
  { ticker: 'IBM',   companyName: 'IBM Corp.',              sector: 'Technology',    marketCap: 170_000_000_000, price: 185.60, pe: 18.7, pb: 2.2,  roe: 12.0,  revenueGrowth: 5.5,   fcf: 7_000_000_000,  avgVolume: 4_000_000,  pattern: 'sideways' },

  // --- SKIP (fail screen or low score) ---
  { ticker: 'NVDA',  companyName: 'NVIDIA Corp.',           sector: 'Technology',    marketCap: 2_200_000_000_000, price: 875.40, pe: 65.2, pb: 38.1, roe: 55.0, revenueGrowth: 122.0, fcf: 27_000_000_000, avgVolume: 42_000_000, pattern: 'sideways' },
  { ticker: 'META',  companyName: 'Meta Platforms',         sector: 'Communication', marketCap: 1_300_000_000_000, price: 514.80, pe: 26.4, pb: 8.9,  roe: 35.2,  revenueGrowth: 25.0,  fcf: 43_000_000_000, avgVolume: 18_000_000, pattern: 'sideways' },
  { ticker: 'TSLA',  companyName: 'Tesla Inc.',             sector: 'Consumer',      marketCap: 620_000_000_000, price: 197.30, pe: 48.5, pb: 8.7,  roe: 18.0,  revenueGrowth: 2.3,   fcf: 2_000_000_000,  avgVolume: 80_000_000, pattern: 'downtrend' },
  { ticker: 'AMZN',  companyName: 'Amazon.com Inc.',        sector: 'Consumer',      marketCap: 1_900_000_000_000, price: 182.10, pe: 42.0, pb: 9.2,  roe: 22.0,  revenueGrowth: 13.0,  fcf: 36_000_000_000, avgVolume: 35_000_000, pattern: 'sideways' },
  { ticker: 'INTC',  companyName: 'Intel Corp.',            sector: 'Technology',    marketCap: 90_000_000_000,   price: 21.10,  pe: null, pb: 0.9,  roe: -5.0,  revenueGrowth: -1.0,  fcf: -3_000_000_000, avgVolume: 45_000_000, pattern: 'downtrend' },
  { ticker: 'XOM',   companyName: 'Exxon Mobil',            sector: 'Energy',        marketCap: 480_000_000_000, price: 113.40, pe: 13.7, pb: 2.1,  roe: 16.2,  revenueGrowth: -3.0,  fcf: 15_000_000_000, avgVolume: 16_000_000, pattern: 'downtrend' },
];

export function buildMockFundamentals(): FundamentalData[] {
  return MOCK_STOCKS.map((s) => {
    const passesScreen =
      (s.pe == null || s.pe < 20) &&
      (s.pb == null || s.pb < 3) &&
      s.roe > 10 &&
      s.revenueGrowth > 5 &&
      s.fcf > 0 &&
      s.marketCap >= 1_000_000_000 &&
      s.avgVolume >= 500_000;

    const sectorPeMedian = getSectorPeMedian(s.sector);
    const peBelowSectorMedian = s.pe != null && s.pe < sectorPeMedian;

    return {
      ticker: s.ticker,
      companyName: s.companyName,
      sector: s.sector,
      marketCap: s.marketCap,
      pe: s.pe,
      pb: s.pb,
      roe: s.roe,
      revenueGrowth: s.revenueGrowth,
      revenueGrowthQoQ: null,
      netMargin: null,
      grossMargin: null,
      operatingMargin: null,
      debtToEquity: null,
      ps: null,
      epsGrowth3Y: null,
      epsGrowth5Y: null,
      revenueGrowth3Y: null,
      revenueGrowth5Y: null,
      beta: null,
      roa: null,
      cash: null,
      fcf: s.fcf,
      avgVolume: s.avgVolume,
      sectorPeMedian,
      peBelowSectorMedian,
      passesScreen,
      analystTargetMean: null,
      analystTargetHigh: null,
      analystTargetLow: null,
      analystBuy: 0,
      analystHold: 0,
      analystSell: 0,
    };
  });
}

export function buildMockPrices(): PriceData[] {
  return MOCK_STOCKS.map((s) => {
    const history = makePriceHistory(s.price, s.pattern);
    const closes = history.map((h) => h.close);
    const highs = history.map((h) => h.high);
    const lows = history.map((h) => h.low);
    const volumes = history.map((h) => h.volume);
    const price = closes[closes.length - 1];

    const sma = (arr: number[], n: number) => {
      const sl = arr.slice(-n);
      return sl.reduce((a, b) => a + b, 0) / sl.length;
    };

    const ma20 = sma(closes, 20);
    const ma50 = sma(closes, Math.min(50, closes.length));
    const ma200 = sma(closes, Math.min(200, closes.length));
    // Exclude today so breakout = close > previous session highs
    const high20d = Math.max(...highs.slice(-21, -1));
    const high50d = Math.max(...highs.slice(-51, -1));
    const high63d = Math.max(...highs.slice(-64, -1));
    const avgVolume20d = sma(volumes, 20);
    const currentVolume = volumes[volumes.length - 1];

    // RSI
    const period = 14;
    const rc = closes.slice(-period - 1);
    const gains: number[] = [];
    const losses: number[] = [];
    for (let i = 1; i < rc.length; i++) {
      const d = rc[i] - rc[i - 1];
      gains.push(d > 0 ? d : 0);
      losses.push(d < 0 ? Math.abs(d) : 0);
    }
    const avgGain = gains.reduce((a, b) => a + b, 0) / period;
    const avgLoss = losses.reduce((a, b) => a + b, 0) / period;
    const rsi = avgLoss === 0 ? 100 : parseFloat((100 - 100 / (1 + avgGain / avgLoss)).toFixed(1));

    // ATR
    let atrSum = 0;
    const atrPeriod = Math.min(14, history.length - 1);
    for (let i = history.length - atrPeriod; i < history.length; i++) {
      const tr = Math.max(
        highs[i] - lows[i],
        Math.abs(highs[i] - closes[i - 1]),
        Math.abs(lows[i] - closes[i - 1]),
      );
      atrSum += tr;
    }
    const atr = parseFloat((atrSum / atrPeriod).toFixed(2));

    // HH/HL uptrend detection (simplified for mock: pullback pattern = uptrend)
    const isUptrend = s.pattern === 'pullback'
      ? true
      : s.pattern === 'breakout'
      ? true
      : ma20 > ma50;

    const ma20_5ago = sma(closes.slice(0, -5), 20);
    const ma20Slope = ma20_5ago > 0 ? ((ma20 - ma20_5ago) / ma20_5ago) * 100 : 0;

    // Recent swing low (wing=3)
    let recentSwingLow = lows[lows.length - 1];
    const swingWing = 3;
    for (let i = lows.length - swingWing - 1; i >= swingWing; i--) {
      let isLow = true;
      for (let j = 1; j <= swingWing; j++) {
        if (lows[i] >= lows[i - j] || lows[i] >= lows[i + j]) { isLow = false; break; }
      }
      if (isLow) { recentSwingLow = lows[i]; break; }
    }

    const last2closes = closes.slice(-2);
    const breakoutConfirmed = last2closes.every((c) => c > high63d);

    return {
      ticker: s.ticker,
      price: parseFloat(price.toFixed(2)),
      high20d: parseFloat(high20d.toFixed(2)),
      high50d: parseFloat(high50d.toFixed(2)),
      high63d: parseFloat(high63d.toFixed(2)),
      ma20: parseFloat(ma20.toFixed(2)),
      ma50: parseFloat(ma50.toFixed(2)),
      ma200: parseFloat(ma200.toFixed(2)),
      rsi,
      atr,
      avgVolume20d,
      currentVolume,
      volumeRatio: parseFloat((currentVolume / avgVolume20d).toFixed(2)),
      isUptrend,
      ma20Slope: parseFloat(ma20Slope.toFixed(4)),
      recentSwingLow: parseFloat(recentSwingLow.toFixed(2)),
      rsVsSpx: 1.0,
      rsVsSpxSlope: 0.01,
      rsVsSector: 1.0,
      breakoutConfirmed,
      priceHistory: history.map((h) => ({ date: h.date, close: h.close, volume: h.volume })),
      updatedAt: new Date().toISOString(),
    };
  });
}
