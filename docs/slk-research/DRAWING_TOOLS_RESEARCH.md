# SLK Radar drawing tools — research

Inspection date: 2026-12-24
Live reference: `https://www.slkradar.com/charts?symbol=EURUSD&tf=1H&feed=forexcom` (light theme, 1440×900).
Method: headless Chromium through the workspace browser. Every toolbar button and flyout was opened and read from the
accessibility tree; screenshots were captured for each flyout and dialog. Three drawings were actually placed on the
live chart (Trend line, Fib retracement, Long position) with synthetic pointer events, selected, right-clicked and
opened in their settings dialogs.

Screenshots captured during the inspection: `slk-charts.png`, `slk-trend-flyout.png`, `slk-gannfib-flyout.png`,
`slk-icons-flyout.png`, `slk-trend-drawn2.png`, `slk-visibility-menu.png`, `slk-more-tf.png`, `slk-settings-style.png`,
`slk-fib-drawn.png`, `slk-fib-settings.png`, `slk-fib-style-tab.png`, `slk-position-drawn.png`,
`slk-long-settings2.png`, `slk-long-inputs.png`, `slk-object-tree.png`, `slk-drawing-context-menu.png`,
`slk-chart-context-menu.png`, `slk-save-template.png` (workspace browser screenshots, not committed).

## What was verified and what was not

Verified directly on the live site:

- The complete drawing toolbar: every rail category, every flyout, tool order, group headers, favourite stars,
  non-drawing utilities, and the emoji/icon picker.
- The full drawing lifecycle for **Trend line**: activation, placement prompt, click-click placement, selection
  handles, axis price tag, floating selected-drawing toolbar, **More drawing options** submenu, **Settings** dialog
  (Style / Text / Coordinates / Visibility), **Templates** menu and **Save drawing template as** popover,
  right-click drawing menu, right-click empty-chart menu, Object tree row.
- The selected-drawing toolbar and right-click drawing menu contents for **Fib retracement** and **Long position**.
- The complete **Style** tab of Fib retracement and the **Inputs** + **Style** tabs of Long position.
- The Visibility presets and "More timeframes…" range editor (drawn for Trend line; the same dialog header and
  footer were seen for Fib retracement, and the Visibility tab exists for Long position).

Not verified in this pass (recorded honestly, never inferred):

- Signed-in features (saved templates list after saving, cloud persistence/sync, saved layouts). The site requires an
  account; the Template menu only exposes "Save drawing template as…" and "Apply default drawing template" to guests.
- Individual placement sequences of the other 58 tools. Only their toolbar entry (name, category, order, star) was
  verified. Their settings dialogs were not opened, so no settings are attributed to them here.
- Dragging a drawing body or an anchor (the automation harness had no real pointer drag), hover cursor shapes for
  each individual tool, and deletion/duplication execution from the context menu.
- Whether tools stay active for consecutive drawings. The Trend line tool returned to the Cross cursor after the
  second click (the drawing stayed selected), but "Keep drawing" exists as a separate toggle, so consecutive-drawing
  behaviour was not confirmed.
- Right-click on an unselected drawing, on a drawing anchor, or on multiple drawings. Only one selected drawing was
  right-clicked; SLK showed no multi-selection affordance in the observed session.
- Keyboard shortcuts beyond those printed in tooltips/menus (see `DRAWING_INTERACTIONS.md`).

## Toolbar structure (verified)

Left rail, 48 px wide, top to bottom:

1. **Cross** (direct cursor button, icon `+` crosshair) — active by default.
2. **Cursors** category (flyout): Cross, Eraser. Eraser has a favourite star.
3. **Trend line** (main category button + **Trend tools** flyout).
4. **Fib retracement** (main button + **Gann and Fibonacci tools** flyout).
5. **XABCD pattern** (main button + **Patterns** flyout).
6. **Long position** (main button + **Forecasting and measurement tools** flyout).
7. **Brush** (main button + **Geometric shapes** flyout).
8. **Text** (main button + **Annotation tools** flyout).
9. **Icons** (main button + **Emojis and icons** flyout).
10. **Measure** (direct button; accessible name `Measure (Shift + click on the chart)`).
11. **Weak magnet on** (toggle) and **Magnet options** flyout.
12. **Keep drawing** (toggle).

Bottom utilities (after a divider): **Favourites bar** ("star a tool in a menu to add it", disabled while empty),
**Lock all drawings**, **Hide all drawings**, **Remove drawings** (menu, disabled when no drawings), **Hide drawing
toolbar** (chevron at the very bottom).

Flyout pattern: each flyout lists the category's tools with an icon, the tool name, and a star button
("Add `<tool>` to favourites"). The Trend tools flyout is split by small headers **Lines**, **Channels**, **Pitchforks**;
Gann and Fibonacci is split by **Fibonacci** and **Gann**. Multi-tool flyout buttons close on Escape/outside click.

Emoji/icon flyout: header search box "Search emojis and icons", category chips (smileys, food, sport, travel, money,
heart, flags), grid of emojis, bottom tabs **Emojis** / **Icons**, credit line "Emoji art: Twemoji (CC BY 4.0)" and an
"Add Icons to favourites" star.

## Drawing categories and tool inventory (verified names, order and grouping)

### Cursors
| # | Tool | Verified |
| --- | --- | --- |
| 1 | Cross | Default cursor button; available in the Cursors flyout. |
| 2 | Eraser | Cursors flyout, with favourite star. |

### Trend tools (flyout headers: Lines / Channels / Pitchforks)
| # | Tool | Flyout group | Verified |
| --- | --- | --- | --- |
| 3 | Trend line | Lines | Placed, selected, styled, right-clicked, settings opened. |
| 4 | Ray | Lines | Toolbar entry verified. |
| 5 | Info line | Lines | Toolbar entry verified. |
| 6 | Extended line | Lines | Toolbar entry verified. |
| 7 | Trend angle | Lines | Toolbar entry verified. |
| 8 | Horizontal line | Lines | Toolbar entry verified. |
| 9 | Horizontal ray | Lines | Toolbar entry verified. |
| 10 | Vertical line | Lines | Toolbar entry verified. |
| 11 | Cross line | Lines | Toolbar entry verified. |
| 12 | Parallel channel | Channels | Toolbar entry verified. |
| 13 | Regression trend | Channels | Toolbar entry verified. |
| 14 | Flat top/bottom | Channels | Toolbar entry verified. |
| 15 | Disjoint channel | Channels | Toolbar entry verified. |
| 16 | Pitchfork | Pitchforks | Toolbar entry verified. |
| 17 | Schiff pitchfork | Pitchforks | Toolbar entry verified. |

### Gann and Fibonacci tools (flyout headers: Fibonacci / Gann)
| # | Tool | Flyout group | Verified |
| --- | --- | --- | --- |
| 18 | Fib retracement | Fibonacci | Placed, selected, Style tab fully inspected, right-click menu inspected. |
| 19 | Trend-based fib extension | Fibonacci | Toolbar entry verified. |
| 20 | Fib channel | Fibonacci | Toolbar entry verified. |
| 21 | Fib time zone | Fibonacci | Toolbar entry verified. |
| 22 | Gann box | Gann | Toolbar entry verified. |
| 23 | Gann fan | Gann | Toolbar entry verified. |

### Patterns
| # | Tool | Verified |
| --- | --- | --- |
| 24 | XABCD pattern | Toolbar entry verified. |
| 25 | Head and shoulders | Toolbar entry verified. |
| 26 | ABCD pattern | Toolbar entry verified. |
| 27 | Triangle pattern | Toolbar entry verified. |
| 28 | Three drives pattern | Toolbar entry verified. |
| 29 | Elliott impulse wave (1·2·3·4·5) | Toolbar entry verified. |
| 30 | Elliott correction wave (A·B·C) | Toolbar entry verified. |

### Forecasting and measurement tools
| # | Tool | Verified |
| --- | --- | --- |
| 31 | Long position | Placed, selected, Inputs and Style tabs inspected, context menu inspected. |
| 32 | Short position | Toolbar entry verified. |
| 33 | Anchored VWAP | Toolbar entry verified. |
| 34 | Fixed range volume profile | Toolbar entry verified. |
| 35 | Anchored volume profile | Toolbar entry verified. |
| 36 | Price range | Toolbar entry verified. |
| 37 | Date range | Toolbar entry verified. |
| 38 | Date and price range | Toolbar entry verified. |

### Geometric shapes
| # | Tool | Verified |
| --- | --- | --- |
| 39 | Brush | Toolbar entry verified. |
| 40 | Highlighter | Toolbar entry verified. |
| 41 | Arrow marker | Toolbar entry verified. |
| 42 | Arrow | Toolbar entry verified. |
| 43 | Arrow mark up | Toolbar entry verified. |
| 44 | Arrow mark down | Toolbar entry verified. |
| 45 | Rectangle | Toolbar entry verified. |
| 46 | Rotated rectangle | Toolbar entry verified. |
| 47 | Path | Toolbar entry verified. |
| 48 | Circle | Toolbar entry verified. |
| 49 | Ellipse | Toolbar entry verified. |
| 50 | Polyline | Toolbar entry verified. |
| 51 | Triangle | Toolbar entry verified. |
| 52 | Arc | Toolbar entry verified. |
| 53 | Curve | Toolbar entry verified. |

### Annotation tools
| # | Tool | Verified |
| --- | --- | --- |
| 54 | Text | Toolbar entry verified. |
| 55 | Note | Toolbar entry verified. |
| 56 | Price note | Toolbar entry verified. |
| 57 | Callout | Toolbar entry verified. |
| 58 | Price label | Toolbar entry verified. |
| 59 | Flag mark | Toolbar entry verified. |

### Emojis and icons
| # | Tool | Verified |
| --- | --- | --- |
| 60 | Icons | Flyout with Emojis/Icons tabs, search and favourite star inspected. |

### Measure
| # | Tool | Verified |
| --- | --- | --- |
| 61 | Measure | Direct rail button; tooltip "Measure (Shift + click on the chart)". |

## Tools requested in the brief that were NOT found in SLK

The following tools from the mission checklist were checked against every flyout and do not exist in SLK Radar's
drawing toolbar (do not present them as SLK features):

- Extended pitchfork variants: **Modified Schiff pitchfork** (only Pitchfork and Schiff pitchfork exist).
- Fibonacci: **Fibonacci extension** as a separate retracement-style tool (SLK has **Trend-based fib extension**),
  **Fibonacci fan**, **Fibonacci circles**, **Fibonacci arcs**, **Fibonacci spiral** (none present).
- Gann: **Gann square**, **Gann square fixed**, **Gann grid** (only **Gann box** and **Gann fan**).
- Patterns: **Inverse head and shoulders**, **elliott triangle wave (A–E)** (only the tools listed above).
- Geometric: none missing; every shape in the brief was present (path/curve/arc/polyline all present).
- Annotation: **Price label** and **Flag mark** exist; **Arrow marker** lives in Geometric shapes, not annotations.
- Measurement: **Measure** exists as a direct button; **Long position**, **Short position**, **Price range**,
  **Date range**, **Date and price range** exist; SLK's position tools are the profit/stop "position" drawings.
- Forecasting: **Anchored VWAP**, **Fixed range volume profile** and **Anchored volume profile** exist in SLK.
- **Cursors** in SLK are Cross and Eraser only (no separate "arrow pointer", "selection" or "magnet cursor" tool;
  magnet is a toggle).

## Per-tool sections

Each section records only what was verified. "Not individually verified" means the tool's toolbar entry was verified
but its placement/settings were not opened in this pass; no SLK behaviour is claimed for it.

### Cross
- Category: Cursors (direct button + flyout). Toolbar location: first rail slot. Icon: plus-shaped crosshair.
- Verified: active by default; returns as the active tool after a drawing is completed.
- Not individually verified: hover cursor shape, right-click behaviour while active.

### Eraser
- Category: Cursors flyout. Has a favourite star. Accessible name "Eraser".
- Not individually verified: whether it deletes one drawing per click or drags.

### Trend line
- Category: Trend tools → Lines (primary tool of its category; rail main icon).
- Activation: click the rail button. Rail button highlights as active; chart cursor becomes a crosshair; a bottom pill
  reads "Drag to aim, then tap. Tap the start point, then the end point" with a **Cancel** button.
- Placement: click start, click end (two anchors). Clicking the start point starts a rubber-band preview; the drawing
  is created on the second click. No settings popup appears on creation.
- Appearance after creation: solid blue line (SLK default colour blue), hollow circular anchor handles at both ends,
  a price tag appears on the price axis for the hovered/selected level (`1.07220` in the observed session).
- Selection: created/selected drawing shows the floating toolbar at top centre of the chart.
- Right-click on the selected drawing: Clone, Copy (Ctrl+C), Lock, Hide, Bring to front, Send to back,
  Visibility on timeframes ▸, Add alert on trend line…, Object tree, Remove (Del), Settings….
- Settings dialog: Style / Text / Coordinates / Visibility tabs — full field list in `DRAWING_SETTINGS_MATRIX.md`.
- Floating toolbar: Templates, Line colour, Text, Line width, Line style, Settings, Add alert, Snap lines to 45°
  angles, Hide, Lock, Delete drawing, More drawing options.
- Object tree: one row "Trend line" with lock/hide/remove buttons.
- Not verified: drag move/resize, deletion execution, whether the Text tab's "Text on the line" persists after Ok.

### Ray
- Category: Trend tools → Lines. Toolbar entry verified. Not individually verified.

### Info line
- Category: Trend tools → Lines. Toolbar entry verified. Not individually verified.

### Extended line
- Category: Trend tools → Lines. Toolbar entry verified. Not individually verified.

### Trend angle
- Category: Trend tools → Lines. Toolbar entry verified. Not individually verified.

### Horizontal line
- Category: Trend tools → Lines. Toolbar entry verified. Not individually verified.

### Horizontal ray
- Category: Trend tools → Lines. Toolbar entry verified. Not individually verified.

### Vertical line
- Category: Trend tools → Lines. Toolbar entry verified. Not individually verified.

### Cross line
- Category: Trend tools → Lines. Toolbar entry verified. Not individually verified.

### Parallel channel
- Category: Trend tools → Channels. Toolbar entry verified. Not individually verified.

### Regression trend
- Category: Trend tools → Channels. Toolbar entry verified. Not individually verified.

### Flat top/bottom
- Category: Trend tools → Channels. Toolbar entry verified. Not individually verified.

### Disjoint channel
- Category: Trend tools → Channels. Toolbar entry verified. Not individually verified.

### Pitchfork
- Category: Trend tools → Pitchforks. Toolbar entry verified. Not individually verified.

### Schiff pitchfork
- Category: Trend tools → Pitchforks. Toolbar entry verified. Not individually verified.

### Fib retracement
- Category: Gann and Fibonacci tools → Fibonacci (primary tool of its category; rail main icon).
- Placement: click start, click end (observed two clicks with the pointer-events harness; the drawing filled the
  horizontal span between the two anchor x positions and placed level 1 on the first anchor and level 0 on the
  second anchor).
- Appearance (defaults): 11 enabled levels 0, 0.236, 0.382, 0.5, 0.618, 0.786, 1, 1.618, 2.618, 3.618, 4.236; each
  level is a coloured line with its colour-matched translucent band between neighbours; labels
  `0.382 (1.07072)` inside the left edge; dashed grey diagonal trend line between anchors; hollow handles at anchors.
- Selected-drawing toolbar: Templates, Settings, Hide, Lock, Delete drawing, More drawing options (no line colour /
  width / text controls — those live in Settings → Style).
- Right-click menu: same items as Trend line (Clone, Copy, Lock, Hide, Bring to front, Send to back,
  Visibility on timeframes ▸, Add alert on fib retracement…, Object tree, Remove, Settings…).
- Settings dialog: Style / Coordinates / Visibility (no Text tab). Style tab fields are listed in full in
  `DRAWING_SETTINGS_MATRIX.md`; 24 editable level rows with individual visibility checkbox, value and colour swatch.
- Not verified: drag/resize, reverse behaviour after Ok, whether edited levels persist to saved state for guests.

### Trend-based fib extension
- Category: Gann and Fibonacci tools → Fibonacci. Toolbar entry verified. Not individually verified.

### Fib channel
- Category: Gann and Fibonacci tools → Fibonacci. Toolbar entry verified. Not individually verified.

### Fib time zone
- Category: Gann and Fibonacci tools → Fibonacci. Toolbar entry verified. Not individually verified.

### Gann box
- Category: Gann and Fibonacci tools → Gann. Toolbar entry verified. Not individually verified.

### Gann fan
- Category: Gann and Fibonacci tools → Gann. Toolbar entry verified. Not individually verified.

### XABCD pattern
- Category: Patterns (primary tool of its category; rail main icon). Toolbar entry verified. Not individually verified.

### Head and shoulders
- Category: Patterns. Toolbar entry verified. Not individually verified.

### ABCD pattern
- Category: Patterns. Toolbar entry verified. Not individually verified.

### Triangle pattern
- Category: Patterns. Toolbar entry verified. Not individually verified.

### Three drives pattern
- Category: Patterns. Toolbar entry verified. Not individually verified.

### Elliott impulse wave (1·2·3·4·5)
- Category: Patterns. Toolbar entry verified. Not individually verified.

### Elliott correction wave (A·B·C)
- Category: Patterns. Toolbar entry verified. Not individually verified.

### Long position
- Category: Forecasting and measurement tools (primary tool of its category; rail main icon).
- Placement: two clicks (entry, then stop/limit anchor); the resulting risk and reward rectangles were drawn to the
  right of the second anchor.
- Appearance: green profit zone above entry tinted with the target colour, red loss zone below entry tinted with the
  stop colour, labels "Op[en]…" header, "Stop: 0.00238 (0.222%) 23.8 pips, Amount: 750" price line, and a small
  stats block "Open PnL: … Qty: … Risk/reward ratio: 1". Limits of the stats box appeared in the floating toolbar.
- Selected-drawing toolbar: Templates, Settings, Add alert, Profit background colour, Stop background colour, Hide,
  Lock, Delete drawing, More drawing options.
- Settings dialog: **Inputs / Style / Visibility** tabs. Inputs: Account size (1000), Lot size (100000),
  Risk (25) with unit dropdown "Risk in: Percent of the account", Entry price, Leverage (10000), Profit level
  (Pips 23.8 / Price 1.07609), Stop level (Pips 23.8 / Price 1.07133), Qty precision (2 decimals) with an explanatory
  footnote about pip size and market units. Style: Lines colour + width, Stop colour (red), Target colour (green),
  Text colour + font size (12), Info heading, Stats multi-select, Compact stats mode, Always show stats, Trade arrow
  Show, Price labels.
- Not verified: Short position differences, dragging the stop/target, whether stats update live with the price.

### Short position
- Category: Forecasting and measurement tools. Toolbar entry verified. Not individually verified.

### Anchored VWAP
- Category: Forecasting and measurement tools. Toolbar entry verified. Not individually verified.

### Fixed range volume profile
- Category: Forecasting and measurement tools. Toolbar entry verified. Not individually verified.

### Anchored volume profile
- Category: Forecasting and measurement tools. Toolbar entry verified. Not individually verified.

### Price range
- Category: Forecasting and measurement tools. Toolbar entry verified. Not individually verified.

### Date range
- Category: Forecasting and measurement tools. Toolbar entry verified. Not individually verified.

### Date and price range
- Category: Forecasting and measurement tools. Toolbar entry verified. Not individually verified.

### Brush
- Category: Geometric shapes (primary tool of its category; rail main icon). Toolbar entry verified.
  Not individually verified.

### Highlighter
- Category: Geometric shapes. Toolbar entry verified. Not individually verified.

### Arrow marker
- Category: Geometric shapes. Toolbar entry verified. Not individually verified.

### Arrow
- Category: Geometric shapes. Toolbar entry verified. Not individually verified.

### Arrow mark up
- Category: Geometric shapes. Toolbar entry verified. Not individually verified.

### Arrow mark down
- Category: Geometric shapes. Toolbar entry verified. Not individually verified.

### Rectangle
- Category: Geometric shapes. Toolbar entry verified. Not individually verified.

### Rotated rectangle
- Category: Geometric shapes. Toolbar entry verified. Not individually verified.

### Path
- Category: Geometric shapes. Toolbar entry verified. Not individually verified.

### Circle
- Category: Geometric shapes. Toolbar entry verified. Not individually verified.

### Ellipse
- Category: Geometric shapes. Toolbar entry verified. Not individually verified.

### Polyline
- Category: Geometric shapes. Toolbar entry verified. Not individually verified.

### Triangle
- Category: Geometric shapes. Toolbar entry verified. Not individually verified.

### Arc
- Category: Geometric shapes. Toolbar entry verified. Not individually verified.

### Curve
- Category: Geometric shapes. Toolbar entry verified. Not individually verified.

### Text
- Category: Annotation tools (primary tool of its category; rail main icon). Toolbar entry verified.
  Not individually verified.

### Note
- Category: Annotation tools. Toolbar entry verified. Not individually verified.

### Price note
- Category: Annotation tools. Toolbar entry verified. Not individually verified.

### Callout
- Category: Annotation tools. Toolbar entry verified. Not individually verified.

### Price label
- Category: Annotation tools. Toolbar entry verified. Not individually verified.

### Flag mark
- Category: Annotation tools. Toolbar entry verified. Not individually verified.

### Icons (Emojis and icons)
- Category: Emojis and icons (primary tool of its category; rail main icon).
- Verified: flyout has a search field ("Search emojis and icons"), category chips, an emoji grid and footer tabs
  **Emojis** / **Icons**; footer credit "Emoji art: Twemoji (CC BY 4.0)"; favourite star "Add Icons to favourites";
  the flyout is labelled "Emojis and icons".
- Not individually verified: placement, the Icons tab contents, and whether emoji art is drawn as text or images.

### Measure
- Category: direct rail button (below the categories, above the magnet).
- Verified: accessible name/tooltip "Measure (Shift + click on the chart)" — SLK documents a Shift+click trigger for
  measuring rather than a persistent tool mode.
- Not individually verified: what appears on the chart after Shift+click.
