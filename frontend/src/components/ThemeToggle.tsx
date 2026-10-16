import { setTheme, useTheme } from '../theme';

export function ThemeToggle({ style }: { style?: React.CSSProperties }) {
  const theme = useTheme();
  return (
    <button
      onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
      style={{ ...styles.button, ...style }}
      title={theme === 'light' ? 'Switch to the dark theme' : 'Switch to the light theme'}
    >
      {theme === 'light' ? 'Dark' : 'Light'}
    </button>
  );
}

const styles: Record<string, React.CSSProperties> = {
  button: {
    padding: '5px 12px',
    background: 'transparent',
    color: 'var(--c-text-3)',
    border: '1px solid var(--c-line-strong)',
    borderRadius: 6,
    cursor: 'pointer',
    fontSize: 13,
  },
};
