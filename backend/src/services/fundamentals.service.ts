import axios from 'axios';
import { config } from '../config';
import { FundamentalData } from '../types';
import { getSectorPeMedian } from '../data/sector-pe-medians';

const FINNHUB_BASE = 'https://finnhub.io/api/v1';

// Cache fundamentals for 24h (data changes quarterly, not daily)
const fundamentalCache = new Map<string, { data: FundamentalData; expiresAt: number }>();
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

async function finnhubGet<T>(path: string, apiKey: string, params: Record<string, string> = {}): Promise<T> {
  const res = await axios.get(`${FINNHUB_BASE}${path}`, {
    params: { token: apiKey, ...params },
    timeout: 10_000,
  });
  return res.data as T;
}

interface FinnhubProfile {
  name: string;
  finnhubIndustry: string;
  marketCapitalization: number; // in millions USD
  shareOutstanding: number;     // in millions
}

interface FinnhubMetric {
  metric: {
    peBasicExclExtraTTM: number | null;
    pbAnnual: number | null;
    roeTTM: number | null;
    revenueGrowthTTMYoy: number | null;
    cashFlowPerShareTTM: number | null;
    '10DayAverageTradingVolume': number | null; // in millions shares
  };
}

export async function fetchFundamentals(ticker: string, apiKey = config.fmpApiKey): Promise<FundamentalData> {
  const cached = fundamentalCache.get(ticker);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.data;
  }

  let profile: FinnhubProfile = {} as FinnhubProfile;
  let metrics: FinnhubMetric = { metric: {} } as FinnhubMetric;

  try {
    [profile, metrics] = await Promise.all([
      finnhubGet<FinnhubProfile>('/stock/profile2', apiKey, { symbol: ticker }),
      finnhubGet<FinnhubMetric>('/stock/metric', apiKey, { symbol: ticker, metric: 'all' }),
    ]);
  } catch (err: any) {
    const stale = fundamentalCache.get(ticker);
    if (stale) {
      console.warn(`[fundamentals] ${ticker}: Finnhub error, using stale cache`);
      return stale.data;
    }
    throw err;
  }

  const m = metrics.metric ?? {};
  const marketCap = (profile.marketCapitalization ?? 0) * 1_000_000;
  const shares    = profile.shareOutstanding ?? 0;

  const pe  = m.peBasicExclExtraTTM  ?? null;
  const pb  = m.pbAnnual              ?? null;
  const roe = m.roeTTM                ?? null;
  const revenueGrowth = m.revenueGrowthTTMYoy ?? null;

  // FCF = cashFlowPerShare × sharesOutstanding (both in millions → result in millions)
  const fcfRaw = m.cashFlowPerShareTTM != null && shares > 0
    ? m.cashFlowPerShareTTM * shares * 1_000_000
    : null;

  // avgVolume: Finnhub gives millions of shares → convert to shares
  const avgVolume = m['10DayAverageTradingVolume'] != null
    ? m['10DayAverageTradingVolume'] * 1_000_000
    : 0;

  const sector = profile.finnhubIndustry ?? 'Unknown';
  const sectorPeMedian = getSectorPeMedian(sector);
  const peBelowSectorMedian = pe != null && pe < sectorPeMedian;

  // passesScreen — Finviz already handles valuation (Forward P/E < 30), growth (EPS/Sales 5Y > 10%),
  // quality (Net Margin > 20%), and debt (D/E < 1) as pre-filters.
  // Here we only validate what Finviz cannot: FCF, market cap, and volume from Finnhub data.
  // ROE check kept as lightweight quality gate (Finnhub TTM data, Finviz may use different period).
  const passesScreen =
    (roe === null || roe > config.roeMin) &&
    (fcfRaw === null || fcfRaw > 0) &&
    marketCap >= config.marketCapMin &&
    avgVolume >= config.avgVolumeMin;

  const data: FundamentalData = {
    ticker,
    companyName: profile.name ?? ticker,
    sector,
    marketCap,
    pe,
    pb,
    roe,
    revenueGrowth,
    fcf: fcfRaw,
    avgVolume,
    sectorPeMedian,
    peBelowSectorMedian,
    passesScreen,
  };

  fundamentalCache.set(ticker, { data, expiresAt: Date.now() + CACHE_TTL_MS });
  return data;
}
