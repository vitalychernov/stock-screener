import { Pool } from 'pg';
import { FunnelEntry } from '../types';

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

async function ensureTable() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS funnel_log (
      date TEXT PRIMARY KEY,
      data JSONB NOT NULL
    )
  `);
}

const ready = ensureTable().catch(err =>
  console.error('[funnel-db] Failed to create table:', err.message)
);

export async function loadFunnelFromDb(): Promise<FunnelEntry[]> {
  await ready;
  const res = await pool.query('SELECT data FROM funnel_log ORDER BY date ASC');
  return res.rows.map(r => r.data as FunnelEntry);
}

export async function saveFunnelEntryToDb(entry: FunnelEntry): Promise<void> {
  await ready;
  await pool.query(
    'INSERT INTO funnel_log (date, data) VALUES ($1, $2) ON CONFLICT (date) DO UPDATE SET data = EXCLUDED.data',
    [entry.date, JSON.stringify(entry)]
  );
}
