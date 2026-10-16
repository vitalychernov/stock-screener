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
  @media (max-width: 520px) {
    .macro-right { flex-wrap: wrap; gap: 8px !important; }
    .macro-updated { flex-basis: 100%; }
  }
  .zebra-table tr:nth-child(even) { background: var(--c-bg-zebra); }
  .zebra-table td:first-child { padding-left: 8px !important; }
  .zebra-table td:last-child { padding-right: 8px !important; }
  @keyframes spin { to { transform: rotate(360deg); } }
`;
document.head.appendChild(style);

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
