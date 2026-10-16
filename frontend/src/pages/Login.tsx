import { useState } from 'react';
import { ThemeToggle } from '../components/ThemeToggle';
import { setToken } from '../auth';

const BASE = import.meta.env.VITE_API_URL ?? '';

interface Props {
  onLogin: () => void;
}

export function Login({ onLogin }: Props) {
  const [password, setPassword] = useState('');
  const [error, setError]       = useState('');
  const [loading, setLoading]   = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await fetch(`${BASE}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setError(res.status === 429 ? (body.error ?? 'Too many attempts') : 'Invalid password');
        return;
      }
      const data = await res.json();
      setToken(data.token);
      onLogin();
    } catch {
      setError('Connection error');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={styles.page}>
      <ThemeToggle style={{ position: 'absolute', top: 16, right: 16 }} />
      <form style={styles.card} onSubmit={handleSubmit}>
        <h1 style={styles.title}>Stock Screener</h1>
        <input
          type="password"
          placeholder="Password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          style={styles.input}
          autoFocus
        />
        {error && <div style={styles.error}>{error}</div>}
        <button type="submit" disabled={loading} style={styles.button}>
          {loading ? 'Signing in...' : 'Sign in'}
        </button>
      </form>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: {
    minHeight: '100vh',
    background: 'var(--c-bg-page)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: {
    background: 'var(--c-bg-card)',
    border: '1px solid var(--c-line)',
    borderRadius: 8,
    padding: '32px 28px',
    width: 320,
    display: 'flex',
    flexDirection: 'column',
    gap: 12,
  },
  title: {
    margin: 0,
    fontSize: 20,
    fontWeight: 700,
    color: 'var(--c-text)',
    textAlign: 'center',
    marginBottom: 8,
  },
  input: {
    background: 'var(--c-bg-panel)',
    border: '1px solid var(--c-line)',
    borderRadius: 4,
    color: 'var(--c-text)',
    padding: '9px 12px',
    fontSize: 14,
    outline: 'none',
  },
  error: {
    color: 'var(--c-red)',
    fontSize: 13,
    textAlign: 'center',
  },
  button: {
    background: '#3b82f6',
    color: '#fff',
    border: 'none',
    borderRadius: 4,
    padding: '9px',
    fontSize: 14,
    fontWeight: 600,
    cursor: 'pointer',
    marginTop: 4,
  },
};
