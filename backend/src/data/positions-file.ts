import fs from 'fs';
import path from 'path';
import { OpenPosition } from '../types/positions';

const FILE_PATH = path.join(process.cwd(), 'data', 'positions.json');

function ensureDir() {
  const dir = path.dirname(FILE_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

export function loadPositionsFromFile(): OpenPosition[] {
  try {
    if (!fs.existsSync(FILE_PATH)) return [];
    const raw = fs.readFileSync(FILE_PATH, 'utf-8');
    return JSON.parse(raw) as OpenPosition[];
  } catch {
    return [];
  }
}

export function savePositionsToFile(positions: OpenPosition[]): void {
  try {
    ensureDir();
    fs.writeFileSync(FILE_PATH, JSON.stringify(positions, null, 2), 'utf-8');
  } catch (err: any) {
    console.error('[positions] Failed to save positions.json:', err.message);
  }
}
