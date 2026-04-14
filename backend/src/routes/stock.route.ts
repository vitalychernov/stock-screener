import { Router, Request, Response } from 'express';
import { cache } from '../cache/store';
import { getAiAnalysis, getDataBlockForTicker, getSystemPromptTemplate } from '../services/ai.service';

export const stockRouter = Router();

// GET /stock/ai-system-prompt — returns the static system prompt template (copy once into Grok)
// Must be before /:ticker to avoid being swallowed by the wildcard
stockRouter.get('/ai-system-prompt', (_req: Request, res: Response) => {
  res.json({ prompt: getSystemPromptTemplate() });
});

stockRouter.get('/:ticker', (req: Request, res: Response) => {
  const ticker = req.params.ticker.toUpperCase();

  const fundamental = cache.fundamentals.get(ticker);
  const price = cache.prices.get(ticker);
  const signal =
    cache.signals.find((s) => s.ticker === ticker) ??
    cache.screener.signals.find((s) => s.ticker === ticker);

  if (!fundamental && !price) {
    res.status(404).json({ error: `No data for ticker: ${ticker}` });
    return;
  }

  res.json({ fundamental, price, signal });
});

// GET /stock/:ticker/ai-prompt — returns the data block for manual use in AI chat
stockRouter.get('/:ticker/ai-prompt', (req: Request, res: Response) => {
  const ticker = req.params.ticker.toUpperCase();

  const fund   = cache.fundamentals.get(ticker);
  const price  = cache.prices.get(ticker);
  const signal =
    cache.signals.find((s) => s.ticker === ticker) ??
    cache.screener.signals.find((s) => s.ticker === ticker);

  if (!fund || !price || !signal) {
    res.status(404).json({ error: `No cached data for ${ticker}` });
    return;
  }

  if (!cache.macro) {
    res.status(503).json({ error: 'Macro data not loaded yet' });
    return;
  }

  res.json({ prompt: getDataBlockForTicker(fund, price, signal, cache.macro) });
});

// POST /stock/:ticker/ai-analysis — on-demand AI analysis
// Only runs when user explicitly requests it; result cached 30 min per ticker
stockRouter.post('/:ticker/ai-analysis', async (req: Request, res: Response) => {
  const ticker = req.params.ticker.toUpperCase();

  const fund   = cache.fundamentals.get(ticker);
  const price  = cache.prices.get(ticker);
  const signal =
    cache.signals.find((s) => s.ticker === ticker) ??
    cache.screener.signals.find((s) => s.ticker === ticker);

  if (!fund || !price || !signal) {
    res.status(404).json({ error: `No cached data for ${ticker} — run a refresh first` });
    return;
  }

  if (!cache.macro) {
    res.status(503).json({ error: 'Macro data not loaded yet' });
    return;
  }

  try {
    const result = await getAiAnalysis(fund, price, signal, cache.macro);
    res.json(result);
  } catch (err: any) {
    console.error(`[ai] ${ticker} analysis failed:`, err.message);
    res.status(500).json({ error: err.message });
  }
});
