import { useEffect, useState } from 'react';

export type Theme = 'light' | 'dark';

const KEY = 'theme';

export function getTheme(): Theme {
  try {
    return localStorage.getItem(KEY) === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function setTheme(theme: Theme) {
  document.documentElement.setAttribute('data-theme', theme);
  try { localStorage.setItem(KEY, theme); } catch { /* private mode: the choice just is not remembered */ }
  window.dispatchEvent(new Event('themechange'));
}

export function useTheme(): Theme {
  const [theme, setState] = useState<Theme>(getTheme);
  useEffect(() => {
    const onChange = () => setState(getTheme());
    window.addEventListener('themechange', onChange);
    return () => window.removeEventListener('themechange', onChange);
  }, []);
  return theme;
}

// Resolved value of a theme color, for places that cannot use CSS variables (the chart canvas)
export function themeColor(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(`--c-${name}`).trim();
}
