// Must be first: starts capturing console output for the /logs page
import './services/logs.service';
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
import { logsRouter } from './routes/logs.route';
import { startRefreshJob } from './jobs/refresh.job';
import { authMiddleware, authEnabled, checkPassword, issueToken, revokeToken, loginLockout, recordLogin } from './middleware/auth';
import { config } from './config';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3001;

// Behind the reverse proxy: take the client IP from X-Forwarded-For (used by the login attempt limit)
app.set('trust proxy', 1);
app.use(cors({ origin: config.corsOrigins }));
app.use(express.json());

// Public: health + uptime ping
app.get('/health', (_req, res) => res.json({ status: 'ok' }));
app.get('/ping', (_req, res) => res.json({ ok: true }));

// Public: login endpoint — issues a signed token valid for 7 days; 5 failed attempts lock the IP for 15 minutes
app.post('/auth/login', (req, res) => {
  if (!authEnabled) return res.json({ token: '' }); // auth disabled
  const ip = req.ip ?? 'unknown';
  const wait = loginLockout(ip);
  if (wait > 0) {
    res.set('Retry-After', String(wait));
    return res.status(429).json({ error: `Too many attempts, try again in ${Math.ceil(wait / 60)} min` });
  }
  const ok = checkPassword(String(req.body?.password ?? ''));
  recordLogin(ip, ok);
  if (ok) {
    res.json({ token: issueToken() });
  } else {
    res.status(401).json({ error: 'Invalid password' });
  }
});

// All routes below: GET is public, other methods require auth
app.use(authMiddleware);

app.post('/auth/logout', (_req, res) => {
  const session = res.locals.session as { jti: string; exp: number } | undefined;
  if (session) revokeToken(session.jti, session.exp);
  res.json({ ok: true });
});

app.use('/signals', signalsRouter);
app.use('/stock', stockRouter);
app.use('/macro', macroRouter);
app.use('/screener', screenerRouter);
app.use('/positions', positionsRouter);
app.use('/universe', universeRouter);
app.use('/funnel', funnelRouter);
app.use('/logs', logsRouter);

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
