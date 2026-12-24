# Phase 8 — Hidden scrollbars, visible Bid/Ask lines & SLK feature parity pass

Date: 2026-12-24  
Follows: `docs/phase-0-audit.md` … `docs/phase-7-chart-settings.md`  
Branch: `docs/phase-0-audit`

## 1. Requested fixes

### 1.1 Invisible scrollbars

`src/app/globals.css` now hides scrollbars everywhere while keeping every container scrollable:

```css
* { scrollbar-width: none; -ms-overflow-style: none; }
*::-webkit-scrollbar { width: 0; height: 0; display: none; }
```

This covers the chart settings modal body (which previously showed a scrollbar), the right dock, object tree/data window,
watchlist, mobile drawers and all horizontal panel tab strips. Verified `getComputedStyle(document.documentElement).scrollbarWidth`
returns `none`; wheel/touch scrolling still works.

### 1.2 Bid & Ask lines not showing

- **Root cause addressed:** the phase-7 defaults (`1px dotted`, nearly invisible and completely overlapping the last-price
  line on tight-spread crypto pairs) were easy to miss. Defaults are now **2px solid** for both Bid and Ask with axis labels on.
- **Existing saved state:** persisted chart store bumped to **v4**. The migration promotes only untouched legacy defaults
  (`bidAskLineWidth === 1 && bidAskLineStyle === "dotted"`) to the visible 2px solid style; explicit user customisations are
  preserved, and all new appearance keys still merge over `DEFAULT_APPEARANCE`.
- **Guaranteed rendering path:** `PriceChart` creates/updates the Bid & Ask price lines on the main series whenever the
  Binance stream (or `/api/market/book` fallback) has a live bid/ask, respecting `bidAskLines`, `bidAskLineLabels`, colours,
  style, width and price-scale labels; they are removed only when disabled, during replay, or for feeds without a live book.
- **Non-Binance feeds:** Yahoo/demo have no real order book; the legend clearly shows `Bid — Ask — delayed feed` / `sample feed`
  and the chart intentionally does not fabricate price lines. The Settings hint states live updates require the Binance feed.

## 2. SLK feature pass

Checked SLK Radar live (charts page, drawing tools, Chart settings, Object tree, Data window, drawing floating toolbar,
drawing settings, Lot size calculator and chart context menu) and closed the highest-value gaps:

| SLK feature | Vantick implementation |
| --- | --- |
| Object tree & Data window rail module | Right rail button **Object tree and data window** (moved to the bottom of the rail, matching SLK); visible from `md` (so it is reachable in the 926px preview); opens a dock with segmented **Object tree / Data window** tabs, `SYMBOL · Feed, TF` group header, SLK empty hint, rows with lock / hide / remove icons, selected-row highlight and close button on mobile |
| Data window | Date, Time, Open, High, Low, Close, Change (value + %, coloured), Volume; follows crosshair time across panes via the crosshair bus and falls back to the latest bar; visible indicator series values also listed |
| Floating drawing toolbar | Appears top-centre (below the status line so it never covers live values): Settings, Line colour swatch, Line width, Hide, Lock, Delete drawing and More menu (Solid/Dashed/Dotted, Duplicate drawing, Bring to front, Send to back, Style & visibility…) |
| Drawing settings modal | Title = drawing tool; **Style / Visibility** tabs; Line colour + width + line style, text/icon/R:R where applicable; Show/Lock toggles, layer order buttons; Template menu (use as tool default / reset to theme default); Cancel/Ok |
| Lot size calculator | Right-rail **Lot size** panel (SLK location): `1 pip = … on SYMBOL`, Account balance + currency, Risk (`%` or currency), Stop loss (`Pips` / `Prices`), Contract size + unit per lot, broker note, live Position size result (lots, risk amount, stop distance, position units) |
| Chart context menu | Right-click chart: Reset chart view (`Alt + R`), Copy price at cursor, Object tree, Settings…; closes on outside click/Escape |
| Alt + R shortcut | Resets chart view on the active pane |
| Visible right rail at preview width | Right rail now appears from `md` (768px) instead of `lg` (1024px); on the 926×588 preview it is visible and opens the dock as an overlay drawer |

### 2.1 New/changed files

- `src/components/chart/ObjectTreeDock.tsx` (new) — Object tree, Data window, drawing settings modal.
- `src/components/chart/DrawingSelectionToolbar.tsx` (new) — SLK-style floating drawing toolbar.
- `src/components/chart/ChartSidePanel.tsx` — uses `ObjectsDataDock`, adds `Lot size` panel/tab.
- `src/components/chart/PriceChart.tsx` — right-click menu, Alt+R, bid/ask default style rendering, toolbar/drawing-settings hooks.
- `src/components/chart/ChartPane.tsx` / `ChartPageClient.tsx` — callbacks for context menu, right rail order (`Lot size` before `Object tree`), rail title, `md` breakpoint.
- `src/store/chart.ts` — `reorderDrawing`, visible bid/ask defaults, store v4 migration.
- `src/lib/lot-size.ts` + `.test.ts` (new) — pure position-size calculations.
- `src/lib/chart-format.ts` + `.test.ts` — data-window date/time formatters.
- `src/app/globals.css` — hidden scrollbars.

## 3. SLK modules still not built (deliberately not faked)

- **News / economic calendar** — SLK embeds external news/calendar feeds; Vantick has no configured provider for these. Adding a
  real feed requires a news/calendar integration rather than placeholder rows.
- **Bias alerts from the bot** — depends on SLK's own bot service.
- **Compare / add symbol overlay** — our header adds symbols to the watchlist; a multi-symbol compare overlay on the chart is
  not implemented.
- **Drawing timeframe visibility ranges** (SLK Visibility tab: Minutes/Hours/Days/Weeks/Months ranges) — Vantick stores each
  drawing per instrument + provider + timeframe, so a drawing never appears on another timeframe; the Visibility tab therefore
  offers Show / Lock / Layer order with an explanatory note. Changing storage to cross-timeframe drawings is a separate
  migration.
- **Corporate events / dividends / splits** in Events (feeds don't provide them; session breaks are implemented).
- **Open at previous close** — would require rebasing real exchange OHLC opens.
- **Paste drawing / Flag symbol / Add alert at cursor price** in the chart context menu — no drawing clipboard/flag field in
  Vantick; alerts remain in the Alerts panel (rail).

## 4. Validation

- `pnpm typecheck` — clean.
- `pnpm test` — **14 files / 226 tests** (adds `lot-size.test.ts` 6 tests, data-window formatting in `chart-format.test.ts`).
- `pnpm build` — production build (run at the end of this phase; see terminal output).
- Browser QA (`agent-browser`):
  - Fresh 1440×900: Bid/Ask lines now clearly visible (2px solid red Ask / green Bid with axis labels); scrollbars absent.
  - Right-click menu: Reset chart view (Alt + R), Copy price 47,619.13, Object tree (opens dock), Settings… (opens Chart settings).
  - Object tree: drew Trend line + Rectangle; rows show lock/hide/remove; selecting opens floating toolbar; colour changed to amber,
    width 2.5px, More menu → line style / duplicate / layer order; duplicate created a third row; Settings opened the Style/Visibility
    modal; dashed 3.5px + Lock + Bring to front applied after Ok; Visibility note explains per-timeframe storage.
  - Data window: latest bar + hover bar both populated (`Thu, 24 Dec '26`, `08:00 UTC`, OHLC, Change, Volume) and updated on
    crosshair movement.
  - Lot size: BTCUSDT, balance 5000 USD, risk 1%, stop 20 pips, contract 1 → 2.5 lots, risk USD 50, stop 20 pips, 2.5 BTC.
  - 926×588 dark: right rail visible; opening Object tree from the rail shows overlay drawer + segmented tabs + selected row
    + floating toolbar; no scrollbars.
  - No page/console errors; fixed earlier dev-server OOM by restarting the preview service.
  - Screenshots: `/tmp/v0-workspace/browser/screenshots/parity-*.png`, `final-parity-926*.png`.
