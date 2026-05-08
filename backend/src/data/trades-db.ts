import { Pool } from 'pg';
import { ClosedTrade } from '../types/positions';

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

async function ensureTable() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS trades (
      id TEXT PRIMARY KEY,
      data JSONB NOT NULL
    )
  `);
}

const ready = ensureTable().catch(err =>
  console.error('[trades-db] Failed to create table:', err.message)
);

export async function loadTradesFromDb(): Promise<ClosedTrade[]> {
  await ready;
  const res = await pool.query("SELECT data FROM trades ORDER BY (data->>'exitDate') DESC");
  return res.rows.map(r => r.data as ClosedTrade);
}

export async function saveTradesToDb(trades: ClosedTrade[]): Promise<void> {
  await ready;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('DELETE FROM trades');
    for (const trade of trades) {
      await client.query(
        'INSERT INTO trades (id, data) VALUES ($1, $2)',
        [trade.id, JSON.stringify(trade)]
      );
    }
    await client.query('COMMIT');
  } catch (err: any) {
    await client.query('ROLLBACK');
    console.error('[trades-db] Save failed:', err.message);
    throw err;
  } finally {
    client.release();
  }
}
