import axios from 'axios';
import { config } from '../config';
import { MacroState } from '../types';

const FRED_BASE = 'https://api.stlouisfed.org/fred/series/observations';

async function fetchFredSeries(seriesId: string): Promise<number> {
  const params = {
    series_id: seriesId,
    api_key: config.fredApiKey,
    file_type: 'json',
    limit: 5,
    sort_order: 'desc',
  };

  const res = await axios.get(FRED_BASE, { params });
  const observations = res.data?.observations ?? [];

  for (const obs of observations) {
    const val = parseFloat(obs.value);
    if (!isNaN(val)) return val;
  }

  throw new Error(`No valid data for FRED series: ${seriesId}`);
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
  const [vix, fedRate, treasury10y, cpi] = await Promise.all([
    fetchVix(),
    fetchFredSeries('FEDFUNDS').catch(() => 5.33),
    fetchFredSeries('GS10').catch(() => 4.5),
    fetchFredSeries('CPIAUCSL').catch(() => 310),
  ]);

  const riskOn =
    vix < config.vixThreshold &&
    fedRate <= 5.5 &&
    treasury10y <= 5.0;

  return {
    vix,
    fedRate,
    treasury10y,
    cpi,
    riskOn,
    updatedAt: new Date().toISOString(),
  };
}
