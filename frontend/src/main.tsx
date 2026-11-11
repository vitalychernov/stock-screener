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
    .macro-updated { flex-basis: 100%; text-align: left; }
    .macro-bar { padding: 10px 12px !important; }
    .macro-left { gap: 10px !important; justify-content: space-between; width: 100%; }
    .macro-right { width: 100%; }
    .macro-btn { flex: 1 1 0 !important; display: inline-flex !important; align-items: center; justify-content: center; text-align: center; white-space: nowrap; padding: 5px 6px !important; }
    .macro-10y { display: none !important; }
  }
  .m-company { display: none; }
  @media (max-width: 520px) {
    .col-hide { display: none !important; }
    .desktop-only { display: none !important; }
    .page-pad { padding-left: 8px !important; padding-right: 8px !important; }
    .signal-table { min-width: 560px !important; table-layout: auto !important; }
    .signal-table col { width: auto !important; }
    .signal-table td { white-space: nowrap; }
    .signal-table th:first-child, .signal-table td:first-child { position: sticky; left: 0; z-index: 1; background: var(--c-bg-page); }
    .signal-table th:first-child { background: var(--c-bg-head); }
    .signal-table tr.alt td:first-child { background: var(--c-bg-zebra); }
    .signal-table th, .signal-table td { padding: 6px 6px !important; }
    .signal-table td { font-size: 12px; }
    .signal-table th { font-size: 12px !important; }
    .score-bar { display: none !important; }
    .sticky-col { position: sticky; left: 0; z-index: 1; background: var(--row-bg, var(--c-bg-page)); }
    th.sticky-col { background: var(--c-bg-head); }
    .history-table td { white-space: nowrap; }
    .stat-days { width: 100% !important; table-layout: fixed !important; }
    .stat-days col { width: auto !important; }
    .pos-table { table-layout: auto !important; }
    .pos-table col { width: auto !important; }
    .signal-table td:nth-child(3) span { font-size: 10px !important; padding: 2px 6px !important; }
    .m-company { display: block; font-size: 11px; font-weight: 400; color: var(--c-text-dim); max-width: 80px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  }
  .history-table th, .history-table td { padding: 4px 24px 4px 10px !important; }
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
