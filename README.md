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
| Persistence | Neon PostgreSQL (prod) / JSON-файл (local) |

## Деплой

| Слой | Платформа |
|---|---|
| Backend | IONOS VPS + PM2 + nginx |
| Frontend | Vercel |
| База данных | Neon PostgreSQL |
| CI/CD | GitHub Actions (автодеплой при пуше в `backend/**`) |
| SSL | Let's Encrypt (certbot) |
| Домен | DuckDNS (`stock-screener-api.duckdns.org`) |

## Локальный запуск

### 1. Backend

```bash
cd backend
cp .env.example .env
# Заполни FRED_API_KEY, FINNHUB_API_KEY, APP_PASSWORD в .env
# DATABASE_URL не указывай — локально используется positions.json

npm install
npm run dev
```

Сервер стартует на `http://localhost:3001`.

### 2. Frontend

```bash
cd frontend
# Создай frontend/.env.local:
echo "VITE_API_URL=http://localhost:3001" > .env.local

npm install
npm run dev
```

Открыть `http://localhost:5173`

## Переменные окружения (backend)

| Переменная | Описание |
|---|---|
| `PORT` | Порт сервера (default: 3001) |
| `APP_PASSWORD` | Пароль для входа в UI |
| `FRED_API_KEY` | FRED API ключ |
| `FINNHUB_API_KEY` | Finnhub API ключ |
| `FINNHUB_API_KEY_2` | Второй Finnhub ключ (опционально) |
| `GROK_API_KEY` | xAI Grok API ключ |
| `GROQ_API_KEY` | Groq API ключ (fallback) |
| `DATABASE_URL` | Neon PostgreSQL URL (если не задан — используется файл) |

## Вкладки интерфейса

| Вкладка | Описание |
|---|---|
| **Watchlist** | Сигналы по настраиваемому universe (добавление/удаление тикеров через UI), обновляются в 21:30 UTC и 14:45 UTC |
| **Market Screener** | Автоматический запуск после Watchlist, тикеры из Finviz |
| **Positions** | Трекинг открытых позиций с P&L, R:R, dual TP и trailing stop |
| **Backtest** | Тестирование стратегии на исторических данных (1y / 2y, до 60 тикеров) |

## Логика сигналов

```
BUY  → fund.passesScreen = true
       AND score.total >= 70
       AND (BREAKOUT или PULLBACK или RECOVERY условие)

HOLD → score.total >= 65 AND fund.passesScreen

SKIP → иначе
```

Макро (VIX, SPX, HYG) влияет на **скор** (до 15 баллов), а не блокирует сигналы жёстко.

### BREAKOUT
- `close > 20d high` или `close > 50d high`
- объём `≥ 2× среднего` (подтверждение силы пробоя)
- `RSI < 75`

### PULLBACK
- `MA20 > MA50 > MA200` (все три MA выровнены вверх)
- цена в пределах 3% от MA20 или MA50
- `RSI 40–65`

### RECOVERY
- цена пересекла MA50 снизу вверх в последние 3 бара
- минимум 5 баров ниже MA50 в последних 20 (подтверждение коррекции)
- объём `≥ 1.2× среднего`
- `RSI 40–65`

### Фундаментальный фильтр
- ROE ≥ 5%
- Revenue Growth ≥ 5%
- Market Cap ≥ $1B
- Avg Volume ≥ 500K

### Макро-скоринг (до 15 баллов)
- VIX < 15 → +10 pts, < 20 → +7, < 25 → +4, ≥ 25 → +1
- SPX > MA200 → +3 pts
- HYG > MA50 → +2 pts
- Fed Rate и 10Y отслеживаются для отображения (не блокируют)

### Риск-менеджмент
- Stop Loss: структурный стоп за ближайший swing low (`swingLow − 0.3×ATR`)
- Take Profit 1: ближайшее сопротивление (`high63d − 0.2×ATR`)
- Take Profit 2: расширенная цель (`high52w − 0.2×ATR` или measured move)
- R:R отображается информационно (не фильтрует сигналы)

## Скоринг (0–105, практически 0–100)

| Блок | Макс | Критерии |
|---|---|---|
| Fundamentals | 32 | ROE, Revenue Growth, FCF Yield, Net Margin, EPS 5Y, D/E, Earnings Surprise |
| Valuation | 30 | P/E, P/B, P/S, Analyst Target Upside |
| Momentum | 28 | Price vs MA, RSI, Volume, RS vs SPX, RS vs Sector, RS Slope |
| Macro | 15 | VIX (0–10), SPX > MA200 (+3), HYG > MA50 (+2) |

## Бэктест

Результаты на 60 тикерах за 2 года (282 сделки):

| Метрика | Значение |
|---|---|
| Win Rate | 38.7% |
| Profit Factor | 1.27 |
| Avg Win | +8.91% |
| Avg Loss | −4.44% |
| Max Drawdown | −0.22% |

**Вывод:** стратегия имеет положительное математическое ожидание на фундаментально сильных акциях. Используется как фильтр отбора кандидатов, не механическая система.

## API Endpoints

| Method | Path | Описание |
|---|---|---|
| GET | `/health` | Health check (публичный) |
| GET | `/ping` | Uptime ping (публичный) |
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

## Структура проекта

```
stock-screener/
├── .github/workflows/deploy.yml        # CI/CD: автодеплой на VPS
├── backend/
│   ├── data/
│   │   └── positions.json              # Локальное хранилище позиций
│   └── src/
│       ├── cache/store.ts              # In-memory кэш
│       ├── config/index.ts             # Конфиг, пороги, universe
│       ├── jobs/
│       │   ├── refresh.job.ts          # Cron + watchlist pipeline
│       │   └── screener.job.ts         # Market screener pipeline
│       ├── routes/
│       │   ├── positions.route.ts      # CRUD позиций (DB/file)
│       │   ├── backtest.route.ts       # Бэктест endpoint
│       │   └── ...
│       └── services/
│           ├── macro.service.ts        # FRED + VIX
│           ├── fundamentals.service.ts # Finnhub API
│           ├── price.service.ts        # Yahoo Finance + индикаторы
│           ├── scoring.service.ts      # Скоринг 0–100
│           ├── signal.service.ts       # BUY/HOLD/SKIP + стопы/тейки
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
        └── types.ts
```

## Получить API ключи

- **FRED**: [fred.stlouisfed.org](https://fred.stlouisfed.org/docs/api/api_key.html) — бесплатно
- **Finnhub**: [finnhub.io](https://finnhub.io/) — free tier (60 req/min)
- **xAI Grok**: [console.x.ai](https://console.x.ai)
- **Groq**: [console.groq.com](https://console.groq.com) — бесплатный fallback
- **Neon DB**: [neon.tech](https://neon.tech) — free tier
