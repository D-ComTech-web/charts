# Phase 2 — Drawing system

Status matrix for the drawing system built on top of the Phase 1 chart workspace. Rendering stays on the existing SVG overlay (no Lightweight Charts primitives migration was needed); every anchor is stored as `{ time, price }` and projected through the chart's time and price scales on every pan, zoom, resize or scale change.

## Toolbar

| Requirement | Status | Notes |
| --- | --- | --- |
| Grouped toolbar (not a flat icon column) | Done | Cursor group + magnet, favourites rail, seven group launchers with flyouts: Lines & studies, Fibonacci, Gann, Patterns, Positions & ranges, Shapes, Text & annotations. Footer has undo, redo, object tree and a management menu. |
| Cursor tools: crosshair, arrow pointer, selection, magnet, eraser | Done | Pointer selects/moves/resizes/edits; crosshair leaves drawings inert for chart exploration; selection drags a marquee (Shift-click adds/removes); eraser deletes on click (locked drawings protected, disabled during replay); magnet is a snap toggle that also lives in shortcuts (`M`). |
| All line studies | Done | Trend line, ray, extended line, horizontal line, horizontal ray, vertical line, arrow, info line, trend angle, parallel channel (3 anchors), regression channel (linear regression ±1σ), pitchfork, Schiff pitchfork, modified Schiff pitchfork. |
| All Fibonacci tools | Done | Retracement, extension (3 anchors, 2-anchor legacy still renders), channel, fan, arcs, circles, time zones, spiral. |
| All Gann tools | Done | Gann fan, Gann box, Gann square, Gann fixed range. |
| All pattern tools | Done | ABCD, head & shoulders, inverse head & shoulders, Elliott impulse/correction/triangle, triangle pattern. |
| All position tools | Done | Long, short, risk/reward, measure, price range, date range, date & price range. |
| All shape tools | Done | Rectangle, rotated rectangle, circle, ellipse, triangle, polyline (click vertices; Enter or double-click finishes), brush (drag freehand), arc. |
| All text & annotation tools | Done | Text, anchored text, note, callout, price label, arrow marker (up/down), price marker. |

## Per-tool behaviour

| Requirement | Status | Notes |
| --- | --- | --- |
| Click placement and correct anchor count | Done | Anchor counts live in `src/lib/chart/drawing-catalog.ts` (`points`), including 3+ anchor tools and variable-anchor polyline/brush. Live preview shows remaining anchors; Esc cancels; right-click cancels an in-progress draft. |
| Time/price anchoring and chart-coordinate overlay | Done | Anchors store candle time + price. SVG overlay re-projects on logical-range, time-scale size and price-scale interaction changes; verified with zoom/pan and scale interaction. |
| Selection, movement, resizing, editing, deletion | Done | Pointer select, drag body (multi-selection moves together), per-anchor handles for every point (first/last for brush), inline text editing, Delete/Backspace (locked skipped), Shift-click multi-select. |
| Lock/unlock, hide/show | Done | Per drawing and bulk (Hide all, Show all, Lock all, Unlock all) from toolbar management menu and object tree. |
| Colour, width, line style, fill opacity, text settings | Done | Properties panel + per-tool defaults. Solid/dashed/dotted, 0–100% fill alpha, font size and text colour for text-bearing tools, R:R for positions, arrow direction for arrow markers. |
| Inline text editing (no `window.prompt`) | Done | Floating input anchored to the drawing; Enter commits (IME-safe), Esc cancels; double-click a text drawing to edit again. |

## Drawing management

| Requirement | Status | Notes |
| --- | --- | --- |
| Undo / redo | Done | 40-step history, covers add/edit/drag/duplicate/delete/template apply/hide-all/lock-all/clear. |
| Duplicate, delete selected, clear all with confirmation | Done | Toolbar management menu and properties panel; Ctrl/⌘+D duplicates selected drawings; clear all asks for confirmation and is undoable. |
| Favourites | Done | Star any tool in a flyout (or property panel); favourites persist and pin to the rail (up to 8) and the mobile sheet. |
| Saved drawing templates | Done | Save the selected style with a name, apply to selected drawings, delete; persisted locally and in backup state. Per-tool default style ("Set default"/"Reset default") controls new drawings. |
| Object tree | Done | List ordered topmost-first with select, hide, lock, delete; shows anchor count, price and local time. |
| Hide all / lock all / visibility management | Done | Bulk actions in object tree and management menu. |

## Persistence

| Requirement | Status | Notes |
| --- | --- | --- |
| Save by user, instrument, timeframe, chart layout | Done | Context keyed `provider:symbol:timeframe`; layout config still saved with appearance/indicators/SMC; drawings stay keyed to their chart context. LocalStorage schema version bumped to 4 with migration (legacy `"cursor"` tool → `"pointer"`, existing drawing schema untouched). |
| Preserve existing drawing schema | Done | Only optional fields added (`lineStyle`, `fillOpacity`, `fontSize`, `textColor`, `updatedAt`); legacy 2-point channel and fib extension drawings render and remain editable. |
| Merge-safe cloud sync | Done | `pushChart` no longer deletes all rows: layout rows and drawing context rows are upserted, layouts removed locally are deleted by id, image of drawings is written per context only when its local timestamp advanced (cleared contexts push `[]`). Pull records `updated_at`; merge resolves per context by last-write-wins (`mergeRemoteDrawings`), so older remote rows never overwrite newer local edits. |
| Backup/restore | Done | Backup restore resets the active tool to pointer and stamps drawing timestamps so restored drawings sync. |

## Tests

- `src/lib/chart/drawing-catalog.test.ts` — tool matrix, anchor counts, groups, cursor vs drawing tools, default style resolution.
- `src/lib/chart/drawing-geometry.test.ts` — candle lookup, magnet snapping, drag translation (price-only/time-only/both), line clipping, trend angle, rotated rectangle, pitchfork variants, regression channel, arc through 3 points, Gann projections, pixel bounds/marquee intersection.
- `src/components/chart/drawing-shapes.test.tsx` — every tool renders geometry in normal and preview modes; styles (dash, fill alpha, text colour/size), legacy 2-point compatibility, hit targets only in pointer/eraser modes, R:R/wrong-side flags, empty text fallbacks.
- `src/lib/chart/drawing-sync.test.ts` — merge rules (newer remote wins, newer local kept, remote clear, no-op), row building and change skipping, layout pruning.
- `src/store/chart.test.ts` — timestamps, multi-select updates, duplicate, reorder, hide/lock all, favourites, tool defaults, templates, cloud merge, v3 → v4 migration, v4 persistence.
- `src/components/chart/price-chart.smoke.test.tsx` — updated for multi-select props; render smoke still passes.

## Browser verification

- Desktop 1440×900: grouped rail and flyouts, 3-anchor parallel channel placement, inline text editing, object tree selection/properties, template save + apply, marquee selection, channel drag + undo, eraser + undo, Gann fan with favourite pinning, polyline draft + finish, zoom-out anchoring check.
- Mobile 390×844: drawing sheet with cursor tools, favourites and group tabs; no horizontal overflow.
