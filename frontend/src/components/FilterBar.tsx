import { useStore } from '../store/useStore';
import { SignalType } from '../types';

const SECTORS = [
  '', 'Technology', 'Healthcare', 'Financial', 'Consumer', 'Energy',
  'Industrials', 'Utilities', 'Materials', 'Real Estate', 'Communication',
];

const SIGNALS: (SignalType | '')[] = ['', 'BUY', 'HOLD', 'SKIP'];

export function FilterBar() {
  const { filters, setFilter } = useStore();

  return (
    <div style={styles.bar}>
      <div style={styles.group}>
        <label style={styles.label}>Signal</label>
        <select
          style={styles.select}
          value={filters.signal}
          onChange={(e) => setFilter('signal', e.target.value)}
        >
          {SIGNALS.map((s) => (
            <option key={s} value={s}>
              {s || 'All'}
            </option>
          ))}
        </select>
      </div>

      <div style={styles.group}>
        <label style={styles.label}>Sector</label>
        <select
          style={styles.select}
          value={filters.sector}
          onChange={(e) => setFilter('sector', e.target.value)}
        >
          {SECTORS.map((s) => (
            <option key={s} value={s}>
              {s || 'All'}
            </option>
          ))}
        </select>
      </div>

      <div style={styles.group}>
        <label style={styles.label}>Min Score: {filters.minScore}</label>
        <input
          type="range"
          min={0}
          max={100}
          step={5}
          value={filters.minScore}
          onChange={(e) => setFilter('minScore', Number(e.target.value))}
          style={{ accentColor: '#3b82f6', cursor: 'pointer' }}
        />
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  bar: {
    display: 'flex',
    alignItems: 'center',
    gap: 24,
    padding: '10px 20px',
    background: '#13131f',
    borderBottom: '1px solid #2d2d3d',
    flexWrap: 'wrap',
  },
  group: { display: 'flex', flexDirection: 'column', gap: 3 },
  label: { fontSize: 11, color: '#888', textTransform: 'uppercase', letterSpacing: 0.5 },
  select: {
    background: '#1e1e2e',
    border: '1px solid #2d2d3d',
    color: '#e2e8f0',
    borderRadius: 4,
    padding: '4px 8px',
    fontSize: 13,
    cursor: 'pointer',
  },
};
