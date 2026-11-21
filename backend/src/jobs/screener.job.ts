import { cache } from '../cache/store';
import { config } from '../config';
import { runFinvizScreener } from '../services/finviz.service';
import { fetchFundamentals } from '../services/fundamentals.service';
import { fetchPriceData } from '../services/price.service';
import { generateSignal } from '../services/signal.service';
import { Signal, PriceData } from '../types';

// Finnhub: 60 req/min, 5 calls/ticker → 5000ms delay = ~12 tickers/min (safe)
const TICKER_DELAY_MS = 5000;

// Price-only prefilter: 1 Yahoo request per ticker, no Finnhub quota used
const PREFILTER_CONCURRENCY = 10;
const PREFILTER_DELAY_MS = 300;

function delay(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

// Deliberately looser than the signal rules: keeps anything that could turn into a pullback / breakout / recovery
export function passesPrefilter(p: PriceData): boolean {
  if (p.price <= p.ma200 || p.ma50 <= p.ma200) return false;
  if (p.rsi < 35 || p.rsi > 75) return false;
  const near = (level: number) => Math.abs(p.price - level) / level < 0.05;
  return near(p.ma20) || near(p.ma50) || p.price >= p.high63d * 0.95;
}

export async function runScreenerPipeline(): Promise<void> {
  if (cache.screener.status === 'running') {
    console.warn('[screener] Already running, skipping duplicate call');
    return;
  }
  cache.screener.status = 'running';
  cache.screener.startedAt = new Date().toISOString();
  cache.screener.finishedAt = null;
  cache.screener.error = null;
  cache.screener.tickers = [];
  cache.screener.totalAvailable = null;
  cache.screener.signals = [];
  cache.screener.source = 'finviz';

  const macro = cache.macro;
  if (!macro) {
    cache.screener.status = 'error';
    cache.screener.error = 'Macro data not loaded yet. Try again in a moment.';
    return;
  }

  // 1. Load universe and narrow it down with the cheap price-only prefilter
  const result = await runFinvizScreener();
  const universe = result.tickers;
  cache.screener.totalAvailable = result.totalAvailable;
  console.log(`[screener] Universe: ${universe.length} tickers, running prefilter`);

  const tickers: string[] = [];
  let failed = 0;
  for (let i = 0; i < universe.length; i += PREFILTER_CONCURRENCY) {
    await Promise.all(
      universe.slice(i, i + PREFILTER_CONCURRENCY).map(async (ticker) => {
        try {
          if (passesPrefilter(await fetchPriceData(ticker, false))) tickers.push(ticker);
        } catch {
          failed += 1;
        }
      }),
    );
    await delay(PREFILTER_DELAY_MS);
  }
  cache.screener.tickers = tickers;
  console.log(`[screener] Prefilter: ${tickers.length} candidates from ${universe.length} (${failed} failed)`);

  // 2. Run pipeline on each ticker
  const signals: Signal[] = [];

  for (const ticker of tickers) {
    try {
      const fund = await fetchFundamentals(ticker, config.fmpApiKey2);
      const price = await fetchPriceData(ticker, true, fund.sector);

      // Update shared caches so /stock/:ticker works for screener results too
      cache.fundamentals.set(ticker, fund);
      cache.prices.set(ticker, price);

      const signal = await generateSignal(fund, price, macro);
      signals.push(signal);

      // Update screener signals in real time so UI can show progress
      cache.screener.signals = [...signals].sort((a, b) => b.score.total - a.score.total);
    } catch (err: any) {
      console.warn(`[screener] ${ticker} failed: ${err.message}`);
    }

    await delay(TICKER_DELAY_MS);
  }

  cache.screener.signals = signals.sort((a, b) => b.score.total - a.score.total);
  cache.screener.status = 'done';
  cache.screener.finishedAt = new Date().toISOString();

  console.log(`[screener] Done. ${signals.length} signals from ${tickers.length} candidates.`);
}
