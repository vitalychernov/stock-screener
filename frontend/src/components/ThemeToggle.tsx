import { setTheme, useTheme } from '../theme';

// Pill switch with a sun / moon knob (same idea as the theme switch on finviz.com)
export function ThemeToggle({ style }: { style?: React.CSSProperties }) {
  const theme = useTheme();
  const dark = theme === 'dark';
  return (
    <button
      role="switch"
      aria-checked={dark}
      aria-label="Dark theme"
      onClick={() => setTheme(dark ? 'light' : 'dark')}
      style={{ ...styles.track, ...style }}
      title={dark ? 'Switch to the light theme' : 'Switch to the dark theme'}
    >
      <span style={{ ...styles.knob, transform: dark ? 'translateX(24px)' : 'translateX(0)' }}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          {dark ? (
            <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
          ) : (
            <>
              <circle cx="12" cy="12" r="4" />
              <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
            </>
          )}
        </svg>
      </span>
    </button>
  );
}

const styles: Record<string, React.CSSProperties> = {
  track: {
    position: 'relative',
    width: 52,
    height: 28,
    padding: 2,
    background: 'var(--c-bg-card)',
    border: '1px solid var(--c-line-strong)',
    borderRadius: 14,
    cursor: 'pointer',
    display: 'inline-flex',
    alignItems: 'center',
    flexShrink: 0,
  },
  knob: {
    width: 22,
    height: 22,
    borderRadius: '50%',
    background: 'var(--c-bg-hover)',
    color: 'var(--c-text-3)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    transition: 'transform 0.18s ease',
  },
};
