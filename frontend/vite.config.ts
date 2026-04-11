import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/signals': 'http://localhost:3001',
      '/stock': 'http://localhost:3001',
      '/macro': 'http://localhost:3001',
      '/refresh-data': 'http://localhost:3001',
      '/screener': 'http://localhost:3001',
      '/positions': 'http://localhost:3001',
      '/backtest':  'http://localhost:3001',
    },
  },
});
