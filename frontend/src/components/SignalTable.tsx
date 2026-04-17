import { useState, useEffect } from 'react';
import { Signal, SignalType, EntryType } from '../types';
import { useNavigate } from 'react-router-dom';
import { AddPositionModal } from './AddPositionModal';
import { fetchPositions } from '../api/client';

const ENTRY_LABEL: Record<NonNullable<EntryType>, string> = {
  PULLBACK:  'Откат',
  BREAKOUT:  'Пробой',
  RECOVERY:  'Отскок',
};

interface Props {
  signals: Signal[];
}

const SIGNAL_COLOR: Record<SignalType, string> = {
  BUY:  '#16a34a',
  HOLD: '#ca8a04',
  SKIP: '#6b7280',
};

function fmt(n: number, decimals = 2) {
  return n.toFixed(decimals);
}

// Группируем по сектору, внутри сортируем по скору ↓, сектора — по лучшему скору ↓
function groupBySector(signals: Signal[]): { sector: string; rows: Signal[] }[] {
  const map = new Map<string, Signal[]>();
  for (const s of signals) {
    const key = s.sector || 'Other';
    if (!map.has(key)) map.set(key, []);
    map.get(key)!.push(s);
  }
  for (const rows of map.values()) {
    rows.sort((a, b) => b.score.total - a.score.total);
  }
  return Array.from(map.entries())
    .map(([sector, rows]) => ({ sector, rows }))
    .sort((a, b) => b.rows[0].score.total - a.rows[0].score.total);
}

export function SignalTable({ signals }: Props) {
  const navigate = useNavigate();
  const [addingFor, setAddingFor] = useState<Signal | null>(null);
  const [added, setAdded] = useState<Set<string>>(new Set());
  const [grouped, setGrouped] = useState(false);

  useEffect(() => {
    fetchPositions()
      .then((d) => setAdded(new Set(d.positions.map((p) => p.ticker))))
      .catch(() => {});
  }, []);

  if (signals.length === 0) {
    return <div style={{ padding: 40, color: '#666', textAlign: 'center' }}>No signals found.</div>;
  }

  const groups = groupBySector(signals);

  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 8, gap: 4 }}>
        <button
          style={{ ...styles.viewBtn, ...(grouped ? {} : styles.viewBtnActive) }}
          onClick={() => setGrouped(false)}
        >
          Список
        </button>
        <button
          style={{ ...styles.viewBtn, ...(grouped ? styles.viewBtnActive : {}) }}
          onClick={() => setGrouped(true)}
        >
          По секторам
        </button>
      </div>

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
              <th style={styles.th}>R:R</th>
              <th style={styles.th}>Sector</th>
              <th style={styles.th}></th>
            </tr>
          </thead>
          <tbody>
            {!grouped && signals.map((s) => (
              <SignalRow
                key={s.ticker}
                s={s}
                added={added}
                onNavigate={() => navigate(`/stock/${s.ticker}`)}
                onAdd={() => setAddingFor(s)}
              />
            ))}
            {grouped && groups.map(({ sector, rows }) => (
              <>
                {/* Строка-заголовок сектора */}
                <tr key={`sector-${sector}`} style={styles.sectorRow}>
                  <td colSpan={9} style={styles.sectorCell}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span style={styles.sectorName}>{sector}</span>
                      <span style={styles.sectorCount}>
                        · {rows.length} {rows.length === 1 ? 'акция' : rows.length < 5 ? 'акции' : 'акций'}
                      </span>
                      {rows.some((r) => r.signal === 'BUY') && (
                        <span style={styles.sectorBuyBadge}>
                          {rows.filter((r) => r.signal === 'BUY').length} BUY
                        </span>
                      )}
                    </div>
                  </td>
                </tr>

                {/* Строки акций — тот же формат */}
                {rows.map((s) => (
                  <SignalRow
                    key={s.ticker}
                    s={s}
                    added={added}
                    onNavigate={() => navigate(`/stock/${s.ticker}`)}
                    onAdd={() => setAddingFor(s)}
                  />
                ))}
              </>
            ))}
          </tbody>
        </table>
      </div>

      {addingFor && (
        <AddPositionModal
          signal={addingFor}
          onClose={() => setAddingFor(null)}
          onAdded={() => setAdded((prev) => new Set([...prev, addingFor!.ticker]))}
        />
      )}
    </>
  );
}

interface RowProps {
  s: Signal;
  added: Set<string>;
  onNavigate: () => void;
  onAdd: () => void;
}

function SignalRow({ s, added, onNavigate, onAdd }: RowProps) {
  return (
    <tr style={styles.row} onClick={onNavigate}>
      <td style={styles.td}>
        <div style={{ fontWeight: 700, color: '#e2e8f0' }}>{s.ticker}</div>
        <div style={{ fontSize: 11, color: '#888' }}>{s.companyName}</div>
      </td>
      <td style={styles.td}>
        <span style={{ ...styles.signalBadge, background: SIGNAL_COLOR[s.signal] }}>
          {s.signal}
        </span>
      </td>
      <td style={{ ...styles.td, fontSize: 12, maxWidth: 220 }}>
        {s.entryType
          ? <span style={{
              color: s.entryType === 'RECOVERY' ? '#fb923c'
                   : s.entryType === 'BREAKOUT' ? '#a78bfa'
                   : '#86efac',
              fontWeight: 600,
            }}>{ENTRY_LABEL[s.entryType]}</span>
          : s.waitFor
            ? <span style={{ color: '#f59e0b', fontSize: 11, lineHeight: 1.4, display: 'block' }}>⏳ {s.waitFor}</span>
            : <span style={{ color: '#555' }}>—</span>
        }
      </td>
      <td style={styles.td}><ScoreMini score={s.score.total} /></td>
      <td style={styles.td}>${fmt(s.price)}</td>
      <td style={{ ...styles.td, color: '#f87171' }}>${fmt(s.stopLoss)}</td>
      <td style={{ ...styles.td, color: '#86efac' }}>
        ${fmt(s.takeProfit)}
        {s.takeProfit2 && <div style={{ color: '#4ade80', fontSize: 11, opacity: 0.7 }}>↑ ${fmt(s.takeProfit2)}</div>}
      </td>
      <td style={{ ...styles.td, color: s.riskRewardRatio >= 1.95 ? '#86efac' : s.riskRewardRatio >= 1.4 ? '#fbbf24' : '#f87171', fontSize: 12 }}>
        {fmt(s.riskRewardRatio, 1)}x
      </td>
      <td style={{ ...styles.td, color: '#94a3b8', fontSize: 12 }}>{s.sector}</td>
      <td style={styles.td} onClick={(e) => e.stopPropagation()}>
        {added.has(s.ticker) ? (
          <span style={styles.addedBadge}>✓ Added</span>
        ) : (
          <button
            style={styles.addBtn}
            onClick={onAdd}
            title="Add to Positions"
          >
            + Track
          </button>
        )}
      </td>
    </tr>
  );
}

function ScoreMini({ score }: { score: number }) {
  const color = score >= 70 ? '#16a34a' : score >= 50 ? '#ca8a04' : '#6b7280';
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
      <div style={{ width: 36, height: 6, background: '#2d2d3d', borderRadius: 3, overflow: 'hidden' }}>
        <div style={{ width: `${score}%`, height: '100%', background: color, borderRadius: 3 }} />
      </div>
      <span style={{ color, fontWeight: 700, fontSize: 13 }}>{score}</span>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  wrapper:   { overflowX: 'auto' },
  table:     { width: '100%', borderCollapse: 'collapse', fontSize: 13 },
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
  // Строка-разделитель сектора
  sectorRow: {
    background: 'linear-gradient(90deg, #16162a 0%, #0f0f1a 100%)',
    borderTop: '2px solid #2d2d4a',
    borderBottom: '1px solid #2d2d3d',
  },
  sectorCell: {
    padding: '8px 12px',
    borderLeft: '3px solid #3b4a6b',
    verticalAlign: 'middle',
  },
  sectorName: {
    color: '#94a3b8',
    fontWeight: 700,
    fontSize: 12,
    textTransform: 'uppercase',
    letterSpacing: 1.2,
    marginRight: 10,
  },
  sectorCount: {
    color: '#475569',
    fontSize: 11,
    marginRight: 8,
  },
  sectorBuyBadge: {
    background: '#14532d',
    color: '#86efac',
    padding: '2px 7px',
    borderRadius: 3,
    fontSize: 10,
    fontWeight: 700,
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
  addBtn: {
    padding: '3px 8px',
    background: 'transparent',
    border: '1px solid #2d2d3d',
    borderRadius: 4,
    color: '#888',
    cursor: 'pointer',
    fontSize: 11,
    fontWeight: 600,
    whiteSpace: 'nowrap' as const,
  },
  addBtnBuy: {
    border: '1px solid #166534',
    color: '#86efac',
  },
  addedBadge: {
    fontSize: 11,
    color: '#4ade80',
    fontWeight: 600,
  },
  viewBtn: {
    padding: '3px 10px',
    background: 'transparent',
    border: '1px solid #2d2d3d',
    borderRadius: 4,
    color: '#555',
    cursor: 'pointer',
    fontSize: 11,
    fontWeight: 600,
  },
  viewBtnActive: {
    background: '#1e1e2e',
    border: '1px solid #4a4a6a',
    color: '#94a3b8',
  },
};
