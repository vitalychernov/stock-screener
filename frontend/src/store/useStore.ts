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
  error: string | null;
  filters: Filters;

  setFilter: (key: keyof Filters, value: string | number) => void;
  loadDashboard: () => Promise<void>;
  refresh: () => Promise<void>;
}

export const useStore = create<AppStore>((set, get) => ({
  macro: null,
  signals: [],
  lastRefresh: null,
  loading: false,
  error: null,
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
        loading: false,
      });
    } catch (err: any) {
      set({ loading: false, error: err.message });
    }
  },

  refresh: async () => {
    set({ loading: true, error: null });
    try {
      await triggerRefresh();
      await get().loadDashboard();
    } catch (err: any) {
      set({ loading: false, error: err.message });
    }
  },
}));
