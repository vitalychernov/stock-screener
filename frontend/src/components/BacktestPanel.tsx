import { useState } from 'react';
import { BacktestResult, BacktestStats, BacktestTrade, TickerBacktestResult } from '../types';
import { runBacktest } from '../api/client';

const DEFAULT_TICKERS = ['AAPL', 'MSFT', 'NVDA', 'JPM', 'GOOGL'];

const FULL_UNIVERSE = [
  'AAPL','MSFT','GOOGL','AMZN','NVDA','META','TSLA','AVGO',
  'JPM','BAC','WFC','GS','MS','V','MA','AXP','C',
  'UNH','JNJ','LLY','ABBV','MRK','TMO','ABT','AMGN','GILD','BMY',
  'WMT','HD','COST','PG','KO','PEP','MCD','NKE','SBUX',
  'XOM','CVX','COP',
  'CAT','HON','UPS','BA','GE',
  'CSCO','INTC','AMD','QCOM','TXN','IBM','ADBE','CRM','NOW','INTU',
  'NFLX','DIS','T','VZ',
  'LIN','NEE',
];

const EXIT_COLOR: Record<string, string> = {
  TAKE_PROFIT:          '#22c55e',
  STOP_LOSS:            '#ef4444',
  STRUCTURAL_BREAKDOWN: '#f87171',
  END_OF_DATA:          '#6b7280',
};

const EXIT_LABEL: Record<string, string> = {
  TAKE_PROFIT:          'Take Profit',
  STOP_LOSS:            'Stop Loss',
  STRUCTURAL_BREAKDOWN: 'Breakdown',
  END_OF_DATA:          'End of Data',
};

function fmt(n: number, d = 2) { return n.toFixed(d); }
function pct(n: number) { return `${n >= 0 ? '+' : ''}${fmt(n)}%`; }
function fmtMoney(n: number) { return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }

function EquityCurve({ trades }: { trades: BacktestTrade[] }) {
  if (trades.length === 0) return null;

  // Build cumulative P&L points
  const points: number[] = [0];
  for (const t of trades) points.push(points[points.length - 1] + t.pnlPct);

  const W = 600, H = 120, PAD = { top: 12, right: 12, bottom: 20, left: 44 };
  const innerW = W - PAD.left - PAD.right;
  const innerH = H - PAD.top - PAD.bottom;

  const minY = Math.min(0, ...points);
  const maxY = Math.max(0, ...points);
  const rangeY = maxY - minY || 1;

  const toX = (i: number) => PAD.left + (i / (points.length - 1)) * innerW;
  const toY = (v: number) => PAD.top + innerH - ((v - minY) / rangeY) * innerH;

  const pathD = points.map((v, i) => `${i === 0 ? 'M' : 'L'}${toX(i).toFixed(1)},${toY(v).toFixed(1)}`).join(' ');
  const zeroY = toY(0);
  const endY  = toY(points[points.length - 1]);
  const finalPnl = points[points.length - 1];
  const lineColor = finalPnl >= 0 ? '#22c55e' : '#ef4444';

  // Fill area under/over zero
  const fillPath = `${pathD} L${toX(points.length - 1).toFixed(1)},${zeroY.toFixed(1)} L${toX(0).toFixed(1)},${zeroY.toFixed(1)} Z`;

  // Axis labels
  const axisLabels = [minY, 0, maxY].filter((v, i, a) => a.indexOf(v) === i);

  return (
    <div style={styles.curveWrapper}>
      <div style={styles.curveHeader}>
        <span style={styles.curveTitle}>Equity Curve (cumulative P&L %)</span>
        <span style={{ fontSize: 18, fontWeight: 700, color: lineColor }}>{pct(finalPnl)}</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', maxWidth: W, display: 'block' }}>
        {/* Zero line */}
        <line x1={PAD.left} y1={zeroY} x2={W - PAD.right} y2={zeroY} stroke="#2d2d3d" strokeWidth={1} />
        {/* Fill */}
        <path d={fillPath} fill={lineColor} fillOpacity={0.12} />
        {/* Line */}
        <path d={pathD} fill="none" stroke={lineColor} strokeWidth={1.5} />
        {/* End dot */}
        <circle cx={toX(points.length - 1)} cy={endY} r={3} fill={lineColor} />
        {/* Y-axis labels */}
        {axisLabels.map((v) => (
          <text key={v} x={PAD.left - 4} y={toY(v) + 4} textAnchor="end" fontSize={9} fill="#666">
            {v >= 0 ? '+' : ''}{fmt(v, 1)}%
          </text>
        ))}
        {/* Trade count markers */}
        {[0, Math.floor(points.length / 2), points.length - 1].map((idx) => (
          <text key={idx} x={toX(idx)} y={H - 4} textAnchor="middle" fontSize={9} fill="#555">
            #{idx}
          </text>
        ))}
      </svg>
    </div>
  );
}

function ExitBreakdown({ trades }: { trades: BacktestTrade[] }) {
  if (trades.length === 0) return null;

  const byReason = {
    TAKE_PROFIT:          trades.filter((t) => t.exitReason === 'TAKE_PROFIT'),
    STOP_LOSS:            trades.filter((t) => t.exitReason === 'STOP_LOSS'),
    STRUCTURAL_BREAKDOWN: trades.filter((t) => t.exitReason === 'STRUCTURAL_BREAKDOWN'),
    END_OF_DATA:          trades.filter((t) => t.exitReason === 'END_OF_DATA'),
  };

  const avgHoldWin  = trades.filter((t) => t.pnlPct > 0).reduce((s, t) => s + t.holdingDays, 0) / (trades.filter((t) => t.pnlPct > 0).length || 1);
  const avgHoldLoss = trades.filter((t) => t.pnlPct <= 0).reduce((s, t) => s + t.holdingDays, 0) / (trades.filter((t) => t.pnlPct <= 0).length || 1);

  return (
    <div style={diagBox}>
      <div style={diagTitle}>Диагностика</div>
      <div style={diagGrid}>
        {Object.entries(byReason).map(([reason, list]) => {
          const avgPnl = list.length ? list.reduce((s, t) => s + t.pnlPct, 0) / list.length : 0;
          const pct    = trades.length ? ((list.length / trades.length) * 100).toFixed(0) : '0';
          return (
            <div key={reason} style={diagCard}>
              <span style={{ ...diagBadge, background: EXIT_COLOR[reason] }}>{EXIT_LABEL[reason]}</span>
              <span style={diagCount}>{list.length} <span style={{ color: '#555' }}>({pct}%)</span></span>
              <span style={{ fontSize: 11, color: avgPnl >= 0 ? '#86efac' : '#f87171' }}>
                avg {avgPnl >= 0 ? '+' : ''}{avgPnl.toFixed(1)}%
              </span>
            </div>
          );
        })}
      </div>
      <div style={{ fontSize: 12, color: '#666', marginTop: 8, display: 'flex', gap: 20 }}>
        <span>Avg hold <span style={{ color: '#86efac' }}>winning</span>: {avgHoldWin.toFixed(0)}d</span>
        <span>Avg hold <span style={{ color: '#f87171' }}>losing</span>: {avgHoldLoss.toFixed(0)}d</span>
      </div>
    </div>
  );
}

const diagBox:   React.CSSProperties = { background: '#161626', border: '1px solid #2d2d3d', borderRadius: 8, padding: '10px 14px', marginTop: 10 };
const diagTitle: React.CSSProperties = { fontSize: 11, color: '#666', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 8 };
const diagGrid:  React.CSSProperties = { display: 'flex', gap: 10, flexWrap: 'wrap' };
const diagCard:  React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: 4, minWidth: 110 };
const diagBadge: React.CSSProperties = { padding: '2px 7px', borderRadius: 3, fontSize: 11, fontWeight: 700, color: '#fff', width: 'fit-content' };
const diagCount: React.CSSProperties = { fontSize: 16, fontWeight: 700, color: '#e2e8f0' };

function StatCard({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <div style={styles.statCard}>
      <div style={styles.statLabel}>{label}</div>
      <div style={{ ...styles.statValue, color: color ?? '#e2e8f0' }}>{value}</div>
    </div>
  );
}

function StatsRow({ stats, title, trades }: { stats: BacktestStats; title: string; trades: BacktestTrade[] }) {
  const rrColor = stats.winRate >= 50 ? '#86efac' : '#f87171';

  // Dollar-based totals (same formula as TradesTable tfoot)
  const totalCostAll  = trades.reduce((s, t) => s + Math.floor(TRADE_SIZE / t.entryPrice) * t.entryPrice, 0);
  const totalGainAll  = trades.reduce((s, t) => s + Math.floor(TRADE_SIZE / t.entryPrice) * (t.exitPrice - t.entryPrice), 0);
  const totalGainPct  = totalCostAll > 0 ? (totalGainAll / totalCostAll) * 100 : 0;
  const pnlColor      = totalGainAll >= 0 ? '#86efac' : '#f87171';

  return (
    <div style={styles.statsBlock}>
      <div style={styles.statsTitle}>{title}</div>
      {/* Prominent P&L banner */}
      <div style={{ ...styles.pnlBanner, borderColor: pnlColor }}>
        <div style={{ display: 'flex', gap: 28, alignItems: 'flex-end' }}>
          <div>
            <div style={styles.pnlLabel}>Total Gain $</div>
            <div style={{ ...styles.pnlValue, color: pnlColor }}>
              {totalGainAll >= 0 ? '+' : ''}${fmtMoney(Math.abs(totalGainAll))}
            </div>
          </div>
          <div>
            <div style={styles.pnlLabel}>Total Gain %</div>
            <div style={{ ...styles.pnlValue, fontSize: 22, color: pnlColor }}>
              {totalGainPct >= 0 ? '+' : ''}{fmt(totalGainPct)}%
            </div>
          </div>
        </div>
        <div style={styles.pnlSub}>
          <span>{stats.wins}W / {stats.losses}L</span>
          <span style={{ color: rrColor }}>Win Rate {stats.winRate}%</span>
          <span>PF {fmt(stats.profitFactor)}</span>
          <span style={{ color: '#f59e0b' }}>DD -{fmt(stats.maxDrawdownPct)}%</span>
        </div>
      </div>
      <div style={styles.statsGrid}>
        <StatCard label="Trades"       value={String(stats.totalTrades)} />
        <StatCard label="Win Rate"     value={`${stats.winRate}%`}           color={rrColor} />
        <StatCard label="Avg Win"      value={pct(stats.avgWinPct)}          color="#86efac" />
        <StatCard label="Avg Loss"     value={`-${fmt(stats.avgLossPct)}%`}  color="#f87171" />
        <StatCard label="Profit Factor" value={fmt(stats.profitFactor)}      color={stats.profitFactor >= 1.5 ? '#86efac' : '#f87171'} />
        <StatCard label="Max Drawdown" value={`-${fmt(stats.maxDrawdownPct)}%`} color="#f59e0b" />
        <StatCard label="Breakout W%"  value={`${stats.breakoutWinRate}% (${stats.breakoutTrades})`} />
        <StatCard label="Pullback W%"  value={`${stats.pullbackWinRate}% (${stats.pullbackTrades})`} />
      </div>
      <ExitBreakdown trades={trades} />
    </div>
  );
}

const TRADE_SIZE = 1000; // fixed $1,000 per trade

function TradesTable({ trades }: { trades: BacktestTrade[] }) {
  const [expanded, setExpanded] = useState(false);

  // Derived values per trade
  const rows = trades.map((t) => {
    const shares      = Math.floor(TRADE_SIZE / t.entryPrice);
    const totalCost   = shares * t.entryPrice;
    const marketValue = shares * t.exitPrice;
    const gainDollar  = marketValue - totalCost;
    return { ...t, shares, totalCost, marketValue, gainDollar };
  });

  // Summary totals across all trades
  const totalCostAll    = rows.reduce((s, r) => s + r.totalCost,   0);
  const totalMarketAll  = rows.reduce((s, r) => s + r.marketValue, 0);
  const totalGainAll    = totalMarketAll - totalCostAll;
  const totalGainPctAll = totalCostAll > 0 ? (totalGainAll / totalCostAll) * 100 : 0;

  const shownRows = expanded ? rows : rows.slice(0, 10);

  return (
    <div style={{ marginTop: 12 }}>
      <div style={{ overflowX: 'auto' }}>
        <table style={styles.table}>
          <thead>
            <tr style={styles.headerRow}>
              <th style={styles.th}>#</th>
              <th style={styles.th}>Ticker</th>
              <th style={styles.th}>Type</th>
              <th style={styles.th}>Entry Date</th>
              <th style={{ ...styles.th, textAlign: 'right' }}>Shares</th>
              <th style={{ ...styles.th, textAlign: 'right' }}>Cost/Share</th>
              <th style={styles.th}>Exit Date</th>
              <th style={{ ...styles.th, textAlign: 'right' }}>Exit $</th>
              <th style={{ ...styles.th, textAlign: 'right' }}>Total Cost</th>
              <th style={{ ...styles.th, textAlign: 'right' }}>Market Value</th>
              <th style={{ ...styles.th, textAlign: 'right' }}>Total Gain $</th>
              <th style={{ ...styles.th, textAlign: 'right' }}>Total Gain %</th>
              <th style={styles.th}>Days</th>
              <th style={styles.th}>Exit Reason</th>
            </tr>
          </thead>
          <tbody>
            {shownRows.map((t, i) => {
              const gainColor = t.gainDollar >= 0 ? '#86efac' : '#f87171';
              return (
                <tr key={i} style={styles.row}>
                  <td style={{ ...styles.td, color: '#555', fontSize: 12 }}>{i + 1}</td>
                  <td style={{ ...styles.td, fontWeight: 700, color: '#e2e8f0' }}>{t.ticker}</td>
                  <td style={{ ...styles.td, color: t.entryType === 'BREAKOUT' ? '#60a5fa' : '#a78bfa', fontSize: 11, fontWeight: 700 }}>
                    {t.entryType}
                  </td>
                  <td style={{ ...styles.td, color: '#888', fontSize: 12 }}>{t.entryDate}</td>
                  <td style={{ ...styles.td, textAlign: 'right' }}>{t.shares}</td>
                  <td style={{ ...styles.td, textAlign: 'right' }}>${fmt(t.entryPrice)}</td>
                  <td style={{ ...styles.td, color: '#888', fontSize: 12 }}>{t.exitDate}</td>
                  <td style={{ ...styles.td, textAlign: 'right' }}>${fmt(t.exitPrice)}</td>
                  <td style={{ ...styles.td, textAlign: 'right', color: '#888' }}>
                    ${fmtMoney(t.totalCost)}
                  </td>
                  <td style={{ ...styles.td, textAlign: 'right' }}>
                    ${fmtMoney(t.marketValue)}
                  </td>
                  <td style={{ ...styles.td, textAlign: 'right', fontWeight: 700, color: gainColor }}>
                    {t.gainDollar >= 0 ? '+' : ''}${fmtMoney(Math.abs(t.gainDollar))}
                  </td>
                  <td style={{ ...styles.td, textAlign: 'right', fontWeight: 700, color: gainColor }}>
                    {pct(t.pnlPct)}
                  </td>
                  <td style={{ ...styles.td, color: '#888' }}>{t.holdingDays}d</td>
                  <td style={styles.td}>
                    <span style={{ ...styles.badge, background: EXIT_COLOR[t.exitReason] }}>
                      {EXIT_LABEL[t.exitReason]}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr style={styles.summaryRow}>
              <td colSpan={8} style={styles.summaryLabel}>
                Summary: {trades.length} trades × ~${TRADE_SIZE} each
              </td>
              <td style={{ ...styles.summaryCell, textAlign: 'right' }}>${fmtMoney(totalCostAll)}</td>
              <td style={{ ...styles.summaryCell, textAlign: 'right' }}>${fmtMoney(totalMarketAll)}</td>
              <td style={{
                ...styles.summaryCell, textAlign: 'right', fontWeight: 700,
                color: totalGainAll >= 0 ? '#86efac' : '#f87171',
              }}>
                {totalGainAll >= 0 ? '+' : ''}${fmtMoney(Math.abs(totalGainAll))}
              </td>
              <td style={{
                ...styles.summaryCell, textAlign: 'right', fontWeight: 700,
                color: totalGainPctAll >= 0 ? '#86efac' : '#f87171',
              }}>
                {totalGainPctAll >= 0 ? '+' : ''}{fmt(totalGainPctAll)}%
              </td>
              <td colSpan={2} />
            </tr>
          </tfoot>
        </table>
      </div>
      {trades.length > 10 && (
        <button style={styles.expandBtn} onClick={() => setExpanded(!expanded)}>
          {expanded ? 'Show less' : `Show all ${trades.length} trades`}
        </button>
      )}
    </div>
  );
}

export function BacktestPanel() {
  const [tickers, setTickers]       = useState(DEFAULT_TICKERS.join(', '));
  const [period, setPeriod]         = useState<'1y' | '2y'>('2y');
  const [macroFilter, setMacro]     = useState(true);
  const [result, setResult]         = useState<BacktestResult | null>(null);
  const [loading, setLoading]       = useState(false);
  const [error, setError]           = useState<string | null>(null);
  const [activeTab, setActiveTab]   = useState<string>('combined');

  const handleRun = async () => {
    const parsed = tickers.split(/[,\s]+/).map((t) => t.trim().toUpperCase()).filter(Boolean);
    if (!parsed.length) { setError('Enter at least one ticker'); return; }
    setError(null);
    setLoading(true);
    setResult(null);
    try {
      const r = await runBacktest({ tickers: parsed, period, macroFilter });
      setResult(r);
      setActiveTab('combined');
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  const allTrades = result?.tickers.flatMap((r) => r.trades) ?? [];

  return (
    <div style={styles.container}>
      <div style={styles.header}>
        <div>
          <h2 style={styles.title}>Backtest</h2>
          <p style={styles.subtitle}>
            Simulate Breakout &amp; Pullback signals on historical data. Applies fundamental filter (same as main strategy).
          </p>
        </div>
      </div>

      {/* Controls */}
      <div style={styles.controls}>
        <div style={styles.controlField}>
          <label style={styles.controlLabel}>Tickers (comma-separated)</label>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <input
              style={styles.tickerInput}
              value={tickers}
              onChange={(e) => setTickers(e.target.value)}
              placeholder="AAPL, MSFT, NVDA"
            />
            <button
              style={styles.universeBtn}
              onClick={() => setTickers(FULL_UNIVERSE.join(', '))}
              title="Load full universe (~60 tickers)"
            >
              Full Universe
            </button>
          </div>
        </div>
        <div style={styles.controlField}>
          <label style={styles.controlLabel}>Period</label>
          <div style={styles.radioGroup}>
            {(['1y', '2y'] as const).map((p) => (
              <label key={p} style={styles.radioLabel}>
                <input type="radio" checked={period === p} onChange={() => setPeriod(p)} />
                {p}
              </label>
            ))}
          </div>
        </div>
        <div style={styles.controlField}>
          <label style={styles.controlLabel}>Macro Filter (VIX &lt; 20)</label>
          <label style={styles.toggle}>
            <input type="checkbox" checked={macroFilter} onChange={(e) => setMacro(e.target.checked)} />
            <span style={{ color: macroFilter ? '#86efac' : '#888' }}>{macroFilter ? 'ON' : 'OFF'}</span>
          </label>
        </div>
        <button style={{ ...styles.runBtn, opacity: loading ? 0.6 : 1 }} onClick={handleRun} disabled={loading}>
          {loading ? 'Running...' : 'Run Backtest'}
        </button>
      </div>

      {error && <div style={styles.error}>{error}</div>}

      {loading && (
        <div style={styles.progress}>
          <div style={styles.spinner} />
          <span>Fetching historical data and simulating trades...</span>
        </div>
      )}

      {result && (
        <>
          {/* Tabs — only show tickers with actual trades */}
          <div style={styles.tabs}>
            <button
              style={{ ...styles.tab, ...(activeTab === 'combined' ? styles.tabActive : {}) }}
              onClick={() => setActiveTab('combined')}
            >
              Combined
            </button>
            {result.tickers.filter((r) => !r.skipped && r.trades.length > 0).map((r) => (
              <button
                key={r.ticker}
                style={{ ...styles.tab, ...(activeTab === r.ticker ? styles.tabActive : {}) }}
                onClick={() => setActiveTab(r.ticker)}
              >
                {r.ticker}
                <span style={{ ...styles.tabCount, color: r.stats.winRate >= 50 ? '#86efac' : '#f87171' }}>
                  {r.stats.winRate}%
                </span>
              </button>
            ))}
          </div>

          {activeTab === 'combined' && (
            <>
              <StatsRow stats={result.combined} title={`All ${result.tickers.length} tickers combined`} trades={allTrades} />
              <TradesTable trades={allTrades} />
            </>
          )}

          {result.tickers.map((r) => activeTab === r.ticker && (
            <div key={r.ticker}>
              {r.skipped ? (
                <div style={styles.skippedBox}>
                  <span style={styles.skippedTitle}>Filtered out — fundamentals did not pass</span>
                  <span style={styles.skippedReason}>{r.skipReason}</span>
                </div>
              ) : r.trades.length === 0 ? (
                <div style={styles.empty}>No trades found for {r.ticker} with these settings.</div>
              ) : (
                <>
                  <StatsRow stats={r.stats} title={r.ticker} trades={r.trades} />
                  <TradesTable trades={r.trades} />
                </>
              )}
            </div>
          ))}
        </>
      )}

      {!result && !loading && (
        <div style={styles.empty}>
          Configure tickers and period above, then click <strong>Run Backtest</strong>.
          <br />
          <span style={{ fontSize: 12, color: '#555', marginTop: 8, display: 'block' }}>
            Note: only technical signals are tested (Breakout/Pullback). Fundamental screening is assumed to pass.
          </span>
        </div>
      )}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container:    { padding: '16px 20px' },
  header:       { marginBottom: 16 },
  title:        { margin: 0, fontSize: 18, fontWeight: 700, color: '#e2e8f0' },
  subtitle:     { margin: '4px 0 0', fontSize: 12, color: '#666', maxWidth: 560 },
  controls:     { display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'flex-end', background: '#1e1e2e', border: '1px solid #2d2d3d', borderRadius: 8, padding: 14, marginBottom: 16 },
  controlField: { display: 'flex', flexDirection: 'column', gap: 6 },
  controlLabel: { fontSize: 11, color: '#888', textTransform: 'uppercase', letterSpacing: 0.5 },
  tickerInput:  { background: '#0f0f1a', border: '1px solid #2d2d3d', color: '#e2e8f0', borderRadius: 4, padding: '6px 10px', fontSize: 13, width: 220 },
  universeBtn:  { padding: '6px 12px', background: '#1e1e2e', border: '1px solid #3d3d5c', color: '#94a3b8', borderRadius: 4, cursor: 'pointer', fontSize: 12, whiteSpace: 'nowrap' as const },
  radioGroup:   { display: 'flex', gap: 12 },
  radioLabel:   { display: 'flex', alignItems: 'center', gap: 5, color: '#cbd5e1', fontSize: 13, cursor: 'pointer' },
  toggle:       { display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13 },
  runBtn:       { padding: '8px 20px', background: '#7c3aed', color: '#fff', border: 'none', borderRadius: 6, cursor: 'pointer', fontSize: 13, fontWeight: 600, alignSelf: 'flex-end' },
  error:        { background: '#3b0a0a', border: '1px solid #7f1d1d', color: '#fca5a5', padding: '10px 14px', borderRadius: 6, marginBottom: 12, fontSize: 13 },
  progress:     { display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', background: '#1e1e2e', border: '1px solid #2d2d3d', borderRadius: 6, marginBottom: 12, color: '#94a3b8', fontSize: 13 },
  spinner:      { width: 14, height: 14, borderRadius: '50%', border: '2px solid #7c3aed', borderTopColor: 'transparent', animation: 'spin 0.8s linear infinite', flexShrink: 0 },
  meta:         { fontSize: 12, color: '#888', marginBottom: 12 },
  tabs:         { display: 'flex', gap: 2, borderBottom: '1px solid #2d2d3d', marginBottom: 16, flexWrap: 'wrap' },
  tab:          { padding: '8px 14px', background: 'transparent', border: 'none', borderBottom: '2px solid transparent', color: '#666', cursor: 'pointer', fontSize: 13, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 },
  tabActive:    { color: '#7c3aed', borderBottomColor: '#7c3aed' },
  tabCount:     { fontSize: 11, fontWeight: 700 },
  statsBlock:   { marginBottom: 16 },
  statsTitle:   { fontSize: 12, color: '#888', marginBottom: 8, textTransform: 'uppercase', letterSpacing: 0.5 },
  pnlBanner:    { display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: '#161626', border: '1px solid', borderRadius: 8, padding: '12px 16px', marginBottom: 12, flexWrap: 'wrap', gap: 8 },
  pnlLabel:     { fontSize: 11, color: '#888', textTransform: 'uppercase', letterSpacing: 0.5 },
  pnlValue:     { fontSize: 28, fontWeight: 800, lineHeight: 1.1 },
  pnlSub:       { display: 'flex', gap: 16, fontSize: 13, color: '#888', flexWrap: 'wrap' },
  statsGrid:    { display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 12 },
  curveWrapper: { background: '#161626', border: '1px solid #2d2d3d', borderRadius: 8, padding: '10px 14px', marginTop: 4 },
  curveHeader:  { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  curveTitle:   { fontSize: 11, color: '#666', textTransform: 'uppercase', letterSpacing: 0.5 },
  statCard:     { background: '#1e1e2e', border: '1px solid #2d2d3d', borderRadius: 6, padding: '10px 14px', minWidth: 110 },
  statLabel:    { fontSize: 10, color: '#666', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 4 },
  statValue:    { fontSize: 18, fontWeight: 700 },
  table:        { width: '100%', borderCollapse: 'collapse', fontSize: 13 },
  headerRow:    { borderBottom: '1px solid #2d2d3d' },
  th:           { padding: '8px 12px', textAlign: 'left', color: '#888', fontSize: 11, textTransform: 'uppercase', fontWeight: 600, whiteSpace: 'nowrap' },
  row:          { borderBottom: '1px solid #1e1e2e' },
  td:           { padding: '10px 12px', color: '#cbd5e1', verticalAlign: 'middle', whiteSpace: 'nowrap' },
  badge:        { padding: '2px 7px', borderRadius: 3, fontSize: 11, fontWeight: 700, color: '#fff' },
  summaryRow:   { borderTop: '2px solid #2d2d3d', background: '#161626' },
  summaryLabel: { padding: '10px 12px', color: '#888', fontSize: 12, fontWeight: 600 },
  summaryCell:  { padding: '10px 12px', color: '#cbd5e1', fontSize: 13 },
  expandBtn:    { marginTop: 8, background: 'transparent', border: '1px solid #2d2d3d', color: '#888', borderRadius: 4, padding: '5px 12px', cursor: 'pointer', fontSize: 12 },
  empty:        { padding: '40px 20px', color: '#555', textAlign: 'center' as const, fontSize: 14, lineHeight: '1.6' },
  skippedBox:   { display: 'flex', flexDirection: 'column' as const, gap: 6, padding: '16px 20px', background: '#1a1500', border: '1px solid #92400e', borderRadius: 8, marginTop: 8 },
  skippedTitle: { color: '#f59e0b', fontWeight: 700, fontSize: 13 },
  skippedReason:{ color: '#888', fontSize: 12 },
};
