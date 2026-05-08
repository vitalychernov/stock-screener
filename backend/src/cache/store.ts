import { AppCache } from '../types';

export const cache: AppCache = {
  macro: null,
  fundamentals: new Map(),
  prices: new Map(),
  signals: [],
  lastRefresh: null,
  refreshing: false,
  refreshTotal: 0,
  refreshProcessed: 0,
  positions: [],
  trades: [],
  screener: {
    status: 'idle',
    tickers: [],
    totalAvailable: null,
    signals: [],
    startedAt: null,
    finishedAt: null,
    error: null,
    source: null,
  },
};
