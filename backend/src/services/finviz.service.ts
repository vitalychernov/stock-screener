// Finviz closed free data access (export requires Elite subscription, SPA no longer has
// server-rendered ticker tables). Using the static S&P 500 list instead; the screener job
// narrows it down with a cheap price-only prefilter before running the full pipeline.
import { SP500 } from '../data/sp500';

export interface FinvizScreenerResult {
  tickers: string[];
  fetchedAt: string;
  totalFound: number;
  totalAvailable: number | null;
  pages: number;
}

export async function runFinvizScreener(): Promise<FinvizScreenerResult> {
  console.log(`[screener] Using static universe of ${SP500.length} candidates`);
  return {
    tickers: [...SP500],
    fetchedAt: new Date().toISOString(),
    totalFound: SP500.length,
    totalAvailable: SP500.length,
    pages: 1,
  };
}
