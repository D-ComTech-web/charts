# Phase 2 — Drawing system expansion (implementation notes)

Date: 2026-12-24  
Follows: `docs/phase-0-audit.md`, `docs/phase-1-implementation.md`  
Branch: `docs/phase-0-audit`

## 1. Scope delivered

Phase 2 expanded the drawing system from 14 tools limited to 1–2 anchor points to 24 tools, added a
multi-point/freehand creation pipeline, inline text editing, line styles, and per-tool style memory. Existing
tools, persistence keys, undo/redo, cloud payloads and keyboard shortcuts continue to work without migration.

### 1.1 New drawing tools (10 added, 24 total)

| Tool | Group | Anchors | Notes |
| --- | --- | --- | --- |
| Ellipse | Channels & shapes | 2 | Filled bounding-box ellipse with optional label |
| Triangle | Channels & shapes | 3 | Filled triangle with optional label |
| Pitchfork | Channels & shapes | 3 | Andrews pitchfork: median ray + two parallel tines clipped to the chart, optional fill, labels when selected |
| Fib channel | Fibonacci | 3 | Seven parallel Fibonacci channel lines offset toward the width point, with ratio + price labels |
| Fib time zone | Fibonacci | 2 | Vertical lines at Fibonacci multiples of the anchor unit (0, 1, 2, 3, 5, 8, 13, 21, 34, 55, 89) |
| ABCD pattern | Patterns (new group) | 4 | A–B–C–D polyline with vertex letters and BC retracement / CD extension statistics relative to AB |
| Price range | Positions & measure | 2 | Full-width band between two prices with absolute/percentage change and price labels |
| Date range | Positions & measure | 2 | Shaded vertical band with start/end dates and duration/bars summary |
| Callout | Annotation | 2 | Label box + leader arrow to the anchor point; inline text entry |
| Brush | Annotation | Freehand | Click-and-drag freehand path (thinned by pixel distance, capped at 240 points) |

### 1.2 Creation pipeline and editing

`src/components/chart/PriceChart.tsx`:

- Draft state now stores an array of placed points. Two-, three- and four-point tools preview the partial shape
  with the cursor following each click; right-click or Escape cancels.
- `Brush` uses pointer capture for drag drawing and commits on pointer up.
- `Text` and `Callout` no longer use `window.prompt`. After placement they create the drawing and open a focused,
  absolutely positioned inline input (`Edit drawing text`) with Enter/blur to confirm and Escape to keep the text.
  A blank confirm falls back to the tool's default label.
- Selection handles render for every anchor point of the selected drawing (up to 8 points); brush paths use body
  dragging only. Handle dragging is generalized from the old 0|1 index to any point index.
- Cursor readout shows multi-point progress (`Point 2 of 3 …`), freehand hints and live price/time.

`src/store/chart.ts`:

- `DrawingKind` adds the 10 new kinds; `Drawing` gains optional `lineStyle`; `DrawingToolMeta.points` is now a
  number with a new `Patterns` group.
- New persisted `toolStyles: Partial<Record<DrawingKind, ToolStyle>>` remembers the last colour, width and line
  style per tool; new drawings inherit it. `setToolStyle` updates it and is stored inside `vantick.chart.v1`
  (backward compatible — persisted v1/v2 state without the key merges with the default).

`src/components/chart/ChartSidePanel.tsx`:

- Object tree glyphs and the empty state cover all 24 tools.
- Selected drawing properties now include a Line style selector (Solid / Dashed / Dotted). Changing colour, width
  or line style also records the tool's new default style.
- Text editing is offered for Text, Callout, Horizontal line and Rectangle; Callout text appears in the object tree.
- Fixed an existing display bug in the object tree: `fmtDateTime` was receiving epoch seconds instead of
  milliseconds, so drawing timestamps showed 1970.

`src/lib/drawing-geometry.ts` (new) + `src/lib/drawing-geometry.test.ts` (new):

- Pure geometry/statistics helpers used by the renderer and covered by 13 unit tests: line clipping, ellipse box,
  pitchfork rays, Fibonacci channel offsets, Fibonacci time positions, price-range stats, date-range stats, ABCD
  ratios and line-style dash patterns.
- `src/components/chart/drawing-shapes.tsx` was extended to render every new kind, apply `lineStyle` to strokes,
  and keep all existing shapes unchanged. Date-range labels sit near the bottom of the pane so they no longer
  collide with the chart legend.

`src/components/chart/palette.ts` and `ChartPageClient.tsx`:

- Colours, rail/mobile icons, short labels and rail groups (`Patterns` added) for the new tools. The existing rail
  scrolls, and the mobile Drawing tools popover lists all 24 tools.

## 2. Verification

| Check | Result |
| --- | --- |
| `pnpm typecheck` | Pass |
| `pnpm test` | Pass — 6 files, 78 tests (added 13 drawing geometry tests to the previous 65) |
| `pnpm build` | Pass — Next.js 16.5.3 (Turbopack) production build |
| Browser QA (agent-browser, `/charts`, 1038×588, dark) | Pass — video `phase2-drawing-tools-edited.mp4`: real mouse clicks created Pitchfork, Fib channel, Callout (inline text "Breakout retest"), Brush (19 points), ABCD pattern, Price range and Date range; Object tree listed all seven with correct timestamps; selecting the callout and switching Line style to Dashed updated the persisted drawing; Ctrl+Z reverted to Solid and Ctrl+Y restored Dashed; reload preserved all seven drawings; no console errors |
| Responsive check (646×523) | Drawing tools popover lists Ellipse, Triangle, Pitchfork, Fib channel, Fib time zone, ABCD pattern, Price range, Date range, Callout, Brush; screenshot shows drawings rendered with bottom-positioned date-range label |

Verified persisted payload after the flow: 7 drawings under `binance:BTCUSDT:1h` with kinds
`pitchfork, fibChannel, callout, brush, abcd, priceRange, dateRange`, callout text `Breakout retest`, brush 19
points, and `toolStyles.callout = { color: "#2962ff", lineStyle: "dashed", width: 1.4 }`.

## 3. Feature matrix deltas (vs `docs/phase-0-audit.md` / Phase 1 notes)

| Item | Previous status | Phase 2 status | Notes |
| --- | --- | --- | --- |
| Multi-point tools (3+ clicks) | Missing | Working | Triangle, Pitchfork, Fib channel, ABCD pattern; arbitrary drafts with preview |
| Channels / Fibonacci variants | Partial | Working | Pitchfork, Fib channel, Fib time zone added |
| Shapes (ellipse/triangle) | Missing | Working | Filled, labelled, editable |
| Range/measure tools | Partial | Working | Date range and price range added alongside Measure |
| Annotation callout + freehand brush | Missing | Working | Callout with leader arrow; Brush with pointer capture |
| Inline text editing (non-prompt) | Broken/Partial | Working | Inline focused input for Text/Callout |
| Line style (solid/dashed/dotted) | Missing | Working | Persisted per drawing and remembered per tool |
| Per-tool default style | Missing | Working | `toolStyles` in the chart store |
| Handle editing for all anchor points | Partial (2 max) | Working | Up to 8 points; brush body-drag only |
| Object tree timestamps | Broken (1970) | Fixed | Seconds → milliseconds |
| Favourites, templates/copy style, groups, visibility all/hide all, multi-select, z-order | Missing | Missing | Deferred (not required for Phase 2 exit; next drawing polish) |
| Chart-native rendering via LWC primitives | Missing (SVG layer) | Unchanged | SVG overlay retained; revisit only if pan/zoom performance requires it |
| Cloud sync merge per drawing | Partial (full replace) | Unchanged | Still domain-level replace; merge-safe sync is planned with Phase 6/7 persistence work |

## 4. Residual notes

- The pitchfork fill shades the area between the two clipped tines, matching common charting-library defaults; at
  very wide tines near the pane edge it can cover a large region with a light alpha. It can be made optional in a
  later settings pass.
- Freehand brush drawings store up to 240 points in `drawings` JSON; because index-based dragging clamps each point
  to a bar, long brush strokes over sparse candles may bunch points on the same time bucket while still storing
  distinct prices. This is acceptable for annotation strokes and can be refined if pixel-accurate transforms are
  required later.
- Drawing cloud persistence continues to reuse the existing `chart_drawings.data` JSON, so new kinds/fields are
  stored without a migration; older clients would ignore unknown fields.
