# Phase 5 — SLK drawing tools & category parity (implementation notes)

Date: 2026-12-24  
Follows: `docs/phase-0-audit.md`, `docs/phase-1-implementation.md`, `docs/phase-2-implementation.md`, `docs/phase-3-implementation.md`, `docs/phase-4-implementation.md`  
Branch: `docs/phase-0-audit`

## 1. Scope delivered

The Vantick drawing rail was reorganised into the same category structure as SLK Radar Charts
(`https://www.slkradar.com/charts?symbol=EURUSD&tf=1H&feed=forexcom`, checked 2026-12-24) and every tool shown in SLK's
`Drawing tools` menus was implemented with real geometry/rendering, not placeholder buttons.

- **Rail:** 8 split category buttons (main icon activates the last-used tool in the category, the corner chevron opens
  the flyout), plus direct `Measure`, a favourites toggle and bottom utilities.
- **Coverage:** all 61 SLK drawing/cursor/icon/measure tools are represented in `DRAWING_TOOL_CATALOG` and
  `DRAWING_TOOLS` (59 `DrawingKind`s + `cursor` + `eraser`). A unit test locks the SLK tool list against the catalog.
- **Flyouts:** SLK category names, order, per-tool star (favourites), active check state, replay disabling, and keyboard
  dismissal (Escape / outside click). Flyouts use fixed positioning so they escape the rail's scroll container.
- **Mobile:** the Drawing tools popover now groups tools by the same categories inside a scrollable sheet.
- **Right-dock integration:** the Objects panel lists every new kind with its own glyph and editable label/glyph fields.

## 2. Category structure (verified from SLK's accessibility tree)

| Rail slot | SLK category / primary | Tools in Vantick flyout |
| --- | --- | --- |
| Cursors | Cursors / Cursor ("Cross" in SLK) | Cursor, Eraser |
| 1 | Trend tools / Trend line | Trend line, Ray, Info line, Extended line, Trend angle, Horizontal line, Horizontal ray, Vertical line, Cross line, Parallel channel, Regression trend, Flat top/bottom, Disjoint channel, Pitchfork, Schiff pitchfork |
| 2 | Gann and Fibonacci tools / Fib retracement | Fib retracement, Trend-based fib extension, Fib channel, Fib time zone, Gann box, Gann fan |
| 3 | Patterns / XABCD pattern | XABCD pattern, Head and shoulders, ABCD pattern, Triangle pattern, Three drives pattern, Elliott impulse wave (1·2·3·4·5), Elliott correction wave (A·B·C) |
| 4 | Forecasting and measurement tools / Long position | Long position, Short position, Anchored VWAP, Fixed range volume profile, Anchored volume profile, Price range, Date range, Date and price range |
| 5 | Geometric shapes / Brush | Brush, Highlighter, Arrow marker, Arrow, Arrow mark up, Arrow mark down, Rectangle, Rotated rectangle, Path, Circle, Ellipse, Polyline, Triangle, Arc, Curve |
| 6 | Annotation tools / Text | Text, Note, Price note, Callout, Price label, Flag mark |
| 7 | Emojis and icons / Icons | Built-in symbol marker palette (14 glyphs) |
| direct | Measure | Measure |
| utilities | — | Magnet (weak/strong menu), Keep drawing, Favourites bar toggle, Lock all, Hide all, Remove drawings, Hide toolbar |

## 3. Key implementations

### 3.1 Geometry & statistics (`src/lib/drawing-geometry.ts`)

New pure, tested helpers:

- `linearRegression(values)` — least-squares slope/intercept + population residual deviation for **Regression trend**.
- `anchoredVwapSeries(candles, anchorTime)` — cumulative typical-price VWAP from an anchor bar. Returns `[]` when the
  anchored window has zero volume (no fabricated VWAP on FX feeds without volume).
- `circleFromThreePoints(a,b,c)` and `arcThroughPoints(p0,p1,p2)` — **Circle**/ **Arc** (collinear fallback = polyline).
- `gannFanRays(p0,p1,W,H)` — 9 clipped Gann rays (8x1 … 1x8) with the anchor→second point defining 1x1.
- `GANN_BOX_RATIOS` — 1/8 ratio grid for **Gann box**.
- `smoothPath(points)` — midpoint quadratic smoothing for **Path**.

### 3.2 Tool rendering (`src/components/chart/drawing-shapes.tsx`)

- **Trend tools:** Info line (price Δ, %, bars, duration), Trend angle (signed degrees relative to horizontal), Horizontal
  ray, Cross line, Regression trend (±2σ channel computed from the closes between the two anchors), Flat top/bottom
  (3 anchors: sloped side + flat price level, extended right), Disjoint channel (3 anchors), Schiff pitchfork (shares the
  pitchfork renderer with the origin shifted half-way to the first swing).
- **Gann/Fib:** Gann box (1/8 grid + diagonals), Gann fan (labelled rays spread along the clip length).
- **Patterns:** XABCD (leg ratio stats), Head and shoulders (neckline extended), Triangle pattern (converging A–C–E /
  B–D–E rails), Three drives (numbered drives), Elliott impulse (0–5), Elliott correction (A–B–C).
- **Forecasting:** Anchored VWAP, Fixed range volume profile (2-corner box, real `computeVolumeProfile`, POC/VAH/VAL
  labels suppressed when they collide with POC), Anchored volume profile (anchor → latest bar), Date and price range.
- **Geometric shapes:** Highlighter (broad translucent freehand), Arrow marker / up / down, Rotated rectangle (3-point
  baseline + perpendicular offset), Path (multi-click smooth), Circle (centre + edge), Polyline (multi-click),
  Arc (3 points), Curve (quadratic Bézier).
- **Annotations:** Note (folded-corner sticky note), Price note, Price label, Flag mark, plus existing Text/Callout.
- **Icons:** one-point marker chip rendering the chosen glyph (`activeIcon`, default `◉`).
- **Shared context:** `ShapeCtx` now receives `allCandles`, `toX(time)` and `toY(price)` so data-driven tools map real
  candles to screen coordinates; the preview path passes the same context.
- **Hit-area guard:** every `<rect>`/`<polygon>` must declare a fill (transparent for hit areas) so none can fall back to
  SVG's default black fill. This is enforced by the renderer smoke test.

### 3.3 Interaction (`src/components/chart/PriceChart.tsx`)

- **Freehand:** `brush` + `highlighter` share pointer-capture drawing (up to 240 sampled points).
- **Variable-point tools:** `path` and `polyline` add a point per click; finish with **double-click** or **Enter** (the
  duplicate click that precedes a double-click is ignored); Escape/cancel clears the draft. Readout shows point count.
- **Eraser:** selecting Eraser in the Cursors flyout enables hit areas on unlocked drawings; clicking a shape removes it
  (locked drawings ignored), with Undo/Redo support.
- **Magnet:** weak magnet snaps to nearest O/H/L/C (previous behaviour); strong magnet snaps to the candle high/low.
  Magnet options flyout selects the strength and turns the magnet on.
- **Icons:** placing `icon` captures `activeIcon`; glyph can be changed later in the Objects panel.
- **Inline text:** Text, Note and Callout open the inline editor; price/flag/line labels stay editable in the Objects panel
  (or the price note's optional sub-label).

### 3.4 Store & rail state (`src/store/chart.ts`, `ChartPageClient.tsx`)

- New persisted fields: `magnetStrength`, `favouriteTools`, `activeIcon`.
- New bulk actions (with drawing history): `patchAllDrawings({ locked, hidden })`, `clearAllDrawings()`.
- Rail utilities implement Lock all (toggle), Hide all/Show all (toggle, disables handles while hidden), Remove drawings
  (menu: this chart N / all charts N, confirm + undoable), and Hide toolbar (existing).
- Favourites (re-worked 2026-12-25 to match SLK live): starring any tool in a flyout appends it to a floating
  `SlkFavouritesBar` beside the rail (up to 24) and reveals the bar even when it was hidden. The rail star button above
  `Lock all` toggles the bar — disabled placeholder `Favourites bar: star a tool in a menu to add it`, then
  `Hide favourites bar` / `Show favourites bar`. The bar is dragged by its grip (percent anchor inside the chart area,
  clamped to stay visible), right-click/click on the grip offers `Vertical` / `Horizontal` / `Compact`, and removing the
  last favourite hides the bar and re-disables the rail toggle. Persisted: `favouritesBarVisible`,
  `favouritesBarOrientation`, `favouritesBarSize`, `favouritesBarPosition` (all in `vantick.chart.v1`).
- Each rail category remembers its last-used tool for the main icon (synced from `activeTool`, including mobile and
  favourite selections).

## 4. Verification

Automated checks (all passing):

- `pnpm exec tsc --noEmit` — clean.
- `pnpm build` — clean production build (all 25 routes compiled/prerendered).
- `pnpm test` — **11 files / 196 tests**:
  - `drawing-geometry.test.ts` 23 tests (adds regression, anchored VWAP, circumcircle/arc, Gann fan rays, smoothPath).
  - `drawing-tool-catalog.test.ts` 5 tests (SLK category names/order, primary inclusion, no duplicates, all 61 tools,
    freehand/variable classification, glyph palette).
  - `drawing-shapes.test.ts` 63 tests — server-renders **every** `DrawingKind` (59 kinds × normal + selected) and asserts
    non-empty markup, no `NaN`/`Infinity`, no rect/polygon without an explicit fill, plus real-data assertions for
    regression/VWAP/volume profile and the no-volume VWAP case.
- Browser QA (`agent-browser`, live dev server on :3000):
  - 1440×900: category rail + all flyouts, trend tools flyout, Info line, Regression trend, Gann fan (labels readable),
    Polyline via Enter, icon marker `◉`, favourites pin, eraser deletion, Lock/Unlock all, Hide/Show all, Remove drawings
    menu (counts 4), Fixed range volume profile + Anchored VWAP (`VWAP 46,440.64`).
  - 926×588 dark (current preview viewport): rail fits with utilities, flyout positions, VP/VWAP readable.
  - 390×844: mobile Drawing tools sheet renders grouped categories with internal scroll and Magnet/Keep drawing footer.
  - No horizontal overflow or clipped flyouts observed. Screenshots: `/tmp/v0-workspace/browser/screenshots/tools-*.png`.

## 5. Deliberate differences / limitations

- **Emojis picker:** SLK opens a searchable Twemoji picker with Emojis and Icons tabs. Vantick ships a lightweight
  built-in marker palette (14 symbol glyphs: ◉ ■ ✓ × ▲ ▼ ● ◆ ! ? ↑ ↓ ↗ ↘) with no external Twemoji dependency and no
  emoji search; glyphs can be edited per object in the Objects panel. The category keeps SLK's label "Emojis and icons".
- **Cursor naming:** SLK labels its first cursor button "Cross"; Vantick calls the same pointer/selection mode "Cursor"
  and "Eraser" for the second flyout entry.
- **Gann fan scale:** angles are 1x1-relative in screen space using the anchor→second-point vector. On a log price axis
  this follows screen geometry rather than a logarithmic Gann calculation.
- **Flat top/bottom:** implemented with SLK's 3 anchor points (two for the sloped side, one for the flat price level);
  the channel extends to the right edge like other channel tools.
- **Volume-profile drawing tools vs indicator overlay:** the new Fixed range / Anchored volume profile drawings compute
  their own profile from the candles in their range and are independent of the Phase 3 Volume profile indicator toggle.
  Historical intrabar distribution is approximated using the same candle-range volume model as the indicator.
- **Fixed range VP labels:** VAH/VAL text is hidden when within 14px of the POC label to prevent overlap; lines remain.
- **Icon glyph fonts:** glyphs are restricted to symbol characters that rendered consistently in the QA browser; emoji
  characters and Twemoji images are not used.
- **Replay:** all non-cursor drawing tools (including Eraser) are disabled during Bar replay, matching the existing
  replay locking policy.
