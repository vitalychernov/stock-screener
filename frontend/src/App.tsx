import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { Dashboard } from './pages/Dashboard';
import { StockDetail } from './pages/StockDetail';
import { Login } from './pages/Login';
import { Logs } from './pages/Logs';
import { Funnel } from './pages/Funnel';

export function App() {
  return (
    <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Routes>
        <Route path="/" element={<Dashboard />} />
        <Route path="/stock/:ticker" element={<StockDetail />} />
        <Route path="/logs" element={<Logs />} />
        <Route path="/funnel" element={<Funnel />} />
        <Route path="/login" element={<Login onLogin={() => window.location.assign('/')} />} />
      </Routes>
    </BrowserRouter>
  );
}
