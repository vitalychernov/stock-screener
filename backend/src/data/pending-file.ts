import fs from 'fs';
import path from 'path';
import { Signal } from '../types';

const FILE_PATH = path.join(process.cwd(), 'data', 'pending.json');

function ensureDir() {
  const dir = path.dirname(FILE_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

export function loadPendingFromFile(): Signal[] {
  try {
    if (!fs.existsSync(FILE_PATH)) return [];
    return JSON.parse(fs.readFileSync(FILE_PATH, 'utf-8')) as Signal[];
  } catch {
    return [];
  }
}

export function savePendingToFile(signals: Signal[]): void {
  try {
    ensureDir();
    fs.writeFileSync(FILE_PATH, JSON.stringify(signals, null, 2), 'utf-8');
  } catch (err: any) {
    console.error('[pending] Failed to save pending.json:', err.message);
  }
}
