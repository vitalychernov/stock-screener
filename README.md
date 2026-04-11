# Stock Screener — Signal Dashboard

Система торговых сигналов **BUY / HOLD / SKIP** на основе макро-режима, фундаментального анализа и технических паттернов. Включает трекинг позиций, автоматический скринер (Finviz) и бэктест стратегии на исторических данных.

## Стек

| Слой | Инструмент |
|---|---|
| Backend | Node.js + TypeScript + Express |
| Scheduling | node-cron |
| Macro data | FRED API + Yahoo Finance (VIX) |
| Fundamentals | Finnhub API |
| Price data | Yahoo Finance |
| Screener | Finviz (парсинг) |
| Frontend | React + Vite + TypeScript |
| State | Zustand |
| Persistence | JSON-файл (`backend/data/positions.json`) |

## Запуск

### 1. Backend

```bash
cd backend
cp .env.example .env
# Заполни FRED_API_KEY и FINNHUB_API_KEY в .env

npm install
npm run dev
```

Сервер стартует на `http://localhost:3001`.  
При старте автоматически запускается refresh watchlist → market screener.

### 2. Frontend

```bash
cd frontend
npm install
npm run dev
```

Открыть `http://localhost:5173`

## Вкладки интерфейса

| Вкладка | Описание |
|---|---|
| **Watchlist** | Сигналы по фиксированному universe (~65 тикеров), обновляются по крону в 6:00 |
| **Market Screener** | Автоматический запуск после Watchlist, тикеры из Finviz (все доступные) |
| **Positions** | Трекинг открытых позиций с P&L, exit-сигналами и сохранением между перезапусками |
| **Backtest** | Тестирование стратегии на исторических данных (1y / 2y, до 60 тикеров) |

## Логика сигналов

```
BUY  → macro.riskOn = true
       AND fund.passesScreen = true
       AND score.total >= 70
       AND (BREAKOUT или PULLBACK условие)

HOLD → score.total >= 50 AND fund.passesScreen

SKIP → иначе
```

### BREAKOUT
- `close > 20d high` или `close > 50d high`
- объём `≥ 2× среднего` (подтверждение силы пробоя)
- `RSI < 70`

### PULLBACK
- `MA20 > MA50 > MA200` (все три MA выровнены вверх)
- цена в пределах 3% от MA20 или MA50
- цена была выше MA20 хотя бы в одном из последних 5 баров (откат, а не пробой вниз)
- `RSI 45–58`

### Фундаментальный фильтр
- PE ≤ 20 **или** PE ниже медианы по сектору
- PB ≤ 3
- ROE ≥ 10%
- Revenue Growth ≥ 5%
- Market Cap ≥ $1B
- Avg Volume ≥ 500K

### Макро-фильтр
- VIX < 20
- Fed Rate изменение < 0.5% за 3 месяца
- 10Y Treasury изменение < 0.5%

### Риск-менеджмент
- Stop Loss: `entry − 2.0 × ATR`
- Take Profit: `entry + 4.0 × ATR` (R:R = 2:1)
- Position size: риск 1% портфеля на сделку

## Скоринг (0–100)

| Блок | Макс | Критерии |
|---|---|---|
| Fundamentals | 35 | ROE, Revenue Growth, FCF |
| Valuation | 20 | PE vs сектор, PB |
| Momentum | 25 | RSI, объём, паттерн входа |
| Macro | 20 | VIX, ставки |

## Бэктест

Результаты на 60 тикерах за 2 года (282 сделки):

| Метрика | Значение |
|---|---|
| Win Rate | 38.7% |
| Profit Factor | 1.27 |
| Avg Win | +8.91% |
| Avg Loss | −4.44% |
| Max Drawdown | −0.22% |

**Вывод:** стратегия имеет положительное математическое ожидание на фундаментально сильных акциях. Эффективнее используется как фильтр отбора кандидатов, а не механическая система.

## API Endpoints

| Method | Path | Описание |
|---|---|---|
| GET | `/signals` | Сигналы (фильтры: signal, sector, minScore, maxScore) |
| GET | `/stock/:ticker` | Данные по тикеру |
| GET | `/macro/status` | Текущий макро-режим |
| POST | `/refresh-data` | Запуск обновления watchlist |
| GET | `/screener/status` | Статус/результаты screener |
| POST | `/screener/run` | Ручной запуск screener |
| GET | `/positions` | Открытые позиции с P&L |
| POST | `/positions` | Добавить позицию |
| DELETE | `/positions/:ticker` | Удалить позицию |
| POST | `/backtest` | Запустить бэктест |
| GET | `/health` | Health check |

## Структура проекта

```
stock-screener/
├── backend/
│   ├── data/
│   │   └── positions.json              # Персистентное хранилище позиций
│   └── src/
│       ├── cache/store.ts              # In-memory кэш
│       ├── config/index.ts             # Конфиг, пороги, universe
│       ├── jobs/
│       │   ├── refresh.job.ts          # Cron + watchlist pipeline
│       │   └── screener.job.ts         # Market screener pipeline
│       ├── routes/
│       │   ├── positions.route.ts      # CRUD позиций
│       │   ├── backtest.route.ts       # Бэктест endpoint
│       │   └── ...
│       └── services/
│           ├── macro.service.ts        # FRED + VIX
│           ├── fundamentals.service.ts # Finnhub API
│           ├── price.service.ts        # Yahoo Finance + индикаторы + HH/HL uptrend
│           ├── scoring.service.ts      # Скоринг 0–100
│           ├── signal.service.ts       # BUY/HOLD/SKIP логика
│           ├── finviz.service.ts       # Finviz парсер
│           └── backtest.service.ts     # Бэктест движок
└── frontend/
    └── src/
        ├── api/client.ts
        ├── components/
        │   ├── SignalTable.tsx
        │   ├── ScreenerPanel.tsx
        │   ├── PositionsPanel.tsx
        │   └── BacktestPanel.tsx
        ├── pages/Dashboard.tsx
        ├── store/useStore.ts
        └── types.ts
```

## Получить API ключи

- **FRED**: [fred.stlouisfed.org](https://fred.stlouisfed.org/docs/api/api_key.html) — бесплатно
- **Finnhub**: [finnhub.io](https://finnhub.io/) — free tier (60 req/min)
