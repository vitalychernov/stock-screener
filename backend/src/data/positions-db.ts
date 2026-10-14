import { Pool } from 'pg';
import { OpenPosition } from '../types/positions';

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

async function ensureTable() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS positions (
      ticker TEXT PRIMARY KEY,
      data JSONB NOT NULL
    )
  `);
}

const ready = ensureTable().catch(err =>
  console.error('[positions-db] Failed to create table:', err.message)
);

export async function loadPositionsFromDb(): Promise<OpenPosition[]> {
  await ready;
  const res = await pool.query('SELECT data FROM positions ORDER BY (data->>\'entryDate\') ASC');
  return res.rows.map(r => r.data as OpenPosition);
}

export async function savePositionsToDb(positions: OpenPosition[]): Promise<void> {
  await ready;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('DELETE FROM positions WHERE ticker <> ALL($1::text[])', [positions.map(p => p.ticker)]);
    for (const pos of positions) {
      await client.query(
        'INSERT INTO positions (ticker, data) VALUES ($1, $2) ON CONFLICT (ticker) DO UPDATE SET data = EXCLUDED.data',
        [pos.ticker, JSON.stringify(pos)]
      );
    }
    await client.query('COMMIT');
  } catch (err: any) {
    await client.query('ROLLBACK');
    console.error('[positions-db] Save failed:', err.message);
    throw err;
  } finally {
    client.release();
  }
}
