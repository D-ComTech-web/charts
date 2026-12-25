# Drawing library inventory

Research date: 2026-12-24. Versions, licenses and modification dates were read from the npm registry with
`npm view` on that date; official docs were read from the URLs listed below. Where a lead could not be confirmed in
the registry it is marked as such and was not used.

## 1. What the project already uses

| Item | Source | Version / license | Notes |
| --- | --- | --- | --- |
| Lightweight Charts | `package.json` dependency, vendored fork at `lightweight-charts/` (TradingView, Inc.) | 5.4.0, Apache-2.0 | Canvas chart engine. Must not be replaced. Drawing rendering is an **SVG overlay** above the chart canvas, anchored to `time` and `price` and re-projected on range/scale/size changes. |
| Drawing tool catalog | `src/lib/drawing-tool-catalog.ts` + `DRAWING_TOOLS` in `src/store/chart.ts` | Project code | 59 drawing kinds + cursor + eraser, matching the 61 SLK tool entries. |
| Drawing renderer | `DrawingManager` from `lightweight-charts-drawing` (0.12.2), wired in `src/components/chart/PriceChart.tsx` and converted in `src/lib/chart/library-drawings.ts` | MIT, npm dependency | Renders every drawing on the chart's own pane canvas as a series primitive; the previous SVG renderer (`drawing-shapes.tsx`) was removed. |
| Drawing geometry | `src/lib/drawing-geometry.ts` | Project code | Pure geometry helpers kept for tests/reference; `LineStyleKind` still comes from here. |
| Drawing settings model | `src/lib/chart/drawing-settings.ts` (new) | Project code | Fib levels/settings, position style, template helpers. |
| Sync helpers | `src/lib/chart/drawing-sync.ts` | Project code | Per-context last-write-wins merge, row builders, prune helpers. |

### Existing-code audit (before this pass)

- **Active path:** `PriceChart.tsx` (SVG overlay, pointer interaction, selection handles, hit areas, right-click
  context menu), `store/chart.ts` (drawings keyed `provider:symbol:timeframe`, undo/redo, favourites, tool styles,
  persistence key `vantick.chart.v1` v5), `DrawingSelectionToolbar.tsx`, `ObjectTreeDock.tsx` (object tree + data
  window + drawing settings modal), `ChartPageClient.tsx` (rail, flyouts, favourites, undo/redo shortcuts).
- **Gaps found:**
  - No drawing-specific right-click menu (right click on a drawing opened the generic chart menu).
  - No templates (the settings modal's Template menu only exposed "use as default" / "reset").
  - Fib retracement had a single generic style (colour/width/style) with 7 fixed ratios — no per-level visibility,
    colours, editing, reverse, extend, background or label options.
  - Long/Short positions had only a Risk:reward input; no stop/target colours or label/stats toggles.
  - The chart context menu lacked Paste, Hide/Show all drawings, Remove N drawings, Add alert.
  - Cloud sync (`pushChart`) deleted every `chart_drawings` row before re-inserting and `applyRemote` overwrote local
    drawings with remote ones without comparing timestamps — a merge helper (`src/lib/chart/drawing-sync.ts`) existed
    and was tested but was not wired.
  - A second, orphaned drawing model from an earlier phase (`src/lib/chart/drawing-catalog.ts` +
    `src/lib/chart/drawing-geometry.ts` and their tests) duplicated the active catalog with a different tool list and
    was unreferenced by the app.

## 2. Official Lightweight Charts plugin ecosystem

| Resource | What it provides | Relevance | Decision |
| --- | --- | --- | --- |
| https://github.com/tradingview/lightweight-charts | Engine source, issues | Engine is already vendored at v5.4.0 | Keep |
| https://tradingview.github.io/lightweight-charts/docs/ | `ISeriesPrimitive`, `IPrimitivePaneView`, custom series, plugins | Primitives draw on the chart canvas; hosts the `DrawingManager` primitive | Used indirectly through `lightweight-charts-drawing`. |
| https://tradingview.github.io/lightweight-charts/plugin-examples/ | Official proof-of-concept plugins (trend line, volume profile, rounded candles, etc.) | Reference implementations for primitive lifecycle and hit-testing | Reference only. No code imported. |

## 3. Community libraries checked on npm (2026-12-24)

| Package | Version | License | Repository | Last modified | Dependencies | Assessment | Decision |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `lightweight-charts-drawing` | 0.12.2 | MIT | https://github.com/deepentropy/lightweight-charts-drawing | 2026-12-18 | peer `lightweight-charts ^5.0.0` | Actively maintained; 86 tools (trend lines, channels, Fibonacci, Gann, patterns, positions, text) with selection, editing and JSON save / restore; exposes a `DrawingManager(chart, series)` orchestrator attached as a series primitive. | **Integrated (2026-12-25).** `DrawingManager` owns rendering, placement, hit-testing and drag gestures on the chart canvas; the existing store (`vantick.chart.v1`), undo stack, settings modal, templates, object tree, eraser and cloud sync stay in place and sync through `src/lib/chart/library-drawings.ts`. See §5. |
| `lightweight-charts-line-tools-core` | — | — | — | — | — | A web search described it as a modular plugin system, but `npm view` returned **E404 Not Found** for the package name; no public npm artefact could be verified. | Not used (unverifiable / not resolvable). |
| `klinecharts` | 10.1.1 | Apache-2.0 | https://github.com/klinecharts/KLineChart | 2026-11-16 | — | Independent canvas charting library with built-in drawing overlays (segment, ray, Fibonacci, etc.) and `registerOverlay`. | **Not integrated.** Brief forbids replacing the chart engine. |
| `@klinecharts/extension` | 0.1.0 | Apache-2.0 | https://github.com/klinecharts/extension | 2026-07-24 | — | Indicator/overlay extension pack for KLineChart overlays. | Not used; overlay templates are KLineChart-specific objects, not portable to an SVG overlay. |
| `lightweight-charts` (npm) | 5.4.0 | Apache-2.0 | https://github.com/tradingview/lightweight-charts | — | — | Same version as the vendored fork. | Engine dependency (existing). |

## 4. KLineChart evaluation (reuse-only check)

- License Apache-2.0 allows reuse with attribution; the drawing overlay templates are written against KLineChart's
  internal overlay model (`createPoint`, `overlay` declarations), so they cannot be dropped into a Lightweight Charts
  + SVG overlay without a rewrite.
- Nothing from KLineChart was copied. The only potential future reuse would be pure math helpers, at which point their
  provenance and Apache-2.0 notice would need to be recorded here.

## 5. Integration decision (updated 2026-12-25)

The drawing tools are rendered and interacted with by `lightweight-charts-drawing`'s `DrawingManager`, not by a
hand-written SVG overlay:

- **Rendering & gestures:** `PriceChart.tsx` creates one `DrawingManager` per chart (`chart`, main series), with
  magnet, interval, stay-in-drawing-mode, touch tolerance and the chart font passed through. Placement previews,
  anchors, selection handles, fills, stats labels, pattern ratios, positions, volume profiles and on-canvas text are
  drawn by the library on the chart's own pane canvas, so they pan/zoom in lockstep and appear in chart snapshots.
- **Model adapter:** `src/lib/chart/library-drawings.ts` maps the 60 catalog kinds (`DrawingKind`) to the library's
  `DrawingKind`s, converts points, colour/width/line style, fib level settings (from `FibSettings`), position
  settings (from `PositionSettings`, including stop/target offsets mapped to `stopLevel`/`profitLevel`), icon glyphs
  and locked/hidden flags. Legacy drawings with older point counts are upgraded on read (extra points synthesised;
  a few pattern kinds fall back to a polyline) so existing saved drawings keep working.
- **Store stays the source of truth:** ids, `vantick.chart.v1`, Supabase `chart_drawings`, undo/redo, templates,
  clipboard, object tree, selection toolbar, settings modal (Inputs/Style/Coordinates/Visibility) and cloud sync are
  unchanged. Manager events (`add`/`update`/`remove`/`selection`/`textEdit`/`gestureEnd`) write to the store; the
  store syncs back to the manager via id-based diffing with a mirror map to avoid feedback loops, and drags snapshot
  undo history once per gesture.
- **Host-owned pieces kept in the app:** toolbar/rail and flyouts, cursor/eraser handling (eraser hit-tests with the
  library's `hitTestKind`), inline text editor (driven by `textEdit`), right-click menus (hit-tested drawing menu vs
  chart menu), screenshot registration and keyboard shortcuts (copy/paste/clone/delete/undo/escape).
- **Removed:** the hand-written SVG drawing renderer (`src/components/chart/drawing-shapes.tsx`), its draft/drag
  pointer handlers, SVG selection handles and preview rendering. The SVG overlay now only hosts SMC structure,
  volume profile and session-break overlays and is `pointer-events: none`.
- **Tool placement counts follow the library:** Parallel channel, Ellipse and Trend-based fib extension take 3
  clicks; Note and Price note 2; Arrow marker 2; Long/Short positions 1 click (box/stop/target dragged by handles);
  Head and shoulders and Three drives 7; Triangle 4.

## 6. Dependencies added

- `lightweight-charts-drawing@0.12.2` (MIT) added to `dependencies`; peer `lightweight-charts ^5.0.0` is already
  installed at 5.4.0.
