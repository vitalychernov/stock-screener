import { create } from 'zustand';
import { MacroState, Signal, SignalType } from '../types';
import { fetchMacro, fetchSignals, triggerRefresh } from '../api/client';


interface Filters {
  signal: SignalType | '';
  sector: string;
  minScore: number;
}

interface AppStore {
  macro: MacroState | null;
  signals: Signal[];
  lastRefresh: string | null;
  loading: boolean;
  refreshing: boolean;
  refreshTotal: number;
  refreshProcessed: number;
  error: string | null;
  notice: string | null;
  filters: Filters;

  setFilter: (key: keyof Filters, value: string | number) => void;
  loadDashboard: () => Promise<void>;
  refresh: () => Promise<void>;
  addSignal: (signal: Signal) => void;
  removeSignal: (ticker: string) => void;
}

let pollTimer: ReturnType<typeof setInterval> | null = null;

function stopPoll() {
  if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
}

export const useStore = create<AppStore>((set, get) => ({
  macro: null,
  signals: [],
  lastRefresh: null,
  loading: false,
  refreshing: false,
  refreshTotal: 0,
  refreshProcessed: 0,
  error: null,
  notice: null,
  filters: {
    signal: '',
    sector: '',
    minScore: 0,
  },

  setFilter: (key, value) => {
    set((s) => ({ filters: { ...s.filters, [key]: value } }));
    get().loadDashboard();
  },

  loadDashboard: async () => {
    stopPoll();
    const { filters } = get();
    set({ loading: true, error: null });
    try {
      const [macro, data] = await Promise.all([
        fetchMacro(),
        fetchSignals({
          signal: filters.signal || undefined,
          sector: filters.sector || undefined,
          minScore: filters.minScore > 0 ? filters.minScore : undefined,
        }),
      ]);
      set({
        macro,
        signals: data.signals,
        lastRefresh: data.lastRefresh,
        refreshing: data.refreshing ?? false,
        refreshTotal: data.refreshTotal ?? 0,
        refreshProcessed: data.refreshProcessed ?? 0,
        loading: false,
      });

      // Poll every 1.5s while backend is refreshing to show live progress
      if (data.refreshing) {
        pollTimer = setInterval(async () => {
          try {
            const [freshMacro, freshData] = await Promise.all([
              fetchMacro(),
              fetchSignals({
                signal: filters.signal || undefined,
                sector: filters.sector || undefined,
                minScore: filters.minScore > 0 ? filters.minScore : undefined,
              }),
            ]);
            set({
              macro: freshMacro,
              signals: freshData.signals,
              lastRefresh: freshData.lastRefresh,
              refreshing: freshData.refreshing ?? false,
              refreshTotal: freshData.refreshTotal ?? 0,
              refreshProcessed: freshData.refreshProcessed ?? 0,
            });
            if (!freshData.refreshing) {
              stopPoll();
            }
          } catch {
            stopPoll();
          }
        }, 1500);
      }
    } catch (err: any) {
      set({ loading: false, error: err.message });
    }
  },

  addSignal: (signal: Signal) => {
    set((s) => {
      const filtered = s.signals.filter(x => x.ticker !== signal.ticker);
      const updated = [...filtered, signal].sort((a, b) => b.score.total - a.score.total);
      return { signals: updated };
    });
  },

  removeSignal: (ticker: string) => {
    set((s) => ({ signals: s.signals.filter(x => x.ticker !== ticker) }));
  },

  refresh: async () => {
    stopPoll();
    set({ error: null });
    try {
      await triggerRefresh();
      // Triggered successfully — clear both lists and start polling
      set({ signals: [] });
      await get().loadDashboard();
    } catch (err: any) {
      const msg = err.message ?? '';
      if (msg.toLowerCase().includes('already in progress')) {
        set({ notice: msg });
        setTimeout(() => set({ notice: null }), 4000);
      } else {
        set({ error: msg });
      }
    }
  },
}));
