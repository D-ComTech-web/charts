# Drawing implementation status

Date: 2026-12-24
Branch: `feat/slk-tools-parity`
Companion documents: `DRAWING_TOOLS_RESEARCH.md`, `DRAWING_SETTINGS_MATRIX.md`, `DRAWING_INTERACTIONS.md`,
`DRAWING_LIBRARY_INVENTORY.md`.

Status vocabulary (from the brief): **Existing and working**, **Existing but incomplete**, **Imported and integrated**,
**Adapted**, **Newly implemented**, **Not available in SLK**, **Unable to verify**, **Blocked by external dependency**.

## 1. What changed in this pass

| Area | Change | Status |
| --- | --- | --- |
| Fib retracement renderer | Rebuilt to SLK's verified layout: level 1 on the first anchor (Reverse flips), 24 configurable levels, per-level colours and bands, background opacity, label content/alignment/font size, extend left/right, independent trend-line and level-line styles. | Adapted |
| Fib retracement settings | Full Style editor inside `DrawingSettingsModal` (level visibility/value/colour, one colour, background + opacity, reverse, prices, levels, label options, font size, extend). | Newly implemented |
| Long / Short position style | Stop colour, target colour, price-label toggle, stats toggle; defaults match SLK (#f23645 stop, #089981 target). | Newly implemented |
| Drawing settings modal | New `src/components/chart/DrawingSettingsModal.tsx` with SLK tabs **Style / Text (text tools) / Coordinates / Visibility**, template menu, per-tool editors. | Newly implemented |
| Coordinates tab | Editable price and UTC date/time for every anchor. | Newly implemented |
| Drawing right-click menu | Clone, Copy (Ctrl+C), Lock/Unlock, Hide/Show, Bring to front, Send to back, Add alert on `<drawing>`…, Object tree, Remove (Del), Settings…. | Newly implemented |
| Chart right-click menu | Added Paste (Ctrl+V, disabled when clipboard empty), Add alert on `<symbol>` at `<price>`…, Hide/Show all drawings, Remove N drawings; kept Reset chart view (Alt+R), Copy price, Object tree, Settings…. | Newly implemented |
| Templates | Save drawing template as… (named), apply saved template to the selected drawing, set/apply default template, delete template, list of matching templates in both the floating toolbar and the settings dialog. Persisted in `vantick.chart.v1` (local + RLS cloud snapshot does not include templates yet). | Newly implemented |
| Clipboard & clone | In-memory drawing clipboard (not persisted), Ctrl/Cmd+C, Ctrl/Cmd+V, Ctrl/Cmd+D, toolbar More menu (Clone, Copy), chart menu Paste. | Newly implemented |
| Selected-drawing toolbar | Added Templates menu, Clone/Copy/renamed entries, fib-aware colour/width/style controls. Remains top-centre like SLK. | Adapted |
| Cloud sync | `pushChart` now upserts per context and prunes only contexts cleared locally; `pullCloud` reads `updated_at` per drawing context; `SyncBridge` merges last-write-wins via `mergeRemoteDrawings`; store tracks per-context timestamps; clear-all keeps emptied contexts so clears sync. | Newly implemented |
| Single drawing model | Removed the orphaned duplicate catalog/geometry modules (`src/lib/chart/drawing-catalog.ts`, `src/lib/chart/drawing-geometry.ts` and their tests). One catalog (`drawing-tool-catalog.ts` + store `DRAWING_TOOLS`), one geometry (`src/lib/drawing-geometry.ts`), one sync module. | Adapted |
| Existing drawings | Schema changes are additive and optional (`updatedAt`, `extra.fib`, `extra.position`). Legacy drawings (e.g. the previously saved EURUSD Long position) load, render and edit unchanged. | Existing and working |

## 2. Tool status

### Cursors

| Tool | Status | Notes |
| --- | --- | --- |
| Cross (Vantick: crosshair) | Existing and working | Chart exploration cursor; drawings ignore clicks. |
| Eraser | Existing and working | Click deletes unlocked drawing. |
| Arrow pointer / Selection marquee (Vantick extras) | Not available in SLK | Kept from earlier Vantick phases; SLK has only Cross + Eraser. |

### Trend tools

| Tool | Status | Notes |
| --- | --- | --- |
| Trend line | Existing but incomplete | Placement, selection, move/resize, style, coordinates, right-click menu, templates work. SLK's **Text** tab (text on the line, bold/italic, vertical/horizontal position) is not ported: the tool has no Text tab in Vantick, only Style / Coordinates / Visibility. Snap-to-45° toggle is not ported. |
| Ray | Existing and working | Geometry tested. |
| Info line | Existing and working | Price Δ, %, bars, duration. |
| Extended line | Existing and working | — |
| Trend angle | Existing and working | Angle readout. |
| Horizontal line | Existing and working | Text editable. |
| Horizontal ray | Existing and working | — |
| Vertical line | Existing and working | — |
| Cross line | Existing and working | — |
| Parallel channel | Existing but incomplete | 3 anchors and fill; SLK's tool-specific settings were not verified, Vantick uses generic line/fill style. |
| Regression trend | Existing and working | ±2σ channel from candles between anchors. |
| Flat top/bottom | Existing and working | 3 anchors. |
| Disjoint channel | Existing and working | 3 anchors. |
| Pitchfork | Existing and working | — |
| Schiff pitchfork | Existing and working | — |
| Modified Schiff pitchfork | Not available in SLK | Not present in SLK's flyout; not added. |

### Gann and Fibonacci tools

| Tool | Status | Notes |
| --- | --- | --- |
| Fib retracement | Adapted | Full SLK style settings + renderer ported. Text tab not applicable (SLK has none). Enable/disable per level, edit value, per-level or single colour, background + opacity, reverse, prices/levels toggles, labels across/up-down, font size, extend left/right, trend-line and level-line width/style. "Levels as: Percentages" is a Vantick convenience on top of SLK's verified "Values" mode. |
| Trend-based fib extension | Existing but working | Renders extension ratios; SLK's own settings for this tool were not verified, so Vantick keeps its generic style. |
| Fib channel | Existing and working | 3 anchors, Fibonacci channel lines. |
| Fib time zone | Existing and working | Fibonacci time lines. |
| Gann box | Existing and working | 1/8 grid + diagonals. |
| Gann fan | Existing and working | 9 rays labelled. |
| Fibonacci fan / arcs / circles / spiral | Not available in SLK | Not in SLK's flyout; not added. |
| Gann square / fixed range / grid | Not available in SLK | Not in SLK's flyout; not added. |

### Patterns

| Tool | Status | Notes |
| --- | --- | --- |
| XABCD pattern | Existing and working | 5 anchors, leg ratio stats. |
| Head and shoulders | Existing and working | 5 anchors, neckline. |
| ABCD pattern | Existing and working | 4 anchors, ratio stats. |
| Triangle pattern | Existing and working | 5 anchors. |
| Three drives pattern | Existing and working | 5 anchors. |
| Elliott impulse wave (1·2·3·4·5) | Existing and working | 6 anchors. |
| Elliott correction wave (A·B·C) | Existing and working | 4 anchors. |
| Inverse head and shoulders | Not available in SLK | Not in SLK's flyout. |
| Elliott triangle wave | Not available in SLK | Not in SLK's flyout. |

### Forecasting and measurement tools

| Tool | Status | Notes |
| --- | --- | --- |
| Long position | Existing but incomplete | Two-anchor risk/reward zones, R:R, stop/target colours, price-label and stats toggles. SLK's **Inputs** tab (account size, lot size, risk %, leverage, pips, amounts, qty precision) and SLK's PnL/qty stats are not ported; Vantick uses the drawing's R:R multiple instead. |
| Short position | Existing but incomplete | Same as Long position. |
| Anchored VWAP | Existing and working | Anchor bar → latest; no fabricated VWAP without volume. |
| Fixed range volume profile | Existing and working | Computes profile from candles in range. |
| Anchored volume profile | Existing and working | Anchor → latest bar. |
| Price range | Existing and working | — |
| Date range | Existing and working | — |
| Date and price range | Existing and working | — |
| Measure (direct rail button) | Existing and working | Also on the rail; Vantick draws it as a 2-click drawing (SLK triggers it with Shift+click — Shift+click is not bound in Vantick). |

### Geometric shapes

| Tool | Status | Notes |
| --- | --- | --- |
| Brush | Existing and working | Freehand drag. |
| Highlighter | Existing and working | Translucent freehand. |
| Arrow marker | Existing and working | Direction in properties. |
| Arrow | Existing and working | — |
| Arrow mark up | Existing and working | — |
| Arrow mark down | Existing and working | — |
| Rectangle | Existing and working | — |
| Rotated rectangle | Existing and working | 3 anchors. |
| Path | Existing and working | Multi-click, smooth. |
| Circle | Existing and working | Centre + edge. |
| Ellipse | Existing and working | — |
| Polyline | Existing and working | Multi-click, Enter/double-click finish. |
| Triangle | Existing and working | 3 anchors. |
| Arc | Existing and working | 3 points. |
| Curve | Existing and working | Quadratic Bézier. |

### Annotation tools

| Tool | Status | Notes |
| --- | --- | --- |
| Text | Existing but incomplete | Inline editing, coordinates, move/resize, lock/hide work. SLK Text-tab styling (text colour, font size, bold, italic, text position) is not ported to the renderer; the Text tab only edits content and shows an explanatory note. |
| Note | Existing but incomplete | Same text-styling note. |
| Price note | Existing and working | — |
| Callout | Existing but incomplete | Same text-styling note. |
| Price label | Existing and working | — |
| Flag mark | Existing and working | — |

### Emojis and icons / Measure

| Tool | Status | Notes |
| --- | --- | --- |
| Icons / Emojis and icons | Imported and integrated | Phase 11 ported SLK's searchable picker: 244 Twemoji emojis (art served from `public/emoji`, CC BY 4.0), SLK's 120 icon glyphs and the per-tab "Recently used" section (persisted, 18 max); marker stored as `emoji:<id>` / `icon:<id>` in `Drawing.text`. See `docs/phase-11-slk-all-tools-parity.md`. |
| Measure | Existing and working | — |

## 3. Feature status vs the brief

| Capability | Status | Where / notes |
| --- | --- | --- |
| Every drawing tool in SLK's toolbar | Existing and working | 59 drawing kinds + cursor + eraser; catalog test locks the SLK list and order. |
| Activation, active state, flyouts, favourites | Existing and working | `ChartPageClient` rail + flyouts; star toggles per tool; favourites bar persists. |
| Click placement / anchor counts / live preview / Esc cancel / right-click cancel | Existing and working | `PriceChart` overlay interaction. |
| Selection, anchor handles, move, resize | Existing and working | Pointer tool; single selection (SLK displayed no multi-select affordance either). Multi-drawing selection marquee from an earlier phase is not present in the active tool set. |
| Inline text editing | Existing and working | Floating input, IME-safe Enter commit. |
| Style settings (colour, width, line style) | Existing and working | Toolbar + settings dialog + per-tool defaults. |
| Fill / background opacity, font size, label toggles (per tool) | Adapted | Ported for Fib retracement and position tools; other tools keep generic line style (SLK settings for them were not verified). |
| Coordinates editing | Newly implemented | Settings → Coordinates (price + UTC time per anchor). |
| Visibility settings (show/lock/layer) | Existing and working | Dialog + object tree + rail bulk actions. |
| Visibility on timeframes (presets + minute/hour/day/week/month ranges) | Existing but incomplete | Verified in SLK, **not ported**: Vantick stores each drawing under its `provider:symbol:timeframe` context, so a drawing is already scoped to the chart it was drawn on. Porting needs a storage re-key plus migration; deliberately left out to protect existing drawings. |
| Extension settings (fib extend left/right) | Newly implemented | Fib retracement Style → Extend. |
| Tool-specific settings (fib levels, position style) | Newly implemented / Existing but incomplete | Fib complete for verified fields; position Inputs (money math) not ported. |
| Selected-drawing floating toolbar | Adapted | Top-centre like SLK; Templates, Settings, colour, width, style (More), Clone, Copy, Bring to front/back, Hide, Lock, Delete. Not ported: text-colour button, snap-to-45° toggle, profit/stop background colour buttons (position uses Settings), drag handle repositioning. |
| Right-click drawing context menu | Newly implemented | Mirrors SLK's verified items except "Visibility on timeframes" (not ported). |
| Right-click chart context menu | Adapted | Reset chart view, Copy price, Paste, Add alert, Object tree, Hide/Show all drawings, Remove N drawings, Settings. Not ported: Flag `<symbol>`. |
| Tool-specific popup menus | Newly implemented / Existing and working | Fib level grid, Extend submenu (left/right), template popover, colour pickers, More menu. |
| Keyboard shortcuts | Existing and working | Alt+R, Escape, Enter (polyline/path), Delete/Backspace, Ctrl/Cmd+Z, Ctrl/Cmd+Y / Shift+Z, Ctrl/Cmd+C, Ctrl/Cmd+V, Ctrl/Cmd+D. Not ported: Shift-to-snap 45°, Shift+click Measure. |
| Drawing favourites | Existing and working | Star in flyouts + rail favourites bar (up to 24 saved, rail shows them all). Reordering favourites is not implemented (SLK reorder not verified either). |
| Drawing templates | Newly implemented | Save named template, list matching templates, apply to selected drawing, set/apply default, delete. Persisted locally in `vantick.chart.v1`; not included in the Supabase snapshot yet. |
| Visibility & locking | Existing and working | Per drawing + object tree + bulk. |
| Object management (object tree) | Existing and working | Tabs Object tree / Data window, instrument header, rows with lock/hide/remove, selection sync. Search/rename/group/reorder: Not available in SLK (not observed) and not implemented. |
| Undo / redo | Existing and working | 40-step store history; covers add/edit/drag/clone/paste/delete/template apply/bulk actions; toolbar buttons + Ctrl+Z/Y. |
| Persistence & sync | Adapted (merge-safe sync newly implemented) | LocalStorage v5; Supabase tables unchanged (`chart_drawings` per context + RLS). Push upserts and prunes cleared contexts only; pull merges by per-context timestamp (last write wins). Templates are local-only. |
| Imported libraries | Existing and working | None imported; see `DRAWING_LIBRARY_INVENTORY.md`. Existing engine kept. |
| Add alert from drawing / chart | Newly implemented | Navigates to `/alerts?new=1&provider=…&symbol=…&timeframe=…&conditionType=price_above&threshold=<price>`; the alerts page prefills its new-alert form. |

## 4. Verification

Automated checks (all run on 2026-12-24 after the final edit):

- `pnpm exec tsc --noEmit` — clean.
- `pnpm test` — **37 files / 484 tests passed**, including new/updated suites:
  - `src/lib/chart/drawing-settings.test.ts` (9 tests: SLK 24-level defaults/visibility, malformed settings
    fallback, custom levels & single colour, level-1-on-first-anchor + reverse, label formatting, position style,
    template capture/apply/kind matching).
  - `src/store/chart.test.ts` (9 tests: timestamps/sync stamps, deep-copy clone, clipboard copy/paste offset,
    clear-all keeps empty contexts + undo, template save/apply/delete/default, cross-tool refusal, cloud merge
    last-write-wins/older-remote-ignored/remote-clear).
  - `src/lib/chart/drawing-sync.test.ts` (9 tests; retyped to the store drawing model, added
    `drawingContextsToDelete` coverage).
  - `src/components/chart/drawing-shapes.test.ts` (63 tests, unchanged and passing — every drawing kind still renders
    with no `NaN`/`Infinity` and explicit fills).
  - Removed stale tests with the orphaned modules (`drawing-catalog.test.ts` and the old `chart/drawing-geometry.test.ts`).
- `pnpm build` — production build succeeded (`verify:engine` + `next build`, 29 routes).

Browser verification in the workspace dev server (`http://localhost:3000`):

- `/charts?provider=binance&symbol=BTCUSDT&timeframe=1h`
  - Fib retracement placed with two clicks: level 1 on first anchor, symmetric coloured bands, per-level labels
    (`0.618 (50,070.86)` etc.), dashed trend line bounded to the anchors, floating toolbar at top centre.
  - Floating toolbar → Settings: Style tab rendered the 24-level grid, trend/levels line controls, Extend left/right,
    Background + Opacity (20), and clicking "Show level 0.786" → Ok removed that level from the chart.
  - Coordinates tab: changed `Point 2 price`, Ok, persisted to `vantick.chart.v1` with `updatedAt`, chart re-rendered.
  - Right-click on drawing: drawing context menu (Clone, Copy, Lock, Hide, Bring to front, Send to back, Add alert on
    fib retracement…, Object tree, Remove, Settings…). Clone → 3 drawings; Copy → Ctrl+V pasted a third with the
    customised Fib settings intact; toast shown.
  - Templates: saved "Fib alt" from the floating toolbar; appeared in the list; stored in `drawingTemplates` with the
    disabled level preserved; clipboard confirmed not persisted. The settings dialog's Template menu was also opened
    and showed the template row, default star, delete button, disabled "Apply default drawing template" and
    "Use style as default for this tool".
  - Right-click on empty chart: chart menu with Paste, Add alert on BTCUSDT at `<price>`…, Hide all drawings, Remove
    1 drawing, Settings.
- `/charts?provider=yahoo&symbol=EURUSD%3DX&timeframe=1h`
  - Pre-existing Long position drawing loaded (additive schema) with SLK stop/target colours.
  - Selected → Settings: Line, Stop colour, Target colour, Risk : reward, Price labels, Stats toggles, Show/Lock.
    Turning Stats off and Ok removed the `R:R 2.00` label and persisted `extra.position.showStats=false`.
- Screenshots: `/tmp/v0-workspace/browser/screenshots/vantick-*.png` and `slk-*.png` (workspace scratch, not committed).

Not verified in the browser: dragging a drawing body/anchor with a real pointer (synthetic events only), cloud sync
against a live Supabase account (no signed-in session; logic covered by unit tests), mobile viewport pass for the new
modal (the modal is scrollable with a max-height and single-column level grid on narrow screens, but a mobile
screenshot was not taken after the last edit).

## 5. Known limitations / follow-ups

1. SLK's timeframe visibility filters are not ported (drawings are stored per timeframe context by design).
2. Position money math (account size, lot size, leverage, pip value, qty, PnL amounts) is not implemented; the tool
   shows R:R zones.
3. Trend line "Text on the line" and rich text styling (bold/italic/position) are not rendered.
4. Snap-to-45° toggle and Shift+click Measure are not ported.
5. Templates are local-only until the Supabase snapshot gains a `drawing_templates` table (no existing table was
   duplicated or altered).
6. Twemoji picker is replaced by the built-in symbol palette.
7. Surface-visible docs from earlier phases describe an older drawing system (multi-select, `fillOpacity`, etc.) that
   was replaced by the SLK-catalog implementation; treat this folder as the current source of truth.
