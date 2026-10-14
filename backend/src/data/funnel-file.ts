import fs from 'fs';
import path from 'path';
import { FunnelEntry } from '../types';

const FILE_PATH = path.join(process.cwd(), 'data', 'funnel.json');

function ensureDir() {
  const dir = path.dirname(FILE_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

export function loadFunnelFromFile(): FunnelEntry[] {
  try {
    if (!fs.existsSync(FILE_PATH)) return [];
    return JSON.parse(fs.readFileSync(FILE_PATH, 'utf-8')) as FunnelEntry[];
  } catch {
    return [];
  }
}

export function saveFunnelEntryToFile(entry: FunnelEntry): void {
  try {
    ensureDir();
    const entries = loadFunnelFromFile().filter((e) => e.date !== entry.date);
    entries.push(entry);
    entries.sort((a, b) => a.date.localeCompare(b.date));
    fs.writeFileSync(FILE_PATH, JSON.stringify(entries, null, 2), 'utf-8');
  } catch (err: any) {
    console.error('[funnel] Failed to save funnel.json:', err.message);
  }
}
