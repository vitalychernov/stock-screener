import { AppCache } from '../types';

export const cache: AppCache = {
  macro: null,
  fundamentals: new Map(),
  prices: new Map(),
  signals: [],
  lastRefresh: null,
  screener: {
    status: 'idle',
    tickers: [],
    signals: [],
    startedAt: null,
    finishedAt: null,
    error: null,
    source: null,
  },
};
