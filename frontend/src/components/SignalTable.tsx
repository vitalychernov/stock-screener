import { Signal, SignalType } from '../types';
import { useNavigate } from 'react-router-dom';

interface Props {
  signals: Signal[];
}

const SIGNAL_COLOR: Record<SignalType, string> = {
  BUY: '#16a34a',
  HOLD: '#ca8a04',
  SKIP: '#6b7280',
};

function fmt(n: number, decimals = 2) {
  return n.toFixed(decimals);
}

function fmtB(n: number) {
  if (n >= 1e12) return `$${(n / 1e12).toFixed(1)}T`;
  if (n >= 1e9) return `$${(n / 1e9).toFixed(1)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(0)}M`;
  return `$${n}`;
}

export function SignalTable({ signals }: Props) {
  const navigate = useNavigate();

  if (signals.length === 0) {
    return <div style={{ padding: 40, color: '#666', textAlign: 'center' }}>No signals found.</div>;
  }

  return (
    <div style={styles.wrapper}>
      <table style={styles.table}>
        <thead>
          <tr style={styles.headerRow}>
            <th style={styles.th}>Ticker</th>
            <th style={styles.th}>Signal</th>
            <th style={styles.th}>Entry</th>
            <th style={styles.th}>Score</th>
            <th style={styles.th}>Price</th>
            <th style={styles.th}>Stop</th>
            <th style={styles.th}>Target</th>
            <th style={styles.th}>R/R</th>
            <th style={styles.th}>Sector</th>
          </tr>
        </thead>
        <tbody>
          {signals.map((s) => (
            <tr
              key={s.ticker}
              style={styles.row}
              onClick={() => navigate(`/stock/${s.ticker}`)}
            >
              <td style={styles.td}>
                <div style={{ fontWeight: 700, color: '#e2e8f0' }}>{s.ticker}</div>
                <div style={{ fontSize: 11, color: '#888' }}>{s.companyName}</div>
              </td>
              <td style={styles.td}>
                <span
                  style={{
                    ...styles.signalBadge,
                    background: SIGNAL_COLOR[s.signal],
                  }}
                >
                  {s.signal}
                </span>
              </td>
              <td style={{ ...styles.td, color: '#94a3b8', fontSize: 12 }}>
                {s.entryType ?? '—'}
              </td>
              <td style={styles.td}>
                <ScoreMini score={s.score.total} />
              </td>
              <td style={styles.td}>${fmt(s.price)}</td>
              <td style={{ ...styles.td, color: '#f87171' }}>${fmt(s.stopLoss)}</td>
              <td style={{ ...styles.td, color: '#86efac' }}>${fmt(s.takeProfit)}</td>
              <td style={styles.td}>{fmt(s.riskRewardRatio, 1)}x</td>
              <td style={{ ...styles.td, color: '#94a3b8', fontSize: 12 }}>{s.sector}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ScoreMini({ score }: { score: number }) {
  const color = score >= 70 ? '#16a34a' : score >= 50 ? '#ca8a04' : '#6b7280';
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
      <div
        style={{
          width: 36,
          height: 6,
          background: '#2d2d3d',
          borderRadius: 3,
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            width: `${score}%`,
            height: '100%',
            background: color,
            borderRadius: 3,
          }}
        />
      </div>
      <span style={{ color, fontWeight: 700, fontSize: 13 }}>{score}</span>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  wrapper: { overflowX: 'auto' },
  table: { width: '100%', borderCollapse: 'collapse', fontSize: 13 },
  headerRow: { borderBottom: '1px solid #2d2d3d' },
  th: {
    padding: '8px 12px',
    textAlign: 'left',
    color: '#888',
    fontWeight: 600,
    fontSize: 11,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  row: {
    borderBottom: '1px solid #1e1e2e',
    cursor: 'pointer',
    transition: 'background 0.1s',
  },
  td: {
    padding: '10px 12px',
    color: '#cbd5e1',
    verticalAlign: 'middle',
  },
  signalBadge: {
    padding: '2px 8px',
    borderRadius: 3,
    fontSize: 11,
    fontWeight: 700,
    color: '#fff',
    letterSpacing: 0.5,
  },
};
