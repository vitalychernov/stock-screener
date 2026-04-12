import { AiVerdict, MacroState, SignalsResponse, StockDetail } from '../types';

const BASE = '';

async function get<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE}${path}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${path}`);
  return res.json() as Promise<T>;
}

export async function fetchMacro(): Promise<MacroState> {
  return get<MacroState>('/macro/status');
}

export async function fetchSignals(params?: {
  signal?: string;
  sector?: string;
  minScore?: number;
  maxScore?: number;
}): Promise<SignalsResponse> {
  const qs = new URLSearchParams();
  if (params?.signal) qs.set('signal', params.signal);
  if (params?.sector) qs.set('sector', params.sector);
  if (params?.minScore != null) qs.set('minScore', String(params.minScore));
  if (params?.maxScore != null) qs.set('maxScore', String(params.maxScore));
  const query = qs.toString() ? `?${qs}` : '';
  return get<SignalsResponse>(`/signals${query}`);
}

export async function fetchStock(ticker: string): Promise<StockDetail> {
  return get<StockDetail>(`/stock/${ticker}`);
}

export async function fetchAiPrompt(ticker: string): Promise<string> {
  const data = await get<{ prompt: string }>(`/stock/${ticker}/ai-prompt`);
  return data.prompt;
}

export async function fetchAiAnalysis(ticker: string): Promise<{ verdict: AiVerdict; analysis: string; generatedAt: string; cached: boolean; provider: string }> {
  const res = await fetch(`/stock/${ticker}/ai-analysis`, { method: 'POST' });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error((body as any).error ?? `AI analysis failed for ${ticker}`);
  }
  return res.json();
}

export async function triggerRefresh(): Promise<void> {
  const res = await fetch('/refresh-data', { method: 'POST' });
  if (!res.ok) throw new Error('Refresh failed');
}

export async function runScreener(): Promise<void> {
  const res = await fetch('/screener/run', { method: 'POST' });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error((body as any).error ?? 'Screener failed');
  }
}

export async function fetchScreenerStatus(): Promise<ScreenerState> {
  return get<ScreenerState>('/screener/status');
}

import { ScreenerState, OpenPosition, PositionWithStatus } from '../types';

export async function fetchPositions(): Promise<{ count: number; positions: PositionWithStatus[] }> {
  return get('/positions');
}

export async function addPosition(pos: Omit<OpenPosition, 'entryDate' | 'originalStop' | 'sharesRemaining' | 'partialExits'> & { entryAtr?: number }): Promise<void> {
  const res = await fetch('/positions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(pos),
  });
  if (!res.ok) throw new Error('Failed to add position');
}

export async function deletePosition(ticker: string): Promise<void> {
  const res = await fetch(`/positions/${ticker}`, { method: 'DELETE' });
  if (!res.ok) throw new Error('Failed to delete position');
}

export async function updatePositionStop(ticker: string, stopLoss: number): Promise<void> {
  const res = await fetch(`/positions/${ticker}/stop`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ stopLoss }),
  });
  if (!res.ok) throw new Error('Failed to update stop');
}

export async function takePartialExit(ticker: string, price: number): Promise<void> {
  const res = await fetch(`/positions/${ticker}/partial-exit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ price }),
  });
  if (!res.ok) throw new Error('Failed to record partial exit');
}

export async function runBacktest(params: {
  tickers: string[];
  period: '1y' | '2y';
  macroFilter: boolean;
}): Promise<import('../types').BacktestResult> {
  const res = await fetch('/backtest', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error((body as any).error ?? 'Backtest failed');
  }
  return res.json();
}
