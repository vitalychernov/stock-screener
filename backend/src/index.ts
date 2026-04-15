import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { signalsRouter } from './routes/signals.route';
import { stockRouter } from './routes/stock.route';
import { macroRouter } from './routes/macro.route';
import { screenerRouter } from './routes/screener.route';
import { positionsRouter } from './routes/positions.route';
import { startRefreshJob } from './jobs/refresh.job';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json());

app.use('/signals', signalsRouter);
app.use('/stock', stockRouter);
app.use('/macro', macroRouter);
app.use('/screener', screenerRouter);
app.use('/positions', positionsRouter);

app.post('/refresh-data', async (_req, res) => {
  const { cache } = await import('./cache/store');
  if (cache.refreshing) {
    return res.json({ ok: false, message: 'Refresh already in progress' });
  }
  // Reset both lists immediately so UI shows empty state
  cache.signals = [];
  cache.screener.signals = [];
  cache.screener.status = 'idle';
  const { runRefreshThenScreenerManual } = await import('./jobs/refresh.job');
  runRefreshThenScreenerManual().catch((err: any) => console.error('[refresh] Manual run error:', err));
  res.json({ ok: true, message: 'Refresh started' });
});

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.listen(PORT, () => {
  console.log(`[server] running on port ${PORT}`);
  startRefreshJob();
});
