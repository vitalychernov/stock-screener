import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const BACKEND = 'http://localhost:3001';

const proxyTarget = {
  target: BACKEND,
  changeOrigin: true,
  configure: (proxy: any) => {
    // Suppress ECONNREFUSED noise while backend is still starting up
    proxy.on('error', () => {});
  },
};

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/signals':      proxyTarget,
      '/stock':        proxyTarget,
      '/macro':        proxyTarget,
      '/refresh-data': proxyTarget,
      '/screener':     proxyTarget,
      '/positions':    proxyTarget,
      '/backtest':     proxyTarget,
    },
  },
});
