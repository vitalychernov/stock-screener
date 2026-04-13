import cron from 'node-cron';
import { config } from '../config';
import { cache } from '../cache/store';
import type { Signal } from '../types';
import { fetchMacroState } from '../services/macro.service';
import { fetchFundamentals } from '../services/fundamentals.service';
import { fetchPriceData } from '../services/price.service';
import { generateSignal } from '../services/signal.service';
import { mockMacro, buildMockFundamentals, buildMockPrices } from '../mock/data';
import { runScreenerPipeline } from './screener.job';
import { notifyBuySignals } from '../services/telegram.service';

const MOCK = process.env.MOCK_DATA === 'true';

// Finnhub free tier: 60 req/min
// 2 calls per ticker (profile + metrics) → max 30 tickers/min
// 2500ms delay between tickers = 24 tickers/min → safe buffer
const BATCH_SIZE = 1;
const BATCH_DELAY_MS = 2500;

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function runMockRefresh(): Promise<void> {
  console.log('[refresh] MOCK MODE — loading mock data...');

  cache.macro = { ...mockMacro, updatedAt: new Date().toISOString() };

  const funds = buildMockFundamentals();
  const prices = buildMockPrices();

  cache.refreshTotal = funds.length;
  cache.refreshProcessed = 0;

  const signals: Signal[] = [];

  for (let i = 0; i < funds.length; i++) {
    const fund = funds[i];
    const price = prices[i];
    cache.fundamentals.set(fund.ticker, fund);
    cache.prices.set(price.ticker, price);

    const signal = await generateSignal(fund, price, cache.macro);
    signals.push(signal);
    cache.refreshProcessed = i + 1;
    cache.signals = [...signals].sort((a, b) => b.score.total - a.score.total);
  }

  cache.lastRefresh = new Date().toISOString();
  console.log(`[refresh] Mock done. ${signals.length} signals generated.`);
}

async function runRealRefresh(): Promise<void> {
  console.log('[refresh] Starting data refresh...');

  try {
    cache.macro = await fetchMacroState();
    console.log(`[refresh] Macro: riskOn=${cache.macro.riskOn}, VIX=${cache.macro.vix.toFixed(1)}`);
  } catch (err: any) {
    console.error('[refresh] Macro fetch failed:', err.message);
    if (!cache.macro) {
      cache.macro = {
        vix: 25,
        fedRate: 5.33,
        fedRateChange: 0,
        treasury10y: 4.5,
        treasury10yChange: 0,
        cpi: 310,
        spxPrice: 0,
        spxMa200: 0,
        spxAboveMa200: true,
        riskOn: false,
        updatedAt: new Date().toISOString(),
      };
    }
  }

  const macro = cache.macro!;
  const tickers = config.universe;
  const signals: Signal[] = [];

  cache.refreshTotal = tickers.length;
  cache.refreshProcessed = 0;

  for (let i = 0; i < tickers.length; i += BATCH_SIZE) {
    const batch = tickers.slice(i, i + BATCH_SIZE);

    await Promise.allSettled(
      batch.map(async (ticker) => {
        try {
          const fund = await fetchFundamentals(ticker);
          const price = await fetchPriceData(ticker, true, fund.sector);

          cache.fundamentals.set(ticker, fund);
          cache.prices.set(ticker, price);

          const signal = await generateSignal(fund, price, macro);
          signals.push(signal);
          cache.refreshProcessed += 1;
          // Update cache progressively so frontend can poll partial results
          cache.signals = [...signals].sort((a, b) => b.score.total - a.score.total);
        } catch (err: any) {
          cache.refreshProcessed += 1;
          console.warn(`[refresh] ${ticker} failed: ${err.message}`);
        }
      }),
    );

    if (i + BATCH_SIZE < tickers.length) {
      await delay(BATCH_DELAY_MS);
    }
  }

  cache.lastRefresh = new Date().toISOString();
  console.log(`[refresh] Done. ${signals.length} signals generated.`);

  // Notify BUY signals via Telegram (no-op if not configured)
  notifyBuySignals(signals).catch((err) => console.warn('[telegram] Notify error:', err.message));
}

export async function runRefresh(): Promise<void> {
  cache.refreshing = true;
  try {
    if (MOCK) {
      await runMockRefresh();
    } else {
      await runRealRefresh();
    }
  } finally {
    cache.refreshing = false;
  }
}

function runRefreshThenScreener(): void {
  runRefresh()
    .then(() => {
      if (!MOCK) {
        console.log('[refresh] Watchlist done — starting market screener automatically');
        runScreenerPipeline().catch((err) => console.error('[screener] Auto-run error:', err));
      }
    })
    .catch((err) => console.error('[refresh] Run error:', err));
}

export function startRefreshJob(): void {
  if (MOCK) {
    console.log('[refresh] MOCK_DATA=true — cron disabled, running mock once');
    runRefresh().catch((err) => console.error('[refresh] Mock error:', err));
    return;
  }

  console.log(`[refresh] Cron scheduled: ${config.refreshCron}`);
  cron.schedule(config.refreshCron, runRefreshThenScreener);
  runRefreshThenScreener();
}
