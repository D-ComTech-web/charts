# Vantick Trading Platform

Vantick is a web-based trading workspace for charts, market scanning, alerts, trade journaling, analytics, and backtesting. It combines a Next.js application with a bundled `lightweight-charts` source tree.

## Features

- Interactive candlestick and market charts
- Watchlists and market scanning
- Alerts and notifications
- Trade journal and analytics
- AI-assisted trading tools
- Backtesting workspace
- Optional Supabase authentication and cloud sync

## Getting started

```bash
pnpm install
cp .env.example .env.local
pnpm dev
```

Open `http://localhost:3000`.

The app runs in local workspace mode without API credentials. Optional Supabase, Groq, and cron integrations are described in `.env.example`.

## Scripts

```bash
pnpm dev
pnpm build
pnpm typecheck
pnpm test
pnpm build:engine   # optional: build the vendored lightweight-charts fork and copy its dist
pnpm sync:engine
```

`pnpm dev` and `pnpm build` use the published `lightweight-charts@5.4.0` package. The vendored fork in
`lightweight-charts/` is kept for plugin/reference work; `pnpm build:engine` (or `pnpm sync:engine`) builds it
and copies its `dist/` into `node_modules` when you want to run against fork changes.

## Data integrations

Market data works with public Binance and Yahoo Finance endpoints plus the built-in deterministic sample provider. Supabase and Groq are optional and are only enabled when their environment variables are configured.

## Repository structure

- `src/app` — Next.js routes and API handlers
- `src/components` — application UI components
- `src/lib` — market data, charting, and server utilities
- `src/store` — application state
- `lightweight-charts` — bundled Lightweight Charts source and examples
