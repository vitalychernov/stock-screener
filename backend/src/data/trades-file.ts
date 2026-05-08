import fs from 'fs';
import path from 'path';
import { ClosedTrade } from '../types/positions';

const FILE_PATH = path.join(process.cwd(), 'data', 'trades.json');

function ensureDir() {
  const dir = path.dirname(FILE_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

export function loadTradesFromFile(): ClosedTrade[] {
  try {
    if (!fs.existsSync(FILE_PATH)) return [];
    return JSON.parse(fs.readFileSync(FILE_PATH, 'utf-8')) as ClosedTrade[];
  } catch {
    return [];
  }
}

export function saveTradesToFile(trades: ClosedTrade[]): void {
  try {
    ensureDir();
    fs.writeFileSync(FILE_PATH, JSON.stringify(trades, null, 2), 'utf-8');
  } catch (err: any) {
    console.error('[trades] Failed to save trades.json:', err.message);
  }
}
