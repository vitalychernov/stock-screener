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
| `APP_PASSWORD` | Пароль для входа в UI (если не задан и нет `APP_PASSWORD_HASH` — вход отключён) |
| `APP_PASSWORD_HASH` | Хэш пароля вместо открытого `APP_PASSWORD` (приоритетнее), см. ниже |
| `AUTH_SECRET` | Секрет подписи токенов входа; без него все выходят из системы при каждом перезапуске |
| `CORS_ORIGINS` | Сайты, которым разрешено обращаться к API, через запятую (default: Vercel-сайт и `http://localhost:5173`) |
| `FRED_API_KEY` | FRED API ключ |
| `FINNHUB_API_KEY` | Finnhub API ключ |
| `FINNHUB_API_KEY_2` | Второй Finnhub ключ (опционально) |
| `GROK_API_KEY` | xAI Grok API ключ |
| `GROQ_API_KEY` | Groq API ключ (fallback) |
| `DATABASE_URL` | Neon PostgreSQL URL (если не задан — используется файл) |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | Бот и чат для уведомлений о сделках |
| `AUTO_TRADE` | `off` (default) или `paper` — авто-торговля на виртуальном счёте |
| `PAPER_CAPITAL` | Виртуальный капитал, USD (default: 10000) |
| `MAX_POSITIONS` | Максимум одновременных авто-позиций (default: 8) |
| `MAX_POSITION_PCT` | Максимальный размер одной позиции, % капитала (default: 20) |
| `REFRESH_CRON` | Расписание вечернего прогона, America/New_York (default: `0 17 * * 1-5`) |
| `PREMARKET_CRON` | Расписание проверки предмаркета по вечерним заявкам, America/New_York (default: `15 9 * * 1-5`) |
| `EXECUTE_CRON` | Расписание исполнения вечерней очереди, America/New_York (default: `40 9 * * 1-5`) |
| `MONITOR_CRON` | Расписание дневного мониторинга стопов и тейков, America/New_York (default: `*/30 10-15 * * 1-5`) |

## Paper trading (AUTO_TRADE=paper)

```
Вечерний прогон (17:00 ET): сигналы по закрытому бару, запись воронки, правило перед отчётом, trailing stop, очередь BUY
09:40 ET и каждые 30 мин: лимитные заявки (цена, при которой R:R ≥ 2) исполняются по открытию или по лимиту при касании минимумом дня
10:00-15:30 ET, каждые 30 мин: цены открытых авто-позиций, закрытие по STOP_LOSS / TAKE_PROFIT
```

- Позиции и сделки помечены `source: auto`, виртуальный капитал считается только по ним.
- Лимиты: макс. позиций, 2 в одном секторе, суммарный открытый риск 5%, пауза 5 дней после закрытия тикера.
- Заявки, пропущенные лимитами счёта, ведутся как теневые позиции (`source: shadow`) по тем же правилам, но вне капитала; сообщения по ним в Telegram помечены 👻; на странице позиций это блок **Shadow**.
- Отчёт в ближайшие 4 торговых дня: авто-позиция с прибылью меньше +1R закрывается, остальные получают стоп в безубыток.
- В Telegram приходят вечерние заявки на завтра (только прошедшие лимиты портфеля: количество, лимит, стоп, цель), в 9:15 ET итог по каждой заявке по цене предмаркета (выставлять / не выставлять / проверить самому), BUY, SELL и сдвиги trailing stop.
- `GET /funnel` — история ежедневной воронки отбора (сколько бумаг прошло каждый этап), все кандидаты дня со score ≥ 65 (с разбивкой score, ADX, уровнями и RS) и судьба каждой лимитной заявки (исполнена, пропущена с причиной, истекла).
- Страница **Statistics** (кнопка Stats вверху) — воронка по дням и паттернам, заявки с причинами пропуска; кнопка **Export** скачивает `stats-<дата>.json` (воронка, сделки, позиции) для разбора.
- Тема интерфейса: по умолчанию светлая, кнопка **Dark / Light** вверху (на странице входа в углу); выбор запоминается в браузере. Цвета заданы переменными в `frontend/src/theme.css` (светлые значения и тёмные — прежняя палитра).
- Страница **`/logs`** (кнопка Logs вверху) — последние ~2000 строк лога сервера с временем: заявки, покупки, пропуски с причиной, ошибки. Хранятся в памяти и сбрасываются при перезапуске; полная история — `pm2 logs` на сервере.

## Вход в приложение

- После ввода пароля выдаётся подписанный токен на 7 дней; кнопка **Sign out** отзывает его.
- 5 неверных паролей с одного IP блокируют вход на 15 минут.
- Если токен истёк или отозван, приложение само возвращает на страницу входа.

Хэш пароля для `APP_PASSWORD_HASH`:

```bash
node -e "const c=require('crypto');const s=c.randomBytes(16).toString('hex');console.log('scrypt\$'+s+'\$'+c.scryptSync(process.argv[1],s,64).toString('hex'))" 'ваш-пароль'
```

Секрет для `AUTH_SECRET`: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`

## Вкладки интерфейса

| Вкладка | Описание |
|---|---|
| **Watchlist** | Сигналы по настраиваемому universe (добавление/удаление тикеров через UI), обновляются в 17:00 ET (после закрытия), при старте сервера и по кнопке refresh |
| **Market Screener** | Автоматический запуск после Watchlist: S&P 500, ценовой префильтр, затем полный анализ кандидатов |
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
