import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchLogs, LogLine } from '../api/client';
import { ThemeToggle } from '../components/ThemeToggle';

const LEVEL_COLOR: Record<LogLine['level'], string> = {
  info:  'var(--c-text-3)',
  warn:  'var(--c-amber)',
  error: 'var(--c-red)',
};

function fmtTime(iso: string) {
  return new Date(iso).toLocaleString('en-US', {
    month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
  });
}

export function Logs() {
  const [lines, setLines]   = useState<LogLine[]>([]);
  const [filter, setFilter] = useState('');
  const [auto, setAuto]     = useState(true);
  const [error, setError]   = useState<string | null>(null);

  const load = () => {
    fetchLogs()
      .then((d) => { setLines(d.lines); setError(null); })
      .catch((e) => setError(e.message));
  };

  useEffect(() => { load(); }, []);
  useEffect(() => {
    if (!auto) return;
    const id = setInterval(load, 10_000);
    return () => clearInterval(id);
  }, [auto]);

  const q = filter.trim().toLowerCase();
  const visible = lines.filter((l) => !q || l.msg.toLowerCase().includes(q)).reverse();

  return (
    <div style={styles.page}>
      <div style={styles.header}>
        <Link to="/" style={styles.back}>← Dashboard</Link>
        <h2 style={styles.title}>Server logs</h2>
        <input
          style={styles.input}
          placeholder="Filter, e.g. autotrade, SKIP, telegram, error"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
        <label style={styles.auto}>
          <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} /> auto-refresh 10s
        </label>
        <button style={styles.button} onClick={load}>Refresh</button>
        <ThemeToggle />
      </div>
      <div style={styles.meta}>
        Newest first · {visible.length} of {lines.length} lines · since the last server restart
      </div>
      {error && <div style={styles.error}>{error}</div>}
      <div style={styles.log}>
        {visible.map((l, i) => (
          <div key={i} style={styles.line}>
            <span style={styles.time}>{fmtTime(l.time)}</span>
            <span style={{ ...styles.msg, color: LEVEL_COLOR[l.level] }}>{l.msg}</span>
          </div>
        ))}
        {visible.length === 0 && !error && <div style={styles.empty}>No log lines.</div>}
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page:   { minHeight: '100vh', background: 'var(--c-bg-page)', color: 'var(--c-text)', padding: '16px 20px', fontFamily: 'Inter, system-ui, sans-serif' },
  header: { display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 8 },
  back:   { color: 'var(--c-blue)', textDecoration: 'none', fontSize: 13 },
  title:  { margin: 0, fontSize: 18, fontWeight: 700 },
  input:  { flex: '1 1 260px', background: 'var(--c-bg-panel)', border: '1px solid var(--c-line)', color: 'var(--c-text)', borderRadius: 6, padding: '6px 10px', fontSize: 13 },
  auto:   { fontSize: 12, color: 'var(--c-text-3)', display: 'flex', alignItems: 'center', gap: 4 },
  button: { padding: '5px 14px', background: '#3b82f6', color: '#fff', border: 'none', borderRadius: 6, cursor: 'pointer', fontSize: 13 },
  meta:   { fontSize: 11, color: 'var(--c-text-dim)', marginBottom: 8 },
  error:  { background: 'var(--c-red-bg)', border: '1px solid var(--c-red-line)', color: 'var(--c-red-2)', padding: '8px 12px', borderRadius: 6, marginBottom: 8, fontSize: 13 },
  log:    { background: 'var(--c-bg-sunken)', border: '1px solid var(--c-line-soft)', borderRadius: 8, padding: 10, fontFamily: 'ui-monospace, Menlo, Consolas, monospace', fontSize: 12 },
  line:   { display: 'flex', gap: 12, padding: '2px 0', borderBottom: '1px solid var(--c-line-soft)' },
  time:   { color: 'var(--c-text-faint)', whiteSpace: 'nowrap', flexShrink: 0 },
  msg:    { whiteSpace: 'pre-wrap', wordBreak: 'break-word' },
  empty:  { color: 'var(--c-text-faint)', padding: 20, textAlign: 'center' },
};
