# Phase 10 — Long / Short position tools rebuilt to SLK Radar parity

Date: 2026-12-24
Reference inspected live at `https://www.slkradar.com/charts?symbol=EURUSD&tf=1H&feed=forexcom`
(rail glyph, forecasting flyout, a drawn Long and Short position, selected state and the Inputs / Style / Visibility dialog).

## 1. Icons — imported from SLK

`src/components/chart/slk-tool-icons.tsx` carries SLK's own 28×28 SVG paths for **Long position** and
**Short position** (boxed chart with the up / down arrow), copied verbatim from the live rail and flyout.
`slkToolIcon()` wraps each glyph so the rail, forecasting flyout, favourites, mobile tools sheet and active-tool
badge all render the SLK icons through the existing `TOOL_ICONS` map.

## 2. Model — `src/lib/chart/position-settings.ts`

- Inputs: Account size (1000), Lot size (100000), Risk (25, % or fixed amount), Leverage (10000), Qty precision
  (0–4 decimals, default 2).
- Style: Lines colour / width / style, Stop colour (#f23645), Target colour (#089981), Text colour + font size (12),
  Stats multi-select (SLK's 13 stats, all but TP PnL / SL PnL on by default), Compact stats mode, Always show stats,
  Trade arrow, Price labels.
- `computePositionMetrics()` derives pips (1 pip = 0.0001 on EURUSD and other price-magnitude rules), percent offsets,
  R:R, risk amount, Qty, account "Amount" at target / stop (SLK's 1250 / 750 example) and open PnL.
- `formatPositionPill()` / `buildPositionStatLines()` produce the exact SLK strings, e.g.
  `Target: 0.00238 (0.222%) 23.8 pips, Amount: 1250` and `Open PnL: −0.00232, Qty: 1.05` /
  `Risk/reward ratio: 1`. Stored data stays backwards compatible (`extra.position`, `extra.rr`; default R:R is now 1:1
  like SLK, and old `showStats: false` values no longer hide the stats box).

## 3. Chart rendering and interaction

- `drawing-shapes.tsx`: solid 20% tinted reward / risk rectangles, lines-coloured entry line, tinted borders, dashed
  trade arrow from the entry anchor to the target corner, price tags (target / entry / stop) and — when selected or
  "Always show stats" — the target pill above/below the reward edge, stop pill on the outer stop edge and the stats
  box below the entry (green when open PnL is positive, red when negative). Unselected positions stay clean.
- `PriceChart.tsx`: SLK handles — target square and entry / stop circles on the left edge, plus a right-edge square
  that resizes the box; dragging the target square adjusts the R:R live. Live price feeds open PnL.
- `DrawingSelectionToolbar.tsx`: Profit / Stop background colour buttons replace the single line colour for positions.
- `DrawingSettingsModal.tsx`: positions open on SLK's **Inputs** tab (editing entry, profit level and stop level in
  pips or price moves the anchors) and gained the SLK **Style** tab (lines, stop/target/text colours, font size, stats
  multi-select, compact stats, always show stats, trade arrow, price labels).

## 4. Verification

- `pnpm exec tsc --noEmit` — clean.
- `pnpm exec vitest run` — 44 files / 553 tests passing, including `position-settings.test.ts` (9 tests: SLK defaults,
  legacy merge, pip sizing, long/short metrics & amounts, pills, stat rows) and the new position rendering case in
  `drawing-shapes.test.ts`.
- Browser checks (1440×900, light and dark): SLK long/short glyphs in the rail and flyout; two-click Short placement
  renders the tinted zones, price tags and trade arrow; selecting shows the SLK pills, stats box and blue handles;
  dragging the target handle updates target price, pips, amount and R:R; Inputs and Style tabs, stats menu and the
  profit/stop background colour buttons work.
