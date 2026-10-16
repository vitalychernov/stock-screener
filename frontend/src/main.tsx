import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import './theme.css';

const style = document.createElement('style');
style.textContent = `
  *, *::before, *::after { box-sizing: border-box; }
  body {
    margin: 0;
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Inter', sans-serif;
    background: var(--c-bg-page);
    color: var(--c-text);
  }
  a { color: inherit; text-decoration: none; }
  table tr:hover { background: var(--row-hover); }
  @keyframes spin { to { transform: rotate(360deg); } }
`;
document.head.appendChild(style);

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
