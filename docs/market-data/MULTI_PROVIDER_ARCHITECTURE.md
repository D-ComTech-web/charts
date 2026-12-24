# Multi-provider market data architecture (Deriv · OANDA · FXCM · Binance)

This document records the Phase 1 audit, the provider integrations, the routing policy and the
operational/legal notes for the Vantick market-data stack.

Status date: December 2026.

---

## 1. Audit of the existing architecture (Phase 1)

The platform already had one provider abstraction; this work extends it instead of building a
second engine.

| Concern | Existing piece | What changed |
| --- | --- | --- |
| Provider contract | `src/lib/market/provider-types.ts` (`MarketProvider`, `MarketDataError`, `ProviderStreamHandlers`) | Added `authentication_error` / `subscription_error` error codes. Contract otherwise unchanged. |
| Registry | `src/lib/market/providers.ts` | Registers `oanda` and `fxcm` alongside `binance`, `deriv`, `twelvedata`, `yahoo`, `demo`. |
| Capability matrix | `src/lib/market/capabilities.ts` (`PROVIDER_CAPABILITIES`) | Added OANDA + FXCM capability entries, updated Deriv to the public WebSocket, marked Twelve Data as legacy for forex. |
| Credentials | `src/lib/market/config.ts` | Added OANDA (practice/live host selection) and FXCM (archive base + optional relay URL) helpers. Values never leave the server. |
| Catalog | `src/lib/market/instruments.ts` | Added OANDA and FXCM catalogs sharing canonical `routeKey`s (`FX:EURUSD`, `METAL:XAUUSD`, …). |
| Routing | `src/lib/market/router.ts` | Fallback candidates now come from a policy module; added symbol-only `auto` routing; health recording. |
| Normalization | `src/lib/market/quality.ts` (`validateCandleSequence`, `mergeLiveCandle`, `applyTickToCandles`, `mergeCandleHistory`) | Kept; new `normalize.ts` adds the unified tick/candle metadata layer used by the new adapters. |
| Caching | `src/lib/market/cache.ts` | Reused (TTL + in-flight de-duplication) for REST, instrument metadata and FXCM week files. |
| Rate limiting | `src/lib/market/rate-limit.ts`, per-IP `rateLimit()` in routes | Reused with per-provider budgets. |
| Live transport | Server `MarketStreamConnection` state machine (`connection.ts`) + SSE proxy `/api/market/stream` + client `useMarketStream` (`lib/client/market-stream.ts`) | Extended: HTTP chunked NDJSON transport (`http-stream.ts`) for OANDA, new server states mapped to client states, tick payloads now carry bid/ask/spread/precision/basis. |
| Stream hub | `src/lib/market/stream-hub.ts` | Channel de-duplication kept; now also updates the provider health registry. |
| API surface | `/api/market/candles`, `/quotes`, `/instruments`, `/providers`, `/stream`, `/ticks`, `/book`, `/lookup` | Added `auto` provider routing, `/api/market/health`, `/api/market/compare`. |
| Client data | TanStack Query hooks (`lib/client/queries.ts`), Zustand market status store (`store/market-status.ts`) | Per-provider polling intervals; status entries carry normalized book fields. |
| Chart | Lightweight Charts 5.4 fork, `PriceChart.tsx`, `ChartPageClient.tsx` | One chart slot still uses one provider for its whole series. New `ProviderSourceBar` in the chart toolbar. |
| UI health | `/settings` provider list | New `ProviderHealthPanel` card (Phase 9). |

Twelve Data code is intentionally still present: it remains selectable as a manual legacy source
(for stocks/indices/commodities and explicit forex comparisons) but is no longer part of the
default forex routing or automatic forex fallback.

---

## 2. Provider matrix

| Provider | Asset classes | History | Quotes | Live streaming | Data status | Credentials |
| --- | --- | --- | --- | --- | --- | --- |
| Binance | Crypto | REST klines | 24h ticker | Public WS klines + bookTicker | `live` | none |
| OANDA | Forex, metals | v20 REST candles (`price=BA`) | v20 REST `/pricing` | v20 HTTP pricing stream via SSE proxy | `live` | `OANDA_API_TOKEN`, `OANDA_ACCOUNT_ID`, `OANDA_ENVIRONMENT` |
| FXCM | Forex | Public weekly archive (m1/H1 CSV.gz) | Latest archived bid/ask close | Off by default; optional operator relay | `delayed` | none for history; `FXCM_STREAM_WS_URL` only for an operator relay |
| Deriv | Synthetic indices | Public WS `ticks_history` (candles/ticks) | Latest tick + previous daily close | Public WS candle + tick subscriptions via SSE proxy | `live` | none (`DERIV_APP_ID` optional on legacy URL only) |
| Twelve Data (legacy) | Forex, metals, stocks, indices | REST `time_series` | REST `/quote` | WS price stream | `live` | `TWELVE_DATA_API_KEY` |
| Yahoo | Stocks, indices, commodities | Unofficial chart endpoint | Chart metadata | none (polling) | `delayed` | none |
| DEMO | Crypto/forex/commodities | Deterministic generator | Synthetic | none | `sample` | none |

---

## 3. Deriv (Phase 2)

**Endpoint (verified live):** `wss://api.derivws.com/trading/v1/options/ws/public`

- Unauthenticated public market-data WebSocket. No `app_id`, OTP or query parameters are required.
- `DERIV_WS_URL` can override the base; if `DERIV_APP_ID` is set it is only appended as `?app_id=`
  so a legacy `ws.derivws.com/websockets/v3` endpoint still works.
- The public endpoint rejects `product_type` on `active_symbols`; the adapter sends only
  `{ active_symbols: "brief" }`.
- `active_symbols: "brief"` rows use `underlying_symbol` / `underlying_symbol_name` (the legacy
  endpoint used `symbol` / `display_name`); both shapes are parsed. Only synthetic markets
  (`market === "synthetic_index"` or synthetic submarkets) are kept.
- History: `{ ticks_history, style: "candles", granularity, end: "latest", count }`.
  Native granularities: 1m, 5m, 15m, 30m, 1h, 2h, 4h, 1d. `1w` / `1M` are aggregated from daily
  candles (calendar-aligned UTC, Monday week start). Unsupported timeframes are declared honestly
  in capabilities rather than fabricated.
- Live: on open the adapter sends the candle subscription
  (`ticks_history … style=candles, subscribe:1`) followed by a tick subscription (`ticks,
  subscribe:1`). OHLC updates (`ohlc`) drive the bar; ticks add bid/ask/spread/precision.
- The public endpoint sends OHLC numbers as strings; parsing accepts numbers and numeric strings.
  `ohlc.closed` is optional on this endpoint.
- Reconnection/backoff/stale detection comes from the shared `MarketStreamConnection` state
  machine (heartbeat 5s, stale window up to 120s depending on timeframe, 6 attempts, 1s→30s
  exponential backoff). A Deriv error frame stops the connection and surfaces the message.
- Tick fields: `quote` (chart price / mid), `bid`, `ask`, `pip_size` (used as decimal precision).
  Spread is `ask − bid` rounded to the published precision. Nothing is synthesized when a field is
  absent.

## 4. OANDA (Phase 3)

**Official docs:** https://developer.oanda.com/rest-live-v20/introduction/

Credentials (server-side only):

```
OANDA_API_TOKEN=      # v20 personal access token
OANDA_ACCOUNT_ID=     # eligible v20 account id, e.g. 101-001-1234567-001
OANDA_ENVIRONMENT=    # "practice" or "live" (validated; anything else = not configured)
# optional overrides for proxies/tests: OANDA_API_HOST, OANDA_STREAM_HOST
```

Hosts: `practice` → `api-fxpractice.oanda.com` / `stream-fxpractice.oanda.com`;
`live` → `api-fxtrade.oanda.com` / `stream-fxtrade.oanda.com`. Auth: `Authorization: Bearer …`.

| Operation | Endpoint |
| --- | --- |
| Instrument discovery | `GET /v3/accounts/{accountID}/instruments` (cached 1h) |
| Historical candles | `GET /v3/accounts/{accountID}/instruments/{instrument}/candles?granularity=…&count=…&price=BA` |
| Quote snapshot | `GET /v3/accounts/{accountID}/pricing?instruments=EUR_USD,…` (75 per request) |
| Live prices | `GET /v3/accounts/{accountID}/pricing/stream?instruments=…` (HTTP chunked NDJSON) |

- Instruments use OANDA names (`EUR_USD`, `XAU_USD`, `XAG_USD`); the app accepts `EUR/USD` and
  normalizes it. The candidate list (11 FX pairs + XAU/XAG) is seeded, and the instruments endpoint
  is the runtime source of truth for discovery/search.
- Granularities: M1, M2, M5, M10, M15, M30, H1, H2, H3, H4, H6, H8, H12, D, W, M. Missing app
  timeframes are aggregated from the finest suitable source: **3m ← M1 (×3)**, **45m ← M15 (×3)**,
  **2d/3d ← D (×2/×3)** (epoch-aligned UTC via `aggregateCandles`).
- Candles are requested with `price=BA`. The adapter builds **mid OHLC** from bid+ask per bar and
  stores `spreadAtClose`, `basis: "mid"`, `precision`, `closed` (`complete`), tick-volume
  (`volumeAvailable` true when OANDA reports it; OANDA volume is tick count).
- Pricing snapshot/stream: `bid` = first bid price, `ask` = first ask price, `mid = (bid+ask)/2`,
  `spread = ask − bid`; precision comes from `displayPrecision` (fallback: JPY 3, XAU 2, XAG 3,
  others 5). If only one side is present, mid/spread are left undefined — mid is never used as bid
  or ask.
- `getQuote` has no previous close on the pricing endpoint, so `changeAvailable` is `false`
  (never a fake zero change).
- Stream: `createHttpLineTransport` reads the chunked response line by line and feeds the shared
  connection state machine. `HEARTBEAT` lines refresh liveness (stale window 20s, heartbeat timer
  5s, 6 reconnect attempts, 1s→30s backoff). HTTP 401/403 stops the connection and surfaces an
  authentication error without leaking the token; HTTP 429 maps to `rate_limited`.
- No historical tick endpoint exists; `getTickHistory` is intentionally not implemented.
- Verification caveat: OANDA requires a funded/eligible v20 account and token. Without those env
  vars the provider reports `not_configured` (503) and is never substituted with demo data.
  Adapter behaviour is covered by unit tests with mocked HTTP (candles, BA→mid, aggregation,
  pricing, stream frames, 401/429, host selection).

## 5. FXCM (Phase 4)

**Findings:** FXCM's official streaming interfaces are the Java API, ForexConnect and FIX. They
require an account entitlement and a separate runtime, and FXCM's former REST API is no longer
offered. What FXCM still publishes publicly is its historical candle archive:

```
https://candledata.fxcorporate.com/{m1|H1}/{INSTRUMENT}/{year}/{week}.csv.gz
```

Verified live (December 2026):

- `m1` and `H1` weekly files exist for FX majors (EURUSD, GBPUSD, USDJPY, USDCHF, AUDUSD, NZDUSD,
  USDCAD, EURGBP, EURJPY, GBPJPY, AUDJPY).
- `XAUUSD`, `XAGUSD`, US30, SPX500 return **404** → FXCM is catalogued as forex-only; gold and
  silver come from OANDA.
- Files are gzip CSV with columns
  `DateTime,BidOpen,BidHigh,BidLow,BidClose,AskOpen,AskHigh,AskLow,AskClose`; timestamps are UTC
  (`M/D/YYYY HH:mm:ss.SSS`).
- Weeks run Sunday 22:00 UTC → Friday 21:00 UTC. Week numbering is Sunday-based with **week 1
  containing January 4th** (e.g. 2026/1 = Jan 4 → Jan 9; 2026/50 = Dec 13 → Dec 18; 2025/53 =
  Dec 28 → Jan 2). `fxcmWeekForDate` / `previousFxcmWeek` implement and test this.
- The current week is not published until later, so the archive is **delayed** by design and is
  labelled `delayed` everywhere (capabilities, quotes, candles, UI).

Implementation:

- `loadFxcmRows` walks back from the current week in batches of 8 week files until enough bars are
  collected or `FXCM_MAX_WEEKS` (default 104, max 300) is reached. Each file is cached 6h.
- Native: `1m` from m1, `1h` from H1. Aggregated (documented): 2m/3m/5m/10m/15m/30m/45m from m1;
  2h/3h/4h/6h/8h/12h/1d/2d/3d from H1; 1w/1M by calendar aggregation (UTC, Monday start).
- Bars are **mid OHLC** from bid+ask with `spreadAtClose`; FXCM supplies no volume →
  `volume: 0, volumeAvailable: false` (never fabricated).
- Quotes come from the latest published H1 week's final bid/ask close (delayed).
- History depth for aggregated daily/weekly/monthly timeframes is bounded by the weekly file walk;
  when fewer bars exist than requested the adapter returns what exists instead of inventing bars.
- **Streaming boundary:** the adapter does not fabricate a browser or public WebSocket for FXCM.
  `providerSupportsStreaming("fxcm")` is false unless the operator sets
  `FXCM_STREAM_WS_URL` to a relay that speaks this documented JSON contract:
  - client → relay on connect: `{ "action": "subscribe", "provider": "fxcm", "symbol": "EURUSD", "timeframe": "1m" }`
  - relay → client: `{ "type": "candle", "candle": { "time": <epoch s|ISO>, "open", "high", "low", "close", "closed"? } }`,
    `{ "type": "tick", "time": …, "bid": …, "ask": … }`, or `{ "type": "error", "message": … }`.
  Reconnection/backoff uses the shared connection state machine.
- Optional env: `FXCM_REST_BASE` (archive mirror), `FXCM_MAX_WEEKS`, `FXCM_STREAM_WS_URL`.
  `FXCM_API_TOKEN` / `FXCM_ENVIRONMENT` are **not** required by this adapter and are only relevant if
  a future FIX/ForexConnect bridge is added — do not add them unless that bridge exists.
- Verified live: real archive downloads through `/api/market/candles?provider=fxcm&symbol=EURUSD`
  (see §12).

## 6. Unified internal format (Phase 6)

`src/lib/market/normalize.ts` and `src/lib/types.ts`:

- **Normalized tick** (`Tick`): `provider`, `symbol`, UTC `time` (epoch seconds) plus
  `providerTimestampMs`, `receivedAt`, `bid`, `ask`, `mid`, `last`, `spread`, `precision`,
  `priceBasis`. `price` remains the chart price (provider quote/mid). Timestamps are parsed from
  ISO strings, epoch seconds or epoch ms and normalized to UTC. Bid/ask/mid/spread stay distinct;
  mid is computed only from two valid sides or taken from a provider-published mid (Deriv `quote`,
  OANDA mid built from bid+ask).
- **Normalized candle** (`Candle`): `time` (UTC epoch seconds, bar open), OHLC, `volume` +
  `volumeAvailable` (0/false when the source has none — never invented), `closed`, `source` and
  `provider`, `symbol`, `timeframe`, `basis`, `precision`, `spreadAtClose`, `receivedAt`, `gap`,
  `delayed`, `synthetic`.
- **Quote** (`Quote`): price/change fields plus `bid`, `ask`, `mid`, `spread`, `precision`,
  `basis`, `providerSymbol`, `requestedProvider`, `delayed`.
- The router's `validateCandleSequence` still sorts, deduplicates, drops invalid rows, flags gaps
  and produces the `DataQualityReport` shown per response.

## 7. Historical + live behaviour (Phase 7)

- One chart slot loads history from exactly one provider (`/api/market/candles?provider=…`) and
  opens that resolved provider's live stream (`/api/market/stream` SSE → `/api/market/stream-hub`,
  or the Binance browser WS).
- Live updates flow through `mergeLiveCandle` / `applyTickToCandles`: snapshots update the current
  bar, finalized bars are immutable, ticks build/update the current bar at timeframe boundaries,
  out-of-order updates are ignored, duplicates replace the current bar.
- REST polls merge via `mergeCandleHistory` (a fresh REST page never rolls back a live-touched bar).
- Reconnection: `MarketStreamConnection` handles exponential backoff, heartbeats, stale detection
  and a stop/cleanup path; the SSE route emits `status` events so the client can show
  reconnecting/stale/degraded/offline/auth-error states.
- Timeframes: every provider maps all app timeframes either natively or via documented
  aggregation (§3–§5). Missing data is never fabricated.

## 8. Central provider routing (Phase 5)

`src/lib/market/routing-priority.ts` (pure, client-safe) defines the policy:

```
synthetic    → ["deriv"]
forex        → ["oanda", "fxcm"]                  // Twelve Data + Yahoo are manual-only
commodities  → ["oanda", "twelvedata", "yahoo"]   // FXCM archive has no metals
crypto       → ["binance"]
stocks       → ["twelvedata", "yahoo"]
indices      → ["twelvedata", "yahoo"]
```

Rules enforced by the router (`router.ts`):

- An explicit provider selection is honoured when configured and timeframe-supported.
- Fallback only between listings sharing the same canonical `routeKey` (same instrument), in
  policy order; never to DEMO; never to a manual-only provider for that asset class.
- `provider=auto` (or an omitted provider) resolves the default by symbol: `EUR/USD` → OANDA,
  `XAU/USD` → OANDA, `R_100` → Deriv, `BTCUSDT` → Binance, `EURUSD` → FXCM when OANDA is
  unconfigured.
- Every response reports `provider` (actual), `requestedProvider` and `routing.{fallback, skips,
  reason}`; candles/quotes are supplied entirely by the reported provider. A provider switch in
  the chart changes the slot provider → different React Query key → the old series cache is not
  reused and the new provider's history is loaded from scratch. Indicators are recomputed by the
  existing chart pipeline; drawings are keyed by instrument/timeframe/provider as before.

## 9. Provider selector UI (Phase 8)

`src/components/chart/ProviderSourceBar.tsx` (chart toolbar, next to the symbol picker):

- Shows the provider actually supplying the chart (`data.provider`), connection/data state badge
  (`LIVE`, `DELAYED`, `CONNECTING`, `AUTH ERROR`, `RATE LIMITED`, `NOT CONFIGURED`, …), live
  bid/ask/spread + price basis + precision when available, last update time (UTC) and an
  auto-fallback note when applicable.
- Opens a **Data source** menu listing every provider for the same instrument: recommended first
  (OANDA, FXCM for FX), legacy/manual-only last, with readiness (`ready` / `not configured`) and
  the provider-native symbol. Switching calls `setSlotInstrument`, which unsubscribes the old
  stream (effect cleanup), clears the slot status, and loads the new provider's history.
- **Compare** button opens the comparison tool for the active instrument/timeframe.
- The instrument picker (`instrument-picker.tsx`) also lists OANDA/FXCM/Deriv sources and marks
  legacy providers.

## 10. Provider health monitoring (Phase 9)

`src/lib/market/health.ts` (server, per instance) + `GET /api/market/health` +
`ProviderHealthPanel` (Settings) and the health line in the Data-source menu.

Tracked per provider: state (`connected`, `connecting`, `disconnected`, `authentication_error`,
`rate_limited`, `delayed`, `stale`, `subscription_error`, `not_configured`), last successful
update, last tick timestamp (provider time), last received timestamp (server time), reconnect
attempts, API failures, rate-limited count, active subscriptions, last/avg latency and sample
count. It is fed by the router (REST calls/failures/latency), the stream hub (subscriptions,
stream state, ticks) and adapter error codes. Delayed providers (FXCM) are reported `delayed`,
never `connected`/`LIVE`; a live provider without a recent update is reported `stale`.

## 11. Data accuracy & comparison tool (Phase 10)

- `compareProviders` (`src/lib/market/compare.ts`) + `GET /api/market/compare?symbol=…&timeframe=…&provider=…&providers=…`
  fetch each provider independently with `allowFallback: false`, returning per-provider rows
  (source label, native symbol, status, bid/ask/mid/spread, precision, basis, candle counts, last
  bar time, last close, spread-at-close, latency, error) and an alignment summary.
- The comparison tool (`CompareSourcesModal` in `ProviderSourceBar.tsx`) renders those rows and
  explicitly states that providers are separate feeds and nothing is merged.
- Unit tests cover: bid/ask consistency, mid/spread, timestamp normalization (UTC), BA→mid candle
  OHLC, mid-bar construction, 3m aggregation, streaming frame parsing, FXCM week math/CSV parsing,
  delayed labels, provider failure visibility, and normalization edge cases.
- Honest limitations: FXCM is delayed (published weekly) and has no metals; OANDA cannot be
  exercised without account credentials; Deriv provides no volume; OANDA volume is tick count.

## 12. Security & licensing (Phase 11)

- Secrets stay server-side in env vars only; clients receive names/booleans (`missingEnv`,
  `configured`) and never values. Error messages never echo token contents.
- FXCM archive is public, no credentials.
- Deriv public endpoint needs no credentials. Legacy app_id endpoints use `DERIV_APP_ID` only if
  `DERIV_WS_URL` points at them.
- **OANDA:** v20 API terms apply. The token authorises your own account; live pricing redistribution
  to third parties requires a separate OANDA agreement. Do not host a public consumer site on a
  personal token without confirming redistribution rights.
- **FXCM:** the public candle archive is offered for personal use; redistribution or commercial
  redistribution requires FXCM's permission. Live data requires an FXCM account entitlement
  (ForexConnect/Java/FIX).
- **Deriv:** API terms apply; synthetic indices are Deriv products.
- **Twelve Data:** legacy; real-time and redistribution rights depend on your plan.

Required environment variables (add in project settings when enabling each provider):

```
OANDA_API_TOKEN=…
OANDA_ACCOUNT_ID=…
OANDA_ENVIRONMENT=practice        # or live
# optional
OANDA_API_HOST= / OANDA_STREAM_HOST=
FXCM_REST_BASE=                   # default https://candledata.fxcorporate.com
FXCM_MAX_WEEKS=                   # default 104, max 300
FXCM_STREAM_WS_URL=               # optional operator relay (see §5)
DERIV_WS_URL= / DERIV_APP_ID=     # only for a legacy Deriv endpoint
TWELVE_DATA_API_KEY=              # legacy provider, optional
```

## 13. Testing & verification (Phase 12)

Automated: `pnpm typecheck`, `pnpm test` (43 files / 543 tests at the time of writing), `pnpm build`.

Live endpoint verification performed against real providers from the workspace:

- **Deriv** (real public WebSocket): candles, ticks history, `active_symbols` discovery, candle
  subscription (`ohlc`), tick subscription (bid/ask/quote) verified both by direct probe and
  through `/api/market/candles`, `/api/market/quotes`, `/api/market/ticks` and `/api/market/stream`.
- **FXCM** (real archive): `/api/market/candles?provider=fxcm&symbol=EURUSD&timeframe=1h` returns
  delayed mid candles; `/api/market/quotes?provider=fxcm&symbols=EURUSD` returns delayed bid/ask;
  `/api/market/compare?provider=fxcm&symbol=EURUSD` works. XAUUSD correctly reports unsupported.
- **OANDA**: unit-tested with mocked HTTP only; live verification is pending an eligible v20 token
  (provider reports `not_configured` until then — no data is substituted).

## 14. Known limitations

- OANDA live verification requires credentials (not available in this workspace).
- FXCM history for daily+ timeframes is limited by the bounded weekly-file walk (`FXCM_MAX_WEEKS`).
- FXCM has no live streaming unless an operator relay is configured.
- Deriv does not offer 1W/1M natively (aggregated from daily) and has no volume.
- Next.js route handlers keep per-instance caches/health; on serverless deployments each instance
  has its own view (health resets on cold start). SSE streams last for the function duration and
  the client reconnects with backoff.
