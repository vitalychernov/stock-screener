import axios from 'axios';
import { config } from '../config';
import { MacroState } from '../types';

const FRED_BASE = 'https://api.stlouisfed.org/fred/series/observations';

interface FredObs {
  date: string;
  value: string;
}

// Fetch last N observations for a series, returns array sorted oldest→newest
async function fetchFredHistory(seriesId: string, limit = 6): Promise<FredObs[]> {
  const res = await axios.get(FRED_BASE, {
    params: {
      series_id: seriesId,
      api_key: config.fredApiKey,
      file_type: 'json',
      limit,
      sort_order: 'desc',
    },
  });
  const obs: FredObs[] = (res.data?.observations ?? [])
    .filter((o: FredObs) => !isNaN(parseFloat(o.value)));
  return obs.reverse(); // oldest first
}

function latestValue(obs: FredObs[]): number {
  return parseFloat(obs[obs.length - 1].value);
}

// Value ~3 months ago (quarterly frequency → index 0, monthly → index 2)
function valueQuarterAgo(obs: FredObs[]): number | null {
  if (obs.length < 2) return null;
  // Use oldest available if we don't have 3 months back
  return parseFloat(obs[0].value);
}

async function fetchYahooClose(symbol: string, range: string): Promise<number[]> {
  const encoded = encodeURIComponent(symbol);
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encoded}?interval=1d&range=${range}`;
  const res = await axios.get(url, {
    headers: { 'User-Agent': 'Mozilla/5.0' },
    timeout: 10_000,
  });
  const closes: (number | null)[] = res.data?.chart?.result?.[0]?.indicators?.quote?.[0]?.close ?? [];
  return closes.filter((v): v is number => v != null);
}

async function fetchVix(): Promise<number> {
  try {
    const closes = await fetchYahooClose('^VIX', '5d');
    const latest = closes.pop();
    if (latest == null) throw new Error('VIX data missing');
    return latest;
  } catch {
    console.warn('[macro] VIX fetch failed, using fallback 25');
    return 25;
  }
}

async function fetchSpx(): Promise<{ price: number; ma200: number }> {
  try {
    const closes = await fetchYahooClose('^GSPC', '1y');
    if (closes.length < 10) throw new Error('SPX data insufficient');
    const price = closes[closes.length - 1];
    const slice = closes.slice(-200);
    const ma200 = slice.reduce((a, b) => a + b, 0) / slice.length;
    return { price, ma200: parseFloat(ma200.toFixed(2)) };
  } catch {
    console.warn('[macro] SPX fetch failed, assuming above MA200');
    return { price: 0, ma200: 0 };
  }
}

// HYG (iShares iBoxx High Yield Corporate Bond ETF) — прокси кредитного рынка.
// HYG > MA50 = кредитный рынок спокоен, спреды не расширяются.
// HYG < MA50 = кредитный стресс, часто опережает VIX-сигнал на 1–2 недели.
async function fetchHyg(): Promise<{ price: number; ma50: number }> {
  try {
    const closes = await fetchYahooClose('HYG', '3mo');
    if (closes.length < 10) throw new Error('HYG data insufficient');
    const price = closes[closes.length - 1];
    const slice = closes.slice(-50);
    const ma50 = slice.reduce((a, b) => a + b, 0) / slice.length;
    return { price: parseFloat(price.toFixed(2)), ma50: parseFloat(ma50.toFixed(2)) };
  } catch {
    console.warn('[macro] HYG fetch failed, assuming credit OK');
    return { price: 0, ma50: 0 };
  }
}

export async function fetchMacroState(): Promise<MacroState> {
  const [vix, spx, hyg, fedHistory, t10yHistory, cpiHistory] = await Promise.all([
    fetchVix(),
    fetchSpx(),
    fetchHyg(),
    fetchFredHistory('FEDFUNDS', 6).catch(() => [] as FredObs[]),
    fetchFredHistory('GS10', 6).catch(() => [] as FredObs[]),
    fetchFredHistory('CPIAUCSL', 6).catch(() => [] as FredObs[]),
  ]);

  const fedRate     = fedHistory.length   ? latestValue(fedHistory)   : 5.33;
  const treasury10y = t10yHistory.length  ? latestValue(t10yHistory)  : 4.5;
  const cpi         = cpiHistory.length   ? latestValue(cpiHistory)   : 310;

  // Trend: change vs 3 months ago
  const fedRate3mAgo  = valueQuarterAgo(fedHistory);
  const treasury3mAgo = valueQuarterAgo(t10yHistory);

  const fedRateChange     = fedRate3mAgo  != null ? fedRate     - fedRate3mAgo  : 0;
  const treasury10yChange = treasury3mAgo != null ? treasury10y - treasury3mAgo : 0;

  // SPX vs MA200: fail-open (true) if data unavailable
  const spxAboveMa200 = spx.ma200 === 0 ? true : spx.price >= spx.ma200;

  // HYG vs MA50: fail-open (true) if data unavailable — не блокируем из-за сбоя данных
  const hygAboveMa50 = hyg.ma50 === 0 ? true : hyg.price >= hyg.ma50;

  // Risk ON conditions:
  // 1. VIX < 20
  // 2. Fed rate not sharply rising (< +0.5% over 3 months)
  // 3. 10Y yield not sharply rising (< +0.5% over 3 months)
  // 4. SPX above 200-day MA (not in bear market)
  // 5. HYG above MA50 (credit markets not in stress — leads VIX by 1–2 weeks)
  const riskOn =
    vix < config.vixThreshold &&
    fedRateChange <= config.fedRateMaxChange &&
    treasury10yChange <= config.treasury10yMaxChange &&
    spxAboveMa200 &&
    hygAboveMa50;

  return {
    vix,
    fedRate,
    fedRateChange: parseFloat(fedRateChange.toFixed(2)),
    treasury10y,
    treasury10yChange: parseFloat(treasury10yChange.toFixed(2)),
    cpi,
    spxPrice:      parseFloat(spx.price.toFixed(2)),
    spxMa200:      spx.ma200,
    spxAboveMa200,
    hygPrice:      hyg.price,
    hygMa50:       hyg.ma50,
    hygAboveMa50,
    riskOn,
    updatedAt: new Date().toISOString(),
  };
}
