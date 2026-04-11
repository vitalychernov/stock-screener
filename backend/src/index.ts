import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { signalsRouter } from './routes/signals.route';
import { stockRouter } from './routes/stock.route';
import { macroRouter } from './routes/macro.route';
import { screenerRouter } from './routes/screener.route';
import { positionsRouter } from './routes/positions.route';
import { backtestRouter } from './routes/backtest.route';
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
app.use('/backtest', backtestRouter);

app.post('/refresh-data', async (_req, res) => {
  const { runRefresh } = await import('./jobs/refresh.job');
  try {
    await runRefresh();
    res.json({ ok: true, message: 'Refresh completed' });
  } catch (err: any) {
    res.status(500).json({ ok: false, message: err.message });
  }
});

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.listen(PORT, () => {
  console.log(`[server] running on port ${PORT}`);
  startRefreshJob();
});
