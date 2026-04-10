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

async function fetchVix(): Promise<number> {
  try {
    const url = 'https://query1.finance.yahoo.com/v8/finance/chart/%5EVIX?interval=1d&range=5d';
    const res = await axios.get(url, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
    });
    const closes = res.data?.chart?.result?.[0]?.indicators?.quote?.[0]?.close ?? [];
    const latest = closes.filter((v: number | null) => v != null).pop();
    if (latest == null) throw new Error('VIX data missing');
    return latest as number;
  } catch {
    console.warn('[macro] VIX fetch failed, using fallback 25');
    return 25;
  }
}

export async function fetchMacroState(): Promise<MacroState> {
  const [vix, fedHistory, t10yHistory, cpiHistory] = await Promise.all([
    fetchVix(),
    fetchFredHistory('FEDFUNDS', 6).catch(() => [] as FredObs[]),
    fetchFredHistory('GS10', 6).catch(() => [] as FredObs[]),
    fetchFredHistory('CPIAUCSL', 6).catch(() => [] as FredObs[]),
  ]);

  const fedRate    = fedHistory.length    ? latestValue(fedHistory)    : 5.33;
  const treasury10y = t10yHistory.length  ? latestValue(t10yHistory)   : 4.5;
  const cpi        = cpiHistory.length    ? latestValue(cpiHistory)    : 310;

  // Trend: change vs 3 months ago
  const fedRate3mAgo    = valueQuarterAgo(fedHistory);
  const treasury3mAgo   = valueQuarterAgo(t10yHistory);

  const fedRateChange    = fedRate3mAgo   != null ? fedRate    - fedRate3mAgo   : 0;
  const treasury10yChange = treasury3mAgo != null ? treasury10y - treasury3mAgo : 0;

  // Risk ON conditions:
  // 1. VIX < 20
  // 2. Fed rate not sharply rising (< +0.5% over 3 months)
  // 3. 10Y yield not sharply rising (< +0.5% over 3 months)
  const riskOn =
    vix < config.vixThreshold &&
    fedRateChange <= config.fedRateMaxChange &&
    treasury10yChange <= config.treasury10yMaxChange;

  return {
    vix,
    fedRate,
    fedRateChange: parseFloat(fedRateChange.toFixed(2)),
    treasury10y,
    treasury10yChange: parseFloat(treasury10yChange.toFixed(2)),
    cpi,
    riskOn,
    updatedAt: new Date().toISOString(),
  };
}
