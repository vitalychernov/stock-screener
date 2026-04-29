import { Router, Request, Response } from 'express';
import { cache } from '../cache/store';
import { SignalType } from '../types';
import { fetchFundamentals } from '../services/fundamentals.service';
import { fetchPriceData } from '../services/price.service';
import { generateSignal } from '../services/signal.service';

export const signalsRouter = Router();

// GET /signals/export — full Grok-ready JSON: watchlist + screener signals with fundamentals
signalsRouter.get('/export', (_req: Request, res: Response) => {
  const allSignals = [
    ...cache.signals.map((s) => ({ ...s, _source: 'watchlist' })),
    ...cache.screener.signals.map((s) => ({ ...s, _source: 'screener' })),
  ];

  const enriched = allSignals.map((s) => {
    const fund = cache.fundamentals.get(s.ticker) ?? null;
    const price = cache.prices.get(s.ticker) ?? null;
    return {
      signal: s,
      fundamentals: fund
        ? {
            marketCap: fund.marketCap,
            pe: fund.pe,
            pb: fund.pb,
            ps: fund.ps,
            roe: fund.roe,
            revenueGrowth: fund.revenueGrowth,
            revenueGrowthQoQ: fund.revenueGrowthQoQ,
            fcf: fund.fcf,
            netMargin: fund.netMargin,
            grossMargin: fund.grossMargin,
            operatingMargin: fund.operatingMargin,
            debtToEquity: fund.debtToEquity,
            epsGrowth5Y: fund.epsGrowth5Y,
            revenueGrowth5Y: fund.revenueGrowth5Y,
            beta: fund.beta,
            analystTargetMean: fund.analystTargetMean,
            analystBuy: fund.analystBuy,
            analystHold: fund.analystHold,
            analystSell: fund.analystSell,
          }
        : null,
      price_technicals: price
        ? {
            ma20: price.ma20,
            ma50: price.ma50,
            ma200: price.ma200,
            rsi: price.rsi,
            volumeRatio: price.volumeRatio,
            rsVsSpx: price.rsVsSpx,
            rsVsSpxSlope: price.rsVsSpxSlope,
            rsVsSector: price.rsVsSector,
            high63d: price.high63d,
            breakoutConfirmed: price.breakoutConfirmed,
            isUptrend: price.isUptrend,
            ma20Slope: price.ma20Slope,
            atr: price.atr,
          }
        : null,
    };
  });

  res.json({
    _meta: {
      exportedAt: new Date().toISOString(),
      lastRefresh: cache.lastRefresh,
      watchlistCount: cache.signals.length,
      screenerCount: cache.screener.signals.length,
      portfolioSize: 10000,
      riskPerTrade: '1%',
    },
    macro: cache.macro,
    signals: enriched,
    summary: {
      total: allSignals.length,
      buy: allSignals.filter((s) => s.signal === 'BUY').length,
      hold: allSignals.filter((s) => s.signal === 'HOLD').length,
      skip: allSignals.filter((s) => s.signal === 'SKIP').length,
      buyTickers: allSignals.filter((s) => s.signal === 'BUY').map((s) => s.ticker),
    },
  });
});

signalsRouter.post('/ticker/:ticker', async (req: Request, res: Response) => {
  const ticker = req.params.ticker.toUpperCase();
  const macro = cache.macro;
  if (!macro) return res.status(503).json({ error: 'Macro not loaded yet' });
  try {
    const fund = await fetchFundamentals(ticker);
    const price = await fetchPriceData(ticker, true, fund.sector);
    cache.fundamentals.set(ticker, fund);
    cache.prices.set(ticker, price);
    const signal = await generateSignal(fund, price, macro);
    const idx = cache.signals.findIndex(s => s.ticker === ticker);
    if (idx >= 0) cache.signals[idx] = signal;
    else cache.signals.push(signal);
    cache.signals.sort((a, b) => b.score.total - a.score.total);
    res.json({ signal });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

signalsRouter.get('/', (req: Request, res: Response) => {
  const { signal, sector, minScore, maxScore } = req.query;

  let results = [...cache.signals];

  if (signal) {
    const filter = (signal as string).toUpperCase() as SignalType;
    results = results.filter((s) => s.signal === filter);
  }

  if (sector) {
    const sectorFilter = (sector as string).toLowerCase();
    results = results.filter((s) => s.sector.toLowerCase().includes(sectorFilter));
  }

  if (minScore) {
    results = results.filter((s) => s.score.total >= Number(minScore));
  }

  if (maxScore) {
    results = results.filter((s) => s.score.total <= Number(maxScore));
  }

  res.json({
    count: results.length,
    lastRefresh: cache.lastRefresh,
    refreshing: cache.refreshing,
    refreshTotal: cache.refreshTotal,
    refreshProcessed: cache.refreshProcessed,
    signals: results,
  });
});
