# UI alignment pass — Charts | SLK Radar

Date: 2026-12-24  
Branch: `docs/phase-0-audit`  
Reference inspected: <https://www.slkradar.com/charts?symbol=EURUSD&tf=1H&feed=forexcom> (public interface only, 1440×900 and responsive
breakpoints) plus the earlier measurements in `docs/slk-radar-reference.md`. No private source, algorithms or assets were used.

This pass applied before continuing the remaining directive phases so the chart workspace renders like the live SLK Radar
Charts page rather than merely sharing its tokens.

## 1. What changed

### 1.1 Workspace chrome (`src/components/chart/ChartPageClient.tsx`)

- **Tab bar** is the reference's flush 36 px strip (`chart-tabbar`): independent chart tabs (`ChartTabs.tsx`) labelled
  `SYMBOL TF` (symbol semibold, timeframe muted), a close × on the active/hovered tab, inline double-click rename, a
  right-click tab menu (new / duplicate / next / previous / rename / close / close others) and a 28 px `+` that opens a
  clone of the current chart as a new tab (Alt+Shift+T, Alt+W, Alt+[ / Alt+]). The active tab is painted in the toolbar's
  surface colour with concave shoulders so it merges into the toolbar below; the strip scrolls horizontally when tabs
  overflow and is hidden on phones, matching SLK.
- **Toolbar** is a fixed 46 px single row:
  - removed the duplicate toolbar price ticker (price data lives in the chart legend as on SLK);
  - removed the standalone layout popover; the 1–4 chart grid selector now lives in the Save layout dialog;
  - text actions (`Bar replay`, `Indicators`, `Save layout`) collapse to icon buttons below `xl` (aria-labels preserved);
  - inline timeframes (`5m 15m 1H 4H 1D`) show from `lg` up; below `lg` a compact current-timeframe dropdown replaces them;
  - primary account CTA restyled to the reference's 36 px / radius-10 near-black button;
  - right utility cluster keeps chart type, snapshot, settings, fullscreen, side-panel toggle (`md`–`lg` only), separator and
    undo/redo — matching the reference order and density.
- **Left drawing rail** is collapsible: a bottom chevron hides it to a 28 px strip with an expand chevron; the rail content
  scrolls inside the remaining height (25 tools).
- Kept Vantick functionality: symbol search, add to watchlist, replay, indicators, layout dialog, account menu, theme toggle,
  keyboard shortcuts and the mobile bottom toolbar.

### 1.2 Chart canvas chrome (`src/components/chart/PriceChart.tsx`, `palette.ts`)

- **Legend** is a single compact line like SLK: icon + `SYMBOL · TF · Provider` + status dot + `Live/Delayed/Sample` + inline
  `O H L C` values coloured by candle direction. Indicator readouts and Volume Profile levels remain as extra rows only when
  those tools are enabled.
- **Brand watermark** replaces the large centred symbol watermark: a subtle bottom-left `Vantick` lockup (brand mark +
  wordmark) links back to `/dashboard`, matching SLK's bottom-left logo placement. Controlled by the existing watermark setting.
- **Zoom controls** (24 px group: zoom in / out / reset) moved from bottom-left to the bottom-right inside the plot, next to the
  `Auto` button, so they no longer cover the brand lockup or the right price scale.
- **Grid** contrast was reduced (light `rgba(24,24,27,0.028)`, dark `rgba(250,250,250,0.03)`) to match the reference's nearly
  invisible grid.

### 1.3 Watchlist dock & side panel (`src/components/chart/ChartSidePanel.tsx`)

- **Single reference-style dock header** for Watchlist: active list selector (with chevron menu) + honest data status
  (`Live`, `Delayed`, `Sample`, `Live + delayed`, `Quotes unavailable`) + add-symbol button + panel collapse button.
  The generic panel header is no longer duplicated above the watchlist.
- **Table** now matches SLK: title-case `Symbol / Last / Chg%` columns, compact 32 px rows, circular instrument icons, no
  provider code badge, muted always-visible remove `×` on the right, no footer strip, selected row tinted.
- Other dock tabs (Alerts, Object tree, Structure, Indicators, AI analyst) keep the shared header at 36 px.
- The below-`lg` compact tab strip auto-scrolls the active tab into view (from Phase 4).

### 1.4 Layout dialog (`LayoutsModal`)

- Added the **Chart layout** selector (Single / 2 charts / 3 charts / 4 charts) using the existing layout glyphs, replacing
  the toolbar layout menu without losing functionality.

### 1.5 Tokens / whole-app consistency

- Existing light/dark tokens were retained (already derived from the SLK measurements): `#f4f4f5` tab bar, white
  toolbar/canvas/dock, `#e4e4e7` borders, `#ebebed` active fills, `#2962ff` accent, `#089981`/`#f23645` candles, dark
  `#000`/`#1e1e21`/`#131316`/`#27272a`.
- Dashboard and Watchlist pages were checked at 1440×900 and already inherit the same neutral surfaces, 1 px borders,
  8–10 px radii and blue primary action styling; no page-level overrides were needed.
- Dark mode and all three breakpoints (1440, 926, 390) were captured for the workspace.

## 2. Reference comparison summary

| Element | SLK Charts (live) | Vantick after this pass |
| --- | --- | --- |
| Tab bar | 36 px `#f4f4f5`, plain-text active tab ~30 px, `+` button | Matches |
| Toolbar | 46 px white, symbol 132×36 radius 9, icon actions, bordered Save layout, Sign in + black CTA, theme toggle, inline TFs + ellipsis, utilities + undo/redo | Matches at ≥1280; compact icon mode below 1280 (926 verified single row) |
| Drawing rail | 48 px white, 36 px icon cells, active `#ebebed`, bottom chevron | Matches; more tools (25) so the rail scrolls; collapse chevron added |
| Legend | One line: symbol · TF · feed · Live · OHLC | Matches (Vantick adds readout rows only when indicators/profile are on) |
| Watermark / logo | Bottom-left SLK Radar logo | Bottom-left Vantick lockup linking to dashboard |
| Bottom-right | `Auto` at corner | Zoom group inside plot + `Auto` at corner |
| Watchlist dock | 316 px white, list selector + Live + add + collapse, title-case columns, 32 px rows, muted × | Matches (list names are Vantick's user lists, e.g. "Crypto majors") |
| Right rail | 40 px white icon rail, active tile `#ebebed` | Matches (Vantick tabs: Watchlist, Alerts, Objects, Structure, Indicators, AI) |
| Dark theme | `#131316` surfaces, `#27272a` lines/fills | Matches tokens; verified at 1440 and 926 |
| Mobile 390 | Full-bleed chart, overlays, bottom controls | Matches layout; bottom toolbar remains Vantick's docked strip |

Deliberate differences kept from Vantick: live Binance/Yahoo/Sample provider labelling (SLK shows FOREX.com), our own list
names, the larger tool/indicator set, the functional zoom buttons next to Auto, and the existing mobile bottom toolbar layout.

## 3. Verification

| Check | Result |
| --- | --- |
| `pnpm typecheck` | Pass |
| `pnpm test` | Pass — 9 files, 118 tests |
| `pnpm build` | Pass — Next.js 16.5.3 (Turbopack) production build |
| Browser QA (agent-browser, 1440×900 light, then 926×588, then dark) | Pass — video `slk-ui-redesign-final-edited.mp4`: workspace loads, watchlist row switches ETHUSDT and the active tab, Save layout grid switches 2 charts ↔ Single, rail collapses/reopens, dock collapses from header and reopens from right rail, theme toggles light ↔ dark, and at 926×588 the toolbar stays a single 46 px row with `overflow = 0`; no console errors |
| Responsive captures | 1440 light & dark, 926 light compact, 390×844 light (`scrollWidth = 390`, no horizontal overflow) |
| Reference capture | `slkradar.com/charts` captured at 1440×900 light for visual comparison (local scratch only) |

## 4. Residual notes

- The custom illustrated tool icons in SLK's rail are replaced by the existing consistent lucide icon set; swapping in a full
  bespoke icon pack is a separate asset task.
- No live price countdown/UTC clock in the price scale corner (SLK shows a candle countdown under the last price); the
  workspace keeps the existing last-price pill only.
- The toolbar collapses labels below 1280 px rather than 1440 px; 1440 matches the reference, and 926 was verified to stay on
  one row without horizontal scrolling.
- Other app pages keep their existing card layouts; they inherit the same tokens and nav shell but are not pixel-matched to
  the SLK chart page.
- No test assertions depend on removed chrome elements (toolbar ticker/layout popover); the layout grid remains available
  through the Save layout dialog.
