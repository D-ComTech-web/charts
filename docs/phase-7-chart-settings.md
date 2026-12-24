# Phase 7 — SLK-style Chart settings & customizable Bid/Ask lines

Date: 2026-12-24  
Follows: `docs/phase-0-audit.md` … `docs/phase-6-live-chart-data.md`  
Branch: `docs/phase-0-audit`

## 1. What SLK exposes (checked live)

SLK Radar's gear button opens **Chart settings** with four tabs:

- **Symbol** — Candles: Body (two swatches), Borders (checkbox + two border swatches), Wick (two swatches); Line chart colour;
  Time zone (`Automatic UTC`).
- **Status line** — Instrument: Logo, Open market status, Chart values; Indicators: Titles, Inputs, Values, Background +
  opacity slider (78% default); Template / Cancel / Ok footer.
- **Canvas** — Background colour; Vertical/Horizontal grid lines (+ colours); Crosshair (+ colour); Watermark; Scales
  (text colour, text size, lines, invert scale, Price label, Price line + colour + thickness); Time scale hours format.
- **Events** — Session breaks + colour / thickness / line style.

SLK does not currently ship dedicated Bid/Ask line controls (only generic Price line controls). Vantick keeps the same
tab layout, modal footprint (header → underline tabs → scrollable form → sticky footer) and control styling, and adds a
**Bid & ask lines** section in the same Canvas tab using the same swatch/select rows.

## 2. Implemented in Vantick

### 2.1 Modal shell & UX (`src/components/chart/ChartSettingsModal.tsx`)

- Opened from the existing toolbar gear in the same top-right location as SLK.
- Same four tabs, labels and order: **Symbol**, **Status line**, **Canvas**, **Events**.
- Footer: **Template** (left), **Cancel**, **OK** (right), matching SLK's Template / Cancel / Ok placement.
- Modal fits the 588px-tall preview viewport (`max-h-[calc(100dvh-24px)]`): sticky tab bar, scrollable body, always-visible
  footer. (Required a small additive `panelClassName` / `bodyClassName` option on the shared `Modal`.)
- **Live preview + rollback:** changes apply immediately; Cancel, X, backdrop or Escape restores the appearance captured
  when the modal opened; OK commits. Esc inside a colour popover closes only the popover.
- **Template menu:** SLK Radar defaults, Compact status line, Clean canvas, High-contrast price lines, Reset everything,
  and a shortcut to Structure overlays.
- **Colour pickers:** SLK-style square swatch button opening a 12-swatch grid + native custom colour + Auto (theme
  default) row. Popovers are portalled to `document.body` so they are never clipped by the scrolling modal body.
- Checkboxes are custom square SLK-style controls over native inputs (keyboard + screen-reader accessible).

### 2.2 Customizable fields

`Appearance` in `src/store/chart.ts` (persisted; migration v3 merges new defaults into older saved state):

| Tab | Controls |
| --- | --- |
| Symbol | Chart style (retained from earlier Vantick modal); candle Body up/down; Borders + up/down border colours; Wick up/down; Line chart colour; Time zone (Automatic UTC / Local browser) |
| Status line | Logo; Open market status; Chart values; Live data: Bid/ask quote, Spread, Bar close timer, Chart clock (UTC/local); Indicators: Titles, Inputs, Values, Background + opacity slider (10–100%) |
| Canvas | Background colour (Auto = theme); Vertical/Horizontal grid lines + colours; Crosshair + colour/line style/thickness; Brand watermark + colour; Scales text colour, text size (9–15px), scales lines + colour, Invert scale, Price label, Price line + colour + thickness (1–4px); **Bid & ask lines**: enabled, Axis labels, Bid colour, Ask colour, line style (solid/dashed/dotted), thickness (1–4px); Time scale hours format (24h/12h) |
| Events | Session breaks + colour, line style, thickness |

All controls are wired to rendering or behaviour (no decorative toggles). `DEFAULT_APPEARANCE` now includes all fields;
saved layouts and backups merge over the defaults so old data keeps working.

### 2.3 Bid & Ask lines

- Rendered on the main series as price lines at the live best bid/ask from the Binance book ticker (see Phase 6).
- Now use `appearance.bidColor`, `appearance.askColor`, `appearance.bidAskLineStyle`, `appearance.bidAskLineWidth`,
  `appearance.bidAskLineLabels` and the master `appearance.bidAskLines` toggle; updates apply live without rebuilding the
  chart and remove the lines cleanly when disabled/replay/non-Binance.
- Axis labels toggle controls `Bid`/`Ask` tags on the right price scale independently from the Last-price label/line
  (Canvas → Scales → Price label / Price line).
- Status-line Bid/Ask chip and Spread text have their own toggles on the Status line tab; `showSpread` hides the spread
  text inside the chip while keeping Bid/Ask values.
- Legend status-line card respects Background + opacity; indicator rows respect Titles/Inputs/Values; clock honours the
  UTC/Local and 12h/24h settings (chart axis, crosshair/overlay labels and the clock all share the same formatters).

### 2.4 Chart rendering wiring (`PriceChart.tsx`)

- `styleChartOptions()` maps appearance to lightweight-charts options for build and live updates: canvas background,
  text colour/size, grid visibility/colours, crosshair mode/colour/width/style, scale borders/ticks/invert, time-scale
  tick/crosshair formatters (`src/lib/chart-format.ts`), price line and candle borders.
- Watermark colour applies to the bottom-left brand lockup; snapshot export uses the custom background colour.
- Session breaks (`findSessionBreaks` in `src/lib/chart-format.ts`) draw vertical markers at gaps beyond the expected next
  bar (weekends/overnight/halts) using the Events colour/style/thickness; continuous 24/7 crypto series yield none.
- `Series` options now honour `borderVisible`, `borderUpColor`, `borderDownColor`, `lastValueVisible`,
  `priceLineVisible`, `priceLineColor`, `priceLineWidth`.

## 3. Validation

- `pnpm typecheck` — clean.
- `pnpm test` — **13 files / 219 tests**, adding `src/lib/chart-format.test.ts` (7 tests: 12/24h formatting, tick mark
  types, crosshair/clock labels, session-break detection for 24/7, weekend gaps, overnight gaps, DST tolerance, month
  rollover).
- Browser QA (`agent-browser`):
  - 926×588 light & dark: modal fits with sticky tabs and visible Template/Cancel/OK; Symbol/Status line/Canvas/Events
    render with SLK-like spacing; long Canvas tab scrolls while tabs/footer stay fixed.
  - Bid & Ask: changed Ask colour to amber, style Dotted → Solid, thickness 1px → 2px, Axis labels off; chart lines/labels
    updated live and after OK. Cancel test (turn lines off + Invert scale on → Cancel) restored lines and non-inverted
    scale, verified by reopening settings.
  - Status line: hid Logo, Chart values, Bid/Ask quote, timer, clock → legend reduced to symbol/TF/source/Live badge; Template
    → SLK Radar defaults restored everything.
  - Canvas: Background `#0b1220`, both grid lines off, Invert scale on, Price line off → canvas colours/inverted axis
    applied; popover portal rendered above the modal unclipped.
  - Hours format 24 → 12: clock reads `8:16:13 AM UTC`; axis tick labels change to 12-hour format.
  - Events: AAPL 1D + Session breaks on → dashed session markers rendered at weekends (offscreen lines filtered).
  - No console errors or hydration warnings throughout.
  - Screenshots: `/tmp/v0-workspace/browser/screenshots/settings-*.png`.

## 4. Deliberate limitations / differences

- **Open at previous close** (SLK Symbol tab) is not implemented: the chart renders exchange OHLC opens as delivered by
  the feed; re-basing opens onto the prior close would alter real market data.
- **Instrument vs brand watermark:** SLK's canvas watermark settings refer to its own watermark layer; Vantick applies
  the Watermark colour to its existing Vantick brand lockup. No replay-specific watermark variant.
- **Time zone options:** Automatic UTC and browser Local only (no arbitrary exchange timezone list).
- **Templates** are local presets (four built-ins + reset) rather than SLK's account-saved templates.
- **Events:** session breaks are implemented; corporate events (dividends/splits/earnings) are not provided by the
  connected public feeds.
- **Bid/Ask book:** live lines remain Binance-only; delayed/sample feeds show explicit dashes in the status line and no
  fabricated price lines.
- **Price line / Bid-Ask overlaps:** when the spread is one tick, the bid, ask and last-price labels can sit adjacent on
  the right axis; toggling Price label or Axis labels separates them.
