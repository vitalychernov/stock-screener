import { useEffect, useState } from 'react';
import { useStore } from '../store/useStore';
import { MacroBar } from '../components/MacroBar';
import { FilterBar } from '../components/FilterBar';
import { SignalTable } from '../components/SignalTable';
import { ScreenerPanel } from '../components/ScreenerPanel';

type Tab = 'watchlist' | 'screener';

export function Dashboard() {
  const { macro, signals, lastRefresh, loading, error, loadDashboard, refresh } = useStore();
  const [tab, setTab] = useState<Tab>('watchlist');

  useEffect(() => {
    loadDashboard();
  }, []);

  return (
    <div style={styles.page}>
      <MacroBar macro={macro} lastRefresh={lastRefresh} onRefresh={refresh} loading={loading} />

      <div style={styles.tabs}>
        <button
          style={{ ...styles.tab, ...(tab === 'watchlist' ? styles.tabActive : {}) }}
          onClick={() => setTab('watchlist')}
        >
          Watchlist
          <span style={styles.tabCount}>{signals.length}</span>
        </button>
        <button
          style={{ ...styles.tab, ...(tab === 'screener' ? styles.tabActiveScreener : {}) }}
          onClick={() => setTab('screener')}
        >
          Market Screener
          <span style={{ ...styles.tabBadge }}>Finviz</span>
        </button>
      </div>

      {tab === 'watchlist' && (
        <>
          <FilterBar />
          <div style={styles.content}>
            <div style={styles.listHeader}>
              <h2 style={styles.title}>Signals</h2>
              <span style={styles.count}>
                {signals.length} stock{signals.length !== 1 ? 's' : ''}
              </span>
            </div>
            {error && <div style={styles.error}>Error: {error}</div>}
            {loading && signals.length === 0
              ? <div style={styles.loading}>Loading data...</div>
              : <SignalTable signals={signals} />
            }
          </div>
        </>
      )}

      {tab === 'screener' && <ScreenerPanel />}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: { minHeight: '100vh', background: '#0f0f1a', color: '#e2e8f0' },
  tabs: {
    display: 'flex',
    gap: 2,
    padding: '0 20px',
    background: '#13131f',
    borderBottom: '1px solid #2d2d3d',
  },
  tab: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    padding: '10px 18px',
    background: 'transparent',
    border: 'none',
    borderBottom: '2px solid transparent',
    color: '#666',
    cursor: 'pointer',
    fontSize: 13,
    fontWeight: 600,
    transition: 'color 0.15s',
  },
  tabActive: {
    color: '#3b82f6',
    borderBottomColor: '#3b82f6',
  },
  tabActiveScreener: {
    color: '#7c3aed',
    borderBottomColor: '#7c3aed',
  },
  tabCount: {
    background: '#2d2d3d',
    color: '#888',
    borderRadius: 10,
    padding: '1px 7px',
    fontSize: 11,
  },
  tabBadge: {
    background: '#3b1d6e',
    color: '#a78bfa',
    borderRadius: 10,
    padding: '1px 7px',
    fontSize: 11,
    fontWeight: 700,
  },
  content: { padding: '16px 20px' },
  listHeader: { display: 'flex', alignItems: 'baseline', gap: 12, marginBottom: 12 },
  title: { margin: 0, fontSize: 18, fontWeight: 700, color: '#e2e8f0' },
  count: { fontSize: 13, color: '#888' },
  error: {
    background: '#3b0a0a', border: '1px solid #7f1d1d', color: '#fca5a5',
    padding: '10px 14px', borderRadius: 6, marginBottom: 12, fontSize: 13,
  },
  loading: { padding: 40, color: '#666', textAlign: 'center' as const },
};
