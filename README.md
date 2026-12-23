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
pnpm sync:engine
```

## Data integrations

Market data works with public Binance and Yahoo Finance endpoints plus the built-in deterministic sample provider. Supabase and Groq are optional and are only enabled when their environment variables are configured.

## Repository structure

- `src/app` — Next.js routes and API handlers
- `src/components` — application UI components
- `src/lib` — market data, charting, and server utilities
- `src/store` — application state
- `lightweight-charts` — bundled Lightweight Charts source and examples
