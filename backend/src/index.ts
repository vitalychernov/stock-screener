import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { signalsRouter } from './routes/signals.route';
import { stockRouter } from './routes/stock.route';
import { macroRouter } from './routes/macro.route';
import { screenerRouter } from './routes/screener.route';
import { positionsRouter } from './routes/positions.route';
import { universeRouter } from './routes/universe.route';
import { funnelRouter } from './routes/funnel.route';
import { startRefreshJob } from './jobs/refresh.job';
import { authMiddleware } from './middleware/auth';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json());

// Public: health + uptime ping
app.get('/health', (_req, res) => res.json({ status: 'ok' }));
app.get('/ping', (_req, res) => res.json({ ok: true }));

// Public: login endpoint
app.post('/auth/login', (req, res) => {
  const password = process.env.APP_PASSWORD || '';
  if (!password) return res.json({ token: '' }); // auth disabled
  const { password: input } = req.body;
  if (input === password) {
    res.json({ token: password });
  } else {
    res.status(401).json({ error: 'Invalid password' });
  }
});

// All routes below require auth
app.use(authMiddleware);

app.use('/signals', signalsRouter);
app.use('/stock', stockRouter);
app.use('/macro', macroRouter);
app.use('/screener', screenerRouter);
app.use('/positions', positionsRouter);
app.use('/universe', universeRouter);
app.use('/funnel', funnelRouter);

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


app.listen(PORT, () => {
  console.log(`[server] running on port ${PORT}`);
  startRefreshJob();
});
