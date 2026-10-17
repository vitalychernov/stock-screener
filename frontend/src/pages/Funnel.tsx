import { Fragment, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchFunnel } from '../api/client';
import { FunnelEntry, SetupName, SetupStats } from '../types';

const SETUPS: { key: SetupName; label: string }[] = [
  { key: 'BREAKOUT', label: 'Пробой' },
  { key: 'PULLBACK', label: 'Откат' },
  { key: 'RECOVERY', label: 'Отскок' },
];

const emptyStats = (): SetupStats => ({ matched: 0, buy: 0, rr: 0, score: 0, earnings: 0, screen: 0 });

function totals(entries: FunnelEntry[]): Record<SetupName, SetupStats> {
  const out = { BREAKOUT: emptyStats(), PULLBACK: emptyStats(), RECOVERY: emptyStats() };
  for (const e of entries) {
    if (!e.setups) continue;
    for (const { key } of SETUPS) {
      for (const f of Object.keys(out[key]) as (keyof SetupStats)[]) out[key][f] += e.setups[key][f];
    }
  }
  return out;
}

const DAY_COLS: { w: number; hide?: boolean }[] = [
  { w: 110 }, { w: 60, hide: true }, { w: 150, hide: true }, { w: 90 }, { w: 140, hide: true }, { w: 80 }, { w: 170, hide: true },
];

function SetupTable({ data }: { data: Record<SetupName, SetupStats> }) {
  return (
    <div style={{ overflowX: 'auto' }}>
      <table style={styles.table} className="history-table stat-days">
        <thead>
          <tr style={styles.headerRow}>
            <th style={styles.th}>Паттерн</th>
            <th style={styles.th}>Подошло</th>
            <th style={styles.th}>BUY</th>
            <th style={styles.th}>R:R &lt; 2</th>
            <th style={styles.th} className="col-hide">Score</th>
            <th style={styles.th} className="col-hide">Отчёт</th>
            <th style={styles.th} className="col-hide">Фундамент</th>
          </tr>
        </thead>
        <tbody>
          {SETUPS.map(({ key, label }, i) => (
            <tr key={key} style={{ background: i % 2 === 1 ? 'var(--c-bg-zebra)' : undefined }}>
              <td style={{ ...styles.td, fontWeight: 600 }}>{label}</td>
              <td style={styles.td}>{data[key].matched}</td>
              <td style={{ ...styles.td, color: 'var(--c-green)', fontWeight: 600 }}>{data[key].buy}</td>
              <td style={styles.td}>{data[key].rr}</td>
              <td className="col-hide" style={styles.td}>{data[key].score}</td>
              <td className="col-hide" style={styles.td}>{data[key].earnings}</td>
              <td className="col-hide" style={styles.td}>{data[key].screen}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function useIsPhone() {
  const q = '(max-width: 520px)';
  const [phone, setPhone] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const m = window.matchMedia(q);
    const on = () => setPhone(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return phone;
}

export function Funnel() {
  const phone = useIsPhone();
  const [entries, setEntries] = useState<FunnelEntry[]>([]);
  const [open, setOpen]       = useState<string | null>(null);
  const [error, setError]     = useState<string | null>(null);

  useEffect(() => {
    fetchFunnel()
      .then((d) => setEntries([...d].reverse()))
      .catch((e) => setError(e.message));
  }, []);

  return (
    <div style={styles.page}>
      <div style={styles.header}>
        <Link to="/" style={styles.back}>← Dashboard</Link>
        <h2 style={styles.title}>Statistics</h2>
      </div>
      {error && <div style={styles.error}>{error}</div>}
      {entries.length === 0 && !error && <div style={styles.empty}>Пока нет записей.</div>}

      {entries.length > 0 && (
        <>
          <div style={styles.section}>Итого по паттернам · {entries.length} дн.</div>
          <SetupTable data={totals(entries)} />

          <div style={styles.section}>По дням</div>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ ...styles.table, tableLayout: 'fixed', width: DAY_COLS.reduce((sum, c) => sum + c.w, 0) }} className="history-table stat-days">
              <colgroup>
                {DAY_COLS.map((c, i) => <col key={i} style={{ width: c.w }} className={c.hide ? 'col-hide' : undefined} />)}
              </colgroup>
              <thead>
                <tr style={styles.headerRow}>
                  <th style={styles.th}>Дата</th>
                  <th style={styles.th} className="col-hide">VIX</th>
                  <th style={styles.th} className="col-hide">Проанализировано</th>
                  <th style={styles.th}>Сильных</th>
                  <th style={styles.th} className="col-hide">Из них R:R &lt; 2</th>
                  <th style={styles.th}>BUY</th>
                  <th style={styles.th} className="col-hide">Тикеры</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((e, i) => (
                  <Fragment key={e.date}>
                    <tr
                      style={{ background: i % 2 === 1 ? 'var(--c-bg-zebra)' : undefined, cursor: 'pointer' }}
                      onClick={() => setOpen(open === e.date ? null : e.date)}
                    >
                      <td style={{ ...styles.td, color: 'var(--c-blue)', fontWeight: 600 }}>{e.date}</td>
                      <td className="col-hide" style={{ ...styles.td, color: e.riskOn ? undefined : 'var(--c-red)' }}>{e.vix}</td>
                      <td className="col-hide" style={styles.td}>{e.analyzed}</td>
                      <td style={styles.td}>{e.strong}</td>
                      <td className="col-hide" style={styles.td}>{e.strongRrBelow2}</td>
                      <td style={{ ...styles.td, color: e.buy ? 'var(--c-green)' : undefined, fontWeight: 600 }}>{e.buy}<div className="m-company">{e.buys.join(', ')}</div></td>
                      <td className="col-hide" style={styles.td}>{e.buys.join(', ') || '—'}</td>
                    </tr>
                    {open === e.date && (
                      <tr>
                        <td colSpan={phone ? 3 : 7} style={styles.detail}>
                          {e.setups && <SetupTable data={e.setups} />}
                          <div style={styles.section}>Ближе всего к входу</div>
                          {e.nearMisses.length === 0 && <div style={styles.empty}>—</div>}
                          <div className="near-wrap">
                            {e.nearMisses.map((m) => (
                              <div key={m.ticker} style={styles.near} >
                                <b>{m.ticker}</b><span className="col-hide"> · {m.sector} · Score {m.score}</span> · R:R {m.rr}x{m.waitFor ? ` · ${m.waitFor}` : ''}
                              </div>
                            ))}
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page:      { minHeight: '100vh', background: 'var(--c-bg-page)', color: 'var(--c-text)', padding: '16px 20px', fontFamily: 'Inter, system-ui, sans-serif' },
  header:    { display: 'flex', alignItems: 'center', gap: 12, marginBottom: 8 },
  back:      { color: 'var(--c-blue)', textDecoration: 'none', fontSize: 13 },
  title:     { margin: 0, fontSize: 18, fontWeight: 700 },
  section:   { fontSize: 13, fontWeight: 600, color: 'var(--c-text-3)', margin: '16px 0 6px' },
  table:     { width: 'auto', maxWidth: '100%', borderCollapse: 'collapse', fontSize: 13 },
  headerRow: { background: 'var(--c-bg-head)' },
  th:        { padding: '6px 10px', textAlign: 'left', fontWeight: 600, fontSize: 12, color: 'var(--c-text-3)', whiteSpace: 'nowrap' },
  td:        { padding: '6px 10px', whiteSpace: 'nowrap' },
  detail:    { padding: '4px 10px 12px', background: 'var(--c-bg-panel)' },
  near:      { fontSize: 12, padding: '2px 0', color: 'var(--c-text-2)', whiteSpace: 'nowrap' },
  error:     { background: 'var(--c-red-bg)', border: '1px solid var(--c-red-line)', color: 'var(--c-red-2)', padding: '8px 12px', borderRadius: 6, marginBottom: 8, fontSize: 13 },
  empty:     { color: 'var(--c-text-faint)', padding: 12, fontSize: 13 },
};
