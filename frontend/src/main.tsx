import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';

const style = document.createElement('style');
style.textContent = `
  *, *::before, *::after { box-sizing: border-box; }
  body {
    margin: 0;
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Inter', sans-serif;
    background: #0f0f1a;
    color: #e2e8f0;
  }
  a { color: inherit; text-decoration: none; }
  table tr:hover { background: rgba(255,255,255,0.03); }
  @keyframes spin { to { transform: rotate(360deg); } }
`;
document.head.appendChild(style);

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
