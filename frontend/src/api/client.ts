import { AiVerdict, FunnelEntry, MacroState, Signal, SignalsResponse, StockDetail } from '../types';
import { getToken, clearToken } from '../auth';

const BASE = import.meta.env.VITE_API_URL ?? '';

function authHeaders(): Record<string, string> {
  const token = getToken();
  return token ? { 'Authorization': `Bearer ${token}` } : {};
}

// Expired, revoked or old-format token: drop it and go back to the login screen
async function apiFetch(input: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(input, init);
  if (res.status === 401 && getToken()) {
    clearToken();
    window.location.reload();
  }
  return res;
}

export async function logout(): Promise<void> {
  await apiFetch(`${BASE}/auth/logout`, { method: 'POST', headers: authHeaders() }).catch(() => {});
  clearToken();
  window.location.reload();
}

async function get<T>(path: string): Promise<T> {
  const res = await apiFetch(`${BASE}${path}`, { headers: authHeaders() });
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${path}`);
  return res.json() as Promise<T>;
}

export interface LogLine {
  time:  string;
  level: 'info' | 'warn' | 'error';
  msg:   string;
}

export async function fetchLogs(): Promise<{ lines: LogLine[] }> {
  return get('/logs?limit=1000');
}

export async function fetchFunnel(): Promise<FunnelEntry[]> {
  const d = await get<{ entries: FunnelEntry[] }>('/funnel');
  return d.entries;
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

export async function fetchAiSystemPrompt(): Promise<string> {
  const data = await get<{ prompt: string }>('/stock/ai-system-prompt');
  return data.prompt;
}

export async function fetchAiAnalysis(ticker: string): Promise<{ verdict: AiVerdict; analysis: string; generatedAt: string; cached: boolean; provider: string }> {
  const res = await apiFetch(`${BASE}/stock/${ticker}/ai-analysis`, { method: 'POST', headers: authHeaders() });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error((body as any).error ?? `AI analysis failed for ${ticker}`);
  }
  return res.json();
}

export async function triggerRefresh(): Promise<void> {
  const res = await apiFetch(`${BASE}/refresh-data`, { method: 'POST', headers: authHeaders() });
  if (!res.ok) throw new Error('Refresh failed');
  const body = await res.json().catch(() => ({}));
  if (body.ok === false) throw new Error(body.message ?? 'Refresh failed');
}

export async function runScreener(): Promise<void> {
  const res = await apiFetch(`${BASE}/screener/run`, { method: 'POST', headers: authHeaders() });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error((body as any).error ?? 'Screener failed');
  }
}

export async function fetchScreenerStatus(): Promise<ScreenerState> {
  return get<ScreenerState>('/screener/status');
}

import { ScreenerState, OpenPosition, PositionWithStatus, ClosedTrade, PaperPortfolio } from '../types';

export async function fetchPositions(): Promise<{ count: number; positions: PositionWithStatus[] }> {
  return get('/positions');
}

export async function addPosition(pos: Omit<OpenPosition, 'entryDate' | 'originalStop' | 'sharesRemaining' | 'partialExits'> & { entryAtr?: number }): Promise<void> {
  const res = await apiFetch(`${BASE}/positions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify(pos),
  });
  if (!res.ok) throw new Error('Failed to add position');
}

export async function deletePosition(ticker: string): Promise<void> {
  const res = await apiFetch(`${BASE}/positions/${ticker}`, { method: 'DELETE', headers: authHeaders() });
  if (!res.ok) throw new Error('Failed to delete position');
}

export async function updatePositionStop(ticker: string, stopLoss: number): Promise<void> {
  const res = await apiFetch(`${BASE}/positions/${ticker}/stop`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify({ stopLoss }),
  });
  if (!res.ok) throw new Error('Failed to update stop');
}

export async function takePartialExit(ticker: string, price: number): Promise<void> {
  const res = await apiFetch(`${BASE}/positions/${ticker}/partial-exit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify({ price }),
  });
  if (!res.ok) throw new Error('Failed to record partial exit');
}

export async function sellPosition(ticker: string, price: number, notes?: string): Promise<ClosedTrade> {
  const res = await apiFetch(`${BASE}/positions/${ticker}/sell`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify({ price, notes }),
  });
  if (!res.ok) throw new Error('Failed to sell position');
  const data = await res.json();
  return data.trade as ClosedTrade;
}

export async function updatePosition(ticker: string, fields: { stopLoss?: number; shares?: number; entryPrice?: number }): Promise<void> {
  const res = await apiFetch(`${BASE}/positions/${ticker}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify(fields),
  });
  if (!res.ok) throw new Error('Failed to update position');
}

export async function fetchPaperPortfolio(): Promise<PaperPortfolio> {
  return get('/positions/portfolio');
}

export async function fetchTradeHistory(): Promise<{ count: number; trades: ClosedTrade[] }> {
  return get('/positions/history');
}

export async function refreshSingleTicker(ticker: string): Promise<Signal> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30_000);
  try {
    const res = await apiFetch(`${BASE}/signals/ticker/${ticker}`, {
      method: 'POST',
      headers: authHeaders(),
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`Failed to load ${ticker}`);
    const data = await res.json();
    return data.signal as Signal;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchUniverse(): Promise<string[]> {
  const data = await get<{ tickers: string[] }>('/universe');
  return data.tickers;
}

export async function addToUniverse(ticker: string): Promise<void> {
  const res = await apiFetch(`${BASE}/universe`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify({ ticker }),
  });
  if (!res.ok) throw new Error('Failed to add ticker');
}

export async function removeFromUniverse(ticker: string): Promise<void> {
  const res = await apiFetch(`${BASE}/universe/${ticker}`, { method: 'DELETE', headers: authHeaders() });
  if (!res.ok) throw new Error('Failed to remove ticker');
}
