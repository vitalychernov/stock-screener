import { useState, useEffect } from 'react';
import { Signal, SignalType, EntryType } from '../types';
import { useNavigate } from 'react-router-dom';
import { AddPositionModal } from './AddPositionModal';
import { fetchPositions, fetchUniverse, addToUniverse, removeFromUniverse, refreshSingleTicker } from '../api/client';
import { useStore } from '../store/useStore';

const ENTRY_LABEL: Record<NonNullable<EntryType>, string> = {
  PULLBACK:  'Откат',
  BREAKOUT:  'Пробой',
  RECOVERY:  'Отскок',
};

interface Props {
  signals: Signal[];
  showAddTicker?: boolean;
}

const SIGNAL_COLOR: Record<SignalType, string> = {
  BUY:  '#16a34a',
  HOLD: '#ca8a04',
  SKIP: '#6b7280',
};

function fmt(n: number, decimals = 2) {
  return n.toFixed(decimals);
}

// Ticker, Company, Signal, Entry, Score, Price, Stop, Target, R:R, Sector, actions
const COL_WIDTHS = [80, 210, 80, 260, 90, 90, 90, 100, 70, 150, 110];
// Phones (<= 520px) show only Ticker (company under it), Signal, Score, Price and R:R; the rest carries col-hide
const COL_HIDE = [false, true, false, true, false, false, true, true, false, true, true];

// Порядок: BUY, затем сигналы с подтверждённым паттерном (но без BUY), затем остальные; внутри групп по score ↓
function signalRank(s: Signal): number {
  if (s.signal === 'BUY') return 0;
  return s.setup ? 1 : 2;
}

export function compareSignals(a: Signal, b: Signal): number {
  return signalRank(a) - signalRank(b) || b.score.total - a.score.total;
}

// Группируем по сектору, внутри сортируем по compareSignals, сектора — по лучшей строке
function groupBySector(signals: Signal[]): { sector: string; rows: Signal[] }[] {
  const map = new Map<string, Signal[]>();
  for (const s of signals) {
    const key = s.sector || 'Other';
    if (!map.has(key)) map.set(key, []);
    map.get(key)!.push(s);
  }
  for (const rows of map.values()) {
    rows.sort(compareSignals);
  }
  return Array.from(map.entries())
    .map(([sector, rows]) => ({ sector, rows }))
    .sort((a, b) => compareSignals(a.rows[0], b.rows[0]));
}

export function SignalTable({ signals, showAddTicker = false }: Props) {
  const navigate = useNavigate();
  const [addingFor, setAddingFor] = useState<Signal | null>(null);
  const [added, setAdded] = useState<Set<string>>(new Set());
  const [grouped, setGrouped] = useState(false);
  // null = ещё не загружен с сервера; после загрузки — Set тикеров
  const [universe, setUniverse] = useState<Set<string> | null>(null);
  const [addInput, setAddInput] = useState('');
  const [extraSignals, setExtraSignals] = useState<Signal[]>([]);
  const [loadingTickers, setLoadingTickers] = useState<Set<string>>(new Set());
  const [addError, setAddError] = useState<string | null>(null);

  useEffect(() => {
    fetchPositions()
      .then((d) => setAdded(new Set(d.positions.map((p) => p.ticker))))
      .catch(() => {});
    fetchUniverse()
      .then((tickers) => setUniverse(new Set(tickers)))
      .catch(() => {});
  }, []);

  function handleAddTicker() {
    const t = addInput.trim().toUpperCase();
    if (!t) return;
    if (universe?.has(t)) {
      setAddError(`${t} already in watchlist`);
      setTimeout(() => setAddError(null), 2000);
      return;
    }
    setAddError(null);
    setAddInput('');
    setUniverse(prev => new Set([...(prev ?? []), t]));
    setLoadingTickers(prev => new Set([...prev, t]));
    // Add placeholder directly to local extraSignals — instant re-render without store round-trip
    const placeholder: Signal = {
      ticker: t, companyName: '…', sector: '', signal: 'SKIP', entryType: null,
      score: { fundamentals: 0, valuation: 0, momentum: 0, macro: 0, total: 0 },
      price: 0, stopLoss: 0, takeProfit: 0, riskRewardRatio: 0,
      positionSize: { shares: 0, dollarAmount: 0, riskAmount: 0, portfolioRiskPct: 0 },
      atr: 0, reasons: [], waitFor: null, earningsDate: null,
      updatedAt: new Date().toISOString(),
    };
    setExtraSignals(prev => [...prev, placeholder]);
    addToUniverse(t).catch(() => {});
    refreshSingleTicker(t)
      .then(signal => {
        useStore.getState().addSignal(signal);
        setExtraSignals(prev => prev.filter(s => s.ticker !== t));
      })
      .catch(() => {
        setAddError(`Failed to load ${t}`);
        setExtraSignals(prev => prev.filter(s => s.ticker !== t));
        setUniverse(prev => { const s = new Set(prev); s.delete(t); return s; });
      })
      .finally(() => setLoadingTickers(prev => { const s = new Set(prev); s.delete(t); return s; }));
  }

  function handleRemoveTicker(ticker: string) {
    setUniverse(prev => { const s = new Set(prev ?? []); s.delete(ticker); return s; });
    setExtraSignals(prev => prev.filter(s => s.ticker !== ticker));
    useStore.getState().removeSignal(ticker);
    removeFromUniverse(ticker).catch(() => {});
  }

  const existingTickers = new Set(signals.map(s => s.ticker));
  const allSignals = [
    ...signals,
    ...extraSignals.filter(s => !existingTickers.has(s.ticker)),
  ].sort(compareSignals);
  // Фильтр по universe применяем только в watchlist-режиме (showAddTicker)
  const visibleSignals = (!showAddTicker || universe === null)
    ? allSignals
    : allSignals.filter(s => universe.has(s.ticker) || loadingTickers.has(s.ticker));
  const groups = groupBySector(visibleSignals);

  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', marginBottom: 8, gap: 8 }}>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          {showAddTicker && <>
            <input
              style={styles.addInput}
              value={addInput}
              onChange={e => setAddInput(e.target.value.toUpperCase())}
              onKeyDown={e => e.key === 'Enter' && handleAddTicker()}
              placeholder="Add ticker…"
              maxLength={10}
            />
            <button style={styles.addTickerBtn} onClick={handleAddTicker}>+ Add</button>
            {addError && <span style={{ color: 'var(--c-red)', fontSize: 11 }}>{addError}</span>}
          </>}
        </div>
        <div style={{ display: 'flex', gap: 4 }}>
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
      </div>

      {visibleSignals.length === 0 && (
        <div style={{ padding: 40, color: 'var(--c-text-dim)', textAlign: 'center' }}>No signals found.</div>
      )}

      {visibleSignals.length > 0 && <div style={styles.wrapper}>
        <table style={styles.table} className="signal-table">
          {/* Fixed widths so Watchlist and Market Screener line up regardless of content */}
          <colgroup>
            {COL_WIDTHS.map((w, i) => <col key={i} style={{ width: w }} className={COL_HIDE[i] ? 'col-hide' : undefined} />)}
          </colgroup>
          <thead>
            <tr style={styles.headerRow}>
              <th style={styles.th}>Ticker</th>
              <th style={styles.th} className="col-hide">Company</th>
              <th style={styles.th}>Signal</th>
              <th style={styles.th} className="col-hide">Entry</th>
              <th style={styles.th}>Score</th>
              <th style={{ ...styles.th, textAlign: 'right' }}>Price</th>
              <th style={{ ...styles.th, textAlign: 'right' }} className="col-hide">Stop</th>
              <th style={{ ...styles.th, textAlign: 'right' }} className="col-hide">Target</th>
              <th style={{ ...styles.th, textAlign: 'right' }}>R:R</th>
              <th style={styles.th} className="col-hide">Sector</th>
              <th style={styles.th} className="col-hide"></th>
            </tr>
          </thead>
          <tbody>
            {!grouped && visibleSignals.map((s, i) => (
              <SignalRow
                key={s.ticker}
                s={s}
                alt={i % 2 === 1}
                added={added}
                inUniverse={universe?.has(s.ticker) ?? false}
                isLoading={loadingTickers.has(s.ticker)}
                onNavigate={() => navigate(`/stock/${s.ticker}`)}
                onAdd={() => setAddingFor(s)}
                onRemove={() => handleRemoveTicker(s.ticker)}
              />
            ))}
            {grouped && groups.map(({ sector, rows }) => (
              <>
                <tr key={`sector-${sector}`} style={styles.sectorRow}>
                  <td colSpan={COL_WIDTHS.length} style={styles.sectorCell}>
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
                {rows.map((s, i) => (
                  <SignalRow
                    key={s.ticker}
                    s={s}
                    alt={i % 2 === 1}
                    added={added}
                    inUniverse={universe?.has(s.ticker) ?? false}
                    isLoading={loadingTickers.has(s.ticker)}
                    onNavigate={() => navigate(`/stock/${s.ticker}`)}
                    onAdd={() => setAddingFor(s)}
                    onRemove={() => handleRemoveTicker(s.ticker)}
                  />
                ))}
              </>
            ))}
          </tbody>
        </table>
      </div>}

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
  alt: boolean;
  added: Set<string>;
  inUniverse: boolean;
  isLoading: boolean;
  onNavigate: () => void;
  onAdd: () => void;
  onRemove: () => void;
}

function SignalRow({ s, alt, added, inUniverse, isLoading, onNavigate, onAdd, onRemove }: RowProps) {
  // Stop / target / R:R are a trade plan only for BUY or a pattern that formed; otherwise they are hypothetical
  const hasPlan = s.signal === 'BUY' || !!s.setup;
  return (
    <tr style={{ ...styles.row, background: alt ? 'var(--c-bg-zebra)' : undefined, opacity: isLoading ? 0.6 : 1 }} onClick={isLoading ? undefined : onNavigate}>
      <td style={styles.td}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ fontWeight: 600, color: 'var(--c-blue)' }}>{s.ticker}</span>
          {isLoading && <span style={styles.rowSpinner} />}
        </div>
        <div className="m-company">{s.companyName}</div>
      </td>
      <td className="col-hide" style={{ ...styles.td, color: 'var(--c-text)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={s.companyName}>
        {s.companyName}
      </td>
      <td style={styles.td}>
        <span style={{ ...styles.signalBadge, background: SIGNAL_COLOR[s.signal] }}>
          {s.signal}
        </span>
      </td>
      <td className="col-hide" style={{ ...styles.td, lineHeight: 1.4 }}>
        {s.entryType
          ? ENTRY_LABEL[s.entryType]
          : s.waitFor
            ? s.waitFor
            : <span style={{ color: 'var(--c-text-dim)' }}>—</span>
        }
      </td>
      <td style={styles.td}><ScoreMini score={s.score.total} /></td>
      <td style={{ ...styles.td, textAlign: 'right', color: 'var(--c-text)', fontWeight: 600 }}>${fmt(s.price)}</td>
      {hasPlan ? (
        <>
          <td className="col-hide" style={{ ...styles.td, textAlign: 'right', color: 'var(--c-red)', fontWeight: 600 }}>${fmt(s.stopLoss)}</td>
          <td className="col-hide" style={{ ...styles.td, textAlign: 'right', color: 'var(--c-green)', fontWeight: 600 }}>
            ${fmt(s.takeProfit)}
            {s.takeProfit2 && <div style={{ color: 'var(--c-green-2)', fontSize: 12, fontWeight: 500 }}>↑ ${fmt(s.takeProfit2)}</div>}
          </td>
          <td style={{ ...styles.td, textAlign: 'right', color: s.riskRewardRatio >= 1.95 ? 'var(--c-green)' : s.riskRewardRatio >= 1.4 ? 'var(--c-amber)' : 'var(--c-red)', fontSize: 13, fontWeight: 600 }}>
            {fmt(s.riskRewardRatio, 1)}x
          </td>
        </>
      ) : (
        <>
          <td className="col-hide" style={{ ...styles.td, textAlign: 'right', color: 'var(--c-text-dim)' }}>—</td>
          <td className="col-hide" style={{ ...styles.td, textAlign: 'right', color: 'var(--c-text-dim)' }}>—</td>
          <td style={{ ...styles.td, textAlign: 'right', color: 'var(--c-text-dim)' }}>—</td>
        </>
      )}
      <td className="col-hide" style={{ ...styles.td, color: 'var(--c-text-2)', fontSize: 13 }}>{s.sector}</td>
      <td className="col-hide" style={{ ...styles.td, whiteSpace: 'nowrap' }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', alignItems: 'center' }}>
          <div style={{ width: 70 }}>
            {added.has(s.ticker) ? (
              <span style={styles.addedBadge}>✓ Added</span>
            ) : (
              <button style={styles.addBtn} onClick={onAdd} title="Add to Positions">
                + Track
              </button>
            )}
          </div>
          {inUniverse && (
            <button style={styles.removeTickerBtn} onClick={onRemove} title="Remove from watchlist">
              ×
            </button>
          )}
        </div>
      </td>
    </tr>
  );
}

function ScoreMini({ score }: { score: number }) {
  const color = score >= 70 ? '#16a34a' : score >= 50 ? '#ca8a04' : '#6b7280';
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
      <div className="score-bar" style={{ width: 36, height: 6, background: 'var(--c-line)', borderRadius: 3, overflow: 'hidden' }}>
        <div style={{ width: `${Math.min(score, 100)}%`, height: '100%', background: color, borderRadius: 3 }} />
      </div>
      <span style={{ color, fontWeight: 700, fontSize: 13 }}>{score}</span>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  wrapper:   { overflowX: 'auto' },
  table:     { width: '100%', minWidth: COL_WIDTHS.reduce((a, b) => a + b, 0), tableLayout: 'fixed', borderCollapse: 'collapse', fontSize: 13 },
  headerRow: { background: 'var(--c-bg-head)' },
  th: {
    padding: '7px 10px',
    textAlign: 'left',
    color: 'var(--c-text-2)',
    fontWeight: 600,
    fontSize: 13,
    whiteSpace: 'nowrap',
  },
  // Строка-разделитель сектора
  sectorRow: {
    background: 'linear-gradient(90deg, var(--c-bg-row-alt2) 0%, var(--c-bg-page) 100%)',
    borderTop: '2px solid var(--c-line-menu)',
    borderBottom: '1px solid var(--c-line)',
  },
  sectorCell: {
    padding: '8px 12px',
    borderLeft: '3px solid var(--c-line-accent)',
    verticalAlign: 'middle',
  },
  sectorName: {
    color: 'var(--c-text-3)',
    fontWeight: 700,
    fontSize: 12,
    textTransform: 'uppercase',
    letterSpacing: 1.2,
    marginRight: 10,
  },
  sectorCount: {
    color: 'var(--c-text-4)',
    fontSize: 11,
    marginRight: 8,
  },
  sectorBuyBadge: {
    background: 'var(--c-green-bg)',
    color: 'var(--c-green)',
    padding: '2px 7px',
    borderRadius: 3,
    fontSize: 10,
    fontWeight: 700,
    letterSpacing: 0.5,
  },
  row: {
    cursor: 'pointer',
    transition: 'background 0.1s',
  },
  td: {
    padding: '5px 10px',
    color: 'var(--c-text-2)',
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
    border: '1px solid var(--c-line)',
    borderRadius: 4,
    color: 'var(--c-text-muted)',
    cursor: 'pointer',
    fontSize: 11,
    fontWeight: 600,
    whiteSpace: 'nowrap' as const,
  },
  addBtnBuy: {
    border: '1px solid var(--c-green-line)',
    color: 'var(--c-green)',
  },
  addedBadge: {
    fontSize: 11,
    color: 'var(--c-green-2)',
    fontWeight: 600,
  },
  viewBtn: {
    padding: '3px 10px',
    background: 'transparent',
    border: '1px solid var(--c-line)',
    borderRadius: 4,
    color: 'var(--c-text-faint)',
    cursor: 'pointer',
    fontSize: 11,
    fontWeight: 600,
  },
  viewBtnActive: {
    background: 'var(--c-bg-card)',
    border: '1px solid var(--c-line-hover)',
    color: 'var(--c-text-3)',
  },
  addInput: {
    background: 'var(--c-bg-card)',
    border: '1px solid var(--c-line)',
    borderRadius: 4,
    color: 'var(--c-text)',
    padding: '3px 8px',
    fontSize: 12,
    fontWeight: 600,
    outline: 'none',
    width: 110,
  },
  addTickerBtn: {
    padding: '3px 10px',
    background: 'var(--c-blue-bg)',
    border: '1px solid var(--c-blue-line)',
    borderRadius: 4,
    color: 'var(--c-blue)',
    cursor: 'pointer',
    fontSize: 11,
    fontWeight: 600,
  },
  removeTickerBtn: {
    background: 'none',
    border: '1px solid var(--c-red-line2)',
    borderRadius: 3,
    color: 'var(--c-red)',
    cursor: 'pointer',
    fontSize: 14,
    lineHeight: '1',
    padding: '1px 5px',
    fontWeight: 400,
  },
  rowSpinner: {
    display: 'inline-block',
    width: 10,
    height: 10,
    borderRadius: '50%',
    border: '2px solid #3b82f6',
    borderTopColor: 'transparent',
    animation: 'spin 0.8s linear infinite',
    flexShrink: 0,
  },
};
