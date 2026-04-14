import axios from 'axios';
import { config } from '../config';
import { FundamentalData } from '../types';
import { getSectorPeMedian } from '../data/sector-pe-medians';

const FINNHUB_BASE = 'https://finnhub.io/api/v1';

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
  marketCapitalization: number; // millions USD
  shareOutstanding: number;     // millions
}

interface FinnhubMetric {
  metric: Record<string, number | null>;
}

interface FinnhubPriceTarget {
  targetHigh: number | null;
  targetLow: number | null;
  targetMean: number | null;
  targetMedian: number | null;
}

interface FinnhubRecommendation {
  buy: number;
  hold: number;
  sell: number;
  strongBuy: number;
  strongSell: number;
  period: string;
}

interface FinnhubEarnings {
  actual: number | null;
  estimate: number | null;
  period: string;      // "2024-12-31"
  surprisePercent: number | null;
}

export async function fetchFundamentals(ticker: string, apiKey = config.fmpApiKey): Promise<FundamentalData> {
  const cached = fundamentalCache.get(ticker);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.data;
  }

  let profile: FinnhubProfile = {} as FinnhubProfile;
  let metrics: FinnhubMetric = { metric: {} };
  let priceTarget: FinnhubPriceTarget = { targetHigh: null, targetLow: null, targetMean: null, targetMedian: null };
  let recommendations: FinnhubRecommendation[] = [];
  let earningsHistory: FinnhubEarnings[] = [];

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

  // Fetch analyst data + earnings surprises — fail-open (not critical)
  try {
    [priceTarget, recommendations, earningsHistory] = await Promise.all([
      finnhubGet<FinnhubPriceTarget>('/stock/price-target', apiKey, { symbol: ticker }),
      finnhubGet<FinnhubRecommendation[]>('/stock/recommendation', apiKey, { symbol: ticker }),
      finnhubGet<FinnhubEarnings[]>('/stock/earnings', apiKey, { symbol: ticker, limit: '4' }),
    ]);
  } catch {
    // analyst/earnings data unavailable — leave defaults
  }

  const m = metrics.metric ?? {};
  const marketCap = (profile.marketCapitalization ?? 0) * 1_000_000;
  const shares    = profile.shareOutstanding ?? 0;

  const pe               = (m['peBasicExclExtraTTM']          ?? null) as number | null;
  const pb               = (m['pb']                           ?? null) as number | null; // current P/B
  const roe              = (m['roeTTM']                       ?? null) as number | null;
  const roa              = (m['roaTTM']                       ?? null) as number | null;
  const revenueGrowth    = (m['revenueGrowthTTMYoy']          ?? null) as number | null;
  const revenueGrowthQoQ = (m['revenueGrowthQuarterlyYoy']    ?? null) as number | null;
  const revenueGrowth3Y  = (m['revenueGrowth3Y']              ?? null) as number | null;
  const revenueGrowth5Y  = (m['revenueGrowth5Y']              ?? null) as number | null;
  const netMargin        = (m['netProfitMarginTTM']            ?? null) as number | null;
  const grossMargin      = (m['grossMarginTTM']                ?? null) as number | null;
  const operatingMargin  = (m['operatingMarginTTM']            ?? null) as number | null;
  const debtToEquity     = (m['totalDebt/totalEquityAnnual']   ?? null) as number | null;
  const ps               = (m['psTTM']                         ?? null) as number | null;
  const epsGrowth3Y      = (m['epsGrowth3Y']                   ?? null) as number | null;
  const epsGrowth5Y      = (m['epsGrowth5Y']                   ?? null) as number | null;
  const beta             = (m['beta']                          ?? null) as number | null;

  // Cash — cashPerSharePerShareAnnual × shares
  const cashPerShare = (m['cashPerSharePerShareAnnual'] ?? null) as number | null;
  const cash = cashPerShare != null && shares > 0
    ? cashPerShare * shares * 1_000_000
    : null;

  // FCF — derived from EV/FCF ratio (more accurate than cashFlowPerShareTTM which is operating CF)
  // EV = marketCap + totalDebt − cash; totalDebt ≈ D/E × bookEquity; bookEquity ≈ marketCap / P/B
  const evFcfRatio = (m['currentEv/freeCashFlowTTM'] ?? null) as number | null;
  let fcfRaw: number | null = null;
  if (evFcfRatio != null && evFcfRatio > 0 && pb != null && pb > 0 && marketCap > 0) {
    const bookEquity = marketCap / pb;
    const totalDebt  = debtToEquity != null ? debtToEquity * bookEquity : 0;
    const cashAmt    = cash ?? 0;
    const ev         = marketCap + totalDebt - cashAmt;
    fcfRaw = ev / evFcfRatio;
  }

  const avgVolume = m['10DayAverageTradingVolume'] != null
    ? (m['10DayAverageTradingVolume'] as number) * 1_000_000
    : 0;

  // Earnings surprise — последний отчётный квартал с известным estimate
  // Берём первый квартал где оба значения доступны (actual + estimate)
  const latestEarnings = Array.isArray(earningsHistory)
    ? earningsHistory.find((e) => e.actual != null && e.estimate != null && e.estimate !== 0)
    : null;
  const earningsSurprise = latestEarnings?.surprisePercent ?? null;
  const earningsSurpriseQuarter = latestEarnings?.period ?? null;

  // Analyst data — most recent recommendation period
  const latestRec = Array.isArray(recommendations) && recommendations.length > 0
    ? recommendations[0]
    : null;
  const analystBuy  = latestRec ? (latestRec.strongBuy + latestRec.buy)         : 0;
  const analystHold = latestRec ? latestRec.hold                                 : 0;
  const analystSell = latestRec ? (latestRec.sell + latestRec.strongSell)        : 0;

  const sector = profile.finnhubIndustry ?? 'Unknown';
  const sectorPeMedian = getSectorPeMedian(sector);
  const peBelowSectorMedian = pe != null && pe < sectorPeMedian;

  const passesScreen =
    (roe === null || roe > config.roeMin) &&
    (fcfRaw === null || fcfRaw > 0) &&
    marketCap >= config.marketCapMin &&
    avgVolume >= config.avgVolumeMin;

  const data: FundamentalData = {
    ticker,
    companyName:       profile.name ?? ticker,
    sector,
    marketCap,
    pe,
    pb,
    roe,
    revenueGrowth,
    revenueGrowthQoQ,
    fcf:               fcfRaw,
    avgVolume,
    sectorPeMedian,
    peBelowSectorMedian,
    passesScreen,
    netMargin,
    grossMargin,
    operatingMargin,
    debtToEquity,
    ps,
    epsGrowth3Y,
    epsGrowth5Y,
    revenueGrowth3Y,
    revenueGrowth5Y,
    beta,
    roa,
    cash,
    analystTargetMean: priceTarget.targetMean   ?? null,
    analystTargetHigh: priceTarget.targetHigh   ?? null,
    analystTargetLow:  priceTarget.targetLow    ?? null,
    analystBuy,
    analystHold,
    analystSell,
    earningsSurprise,
    earningsSurpriseQuarter,
  };

  fundamentalCache.set(ticker, { data, expiresAt: Date.now() + CACHE_TTL_MS });
  return data;
}
