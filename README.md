# Stock Screener — Signal Dashboard

MVP stock signal system: **BUY / HOLD / SKIP** на основе макро-режима, фундаментала и техники.

## Стек

| Слой | Инструмент |
|---|---|
| Backend | Node.js + TypeScript + Express |
| Scheduling | node-cron |
| Macro data | FRED API |
| Fundamentals | Financial Modeling Prep API |
| Price data | Yahoo Finance (бесплатно) |
| Frontend | React + Vite + TypeScript |
| Charts | TradingView lightweight-charts |
| State | Zustand |

## Запуск

### 1. Backend

```bash
cd backend
cp .env.example .env
# Заполни FRED_API_KEY и FMP_API_KEY в .env

npm install
npm run dev
```

Сервер стартует на `http://localhost:3001`  
При старте автоматически запускается первый refresh всего universe.

### 2. Frontend

```bash
cd frontend
npm install
npm run dev
```

Открыть `http://localhost:5173`

## API Endpoints

| Method | Path | Description |
|---|---|---|
| GET | `/signals` | Все сигналы (фильтры: signal, sector, minScore, maxScore) |
| GET | `/stock/:ticker` | Данные по конкретному тикеру |
| GET | `/macro/status` | Текущий макро-режим |
| POST | `/refresh-data` | Ручной запуск обновления данных |
| GET | `/health` | Health check |

### Пример ответа `/signals`

```json
{
  "count": 12,
  "lastRefresh": "2026-04-10T06:00:00.000Z",
  "signals": [
    {
      "ticker": "NVDA",
      "companyName": "NVIDIA Corporation",
      "sector": "Technology",
      "signal": "BUY",
      "entryType": "BREAKOUT",
      "score": { "fundamentals": 35, "valuation": 20, "momentum": 18, "macro": 8, "total": 81 },
      "price": 875.40,
      "stopLoss": 831.12,
      "takeProfit": 963.16,
      "riskRewardRatio": 2.0,
      "reasons": ["Risk ON: VIX=14.2", "ROE: 42.1%", "Volume spike: 1.8x avg"],
      "updatedAt": "2026-04-10T06:00:00.000Z"
    }
  ]
}
```

## Логика сигналов

```
BUY if:
  macro.riskOn = true
  AND fund.passesScreen = true
  AND score.total >= 70
  AND (breakout OR pullback condition)

HOLD if:
  score.total >= 50 AND fund.passesScreen

SKIP otherwise
```

### Breakout
- price > 20d high OR price > 50d high
- volume > 1.5x average
- RSI < 70

### Pullback
- MA20 > MA50 (uptrend)
- price within 3% of MA20 or MA50
- RSI between 40–55

## Universe

45 тикеров из S&P 500 (AAPL, MSFT, NVDA, GOOGL...). Список в `backend/src/config/index.ts`.

## Структура проекта

```
stock-screener/
├── backend/
│   └── src/
│       ├── cache/store.ts          # In-memory кэш
│       ├── config/index.ts         # Конфиг + universe
│       ├── jobs/refresh.job.ts     # Cron обновление данных
│       ├── routes/                 # Express роуты
│       ├── services/
│       │   ├── macro.service.ts    # FRED + Yahoo VIX
│       │   ├── fundamentals.service.ts  # FMP API
│       │   ├── price.service.ts    # Yahoo Finance + индикаторы
│       │   ├── scoring.service.ts  # Скоринг 0–100
│       │   └── signal.service.ts   # BUY/HOLD/SKIP логика
│       └── types/index.ts
└── frontend/
    └── src/
        ├── api/client.ts           # HTTP клиент
        ├── components/             # MacroBar, SignalTable, Charts
        ├── pages/                  # Dashboard, StockDetail
        ├── store/useStore.ts       # Zustand store
        └── types.ts
```

## Получить API ключи

- **FRED**: [fred.stlouisfed.org](https://fred.stlouisfed.org/docs/api/api_key.html) — бесплатно
- **FMP**: [financialmodelingprep.com](https://site.financialmodelingprep.com/) — free tier (250 req/day)
