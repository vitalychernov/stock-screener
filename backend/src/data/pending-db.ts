import { Pool } from 'pg';
import { Signal } from '../types';

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

async function ensureTable() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS pending_buys (
      id TEXT PRIMARY KEY,
      data JSONB NOT NULL
    )
  `);
}

const ready = ensureTable().catch(err =>
  console.error('[pending-db] Failed to create table:', err.message)
);

export async function loadPendingFromDb(): Promise<Signal[]> {
  await ready;
  const res = await pool.query("SELECT data FROM pending_buys WHERE id = 'queue'");
  return res.rows.length > 0 ? (res.rows[0].data as Signal[]) : [];
}

export async function savePendingToDb(signals: Signal[]): Promise<void> {
  await ready;
  await pool.query(
    "INSERT INTO pending_buys (id, data) VALUES ('queue', $1) ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data",
    [JSON.stringify(signals)]
  );
}
