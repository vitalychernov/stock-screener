import { MacroState } from '../types';

interface Props {
  macro: MacroState | null;
  lastRefresh: string | null;
  onRefresh: () => void;
  loading: boolean;
}

export function MacroBar({ macro, lastRefresh, onRefresh, loading }: Props) {
  return (
    <div style={styles.bar}>
      <div style={styles.left}>
        <span style={{ ...styles.badge, background: macro?.riskOn ? '#16a34a' : '#dc2626' }}>
          {macro?.riskOn ? 'RISK ON' : 'RISK OFF'}
        </span>

        {macro && (
          <>
            <span style={styles.metric}>
              <span style={styles.label}>VIX</span>
              <span style={{ color: macro.vix > 20 ? '#f87171' : '#86efac' }}>
                {macro.vix.toFixed(1)}
              </span>
            </span>
            <span style={styles.metric}>
              <span style={styles.label}>Fed Rate</span>
              <span style={styles.value}>{macro.fedRate.toFixed(2)}%</span>
            </span>
            <span style={styles.metric}>
              <span style={styles.label}>10Y</span>
              <span style={styles.value}>{macro.treasury10y.toFixed(2)}%</span>
            </span>
          </>
        )}
      </div>

      <div style={styles.right}>
        {lastRefresh && (
          <span style={styles.timestamp}>
            Updated: {new Date(lastRefresh).toLocaleString()}
          </span>
        )}
        <button onClick={onRefresh} disabled={loading} style={styles.button}>
          {loading ? 'Refreshing...' : 'Refresh'}
        </button>
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  bar: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    background: '#1e1e2e',
    padding: '10px 20px',
    borderBottom: '1px solid #2d2d3d',
    flexWrap: 'wrap',
    gap: 8,
  },
  left: { display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' },
  right: { display: 'flex', alignItems: 'center', gap: 12 },
  badge: {
    padding: '3px 10px',
    borderRadius: 4,
    fontWeight: 700,
    fontSize: 12,
    letterSpacing: 1,
    color: '#fff',
  },
  metric: { display: 'flex', flexDirection: 'column', alignItems: 'center', lineHeight: 1.2 },
  label: { fontSize: 10, color: '#888', textTransform: 'uppercase' },
  value: { fontSize: 14, color: '#e2e8f0', fontWeight: 600 },
  timestamp: { fontSize: 11, color: '#666' },
  button: {
    padding: '5px 14px',
    background: '#3b82f6',
    color: '#fff',
    border: 'none',
    borderRadius: 4,
    cursor: 'pointer',
    fontSize: 13,
    fontWeight: 600,
  },
};
