# SLK Radar drawing settings matrix

Every row below was read from the live SLK Radar interface on 2026-12-24 (see `DRAWING_TOOLS_RESEARCH.md` for the
method and the list of what could not be verified). Defaults in brackets are the values SLK showed when a fresh
drawing was opened.

## 1. Selected-drawing floating toolbar

The toolbar appears at the **top centre of the chart** (absolute position ~x=385–775, y=96–131 at 1440×900 when the
chart area spans x=48–1060, y=82–856). It did not follow the drawing and did not move when drawings at different
positions were selected (three different drawings were selected and the toolbar stayed at top centre). It has a drag
handle at its left edge (six-dot grip).

| Icon / control | Accessible name | Trend line | Fib retracement | Long position | Notes |
| --- | --- | --- | --- | --- | --- |
| Grip | (drag handle) | yes | yes | yes | Six dots; toolbar is otherwise fixed at top centre. |
| Templates | `Templates` | yes | yes | yes | Menu: `Save drawing template as…`, `Apply default drawing template`. |
| Brush/colour | `Line colour` | yes | no | no | Colour swatch popover. |
| T | `Text` | yes | no | no | Colour of the label on the line. |
| Width | `Line width` | yes (`2px`) | no | no | Dropdown. |
| Style | `Line style` | yes (`Line`) | no | no | Dropdown. |
| Gear | `Settings` | yes | yes | yes | Opens the settings dialog. |
| Bell+ | `Add alert` | yes | yes | yes | "Add alert on `<drawing>`…" / "Add alert on trend line…". |
| Angle | `Snap lines to 45° angles (turn off for any angle; Shift still snaps)` | yes | no | no | Toggle (active blue in the observed session). |
| Eye | `Hide` | yes | yes | yes | Hides the drawing. |
| Lock | `Lock` | yes | yes | yes | Toggle. |
| Bin | `Delete drawing` | yes | yes | yes | Deletes the drawing. |
| … | `More drawing options` | yes | yes | yes | Menu below. |
| Profit / Stop swatches | `Profit background colour`, `Stop background colour` | no | no | yes | Position tools only. |

### More drawing options menu (verified on Trend line)

- **Visual order** ▸ `Bring to front` (disabled when already front), `Send to back`
- **Visibility on timeframes** ▸ see §2
- **Clone**
- **Copy** — shortcut `Ctrl + C`

### Templates menu (verified on Trend line and Long position)

- `Save drawing template as…` — opens an inline popover with a `Template name` textbox and a `Save` button that is
  disabled until a name is typed. No other save options were exposed to guests.
- `Apply default drawing template` — listed under the save row; with no saved default in the guest session it was the
  only other entry.

## 2. Visibility on timeframes (Trend line → More → Visibility on timeframes)

Presets (radio list):

- `Hourly and above`
- `Hourly and below`
- `Hourly only`
- `All timeframes` (selected by default)
- `More timeframes…` — opens the full range dialog.

"More timeframes…" dialog: same dialog header (tool name) with tabs Style / Text / Coordinates / Visibility; the
Visibility tab contains the same four preset buttons followed by a checkbox + from/to slider + from/to number input for
each unit, all checked by default with the full range:

| Unit | Default from | Default to |
| --- | --- | --- |
| Minutes | 1 | 59 |
| Hours | 1 | 24 |
| Days | 1 | 366 |
| Weeks | 1 | 52 |
| Months | 1 | 12 |

Footer: `Template`, `Cancel`, `Ok`.

## 3. Settings dialog

Common layout: modal titled with the tool name, cross close button, tab bar, scrollable body and footer with
`Template` (opens the same save/apply menu), `Cancel` and `Ok`. ESC and the close cross dismiss.

### 3.1 Trend line

Tabs: **Style**, **Text**, **Coordinates**, **Visibility**.

**Style**

| Setting | Control | Default |
| --- | --- | --- |
| Line colour | colour swatch popover | blue (#2962ff) |
| Line width | dropdown | 2px |
| Line style | dropdown | Line (solid) |
| Price labels | checkbox | off |

**Text**

| Setting | Control | Default |
| --- | --- | --- |
| Text colour | colour swatch | dark grey |
| Font size | dropdown | 14px |
| Bold | checkbox | off |
| Italic | checkbox | off |
| Text on the line | text box | empty |
| Vertical text position | dropdown | Top |
| Horizontal text position | dropdown | Center |

**Coordinates**

- Per anchor: price textbox (`Point 1 price`, `Point 2 price`), Month / Day / Year / Hours / Minutes / AM-PM spin
  boxes, and a "Show local date and time picker" button.
- Trend line has Point 1 and Point 2.

**Visibility**

- Presets + range editor described in §2.

### 3.2 Fib retracement

Tabs: **Style**, **Coordinates**, **Visibility** (no Text tab).

**Style**

| Setting | Control | Default |
| --- | --- | --- |
| Trend line | checkbox + colour swatch + width dropdown + style dropdown | on, grey, 1px, dashed (`--`) |
| Levels line | width dropdown + style dropdown | 1px, solid |
| Extend | dropdown `Don't extend` ▸ two checkboxes `Extend left`, `Extend right` | both off |
| Levels (24 rows) | per level: visibility checkbox, editable numeric value, colour swatch | see table below |
| Use one colour | dropdown / swatch (`One colour for every level`) | per-level colours |
| Background | checkbox | on |
| Opacity | slider + number input (`Background opacity, percent`) | 20% |
| Reverse | checkbox | off |
| Prices | checkbox | on |
| Levels | checkbox | on |
| Levels as | dropdown | Values |
| Labels across | dropdown | Left |
| Labels up and down | dropdown | Middle |
| Font size | dropdown | 12px |

Level rows, in the order they appear in the dialog (2 columns × 12 rows: left column rows 1–12, right column rows
13–24 as read from the DOM order below). Visibility is SLK's default.

| # | Value | Shown by default |
| --- | --- | --- |
| 1 | 0 | yes |
| 2 | 0.236 | yes |
| 3 | 0.382 | yes |
| 4 | 0.5 | yes |
| 5 | 0.618 | yes |
| 6 | 0.786 | yes |
| 7 | 1 | yes |
| 8 | 1.618 | yes |
| 9 | 2.618 | yes |
| 10 | 3.618 | yes |
| 11 | 4.236 | yes |
| 12 | 1.272 | no |
| 13 | 1.414 | no |
| 14 | 2.272 | no |
| 15 | 2.414 | no |
| 16 | 2 | no |
| 17 | 3 | no |
| 18 | 3.272 | no |
| 19 | 3.414 | no |
| 20 | 4 | no |
| 21 | 4.272 | no |
| 22 | 4.414 | no |
| 23 | 4.618 | no |
| 24 | 4.764 | no |

On-chart defaults verified while drawing: level 1 sits on the **first** clicked anchor and level 0 on the second;
each level line is drawn in its own colour with a translucent band of the same colour between adjacent enabled
levels; labels read `0.382 (1.07072)`; the dashed diagonal trend line joins the two anchors; the level lines stop at
the anchor x positions unless extended.

**Coordinates** — Point 1 and Point 2 price + UTC date/time fields (same layout as Trend line).

**Visibility** — presets + range editor (§2).

### 3.3 Long position

Tabs: **Inputs**, **Style**, **Visibility** (no separate Coordinates tab; entry/profit/stop live in Inputs).

**Inputs**

| Setting | Control | Default |
| --- | --- | --- |
| Account size | number box | 1000 |
| Lot size | number box | 100000 |
| Risk | number box + unit dropdown `Risk in: Percent of the account` | 25% |
| Entry price | number box | anchor price (1.07371) |
| Leverage | number box | 10000 |
| Profit level → Pips | number box (`Profit level, pips from the entry`) | 23.8 |
| Profit level → Price | number box (`Profit level, price`) | 1.07609 |
| Stop level → Pips | number box (`Stop level, pips from the entry`) | 23.8 |
| Stop level → Price | number box (`Stop level, price`) | 1.07133 |
| Qty precision | dropdown (`Qty precision: 2 decimals`) | 2 decimals |

Footnote text visible in the dialog: "1 pip = 0.0001 on EURUSD. Amounts are in the currency this market is priced in.
Qty is the market's own units (coins, ounces, units of the first currency of a pair) divided by the lot size, so with
the lot size at the contract size it is in lots. Open/closed PnL is the price move for one unit."

**Style**

| Setting | Control | Default |
| --- | --- | --- |
| Lines | colour swatch + width dropdown | grey, 1px |
| Stop | colour swatch | red (#f23645) |
| Target | colour swatch | green (#089981) |
| Text | colour swatch + font size dropdown | grey, 12px |
| Stats (multi-select) | dropdown: TP price offset, TP percent offset, TP pips, TP amount, Open/closed PnL, Qty, Risk/reward ratio, SL price offset, SL percent offset, SL pips, SL amount | first four shown truncated in the closed control |
| Compact stats mode | checkbox | off |
| Always show stats | checkbox | off |
| Trade arrow → Show | checkbox | on |
| Price labels | checkbox | on |

**Visibility** — the Visibility tab exists; its contents were not individually expanded for Long position (the Trend
line Visibility tab was inspected in full).

### 3.4 Other tools

Settings dialogs for the remaining 58 tools were not opened in this pass. They follow the same rail/toolbar/flyout
system, but no per-tool settings are claimed here.

## 4. Right-click context menus

### 4.1 On a selected drawing (Trend line; same items observed for Fib retracement and Long position)

`Clone` · `Copy` (Ctrl + C) · `Lock` · `Hide` · `Bring to front` · `Send to back` · `Visibility on timeframes` ▸ ·
`Add alert on <tool name>…` · `Object tree` · `Remove` (Del) · `Settings…`

Menu is a white rounded panel with 1 px border, ~8 px padding, 13 px rows, hover fill. It opened at the pointer and
was clamped inside the viewport (in the observed screenshots it opened down/right of the pointer with a submenu arrow
for Visibility).

### 4.2 On empty chart area

`Reset chart view` (Alt + R) · `Copy price <price>` · `Paste` (Ctrl + V, disabled when nothing is copied) ·
`Add alert on <SYMBOL> at <price>…` · `Flag <SYMBOL>` · `Object tree` · `Hide all drawings` · `Remove <N> drawing(s)` ·
`Settings…`

### 4.3 On an unselected drawing / drawing anchor / multiple drawings

Not verified in this pass. Only one drawing was selected at a time in the observed session.

## 5. Drawing management surfaces

| Surface | Verified contents |
| --- | --- |
| Object tree panel | Tabs `Object tree` / `Data window`; header `EURUSD · FOREX.com, 1H`; one row per drawing with the tool name, lock, hide and remove buttons; a row is highlighted when its drawing is selected; extra hint text below the list before any drawing exists. |
| Rail utilities | `Lock all drawings`, `Hide all drawings` (disabled when no drawings), `Remove drawings` (menu, disabled when none), `Hide drawing toolbar`. |
| Favourites | Star on each flyout tool ("Add `<tool>` to favourites"); bottom rail `Favourites bar` (disabled while empty). |

## 6. Not verified / do not assume

- Line style option names beyond "Line" for the width/style controls in the toolbar (the dialog showed three states —
  solid, dashed, dotted — by icon, exact names not exposed in the accessibility tree).
- Bold/italic rendering of on-chart text after applying the Text tab.
- The full option lists of `Levels as`, `Labels across`, `Labels up and down` and the line-style dropdowns beyond the
  values displayed in their closed controls (`Values`, `Left`, `Middle`).
- Position settings for Short position, and the stats multi-select options beyond the list shown in its closed
  control.
- Any setting for the tools listed as "not individually verified" in `DRAWING_TOOLS_RESEARCH.md`.
