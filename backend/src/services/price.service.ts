import axios from 'axios';
import { PriceData } from '../types';

const YAHOO_BASE = 'https://query1.finance.yahoo.com/v8/finance/chart';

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

export async function fetchPriceData(ticker: string): Promise<PriceData> {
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

  // Exclude today's candle so breakout = close > previous 20/50 session highs
  const high20d = Math.max(...highs.slice(-21, -1));
  const high50d = Math.max(...highs.slice(-51, -1));
  const ma20 = sma(closes, 20);
  const ma50 = sma(closes, 50);
  const ma200 = sma(closes, 200);
  const rsiValue = rsi(closes);
  const atrValue = atr(highs, lows, closes);
  const avgVolume20d = sma(volumes, 20);
  const volumeRatio = avgVolume20d > 0 ? currentVolume / avgVolume20d : 1;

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
    ma20,
    ma50,
    ma200,
    rsi: rsiValue,
    atr: atrValue,
    avgVolume20d,
    currentVolume,
    volumeRatio,
    priceHistory,
    updatedAt: new Date().toISOString(),
  };
}
