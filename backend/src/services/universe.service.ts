import { Pool } from 'pg';
import { config } from '../config';

const useDb = !!process.env.DATABASE_URL;

// In-memory fallback for local dev
let localUniverse: string[] = [...config.universe];

const pool = useDb
  ? new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } })
  : null;

async function ensureTable() {
  if (!pool) return;
  await pool.query(`CREATE TABLE IF NOT EXISTS universe (ticker TEXT PRIMARY KEY)`);
  const { rows } = await pool.query('SELECT COUNT(*) FROM universe');
  if (parseInt(rows[0].count) === 0) {
    for (const ticker of config.universe) {
      await pool.query('INSERT INTO universe (ticker) VALUES ($1) ON CONFLICT DO NOTHING', [ticker]);
    }
    console.log(`[universe] Seeded ${config.universe.length} tickers from config`);
  }
}

const ready = useDb
  ? ensureTable().catch(err => console.error('[universe] Init failed:', err.message))
  : Promise.resolve();

export async function getUniverse(): Promise<string[]> {
  await ready;
  if (!pool) return localUniverse;
  const { rows } = await pool.query('SELECT ticker FROM universe ORDER BY ticker ASC');
  return rows.map(r => r.ticker as string);
}

export async function addTicker(ticker: string): Promise<void> {
  const t = ticker.toUpperCase().trim();
  await ready;
  if (!pool) {
    if (!localUniverse.includes(t)) localUniverse.push(t);
    return;
  }
  await pool.query('INSERT INTO universe (ticker) VALUES ($1) ON CONFLICT DO NOTHING', [t]);
}

export async function removeTicker(ticker: string): Promise<void> {
  const t = ticker.toUpperCase().trim();
  await ready;
  if (!pool) {
    localUniverse = localUniverse.filter(x => x !== t);
    return;
  }
  await pool.query('DELETE FROM universe WHERE ticker = $1', [t]);
}
