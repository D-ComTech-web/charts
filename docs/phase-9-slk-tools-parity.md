# Phase 9 — Remaining SLK Radar tools built in the workspace

Date: 2026-12-24
Follows: `docs/phase-8-slk-parity.md`
Reference inspected live at `https://www.slkradar.com/charts?symbol=EURUSD&tf=1H&feed=forexcom` (toolbar, left drawing rail,
right rail, News panel, Bias alerts panel, Alerts condition list).

Every SLK tool from the live chart workspace and landing page is now present. This phase adds the tools that were
still missing after phase 8.

## 1. News — the economic calendar (right rail)

- **Rail slot:** right icon rail between **Bias alerts** and **Lot size**, labelled "News: the economic calendar"
  (titles match the reference). Side-panel header reads `News 21 – 25 Dec`.
- **Data:** `GET /api/market/calendar` proxies the public Forex Factory weekly feed
  (`nfs.faireconomy.media/ff_calendar_thisweek.json`), normalised in `src/lib/market/economic-calendar.ts`
  (ET offsets → UTC epoch ms, impact mapping, dedupe, sorted). Responses are cached server-side for 15 minutes and
  rate-limited per IP; when the feed is down the panel shows an honest error with a retry button.
- **Panel (SLK layout):**
  - Segmented impact filter **High / High + medium / All** (default High + medium; holidays stay visible in every
    filter, low-impact prints appear only in All).
  - Symbol-currency checkbox **Only EUR and USD** (derived from the chart symbol: `EURUSD`, `EURUSD=X`, `XAUUSD`,
    `US30`, `GER40` …; hidden for symbols without a calendar currency such as `BTCUSDT`).
  - Day groups: **Today · Thu 24 Dec** with a live blue **Now 7:31 PM** divider between released and upcoming
    events, **Tomorrow · Fri 25 Dec**, then **Earlier this week** with Yesterday and earlier days.
  - Rows show UTC time, currency chip, event title, holiday chip or 1–3 impact bars, `F:` forecast / `P:` previous.
  - Footer: "Calendar from Forex Factory. Times are in UTC." plus a refresh control.
- **News reminders (SLK "remind me 60 minutes before"):** upcoming high/medium rows carry a bell toggle
  (`src/store/news-reminders.ts`, persisted as `vantick.news-reminders.v1`). `NewsReminderMonitor` (mounted once in
  `Providers`) checks every 30 s and fires a toast plus a browser notification (when allowed and alerts are enabled
  in Preferences) exactly 60 minutes before the release.

## 2. Bias alerts (right rail)

The reference lists the bias alerts its Telegram bot sent over the last 30 days and draws any of them with one press.
Vantick computes the same three-pillar read **on-device from the chart's own candles** (no bot history exists to
import, so no rows are fabricated):

- **Chain:** two timeframes, e.g. **4H → 1H** (`higherTimeframe()` picks the next slower timeframe ≥ 3× the active one).
  The higher timeframe candles come from the existing `useCandles` query for that timeframe.
- **Pillars:** **Structure** (BOS/CHoCH vs the higher-timeframe trend), **Liquidity** (wick sweep of opposing
  liquidity inside the 24 bars before the break), **Key level** (unmitigated FVG / order block / breaker backing the
  broken level).
- **Panel:** period selector **Last 30 days / Last 14 days / Last 7 days**, a live "Money-flow bias" card
  (`Bearish bias · 2 / 3 pillars aligned` + chain + last event), then the alert list — each card shows direction,
  BOS/CHoCH, alignment count, UTC time, chain, break price, compact pillar checklist, entry / stop / 2R target.
- **Draw on chart:** the **Draw** button places a real Long/Short position drawing (entry at the break, stop 1.5 ATR,
  `rr: 2`) on the active chart at the alert's bar, selects it (floating toolbar appears) and toasts the trade plan.
- Pure logic in `src/lib/bias-alerts.ts` (`buildBiasAlerts`, `buildBiasSnapshot`, `higherTimeframe`, `chainLabel`).

## 3. Alerts — SLK trigger types

`src/lib/alerts.ts` now also evaluates the triggers listed in SLK's Alerts panel, available in the chart dock and on
`/alerts` (new **Candle patterns** group):

| Trigger | Behaviour |
| --- | --- |
| Crossing up / Crossing down | Bar trades through the level after starting on the other side (high ≥ level for up, low ≤ level for down, prior close on the opposite side) |
| Rejects above / Rejects below | Wick breaks the level and the candle closes back on the original side in the rejection direction |
| Confirmation: 4th's bullish / bearish pin bar | Rejection wick ≥ 2× body (and ≥ 40% of range) with the close in the opposite 40% of the range |
| Confirmation: bullish / bearish CISD | Latest candle closes through the open of the prior opposite-colour candle (change in state of delivery) |

All remain edge-triggered through the existing `conditionMet` gate and work with the browser monitor and the
`/api/alerts/evaluate` cron route unchanged.

## 4. Checklist — all SLK tools in Vantick

| SLK tool | Where |
| --- | --- |
| Tabs, symbol picker, compare/add, bar replay, indicators, save layout, theme, timeframes + All timeframes, chart type, snapshot, settings, fullscreen, undo/redo | Phase 2–8 (`ChartPageClient`, `PriceChart`) |
| Left drawing rail: cursors, trend, fib/Gann, patterns, positions, brush/shapes, text, emoji/icons, measure, magnet + options, keep drawing, favourites bar, lock/hide/remove, hide rail | Phase 5 + phase 8 (`drawing-tool-catalog`, `ChartPageClient`) |
| Watchlist dock, saved layouts, object tree & data window, lot size calculator, chart context menu, Alt+R | Phase 3–8 |
| **Bias alerts** | **This phase** — `BiasAlertsPanel` |
| **News (economic calendar)** + **news reminders** | **This phase** — `NewsCalendarPanel`, `NewsReminderMonitor`, `/api/market/calendar` |
| Alerts + SLK triggers (crossing, rejection, pin bar, CISD) | This phase + phase 4 |
| Scanner, MTF Intelligence, Journal, Performance, Backtesting, AI analyst, saved watchlists/layouts, templates, favorites | Existing pages/stores (unchanged) |

Out of scope by nature (third-party channels, not chart tools): SLK's Telegram bot delivery and browser extension.
Bias alerts here are generated locally from the loaded candles instead of a remote bot feed, which is stated in the
panel footer.

## 5. Verification

- `pnpm exec tsc --noEmit` — clean.
- `pnpm exec vitest run` — 37 files / 490 tests passing, including new suites:
  - `src/lib/market/economic-calendar.test.ts` (8 tests: feed parsing & UTC conversion, filters, symbol currencies,
    UTC formatting, day grouping, Today/Now/earlier split)
  - `src/lib/bias-alerts.test.ts` (7 tests: chain mapping, alert shape/long-short invariants, lookback window,
    snapshot pillars)
  - `src/lib/alerts.test.ts` (+4 tests: crossing, rejection, pin bar, CISD)
- Browser checks at 1440×900 and 955×588 (dark and light):
  - News panel matches the reference layout (`News 21 – 25 Dec`, filters, `Only EUR and USD`, Today/Tomorrow/Earlier
    groups, Now divider, footer). Real Forex Factory data loads; bell toggle stores a reminder and persists.
  - Bias alerts panel renders the money-flow card and 12 alerts for EURUSD 1H; **Draw** added a Long position
    (entry 1.0696 / stop 1.0685 / target 1.0720), selected it and showed the floating drawing toolbar.
  - Alert condition dropdown lists all 22 conditions including the 8 new SLK triggers.
