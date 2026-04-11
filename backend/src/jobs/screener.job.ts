import { cache } from '../cache/store';
import { config } from '../config';
import { runFinvizScreener } from '../services/finviz.service';
import { fetchFundamentals } from '../services/fundamentals.service';
import { fetchPriceData } from '../services/price.service';
import { generateSignal } from '../services/signal.service';
import { Signal } from '../types';

// Finnhub: 60 req/min, 2 calls/ticker → 2500ms delay = ~24 tickers/min (safe)
const TICKER_DELAY_MS = 2500;

function delay(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

export async function runScreenerPipeline(): Promise<void> {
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

  // 1. Fetch candidate tickers from Finviz
  console.log('[screener] Fetching candidates from Finviz...');
  let tickers: string[] = [];
  try {
    const result = await runFinvizScreener(60);
    tickers = result.tickers;
    cache.screener.tickers = tickers;
    cache.screener.totalAvailable = result.totalAvailable;
    console.log(`[screener] Finviz returned ${tickers.length} candidates (${result.totalAvailable ?? '?'} total available)`);
  } catch (err: any) {
    cache.screener.status = 'error';
    cache.screener.error = `Finviz fetch failed: ${err.message}`;
    return;
  }

  if (tickers.length === 0) {
    cache.screener.status = 'error';
    cache.screener.error = 'Finviz returned 0 tickers. Filters may be too strict or Finviz is unreachable.';
    return;
  }

  // 2. Run pipeline on each ticker
  const signals: Signal[] = [];

  for (const ticker of tickers) {
    try {
      const [fund, price] = await Promise.all([
        fetchFundamentals(ticker, config.fmpApiKey2),
        fetchPriceData(ticker),
      ]);

      // Update shared caches so /stock/:ticker works for screener results too
      cache.fundamentals.set(ticker, fund);
      cache.prices.set(ticker, price);

      const signal = generateSignal(fund, price, macro);
      signals.push(signal);

      // Update screener signals in real time so UI can show progress
      cache.screener.signals = [...signals].sort((a, b) => b.score.total - a.score.total);

      console.log(`[screener] ${ticker}: ${signal.signal} (score=${signal.score.total})`);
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
