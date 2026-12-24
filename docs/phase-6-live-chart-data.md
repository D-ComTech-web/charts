# Phase 6 — Live bid/ask, candle timer, UTC clock & all timeframes

Date: 2026-12-24  
Follows: `docs/phase-0-audit.md` … `docs/phase-5-drawing-tools.md`  
Branch: `docs/phase-0-audit`

## 1. Scope delivered

The chart now shows real-time bid/ask data, a live-updating last candle, a bar-close countdown timer, and a UTC clock,
and the timeframe picker covers **20 timeframes** grouped into Minutes, Hours, Days, and Weeks & months.

### 1.1 Live market data

- **`src/lib/live.ts`** — pure helpers (tested):
  - `parseBinanceStreamMessage()` parses `<symbol>@bookTicker` and `<symbol>@trade` combined-stream payloads.
  - `mergeLiveTick()` applies a trade to the REST candle list: updates the current bar's close/high/low, rolls exactly
    one new bar at the next boundary, refuses multi-bar gaps/stale ticks instead of fabricating bars.
  - `nextBarClose()` computes the next bar close, including calendar-month boundaries for `1M`; `formatCountdown()`
    returns `MM:SS`, `HH:MM:SS`, or `Nd HH:MM:SS`; `formatUtcClock()` returns a padded 24-hour UTC clock.
  - `spreadInfo()`, `formatSpreadPrice()`, `formatSpreadBps()` compute and format the bid/ask spread.
- **`src/lib/client/use-live-market.ts`** — hook per chart pane:
  - Opens a Binance combined WebSocket (`bookTicker` + `trade`) with automatic reconnects/backoff and endpoint
    failover (`stream.binance.com` → `data-stream.binance.vision`).
  - Seeds/falls back to `GET /api/market/book` every 4 s when the socket is unavailable, so bid/ask still works if WSS
    is blocked; once the socket opens the fallback polling stops.
  - Publishes state at most every 500 ms to keep re-renders bounded.
  - Delayed/sample feeds (`yahoo`, `demo`) return an explicit `unavailable` state rather than fabricated values.
- **`src/app/api/market/book/route.ts`** + provider `getBook()`:
  - Binance: `/api/v3/ticker/bookTicker` (1.5 s cache), validated symbol allowlist, rate limit 300/min per IP.
  - Yahoo/demo: returns `{ bid: null, ask: null }` with their data status.
- **`PriceChart.tsx`**:
  - Merges live trades into the candles used by the chart, indicators, readouts, volume profile and legend.
  - Draws dotted **Bid** (green) and **Ask** (red) price lines with axis labels on the main series; hidden in replay
    or for non-Binance feeds and removed cleanly on rebuilds.
- **Legend / `LiveStatus.tsx`**:
  - New live row: O/H/L/C (hovered candle when crosshair active, otherwise the live last bar), `Bid` / `Ask` values,
    spread in price units and basis points, and a per-timeframe `Closes in` countdown.
  - Non-Binance feeds show `Bid — Ask — delayed feed` / `sample feed` with an explanatory tooltip.
  - `UtcClock` pill bottom-right (`HH:MM:SS UTC`).
  - `BarCloseTimer` refreshes its own state twice a second (does not re-render the heavy chart overlay), resets when
    the bar changes, and triggers the query's `onRetry` once when the countdown hits zero.

### 1.2 All timeframes (20)

`src/lib/types.ts`:

- Minutes: `1m`, `2m`, `3m`, `5m`, `10m`, `15m`, `30m`, `45m`
- Hours: `1H`, `2H`, `3H`, `4H`, `6H`, `8H`, `12H`
- Days: `1D`, `2D`, `3D`
- Weeks & months: `1W`, `1M`
- `TIMEFRAME_GROUPS` drives the grouped desktop and mobile pickers.

Provider coverage (`src/lib/market/providers.ts`):

- **Binance:** native intervals for 15 timeframes; `2m` (1m×2), `10m` (5m×2), `45m` (15m×3), `3H` (1H×3) and `2D`
  (1D×2) are aggregated from the base klines with UTC-aligned buckets (request limit scales by the factor, capped at
  1000, then slices to the requested limit).
- **Yahoo:** `YAHOO_PLAN` now maps every timeframe to a base interval/range plus aggregation seconds
  (`2m`, `3m`, `10m`, `45m`, `2H`, `3H`, `4H`, `6H`, `8H`, `12H`, `2D`, `3D`).
- **Demo:** works for every timeframe via `timeframeSeconds()`.

UI: the desktop “All timeframes” popover and mobile TF sheet use the shared `TimeframeMenu` (4-column groups in a
scrollable panel). Inline quick tabs remain `5m · 15m · 1H · 4H · 1D`.

## 2. Verification

- `pnpm typecheck` — clean.
- `pnpm test` — **12 files / 212 tests**, including `src/lib/live.test.ts` (15 tests): timeframe catalog & grouping,
  stream parsing (bookTicker/trade/raw/malformed), bar close for interval/calendar month, countdown & UTC formatting,
  live merge (update, low, single roll, gap/stale rejection, monthly boundary), spread + formatters.
- API smoke checks (local dev):
  - `/api/market/book?provider=binance&symbol=BTCUSDT` → live bid/ask quantities.
  - Binance candles for `45m`, `2d`, `2m`, `3h`, `10m`, `3d` return aligned bars.
  - Yahoo `EURUSD=X 45m` returns bars.
- Browser QA (agent-browser):
  - **926×588 dark:** live Bid/Ask updates (47,970.60 → 47,961.25 over 4.5 s), legend `C` tracks the live trade, Ask/Bid
    axis lines with labels, spread `0.01 · <0.01 bp`, `Closes in 53:xx`, UTC clock ticks; no console/page errors or
    hydration warnings after the clock was made client-mounted only.
  - **Timeframe menu:** 20 menuitemradio entries in four groups; `45m` loads aggregated Binance candles with a 45-minute
    countdown; `1M` loads with `7d 15:53:15` countdown (Dec 24 → Jan 1 UTC).
  - **390×844:** mobile legend wraps cleanly, Bid/Ask and countdown fit, clock sits below the Auto/zoom controls.
  - **Yahoo EURUSD 45m (1440×900):** `Bid — Ask — delayed feed`, countdown and UTC clock still work; no fabricated
    book values.
  - Screenshots: `/tmp/v0-workspace/browser/screenshots/live-*.png`.

## 3. Limitations / notes

- **Live book is Binance-only.** Yahoo Finance's public chart endpoint does not expose a real-time order book; Vantick
  shows explicit dashes + “delayed feed” instead of inventing bid/ask. Demo is labelled “sample feed”.
- **Last-trade socket updates drive the live candle** for Binance (high/low/close merge; volume for the in-progress bar
  stays until the REST refresh). Indicators/SMC recompute from the merged candles on the throttled live updates.
- **Fallback latency:** when WSS is blocked, bid/ask comes from `/api/market/book` polling every 4 s; live trade/candle
  merging then relies on the existing REST candle polling until WSS reconnects.
- **Countdown alignment:** bar closes use the last candle's open time + timeframe seconds, with calendar-month handling
  for `1M`, matching Binance's UTC-aligned intervals. Yahoo's session-based daily/weekly bars also count down from their
  bar open timestamp.
- **Bid/Ask axis labels** can sit close to the last-price label when the spread is ~1 tick; the three labels remain
  readable in the tested desktop and mobile viewports.
