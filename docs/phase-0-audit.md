# Vantick — Phase 0 Repository & Documentation Audit

Audit date: 2026-12-24  
Repository: `Dcom-Tech/charts` (checked out at commit `aac15c4`, branch `main` at audit start)  
Audit branch: `docs/phase-0-audit` (report only — no application code was modified)  
Auditor: v0 (Phase 0)

This document is the Phase 0 deliverable for the multi-phase directive that turns this repository into a complete
professional trading terminal. It is based on reading the actual repository source (≈23,600 lines under `src/`,
plus `supabase/`, `scripts/`, `lightweight-charts/` and config), the existing reference document
`docs/slk-radar-reference.md`, the official TradingView Advanced Charts and Lightweight Charts documentation,
and the public SLK Radar interface only (no private source or algorithms were claimed or accessed).

Status vocabulary used throughout:

| Status | Meaning |
| --- | --- |
| **Working** | Implemented; verified by code read and, where applicable, typecheck/tests passing. |
| **Partial** | Works for a subset of the directive scope, or has meaningful gaps/edge cases. |
| **Broken** | Code exists but fails its stated contract, has a correctness/consistency defect, or a documented capability is not actually wired. |
| **Missing** | No implementation in the repository. |
| **Blocked (external)** | A safe integration boundary can be built, but live activation needs a credential, subscription, licence or scheduler not present in the repo/workspace. |

---

## 1. Executive summary

Vantick is a substantial, genuinely functional single-codebase trading workspace built on Next.js 16 (App Router),
React 19, TypeScript, Tailwind v4, Zustand (persist), TanStack Query, Supabase (optional auth/Postgres/Storage),
Zod and Vitest, with Lightweight Charts 5.4 used as the sole chart engine. The previous redesign phase (documented
in `docs/slk-radar-reference.md`) already delivered a credible SLK-style chart workspace: light/dark sloped tokens,
full-viewport `/charts` workspace, tab bar, toolbar, 48 px drawing rail, right icon rail, watchlist dock, 14 drawing
tools, 12 indicators, deterministic SMC structure overlays, multi-slot layouts, and a client-side bar replay.

However, large parts of the directive are not implemented at all (Volume Profile, custom-indicator sandbox boundary,
stateful multi-timeframe bias scanner, WebSocket streaming, Twelve Data / Deriv providers, economic calendar,
Telegram and other notification channels, dedicated replay engine with leakage tests, backtest expansion, broader
analytics, security headers/CSP, browser/E2E tests). A few implemented pieces have real defects (cron scheduling not
configured while UI claims it is; cloud sync full-replace can erase server-written alert events and state; signed
journal screenshot URLs expire after 7 days; a provider capability note claims WebSocket candles that do not exist).

Baseline verification performed for this audit:

| Check | Result |
| --- | --- |
| `pnpm typecheck` (`tsc --noEmit`) | Pass (no diagnostics) |
| `pnpm test` (`vitest run`) | Pass — 4 files, 58 tests (structure 11, indicators 20, alerts 16, performance 11) |
| Production build (`pnpm build`) | Not run in Phase 0. `build` runs `build:engine` first, which requires building the in-repo `lightweight-charts/` fork; the fork has no built `dist/` in this checkout. Treat fresh-checkout build reproducibility as an open risk to verify in Phase 1/14. |
| Browser verification | Not performed in Phase 0 (documentation-only phase). |

Environment note (names only, no secret values printed): the chat-linked project's environment inventory exposes
`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET`,
`GROQ_API_KEY`, `GROQ_MODEL`, `NEXT_PUBLIC_DEV_SUPABASE_REDIRECT_URL`. Connected integration: **Vercel AI Gateway**
(no Supabase marketplace integration is connected to the chat). At audit time the local
`.env.development.local` contained only `VERCEL_OIDC_TOKEN` and `NEXT_PUBLIC_DEV_SUPABASE_REDIRECT_URL`, so live
Supabase/Groq/cron behaviour could not be verified from the workspace and is reported as "configured by name only".

---

## 2. Repository map (source of truth)

### 2.1 Stack and scripts (`package.json`)

- Next.js `16.5.3`, React `19.3.1`, TypeScript `5.9`, Tailwind `4.3` (`@tailwindcss/postcss`), Zustand `5.1`,
  TanStack Query `5.108`, `@supabase/supabase-js` `2.121`, Zod `4.6`, `lightweight-charts` `^5.4.0`, `lucide-react`,
  `geist` font package, Vitest `5.1` (node environment only).
- Scripts: `dev`, `build:engine` (`pnpm --dir lightweight-charts build:prod && node scripts/prepare-chart-engine.mjs`),
  `build` (`build:engine` then `next build`), `start`, `typecheck`, `test`, `test:watch`, `sync:engine`.
- No linter script, no E2E test runner, no component test environment (`vitest.config.ts` includes
  `src/**/*.test.ts`, `environment: "node"`).

### 2.2 Chart engine packaging (important nuance)

- `package.json` depends on `"lightweight-charts": "^5.4.0"`, and `node_modules/lightweight-charts` resolves to the
  pnpm registry package (`node_modules/.pnpm/lightweight-charts@5.4.0`). The installed typings/runtime include
  `IChartApi.takeScreenshot` and the app uses it.
- The repository also vendors a full Lightweight Charts source tree at `lightweight-charts/` (≈2,692 tracked files,
  version `5.4.0`, with `src/plugins/` including `image-watermark`, `series-markers`, `up-down-markers-plugin`,
  `pane-primitive-wrapper`, `text-watermark`, and `plugin-examples` / `indicator-examples`). It has **no built
  `dist/`** in this checkout.
- `scripts/prepare-chart-engine.mjs` copies `lightweight-charts/dist` into the installed package when the paths are
  not the same real directory. `scripts/sync-chart-engine.mjs` comments say the dependency should be
  `file:./lightweight-charts` and defaults its source to a developer-local Windows path
  (`C:\Users\desmo\Desktop\charts\lightweight-charts`). This differs from the actual `package.json` semver spec.
- Consequence: the app currently runs the published 5.4.0 build; the in-repo fork is not what `pnpm dev` consumes
  unless `build:engine` is executed. This must be made deterministic before relying on fork-only features or
  plugins. The app does **not** currently use LWC plugin primitives; overlays are an SVG layer positioned over the
  chart (see §4.2 / §4.4).

### 2.3 Routes

- Public: `/` (dark marketing landing, `src/app/page.tsx`), `/login`, `/signup`, `/reset-password`,
  `/auth/callback` (Supabase code exchange), `/not-found`.
- App shell routes under `src/app/(app)/`: `/dashboard`, `/charts` (bypasses shell chrome in
  `src/components/app-shell.tsx`), `/scanner`, `/intelligence`, `/watchlist`, `/alerts`, `/journal`, `/performance`,
  `/backtesting`, `/assistant`, `/settings`, `/profile`.
- API routes: `/api/ai`, `/api/alerts/evaluate`, `/api/market/candles`, `/api/market/instruments`,
  `/api/market/quotes`, `/api/scanner`.

### 2.4 Server and integrations

- `src/lib/server/http.ts` — fixed-window in-memory rate limiter, `clientIp` (from `x-forwarded-for` /
  `x-real-ip`), `jsonError`, `rateLimitResponse`, `serverEnv`.
- `src/lib/server/supabase-admin.ts` — service-role Supabase client created only on the server, used by the alert
  cron route. Falls back between `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_URL`.
- `src/lib/cloud/supabase.ts` — browser client factory; `src/lib/cloud/data-service.ts` — full-replace pull/push
  for preferences, watchlists, chart layouts, drawings, scanner presets, alerts + events, journal trades, AI
  conversations/messages; `uploadJournalScreenshot` to private bucket with 7-day signed URL.
- `src/components/sync-bridge.tsx` — pushes/pulls domains on auth and local store changes; `src/store/sync.ts`
  holds status.
- `supabase/migrations/0001_init.sql` — the single migration (details in §4.17).

### 2.5 State stores (`src/store/`)

| Store | Persisted key | Purpose |
| --- | --- | --- |
| `chart.ts` | `vantick.chart.v1` (v2) | Layout 1–4, 4 slots, active slot, indicators, appearance, SMC flags, active tool, magnet, keep-drawing, drawings map, undo/redo history (in-memory), saved layouts (max 30) |
| `watchlist.ts` | `vantick.watchlists.v1` | Lists and items, notes, reorder, active list |
| `alerts.ts` | `vantick.alerts.v1` | Alert rules and last 200 events |
| `scanner.ts` | `vantick.scanner.v1` | Scanner presets |
| `preferences.ts` | `vantick.preferences.v1` | Theme (default light), default market/timeframe, poll interval, compact numbers, reduce motion, confirm delete, notifications, SMC default, onboarding |
| `journal.ts` | `vantick.journal.v1` | Trades with derived P&L/R:R |
| `ai.ts` | persisted key (conversations) | AI conversations/messages |
| `sync.ts` | not persisted | Sync status |

All data is local-first (localStorage via Zustand persist) and optionally mirrored to Supabase per domain.

### 2.6 Libraries (`src/lib/`)

| File | Role |
| --- | --- |
| `types.ts` | `Timeframe` (10), `TIMEFRAMES`, `ProviderId` (`binance`/`yahoo`/`demo`), `DataStatus`, `Candle`, `Instrument`, `Quote`, guards |
| `indicators.ts` | 12 indicator definitions + pure calculations (`sma`, `ema`, `rsi`, `atr`, `bollinger`, `macd`, `stochastic`, `vwap`, `supertrend`, `ichimoku`, `fibonacci`), `computeIndicator`, `latestIndicatorSnapshot` |
| `structure.ts` | Deterministic SMC/ICT structure engine: causal pivots, labels, BOS/CHoCH, FVG/iFVG, order blocks/breakers, liquidity pools/sweeps, dealing range, `analyzeMultiTimeframe` |
| `scanner.ts` | Deterministic checklist score (-10..10), `evaluateScan`, `scanSymbols` |
| `alerts.ts` | 14 alert condition types and edge-triggered `evaluateAlert` |
| `backtest.ts` | Long-only single-position backtester (3 strategies) |
| `performance.ts` | Trade P&L, R:R, metrics, equity curve, breakdown helpers |
| `ai-context.ts` | Deterministic AI context builder + system prompt |
| `format.ts` | `fmtPrice`, `fmtPct`, `fmtMoney`, `fmtDateTime`, `uid`, `cls` |
| `market/providers.ts` | Binance REST, Yahoo Finance chart endpoint, deterministic demo provider, in-process cache wrapper |
| `market/aggregate.ts`, `market/cache.ts`, `market/instruments.ts` | Timeframe aggregation, TTL cache with in-flight dedupe, curated instrument catalog (24 Binance, 26 Yahoo, 4 demo) |
| `client/api.ts`, `client/queries.ts` | Typed fetch helpers + React Query hooks (`useCandles`, `useQuotes`, `useScanner`), polling policy |
| `client/crosshair-bus.ts`, `chart-registry.ts`, `backup.ts`, `journal-io.ts` | Crosshair mirroring, snapshot registry, backup export/import, journal import/export |
| `format`, `client/toast.ts`, `client/image.ts` | UI utilities |

### 2.7 Key components

- Chart: `src/components/chart/PriceChart.tsx` (chart build/apply, drawing interaction, SMC overlay, legend, zoom
  controls, snapshot), `ChartPane.tsx` (per-slot data query + replay truncation), `ChartPageClient.tsx` (workspace
  chrome, modals, replay bar, SMC settings, appearance, layouts), `ChartSidePanel.tsx` (IndicatorManager,
  WatchlistPanel, ObjectsPanel, StructurePanel, AlertsPanel, AiPanel), `drawing-shapes.tsx` (SVG renderers),
  `palette.ts`.
- Other: `app-shell.tsx`, `command-palette.tsx`, `alerts-client.tsx`, `alert-monitor.tsx`,
  `assistant-client.tsx`, `intelligence-client.tsx`, `journal-client.tsx`, `equity-chart.tsx`,
  `instrument-picker.tsx`, `instrument-icon.tsx`, `auth-provider.tsx`, `sync-bridge.tsx`, `ui.tsx`, `providers.tsx`.
- Pages: dashboard, scanner, performance, watchlist, backtesting, settings, profile, alerts, journal, assistant,
  intelligence (some pages are server components wrapping client components).

### 2.8 Tests

`src/lib/structure.test.ts` (11), `src/lib/indicators.test.ts` (20), `src/lib/alerts.test.ts` (16),
`src/lib/performance.test.ts` (11). Total 58, all passing. No other test files exist.

### 2.9 Official references consulted

- TradingView Advanced Charts docs: UI Map, Drawings, Indicators, Customization, Configuration
  (`tradingview.com/charting-library-docs/...`).
- Lightweight Charts docs: API, plugin intro, plugin catalog (`tradingview.github.io/lightweight-charts/docs/...`).
  Plugins let developers add custom series (`addCustomSeries`), series primitives (`ISeriesApi.attachPrimitive`) and
  pane primitives (`IPaneApi.attachPrimitive`). The repo's overlays currently use a DOM SVG layer rather than LWC
  primitives; both are valid approaches, but primitives are the chart-native path if the directive later requires
  pixel-aligned/zoomable drawings and volume profile rendering inside the chart canvas.
- SLK Radar public interface: measured in `docs/slk-radar-reference.md` (tokens, geometry, interactions). No private
  algorithms or source were assumed. The directive's SLK-style areas (stateful MTF bias scanner, bias alerts, news,
  lot size) must be designed from public observable behaviour only and from deterministic data this repo already has.

---

## 3. What already works (verified)

1. **Design tokens and shell** — light/dark zinc + `#2962ff` tokens in `src/app/globals.css`; default light theme via
   `data-theme` script in `src/app/layout.tsx`; Geist local font package; dark landing page; `/charts` full-bleed
   (AppShell checks `pathname === "/charts"`); non-chart pages keep a shell with sync/theme/command palette.
2. **Chart workspace** — `/charts` renders a tab bar, toolbar (symbol picker, add-to-watchlist, bar replay,
   indicators, save layout, theme toggle, inline timeframes + "All timeframes" popover, layout menu, chart type
   menu, snapshot, settings, fullscreen, account menu), 48 px drawing rail, right icon rail, dockable side panel,
   and mobile bottom toolbar. Five chart types (candles, bars, line, area, baseline), 10 timeframes, zoom in/out,
   reset, Auto. Deep links accept legacy `provider/symbol/timeframe` and SLK-style `feed`/`tf` aliases.
3. **Chart rendering** — `PriceChart` builds via `createChart`, supports multi-pane oscillator indicators, volume
   overlay, legend with OHLC/change/provider status, watermark, crosshair mirroring via `crosshair-bus`, resize
   handling, load/error/retry states, and PNG snapshot compositing chart canvas + SVG overlay.
4. **Drawings** — 14 tools (`trend`, `ray`, `extended`, `horizontal`, `vertical`, `channel`, `rect`, `fib`,
   `fibExt`, `text`, `arrow`, `long`, `short`, `measure`), click-to-place with live preview, selection, handle and
   body dragging, magnet snap to OHLC, keep-drawing mode, undo/redo (40 steps), Esc/Delete keyboard handling,
   `ObjectsPanel` for colour/width/text/R:R/lock/hide/delete, persistence keyed by
   `provider:symbol:timeframe`, cloud sync row, disabled during replay.
5. **Indicators** — 12 real, tested indicators computed identically on client, server (AI context) and scanner;
   add/remove/toggle/params with bounds; overlays vs oscillator panes; levels for RSI/Stochastic/MACD; Fibonacci
   price lines; 20 unit tests.
6. **SMC/ICT engine** — deterministic, causal structure analysis (explicitly documented as non-LLM) wired to chart
   overlay toggles (`SmcOverlay`), Structure dock panel, scanner, intelligence, alert conditions and AI context.
   11 unit tests. Overlays include swings/labels, BOS/CHoCH, FVG/iFVG, order blocks/breakers, liquidity/sweeps,
   dealing range premium/discount.
7. **Market data (REST)** — Binance public klines/ticker with host fallback, Yahoo Finance chart endpoint with host
   fallback and 2h/4h aggregation, and an explicitly labelled deterministic sample provider (never presented as
   live). Curated instrument catalog, symbol validation, in-process TTL cache + in-flight dedupe, per-IP rate
   limits, React Query polling with stale times and retries. Quotes and candles routes return provider status.
8. **Instrument picker / search** — modal with provider tabs, search over curated catalog, asset class labels,
   icons.
9. **Watchlists** — local CRUD lists/items with duplicate guard, notes, reorder, default lists, dedicated page and
   chart dock panel, live quotes via `useQuotes`, open chart/intelligence/alert actions, cloud sync.
10. **Multi-chart layouts** — 1–4 slots, grid layout classes, per-slot instrument/timeframe, active-slot ring,
    synced crosshairs, tab bar over visible slots with "+" adding a slot (up to 4), saved layouts (max 30) with
    restore/delete and cloud sync.
11. **Alerts (client-side)** — 14 conditions, edge-triggered deterministic evaluator with unit tests, rule CRUD
    with edit/pause/delete, event log (200), browser notification + toast, 30 s `AlertMonitor` while a tab is open,
    chart dock quick-create, cloud sync.
12. **Scanner** — `/api/scanner` deterministic checklist over up to 30 symbols per provider/timeframe, presets,
    filters (bias/min score), table actions to chart/intelligence/alert/AI, methodology disclosure.
13. **Intelligence** — per-symbol report with `evaluateScan`, structure breakdown, multi-timeframe alignment using
    `analyzeMultiTimeframe`, higher timeframe fetches, deep links.
14. **Backtesting** — 3 long-only strategies, next-bar-open fills, fees/slippage, stop/target intrabar logic, equity
    curve, trade list, metrics, input validation, honest disclaimer on page and in engine.
15. **Journal & performance** — trade CRUD with derived P&L/R:R, tags, notes, emotions, screenshot upload (Supabase
    private bucket with local fallback), import/export, link to chart/intelligence, metrics, equity curve,
    breakdowns; 11 tests.
16. **AI assistant** — server-only Groq streaming proxy with Zod validation, per-IP rate limit, context size cap,
    grounding system prompt, deterministic context package (instrument, data-quality note, indicators, structure,
    higher timeframes, drawings), chart dock AI panel and full `/assistant` page, conversation persistence/cloud,
    deep links. No secrets in client code; no eval/new Function anywhere in `src/`.
17. **Auth & cloud** — Supabase email/password auth flows (`/login`, `/signup`, `/reset-password`,
    `/auth/callback`), auth provider, profile page, settings diagnostics, local-first stores with cloud sync,
    service-role client isolated to server.
18. **Database schema + RLS** — 15 tables created in `0001_init.sql`: profiles, user_preferences, watchlists,
    watchlist_items, chart_layouts, chart_drawings, indicator_presets, scanner_presets, alerts, alert_events,
    journal_trades, journal_attachments, ai_conversations, ai_messages; RLS enabled on every user-owned table with
    owner-only policies; profile trigger; private `journal-screenshots` bucket and storage policies; check
    constraints on providers/directions/status/bias.
19. **Backup** — export/import of preferences, watchlists, trades, alerts/events, scanner presets, AI conversations,
    chart config/drawings/layouts (`lib/client/backup.ts`).
20. **Local SEO/metadata** — root metadata/viewport/theme-color, per-page titles (charts confirmed).

---

## 4. Broken or incomplete implementations (defects)

Ordered by impact. "Broken" means the shipped code or copy does not match its contract.

1. **Server-side alert cron is not scheduled anywhere in the repo (Broken).** `src/app/api/alerts/evaluate/route.ts`
   says "triggered by Vercel Cron (see vercel.json)" and `src/app/(app)/profile/page.tsx` (~line 613–616) and
   `src/app/(app)/settings/page.tsx` tell users to "deploy with the included `vercel.json` cron (every 5 minutes)".
   `vercel.json` contains only `services` and `rewrites` — there is no `crons` array. Without an external scheduler,
   signed-in alerts only evaluate in an open browser tab (30 s client monitor). Fix in Phase 7: add a crons entry
   (or document an alternative scheduler) and verify it; keep the endpoint secret-protected.
2. **Cloud sync full-replace conflicts with server-side alert writes (Broken).** `pushAlerts` in
   `src/lib/cloud/data-service.ts` deletes all `alert_events` and `alerts` rows for the user and re-inserts the local
   snapshot. Cron writes `alert_events`, updates alert `state`/`last_triggered_at`/`trigger_count` server-side; on
   the next local alert/watchlist change the push deletes those server events and overwrites `state` with stale
   local values. In addition, the client monitor and the server evaluator can both evaluate the same rule without a
   shared state, producing duplicate events or missed/duplicated edge triggers. Phase 7 must replace full-replace
   with per-row upserts and a single authoritative evaluation path (or server-generated event IDs + conflict-safe
   merge).
3. **Client monitor omits the quote for change-percent alerts (Partial/Broken consistency).**
   `AlertMonitor` calls `evaluateAlert` with candles only, while the server route passes `quote`. For
   `pct_change_above/below` the two paths can disagree when a quote is available. Phase 7: shared evaluation
   contract and tests.
4. **Journal screenshot signed URLs expire after 7 days (Broken long-term).** `uploadJournalScreenshot` stores a
   7-day signed URL in the trade's `data`. After expiry the stored `screenshotUrl` in journal/cloud data stops
   working; the `journal_attachments` table is never used by application code (dead schema). Phase 11: store storage
   paths, mint fresh signed URLs on read, and clean up deleted objects.
5. **Provider copy claims WebSocket streaming that does not exist (Broken copy).** `src/lib/types.ts` describes
   Binance as "REST history + live WebSocket candles". There is no WebSocket code (`wss://` absent). Phase 5 either
   implements streaming or corrects the label; do not let UI claim capabilities that are not present.
6. **Chart engine dependency mismatch (Partial/Broken reproducibility).** `package.json` uses `^5.4.0` while
   `scripts/sync-chart-engine.mjs` and `.gitignore` comments describe a `file:./lightweight-charts` link and the
   fork has no built `dist/` in this checkout. `pnpm build` will run the fork build first, which is unverified here.
   Phase 1/14 must decide and document the single source of truth (registry vs fork), keep the fork build
   reproducible, and verify `pnpm build` from a clean install.
7. **Chart rebuild resets viewport on settings/indicator changes (Partial).** `PriceChart` includes `appearance` and
   `indicatorSig` in `buildKey`, so changing a colour, toggling volume, or editing indicator params disposes and
   recreates the chart/series and re-fits the visible range. Users lose zoom/pan position. Phase 1/3: split
   structural rebuild from option/series updates (`applyOptions`, series option updates) and preserve the logical
   range.
8. **Global (not per-slot) appearance and indicators (Partial vs professional terminal expectations).** `appearance`,
   `indicators`, and `smc` live once in `useChart`; all four layout slots share them. Drawings are per-context. Phase
   1/6: decide whether indicators and SMC toggles become per-slot (layout compatibility migration required).
9. **Alert expiration, crossing semantics, rejections/confirmations and channels are absent (Missing).** Current
   conditions are level/indicator/structure edge triggers only; no "crossing up/down", "rejects", "confirmation",
   expiration date, snooze, or notification channels beyond browser notifications while open. Copy in
   `docs/slk-radar-reference.md` mentions SLK condition names; the app's `ALERT_CONDITIONS` does not cover them.
10. **VWAP session anchor is UTC midnight for all asset classes (Partial).** `vwap()` resets by `floor(time / 86400)`
    — reasonable for crypto, wrong for exchange sessions on equities/forex/indices. Phase 3.
11. **No look-ahead tests for replay, none for backtest, scanner, providers, cloud, AI context (Missing coverage).**
    Only indicators, structure, alerts and performance have unit tests. Phase 9 requires explicit leakage tests;
    Phase 10 requires fill/fee/metric tests.
12. **Security headers/CSP absent (Missing).** `next.config.ts` sets only `reactStrictMode` and
    `poweredByHeader: false` — no `headers()` block (X-Content-Type-Options, Referrer-Policy, HSTS,
    X-Frame-Options for state-changing UI, Permissions-Policy, CSP report-only starter). Phase 14.
13. **AI endpoint is unauthenticated and depends on a raw provider key (Partial).** `/api/ai` uses in-memory IP rate
    limiting only; no signed-in requirement or token budget; it calls Groq's OpenAI-compatible endpoint directly
    rather than the connected Vercel AI Gateway / AI SDK. `GROQ_API_KEY` is only present by name in the linked
    project inventory; live AI could not be verified here. Phase 13 decides whether to keep Groq behind the existing
    boundary or add AI Gateway, preserves "not configured" honest states, and adds budget/abuse controls.
14. **Settings/AI/profile copy references capabilities not configured in the workspace (Partial).** Pages describe
    Supabase cloud sync, Groq and cron as "optional"; where env vars are missing the UI shows honest disabled states
    (verified in login/signup/settings/alerts copy). Keep that pattern, but fix the cron claim (item 1).
15. **In-memory rate limiter and cache are per server instance (Partial).** Fine for a single instance, but not
    shared across serverless invocations; Phase 14 should document or move to a shared store if abuse protection
    matters.
16. **Minor UI/UX defects observed in code (Partial):**
    - Indicator params and drawing text use `window.prompt`/number inputs without debounce; text entry via prompt is
      blocking and not accessible.
    - No indicator readouts in legend; Fibonacci indicator only renders dashed price lines, not labelled time spans.
    - Supertrend renders two separate series (breaks at flips) rather than one continuous flipped line.
    - Watchlist/scanner quick actions rely on hard-coded curated catalogs; custom symbols cannot be queried (404).
    - `/api/scanner` drops errored symbols rather than surfacing partial failures in the response (`results` filtered
      to `!r.error`), so users cannot see which symbols failed.
17. **`vercel.json` install command builds the fork on deploy.** `installCommand` runs
    `pnpm --dir lightweight-charts install --frozen-lockfile --prod=false`, implying fork-based build in production.
    Combined with item 6, this is a reproducibility risk until verified.

---

## 5. Feature implementation matrix

Statuses reflect the code at commit `aac15c4`. File references are relative to the repo root. "Directive area"
column maps to the phases listed in the directive.

### 5.1 Phase 1 — Design system & chart workspace

| Feature | Status | Evidence / notes |
| --- | --- | --- |
| SLK-measured light/dark tokens, Geist, landing dark | Working | `src/app/globals.css`, `src/app/layout.tsx`, `src/app/page.tsx`, `docs/slk-radar-reference.md` |
| Full-viewport `/charts` workspace with shell bypass | Working | `src/components/app-shell.tsx` (`isChart`), `ChartPageClient.tsx` (`h-[100dvh]`) |
| Tab bar (slots, add tab, dashboard link, account) | Working | `ChartPageClient.tsx` ~559–760 |
| Toolbar: symbol, add to watchlist, replay, indicators, save layout, theme, timeframes + all-TF popover, layout menu, chart type menu, snapshot, settings, fullscreen, account | Working | `ChartPageClient.tsx` ~640–1030; verified handlers |
| Timeframes (10) | Working | `src/lib/types.ts` `TIMEFRAMES` |
| Chart types (candles, bars, line, area, baseline) | Working | `PriceChart.tsx` build effect; `ChartPageClient.tsx` `CHART_TYPES` |
| Chart settings (type, colours, volume, grid, crosshair, watermark, reset) | Working | `AppearanceModal` in `ChartPageClient.tsx` ~1632–1711 |
| Zoom in/out/reset + Auto | Working | `PriceChart.tsx` ~182–215, ~1109–1150 |
| Snapshot PNG (chart + SVG overlay) | Working | `PriceChart.tsx` registerChartSnapshot ~682–726; `chart-registry.ts`; uses `takeScreenshot()` present in installed typings |
| Fullscreen | Working | `toggleFullscreen` in `ChartPageClient.tsx` |
| Theme toggle persisted | Working | `preferences.ts`, toolbar button |
| Responsive (1024 dock collapse, mobile bottom bar/popovers) | Working (code-read) | `ChartPageClient.tsx` resize effect, mobile toolbar ~1266–1500; browser verification pending |
| Chart types beyond 5 (heikin ashi, hollow, columns, step) | Missing | — |
| Compare overlay on same pane | Missing | Toolbar has "Add symbol to watchlist" only; no compare series |
| Per-slot appearance/indicators | Missing (global) | `store/chart.ts` |
| Preserve viewport on option change | Broken/Partial | Build effect key includes appearance/indicators |
| Other chart settings from TV (scales, price line, precision/timezone, session breaks, last-price line, pane heights persist, object tree sync) | Partial/Missing | Localized price formatter only; pane stretch set once |
| Indicator values in legend / status line | Missing | Legend shows OHLC/change only |
| Keyboard shortcut system / command palette integration for charts | Partial | Esc/Delete/Ctrl+Z/Ctrl+Y only in chart; `command-palette.tsx` exists globally |
| Build reproducibility (fork vs registry) | Partial/Broken | See §4.6; `pnpm build` not verified in Phase 0 |

### 5.2 Phase 2 — Drawing system

| Feature | Status | Evidence / notes |
| --- | --- | --- |
| 14 tools: trend, ray, extended, horizontal, vertical, arrow, channel, rect, fib, fibExt, text, long, short, measure | Working | `store/chart.ts` `DRAWING_TOOLS`; `drawing-shapes.tsx`; `PriceChart.tsx` |
| Click-to-place, preview, 1/2 point model | Working | `PriceChart.tsx` creation handlers |
| Select, drag body/handles, colour/width/text/label, R:R for positions, lock, hide, delete | Working | `ObjectsPanel` in `ChartSidePanel.tsx`; `PriceChart.tsx` pointer handlers |
| Magnet snap to OHLC, keep-drawing, undo/redo (40), Esc/Delete | Working | `store/chart.ts`, `PriceChart.tsx`, `ChartPageClient.tsx` |
| Persistence keyed by provider:symbol:timeframe, cloud row | Working | `store/chart.ts`, `cloud/data-service.ts` `pushChart` |
| Replay disables drawing tools | Working | `disabledForReplay`, mobile tool menu |
| Indicator/structure overlay drawing | Working (SVG overlay) | `SmcOverlay` in `PriceChart.tsx` ~1220+ |
| Multi-point tools (3+ clicks: fib channel, pitchfork, time-based fib, date/price range, ellipses, curves, brush/freehand, callout, image, stickynote) | Missing | Only 1/2-point kinds in `DrawingKind` |
| Favorites, templates/copy style, groups, visibility all/hide all, z-order, multi-select | Missing | — |
| Per-tool default style, sticky colours, line styles (dotted/dashed), fill alpha controls | Missing/Partial | Fixed `defaultDrawingColor`, width presets |
| Chart-native rendering via LWC primitives (for pan/zoom/pixel alignment) | Missing (SVG layer instead) | LWC plugin docs; repo has `lightweight-chart` plugins source but unused |
| Inline text editing (non-prompt), accessibility of drawing editing | Partial/Broken | `window.prompt` for text kind |
| Drawing coordinate correctness across timeframes/symbols; tests | Partial | Coordinates persist by time/price; no unit or browser tests |
| Cloud sync merge (per-drawing updates) | Partial | Full-replace per domain (`pushChart` deletes and reinserts all rows) |

### 5.3 Phase 3 — Indicators & Volume Profile

| Feature | Status | Evidence / notes |
| --- | --- | --- |
| 12 indicators: SMA, EMA, VWAP, Supertrend, Bollinger, Ichimoku, Fibonacci levels, RSI, MACD, ATR, Stochastic, Volume | Working | `src/lib/indicators.ts`; `INDICATOR_DEFS`; 20 tests |
| Add/remove/toggle/param editing with bounds; overlays and oscillator panes; levels | Working | `IndicatorManager` in `ChartSidePanel.tsx`; `PriceChart.tsx` build |
| Multiple SMA/EMA instances | Working | `addIndicator` uniqueness exception |
| Same engine used for AI context/scanner | Working | `ai-context.ts`, `scanner.ts` |
| Indicator series update with new candles | Working | `applyData` in `PriceChart.tsx` |
| **Volume Profile** (visible range/session/fixed range, POC, VAH/VAL, histogram, value area %, nodes, price levels) | Missing | No `volume profile` code anywhere |
| Anchored/session VWAP options (anchor point, exchange session) | Missing/Partial | UTC-day VWAP only |
| Additional common indicators (WMA/HMA, ADX, CCI, OBV, MFI, Keltner, Donchian, PSAR, RSI divergence, etc.) | Missing | Only 12 |
| Per-instance style editing (colour, width, line style, opacity, plot visibility), pane assignment | Missing | Colors derived from defs/instances |
| Indicator presets/templates + cloud sync | Missing (dead table) | `indicator_presets` exists in migration, unused in code |
| Indicator reorder/grouping/legend values | Missing | — |
| Custom indicator scripting (safe sandbox, no eval) | Missing | No eval/new Function anywhere (correct); a declarative sandbox boundary would be new work |
| Volume Profile rendering path (canvas/primitive vs SVG) | Missing | Needs engine decision with LWC primitives docs |

### 5.4 Phase 4 — SMC/ICT lifecycle & tests

| Feature | Status | Evidence / notes |
| --- | --- | --- |
| Causal swing pivots (L=3), HH/HL/LH/LL/EQH/EQL labels | Working | `src/lib/structure.ts`; 11 tests |
| Close-based BOS / CHoCH, trend | Working | `structure.ts` events |
| FVG and inverse FVG | Working | 3-candle logic with mitigation + inversion |
| Order blocks and breakers | Working | Last opposite candle before event; breaker on close-through |
| Liquidity: equal highs/lows, swing highs/lows, wick/close sweeps | Working | `sweepOf`; recent pools limiting |
| Dealing range premium/discount/equilibrium | Working | 100-bar range, 45/55 thresholds |
| Multi-timeframe alignment helper | Partial | `analyzeMultiTimeframe` compares last event direction; used by `/intelligence` |
| Chart overlay toggles (swings, labels, events, FVG, OBs, liquidity, dealing range) | Working | `SmcSettings`, `SmcOverlay`, `SmcModal` |
| Structure dock panel + scanner + alerts + AI context integration | Working | `StructurePanel`, `evaluateScan`, `ALERT_CONDITIONS` (BOS/CHoCH), `ai-context.ts` |
| Explicit lifecycle state machine (formed → active → partially mitigated → mitigated/invalidated/swept with event log and timestamps) | Partial | Booleans + `mitigatedIndex` only; no transitions/events log |
| ICT extras (liquidity voids, mitigation blocks, supply/demand, judas swing, killzones/sessions, OTE, displacement, equal-high/low clustering) | Missing | — |
| Configurable structure options exposed in UI (swing length, equal tolerance, range lookback) | Missing | Hardcoded `swingLength: 3`, defaults in UI and pages |
| Lifecycle/replay invariance tests (no repaint, no look-ahead, mitigation ordering) | Missing | Tests cover detection basics, not lifecycle transitions |
| iFVG/OB/breaker edge-case tests | Partial | General tests only |

### 5.5 Phase 5 — Market data

| Feature | Status | Evidence / notes |
| --- | --- | --- |
| Binance REST klines + 24h ticker(s), host fallback | Working | `src/lib/market/providers.ts`; `api/market/candles`, `quotes` |
| Yahoo Finance chart endpoint, host fallback, UA header, 2h/4h aggregation | Working (unofficial source) | `providers.ts`, `aggregate.ts` |
| Deterministic sample provider, clearly labelled | Working | `demoCandles`, status `sample`, legend "Sample" |
| Curated catalog + validation + instruments route | Working | `market/instruments.ts`, `api/market/instruments` |
| In-process TTL cache + in-flight dedupe | Working | `market/cache.ts` |
| Per-IP rate limits on market/scanner/AI routes | Working (single instance) | `server/http.ts` |
| Polling via React Query with retry/error/loading states | Working | `client/queries.ts`, `api.ts`, `ChartPane.tsx`, pages |
| Binance WebSocket live streaming | Missing (copy claims it) | No `wss://`; §4.5 |
| Twelve Data provider | Missing | No code, no env var; needs API key |
| Deriv provider / symbol routing | Missing | No code, no env var; needs app_id/websocket |
| Provider routing/failover policy, source priority, data-quality annotations per candle | Missing | Only fixed per-slot provider choice |
| Connection state machine (connected/reconnecting/degraded/stale/offline) and UI diagnostics | Partial | React Query flags only; no websocket lifecycle |
| Incremental candle updates (append/update last bar rather than setData) | Missing | Full `setData` every poll |
| Session/timezone-aware aggregation; market hours awareness | Missing/Partial | Epoch-aligned UTC buckets only |
| Provider/scanner/aggregate tests | Missing | No tests for `providers.ts`, `aggregate.ts`, `cache.ts`, routes |
| API keys/credentials documented for new providers | Missing | `.env.example` covers only Supabase/Groq/cron |

### 5.6 Phase 6 — Watchlists & multi-chart layouts

| Feature | Status | Evidence / notes |
| --- | --- | --- |
| Watchlist lists/items CRUD, notes, reorder, defaults, active list | Working | `store/watchlist.ts` |
| Chart dock watchlist: live quotes, row click to switch chart, add symbol, remove, list menu | Working | `WatchlistPanel` in `ChartSidePanel.tsx` |
| Dedicated `/watchlist` page with provider quotes, actions, modals | Working | `src/app/(app)/watchlist/page.tsx` |
| Cloud sync | Partial | Full-replace domain push; see §4.2 pattern and non-atomic delete+insert risk (data loss if insert fails) |
| Multi-chart 1–4 grid, per-slot instrument/timeframe, active slot, tabs + "add tab" | Working | `ChartPageClient.tsx`, `store/chart.ts`, `ChartPane.tsx` |
| Crosshair sync | Working (time-index based) | `client/crosshair-bus.ts`, `PriceChart.tsx` |
| Saved layouts (30), restore/delete, cloud sync | Working | `LayoutsModal`; `pushChart` |
| Visible time-range sync across panes | Missing | Only crosshair mirrors |
| Compare symbol on one pane / overlay | Missing | — |
| Close/remove individual slot, tab reorder, tab rename | Missing/Partial | Layout count menu changes visible slots; no explicit close on slot |
| Per-slot indicators/appearance/SMC | Missing | Global store |
| Watchlist price alerts inline from dock | Partial | Dock has alerts panel separately; row actions on `/watchlist` page lead to alert creation |
| Multi-chart layouts with drawings per pane | Working (drawings keyed by context) | `drawingContextKey` |

### 5.7 Phase 7 — Alerts & confirmations

| Feature | Status | Evidence / notes |
| --- | --- | --- |
| 14 condition types (price, candle close, 24h %, RSI, SMA cross, BOS/CHoCH) | Working | `src/lib/alerts.ts`; 16 tests |
| Edge-triggered state machine (`conditionMet`, structure event time) | Working | `evaluateAlert` |
| Rule CRUD/edit/pause/delete, event log, browser notification + toast, 30 s monitor | Working | `store/alerts.ts`, `alerts-client.tsx`, `alert-monitor.tsx` |
| Server evaluator route, secret protection, service-role DB writes, rate/caching per run | Working (code) | `api/alerts/evaluate/route.ts` |
| Automatic server scheduling | **Broken** | No `crons` in `vercel.json`; UI copy claims included cron |
| Client/server state consistency, duplicate-event prevention | **Broken** | `pushAlerts` full replace; dual evaluators §4.2–4.3 |
| Crossing up/down, rejects, confirmation, candle-body/close crossing semantics | Missing | Not in `ALERT_CONDITIONS` |
| Expiration, snooze, quiet hours, cooldown | Missing | — |
| Notification channels (email, push, webhook, Telegram) | Missing (Telegram in Phase 12) | Browser notification only |
| Realtime delivery of server-triggered events to open clients | Missing | Only via cloud pull; no Supabase Realtime subscription |
| Alert evaluation observability/health (last run, failures surfaced) | Partial | Route returns JSON summary; no UI status |
| Alert limits (>300 active truncated), tests for route/state merge | Partial/Missing | `limit(300)` silently; tests cover pure evaluator only |
| Server-side confirmation logic (e.g., close beyond level for N bars) | Missing | — |

### 5.8 Phase 8 — SLK-style stateful multi-timeframe bias scanner

| Feature | Status | Evidence / notes |
| --- | --- | --- |
| On-demand deterministic checklist scan (`/api/scanner`), presets, filters, actions | Working | `lib/scanner.ts`, `api/scanner`, `(app)/scanner/page.tsx`, `store/scanner.ts` |
| Per-symbol scan reuse in Intelligence + MTF alignment display | Working | `intelligence-client.tsx`, `analyzeMultiTimeframe` |
| Stateful bias per symbol/timeframe persisted across scans | Missing | No table/store for scanner state; scans are stateless |
| Multi-timeframe scan in one run (e.g. 15m/1H/4H per symbol) with combined bias | Missing | Scanner page scans one timeframe per request; Intelligence shows HTF for one symbol |
| Bias flip/state-transition detection and events/alerts | Missing | No scanner events, no bias alerts |
| Scheduler/background scanning (cron/queue) | Missing | No scheduler, no worker, no queue |
| Universe scalability (large symbol lists, provider-aware batching) | Partial | ≤30 symbols/request; curated catalog only; 25 s cache |
| Stateful history/timeline of bias changes | Missing | — |
| Scanner unit tests (scoring, filtering, errors) | Missing | No `scanner.test.ts` |
| Surface scan errors per symbol | Missing/Partial | Route filters errored symbols out |
| SLK "bias alerts" integration | Missing | Requires state machine + alerts |

### 5.9 Phase 9 — Historical bar replay

| Feature | Status | Evidence / notes |
| --- | --- | --- |
| Replay mode on loaded history (start n-90), play/pause, step ±1, restart, jump latest, slider, speed 0.5×–8×, bar readout, exit | Working | `ChartPageClient.tsx` ~305–497, ~1150–1263; `ChartPane.tsx` replayIndex |
| Indicators/structure computed from truncated slice (causal within client) | Working | `PriceChart` receives sliced `candles`; `analyzeStructure`/`computeIndicator` operate on them |
| Drawing tools disabled during replay; "Replay" badge | Working | `disabledForReplay`, `PriceChart` badge |
| Historical backfill beyond 500 loaded bars / select start bar | Missing/Partial | Only last 90 of loaded 500; no pagination/backfill; slider min 2 |
| Dedicated replay engine / shared truncation service | Missing | Client-only state in `ChartPageClient`; not reusable by alerts, scanner, backtest |
| No-look-ahead/leakage test suite (structure, indicators, scanner, alerts under replay) | Missing | No replay tests at all |
| Multi-pane replay consistency | Partial | Only active slot truncated (`replayIndex={replayOn && i === activeSlot ? replayIdx : 0}`) |
| Pause live refetch during replay | Missing | `useCandles` keeps polling; new candles append under replay |
| Persist/session replay state, keyboard shortcuts, copy-trade/order replay | Missing | No positions/orders in app |
| News/event marking during replay | Missing | Depends on Phase 12 calendar |

### 5.10 Phase 10 — Backtesting engine expansion

| Feature | Status | Evidence / notes |
| --- | --- | --- |
| 3 long-only strategies (MA cross, RSI reversion, breakout), next-bar-open fills, fees/slippage, stop/target (stop-first conservative), equity curve, metrics, disclaimer | Working (code) | `lib/backtest.ts`; `(app)/backtesting/page.tsx` |
| Config UI, validation, instrument picker, equity chart, trades table | Working | `backtesting/page.tsx`, `equity-chart.tsx` |
| Short side, leverage, position sizing models beyond % capital, pyramiding | Missing | Long-only single position |
| Trailing stops, time stops, partial exits, breakeven, slippage models | Missing | Fixed % stop/target only |
| Entry filters (HTF trend, SMC structure, volatility regime, session) | Missing | Strategies use indicators only |
| Strategy presets, saved runs, comparison, benchmark, parameter sweep, walk-forward/Monte Carlo | Missing | No persistence/migration |
| Export results/trades (CSV/JSON), send to journal | Missing | — |
| Tests (fills, fees, stops, metrics, no look-ahead) | Missing | No `backtest.test.ts` |
| Multi-timeframe / replay integration | Missing | — |

### 5.11 Phase 11 — Journal & analytics

| Feature | Status | Evidence / notes |
| --- | --- | --- |
| Trade CRUD with derived P&L, risk, planned/realized R:R, status open/closed | Working | `store/journal.ts`, `lib/performance.ts`, 11 tests |
| Journal UI: fields, tags, notes, emotions, filters, import/export, link to chart/intelligence | Working | `journal-client.tsx`, `client/journal-io.ts` |
| Screenshot upload to private bucket with local fallback | Working | `uploadJournalScreenshot`; client upload path |
| Cloud sync trades | Partial | Full-replace; `journal_attachments` unused; signed URL expiry §4.4 |
| Performance analytics page (metrics, equity curve, breakdowns, drawdown) | Working | `(app)/performance/page.tsx`, `equity-chart.tsx` |
| MAE/MFE, R-multiple distribution, streaks, calendar heatmap, setup/tag/session analytics, benchmark compare | Partial/Missing | Breakdown and helpers exist (`tradesByDay`, `hourOfDay`, `breakdown`); richer analytics missing |
| Attachments management (list/delete objects, refresh URLs) | Missing/Partial | Table unused; local fallback only |
| Cloud storage cleanup / orphan cleanup | Missing | — |

### 5.12 Phase 12 — Economic calendar & Telegram

| Feature | Status | Evidence / notes |
| --- | --- | --- |
| Economic calendar data source, table/migration, API, UI, chart markers, impact filters, timezone handling | Missing | No `calendar`/`economic` code or tables; search found none |
| Calendar-driven alerts / replay markers | Missing | — |
| Telegram bot linking (deep link/one-time code), subscriptions, message preferences, delivery queue/retries, test message button | Missing | No Telegram code, no tables, no env vars |
| Server scheduler for digest/event reminders | Missing/Blocked | Requires cron (also needed by Phase 7) |

### 5.13 Phase 13 — Context-aware AI assistant

| Feature | Status | Evidence / notes |
| --- | --- | --- |
| Server-only streaming AI proxy, Zod validation, rate limit, context cap, honest "not configured" state | Working | `api/ai/route.ts`, `api/ai` GET status |
| Deterministic chart context (instrument, data-quality status, quote, range, volume, indicators, structure, HTF, drawings) | Working | `lib/ai-context.ts`; `assistant-client.tsx` ~654–695; `AiPanel` in `ChartSidePanel.tsx` ~1048–1068 |
| Full assistant page: conversations, streaming, HTF loading, context inspection, persistence + cloud | Working | `assistant-client.tsx`, `store/ai.ts`, `pushAi` |
| Chart-aware context without fabricated facts; system prompt guardrails | Working | `AI_SYSTEM_PROMPT`; explicit sample/delayed handling |
| AI SDK / Vercel AI Gateway adoption (project has Gateway connected) | Missing/Partial | Raw Groq fetch; `GROQ_API_KEY` not verified configured |
| Context awareness of alerts, scanner presets/results, journal, backtests, watchlists | Missing | Context builder accepts `extras` but callers only send source/counts; no workspace-wide context |
| Tool/action execution (create alert, open chart, run scan) with server-validated effects | Missing | No tool calling |
| Context selection controls, token budgeting, per-user quota/abuse controls, auth binding | Partial/Missing | 45k char cap + IP limit only |
| Structured outputs/citations to chart objects | Missing | Plain text stream |
| Tests for `ai-context.ts` and route validation | Missing | No tests |

### 5.14 Phase 14 — Security, RLS, performance, tests, production build, final audit

| Feature | Status | Evidence / notes |
| --- | --- | --- |
| RLS on all user tables; owner-only policies; profile trigger; private bucket policies | Working | `supabase/migrations/0001_init.sql` |
| Service role isolated server-side; no secrets in client; `.env*.local` ignored | Working | `server/supabase-admin.ts`, `server/http.ts`, `.gitignore`; no secret literals found |
| Zod validation on AI body; provider/timeframe/symbol validation on routes | Working | `api/ai`, `api/market/*`, `api/scanner` |
| Security headers / CSP report-only | Missing | `next.config.ts` has no `headers()` |
| Rate limiting robust across instances; auth binding for AI and market routes | Partial | In-memory per instance; `/api/ai` unauthenticated |
| RLS/security tests, SQL policy tests | Missing | No tests |
| Migration strategy beyond `0001_init.sql` | Missing | Single migration; new phases will need numbered migrations |
| Unit test coverage for non-UI logic | Partial | 58 tests for 4 modules; missing backtest, scanner, providers, aggregate, cache, ai-context, data-service, routes |
| Component/browser/E2E tests, accessibility checks | Missing | Vitest node only; no Playwright/Testing Library; `agent-browser` skill available for manual verification |
| Performance review (chart rebuilds, structure recomputation per poll, scanner concurrency) | Partial | See §4.7; no profiling done |
| Production build verification (`pnpm build`) | Unknown | Requires fork build (`build:engine`); not run in Phase 0 |
| Final audit against directive | Pending | This report is Phase 0 baseline |

---

## 6. External dependency list (exact missing dependencies)

Nothing below is silently mocked. Where a capability depends on an external service, the repo either honestly shows
"not configured" (Supabase/Groq) or lacks the integration entirely (Twelve Data, Deriv, calendar, Telegram). Each
entry names the exact missing dependency and the safe integration boundary to implement in later phases.

| Dependency | Used by | Status in repo / workspace | Exact missing piece | Safe integration boundary |
| --- | --- | --- | --- | --- |
| **Supabase project** (Postgres, Auth, Storage) | Auth, cloud sync, server alerts, screenshots | Env var names exist in linked project inventory (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`); no Supabase marketplace integration connected; local env file at audit time did not contain them; live connection unverified | Verified project URL/keys in the workspace/runtime; migration `0001_init.sql` applied; private bucket exists | Existing `getSupabaseBrowser`/`getSupabaseAdmin` boundaries; add numbered migrations for new tables (Phase 7/8/11/12); keep service key server-only |
| **Google Groq API** (`GROQ_API_KEY`, optional `GROQ_MODEL`) | AI assistant | Env var names exist; value not present in local env file at audit time; no Groq integration | `GROQ_API_KEY` secret on server | Existing `/api/ai` server proxy; consider Vercel AI Gateway (already connected) + AI SDK per v0 defaults in Phase 13 |
| **Vercel AI Gateway** | Optional replacement for Groq | Connected integration in chat; runtime auth via OIDC (`VERCEL_OIDC_TOKEN` present) | None for gateway itself; decision to migrate from Groq | Server-side AI SDK call with `provider/model` gateway IDs; do not ask user for provider key |
| **Scheduler (Vercel Cron)** | Server alert evaluation, future scanner scheduler, calendar reminders, Telegram delivery | `CRON_SECRET` env var name exists; **no `crons` block in `vercel.json`**; endpoint exists | Cron definition with schedule and secret header (and deployment support) | Add `crons` to `vercel.json` in a phase that owns scheduling; keep Bearer `CRON_SECRET` check; make jobs idempotent |
| **Binance public market data** (`data-api.binance.vision`, `api.binance.com`) | Candles/quotes (REST) | Implemented, no key needed | None for REST; **WebSocket streaming not implemented** | Phase 5: server/browser WS client with reconnect/backoff, connection state, REST fallback. Note public endpoints can be region-restricted/unavailable — surface provider errors honestly |
| **Yahoo Finance chart endpoint** | Forex/equities/indices/commodities | Implemented unofficial endpoint with UA header and host fallback | None (unofficial, delayed, can break/rate-limit) | Keep labelled "Delayed / unofficial"; consider replacing/supplementing with licensed provider for production reliability |
| **Twelve Data** | Directive provider for FX/stocks/indices | Missing; no env var (`TWELVE_DATA_API_KEY` absent) | API key + subscription plan for required symbol coverage/rate limits | Phase 5: server-only provider adapter behind `MarketProvider` interface, key read via `serverEnv`, rate-limit-aware caching, honest "provider not configured" state; no demo fallback |
| **Deriv** | Directive provider (synthetic/forex/crypto via Deriv) | Missing; no env var (`DERIV_APP_ID`, WS endpoint) | Deriv app_id and WebSocket API access (public app_id may be required; confirm terms) | Phase 5: dedicated `DerivProvider` using their WebSocket protocol on the server or browser with explicit credential config; no fabrication |
| **Economic calendar provider** | Phase 12 calendar | Missing; provider not chosen; no API key | A licensed/public calendar API (name, API key/subscription, timezone/impact fields) or an approved public data source with ToS compliance | Phase 12: server-only adapter + sync job (cron) into a new Postgres table with RLS/public read policy as appropriate; attribution and ToS respected; honest empty state if unconfigured; do not scrape sites that forbid it |
| **Telegram Bot API** | Phase 12 notifications | Missing; no `TELEGRAM_BOT_TOKEN` env var, no tables | Bot token from BotFather, webhook/secret, verified bot username for deep-link linking; user chat IDs | Phase 12: one-time link codes stored with RLS; server-side outbox with idempotent sends and retries; secrets server-only; never expose bot token |
| **SLK Radar** | Visual/behavioural reference only | Public website only; existing measurement doc | No API/source/licence; do not claim private algorithms | Implement SLK-like behaviours (stateful MTF scanner, bias alerts) from public observable behaviour and the repo's own deterministic engine; keep Vantick branding |
| **TradingView Advanced Charts** | Reference only | Not used as a library; docs consulted | No licence present | Do not add Advanced Charts (directory forbids replacing Lightweight Charts); use docs as capability reference only |
| **Lightweight Charts fork** (`lightweight-charts/` source + upstream 5.4.0) | Chart engine | Local fork source vendored (no `dist/`), package resolves to registry `5.4.0`; fork build toolchain/deps not installed in this workspace | Decision + reproducible build (`pnpm build:engine`) and dependency wiring (`file:` link vs registry) | Phase 1/14: verify build, align `package.json`/scripts/vercel config, and use LWC primitives/plugins from the fork deliberately if required |
| **NPM private registry credentials** | — | Not needed currently | — | No private packages in `package.json` |

Optional/available integrations that could be requested later via v0: Supabase (if the user wants managed schema), AI
Gateway (already connected), Blob (not needed; journal uses Supabase Storage), Resend (if email alerts are chosen in
Phase 7/12). Per the directive, do not silently substitute providers: if the owner asks for Twelve Data/Deriv, use
those exact providers with their own credentials.

---

## 7. Test coverage map

| Module | Test file | Tests | Notes |
| --- | --- | --- | --- |
| `lib/structure.ts` | `structure.test.ts` | 11 | Detection basics; no lifecycle/no-look-ahead cases |
| `lib/indicators.ts` | `indicators.test.ts` | 20 | Pure math and indicator results |
| `lib/alerts.ts` | `alerts.test.ts` | 16 | Pure evaluator edge cases |
| `lib/performance.ts` | `performance.test.ts` | 11 | P&L, R:R, metrics, breakdown helpers |
| `lib/backtest.ts` | — | 0 | Missing |
| `lib/scanner.ts` | — | 0 | Missing |
| `lib/market/*` (providers, aggregate, cache, instruments) | — | 0 | Missing |
| `lib/ai-context.ts` | — | 0 | Missing |
| `lib/cloud/data-service.ts`, `supabase.ts` | — | 0 | Missing |
| API routes | — | 0 | Missing |
| Replay truncation/leakage | — | 0 | Missing |
| Drawing geometry (`drawing-shapes.tsx`) | — | 0 | Missing |
| Components/browser/E2E/accessibility | — | 0 | Missing (no runner installed) |

Test environment: Vitest `node`, include `src/**/*.test.ts`. Adding UI/browser phases will need either a jsdom
environment for component tests and/or the `agent-browser` workflow for E2E checks; add Playwright only if the owner
approves a new dev dependency.

---

## 8. Recommended phase execution plan

Order follows the directive's numbering with adjustments where later phases depend on earlier foundations. Each phase
must end with: implementation, tests for changed logic, `pnpm typecheck`, `pnpm test`, a browser check of the affected
UI, and an updated feature matrix status. Do not mark a feature complete until implemented and tested.

### Sequencing

1. **Phase 1 — Design system & chart workspace hardening** (establish build + workspace baseline)
   - Verify and fix chart engine packaging (`pnpm build:engine`, decide fork vs registry, ensure `pnpm build` works).
   - Add security headers baseline (or defer CSP to Phase 14 but set safe static headers now).
   - Fix viewport reset on appearance/indicator changes; wire remaining TradingView-style controls that the directive
     requires (chart settings completeness, pane layout persistence, legend readouts).
   - Add tests for chart state store and render smoke checks.
   - Exit criteria: clean install → typecheck/test/build pass; workspace interactive check at 1440/1024/390.

2. **Phase 2 — Drawing system**
   - Extend beyond 1/2-point tools per the drawing list in the directive (3+ point tools, channels, fib variants,
     shapes, annotations, freehand if required), favourites/templates, per-tool defaults, multi-select/z-order, inline
     text editing, accessibility.
   - Decide rendering path: SVGs are working; only migrate to LWC primitives if pan/zoom alignment or performance
     requires it; test coordinate transforms.
   - Unit tests for geometry/magnet/drag math; browser interaction checks; cloud merge-safe persistence.
   - Depends on: Phase 1 workspace stability.

3. **Phase 3 — Indicators & Volume Profile**
   - Add Volume Profile (visible range/session/fixed, POC/VAH/VAL/value area, nodes) with deterministic tests.
   - Expand indicator library required by the directive, per-instance settings, presets (use or remove dead
     `indicator_presets`), session-aware VWAP.
   - Do not add eval; if custom indicator scripts are required, build a restricted declarative/sandboxed boundary and
     document the limitation.
   - Depends on: Phase 1 rebuild/update split.

4. **Phase 4 — SMC/ICT lifecycle & tests**
   - Convert booleans to explicit lifecycle state + event log; add missing ICT concepts required by the directive;
     expose structure options; add causal/no-repaint/invariance tests; verify overlay/replay/HTF consistency.
   - Depends on: Phase 9? No — Phase 9 tests reuse this engine; do Phase 4 before Phase 8/9 so scanner and replay use
     the final engine. (See reorder note below.)

5. **Phase 5 — Market data**
   - Add WebSocket streaming (Binance) with reconnect/backoff/connection states; add Twelve Data and Deriv providers
     behind the existing `MarketProvider` interface with honest unconfigured states; provider routing; incremental
     candle updates; session-aware aggregation; provider tests; correct capability copy.
   - External blockers: Twelve Data API key, Deriv app_id/access, provider terms. Build boundaries and document.
   - Depends on: Phase 1; provides live connection status for Phase 7/8.

6. **Phase 6 — Watchlists & multi-chart layouts**
   - Close/reorder tabs, per-slot settings (with persisted migration), compare overlay, time-range sync, layout
     import/export; cloud sync per-row upserts instead of full replace; watchlist/scanner linkage.
   - Depends on: Phase 1, Phase 5 (quotes quality).

7. **Phase 7 — Alerts & confirmations**
   - Fix cron scheduling (`vercel.json` crons + documented verification), fix sync/dual-evaluator conflicts (server as
     authoritative evaluator with merge-safe sync or client-only mode for local), add crossing/reject/confirmation
     conditions, expiration, channels (email via Resend if chosen; push; webhook), realtime delivery (Supabase
     Realtime), tests for evaluator + route + merge, batching >300.
   - External: `CRON_SECRET`, service role, optionally Resend.
   - Depends on: Phase 5 data integrity, Phase 8? Calendar alerts belong to Phase 12.

8. **Phase 8 — SLK-style stateful multi-timeframe bias scanner**
   - New Postgres tables (migration) for scanner state/snapshots/events with RLS; deterministic MTF state machine built
     on the Phase 4 engine; scheduled scan via cron; bias-flip events feeding Phase 7 alerts; scanner UI with state
     transitions/history; tests for state machine and transitions.
   - Depends on: Phase 4, Phase 5 (robust provider access), Phase 7 (for bias alerts).

9. **Phase 9 — Historical bar replay**
   - Extract a replay engine/service (shared truncation, start bar selection, historical backfill beyond 500 bars,
     pause live refetch, multi-pane consistency); add leakage/no-look-ahead tests for indicators, structure, scanner,
     alerts; optional keyboard controls.
   - Depends on: Phase 4, Phase 5.

10. **Phase 10 — Backtesting engine expansion**
    - Add short side, richer risk exits, filters using Phase 4 structure, presets/saved runs (migration + RLS),
      export, benchmark, tests (fills/fees/metrics/no-look-ahead), link results to journal (Phase 11).
    - Depends on: Phase 4, Phase 9 tests patterns, Phase 5 candles.

11. **Phase 11 — Journal & analytics**
    - Fix attachments/signed URL model (`journal_attachments` or storage paths with fresh signed URLs, cleanup),
      add MAE/MFE, R-multiple distribution, calendar/streak analytics, robust sync; link backtest runs to journal.
    - Depends on: Phase 10 for backtest-to-journal; Supabase Storage.

12. **Phase 12 — Economic calendar & Telegram**
    - Choose and integrate an approved calendar data source (new migration/table, cron sync, UI, chart markers);
      implement Telegram linking, subscriptions, outbox/retries, test message; new env vars; honest unconfigured
      states; RLS on new tables; tests + webhook secret verification.
    - External blockers: calendar provider key/ToS, `TELEGRAM_BOT_TOKEN`. Do not ship without boundaries and clear
      documentation of missing credentials.
    - Depends on: Phase 7 channels/outbox patterns, cron.

13. **Phase 13 — Context-aware AI assistant**
    - Decide AI runtime: keep server proxy or adopt AI SDK + Vercel AI Gateway (already connected); add workspace
      context (alerts, scanner, journal, backtests, calendar) with strict deterministic builders; auth/quota/abuse
      controls; optional tool calls that only perform server-validated actions; tests for context builders and
      validation; keep grounding and honest unconfigured states.
    - Depends on: Phases 4/7/8/10/11/12 (context sources).

14. **Phase 14 — Security/RLS, performance, browser tests, production build, final audit**
    - Security headers + CSP report-only → enforcing, RLS policy review for all new tables, authz tests, rate-limit
      strategy, performance pass (chart rebuilds, structure caching, scanner concurrency), browser/E2E suite,
      `pnpm build` verification in CI-like clean checkout, final directive audit update.
    - Depends on: all phases.

### Critical-path notes and recommended adjustments

- **Build reproducibility is a prerequisite**, not a cleanup item: resolve the chart engine packaging in Phase 1 so
  every subsequent phase validates against a known engine.
- **Scheduler should exist before Phase 7 exits**, because server alerts, Phase 8 scanner state and Phase 12 calendar/
  Telegram all depend on reliable background execution. Treat adding `crons` (with secret) as part of Phase 7 and
  reuse the pattern.
- **Phase 4 before Phase 8/9**: the stateful bias scanner and replay leakage tests should use the final lifecycle
  structure engine. If schedule pressure forces the directive's numeric order, do at least the lifecycle state and
  no-repaint tests early in Phase 8/9 and avoid duplicating logic.
- **Cloud persistence model**: replace the full-replace sync pattern per domain when each phase touches that domain
  (alerts in Phase 7, layouts/watchlists in Phase 6, journal in Phase 11, scanner state in Phase 8). Until then, do
  not add server-side mutations to domains that still use delete-and-reinsert push.
- **Never add a second chart engine, second Supabase project, or duplicate business logic.** Reuse
  `MarketProvider`, `computeIndicator`, `analyzeStructure`, `evaluateAlert`, `deterministic scan`, `buildAnalysisContext`.
- **External credentials**: each phase that needs one implements the boundary + honest UI state + documentation of the
  exact missing dependency, and does not fall back to sample data without explicit labelling.

---

## 9. Rules compliance check for Phase 0

- Read the complete existing repository (source, stores, pages, API routes, libraries, migration, scripts, config,
  reference doc) before writing this report — done; no application code was changed.
- Did not create a project, replace Lightweight Charts, destroy working features, or duplicate business logic.
- No invented APIs or market data; all statements cite existing files/functions or clearly mark missing/external
  items.
- No secrets exposed; environment variables are reported by name only.
- No `eval`/arbitrary script execution added (none exists in `src/`).
- Report committed on a working branch (`docs/phase-0-audit`), not `main`.

---

## 10. Appendix

### 10.1 Migration inventory (`supabase/migrations/0001_init.sql`)

Tables: `profiles`, `user_preferences`, `watchlists`, `watchlist_items`, `chart_layouts`, `chart_drawings`,
`indicator_presets` (unused by code), `scanner_presets`, `alerts`, `alert_events`, `journal_trades`,
`journal_attachments` (unused by code), `ai_conversations`, `ai_messages`. Storage bucket `journal-screenshots`
(private, 5 MB, png/jpeg/webp) with owner-folder policies. Functions/triggers: `set_updated_at`, `handle_new_user`.
All user-owned tables have RLS with `auth.uid() = user_id` (or `= id` for profiles) policies.

### 10.2 Key file reference index

| Area | Files |
| --- | --- |
| Chart workspace | `src/components/chart/ChartPageClient.tsx`, `PriceChart.tsx`, `ChartPane.tsx`, `ChartSidePanel.tsx`, `drawing-shapes.tsx`, `palette.ts`, `src/store/chart.ts`, `src/lib/client/crosshair-bus.ts`, `chart-registry.ts` |
| Indicators | `src/lib/indicators.ts`, `src/lib/indicators.test.ts` |
| Structure/SMC | `src/lib/structure.ts`, `src/lib/structure.test.ts`, `SmcOverlay`/`SmcModal` in chart components, `src/components/intelligence-client.tsx` |
| Market data | `src/lib/market/providers.ts`, `aggregate.ts`, `cache.ts`, `instruments.ts`, `src/app/api/market/*`, `src/lib/client/api.ts`, `queries.ts` |
| Alerts | `src/lib/alerts.ts`, `alerts.test.ts`, `src/store/alerts.ts`, `src/components/alerts-client.tsx`, `alert-monitor.tsx`, `src/app/api/alerts/evaluate/route.ts`, `src/components/chart/ChartSidePanel.tsx` (AlertsPanel) |
| Scanner/Intelligence | `src/lib/scanner.ts`, `src/app/api/scanner/route.ts`, `src/app/(app)/scanner/page.tsx`, `src/store/scanner.ts`, `src/components/intelligence-client.tsx` |
| Backtesting | `src/lib/backtest.ts`, `src/app/(app)/backtesting/page.tsx`, `src/components/equity-chart.tsx` |
| Journal/Performance | `src/store/journal.ts`, `src/lib/performance.ts`, `performance.test.ts`, `src/components/journal-client.tsx`, `src/lib/client/journal-io.ts`, `src/app/(app)/performance/page.tsx` |
| AI | `src/app/api/ai/route.ts`, `src/lib/ai-context.ts`, `src/components/assistant-client.tsx`, `src/store/ai.ts`, `AiPanel` in `ChartSidePanel.tsx` |
| Cloud/auth | `src/lib/cloud/supabase.ts`, `data-service.ts`, `src/components/auth-provider.tsx`, `sync-bridge.tsx`, `src/store/sync.ts`, `supabase/migrations/0001_init.sql` |
| Reference/design | `docs/slk-radar-reference.md`, `src/app/globals.css`, `src/app/layout.tsx`, `src/app/page.tsx`, `src/components/ui.tsx` |

### 10.3 Phase 0 open questions for the owner (non-blocking for this audit)

1. Chart engine source of truth: published `lightweight-charts@5.4.0` or the in-repo fork (with plugin primitives)?
2. Which external calendar and Telegram bot credentials/accounts will be provided for Phase 12?
3. For Phase 5, confirm Twelve Data plan (symbol coverage/rate limits) and Deriv app_id/account type.
4. Should alert notifications use existing browser notifications only, or add email (e.g. Resend) / Telegram in Phase 7?
5. Should AI remain on Groq, or move to the already-connected Vercel AI Gateway + AI SDK in Phase 13?
