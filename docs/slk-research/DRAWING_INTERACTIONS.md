# SLK Radar drawing interactions

Verified on the live site on 2026-12-24 (1440×900, light theme). Each statement is something that was observed; items
that could not be exercised are listed at the end rather than guessed.

## 1. Toolbar activation

- Toolbar rail buttons: main category button (icon + accessible name of the primary tool) and a separate chevron
  button (accessible name = category, e.g. `Trend tools`) that opens the flyout.
- Clicking the main **Trend line** button while the Cross cursor was active highlighted the rail button (blue icon,
  light fill), switched the chart pointer to a crosshair, and showed a bottom-centre instruction pill:
  "Drag to aim, then tap. Tap the start point, then the end point" with a **Cancel** button.
- Clicking a flyout tool (e.g. **Fib retracement** in the Gann/Fib flyout) activates that tool and closes the flyout.
- Each flyout entry has an "Add `<tool>` to favourites" star to its right.
- `Measure` is a direct rail button whose accessible name is "Measure (Shift + click on the chart)": it documents a
  Shift+click trigger rather than a sticky mode.
- Magnet: separate toggle `Weak magnet on` plus a `Magnet options` flyout.
- `Keep drawing`: separate toggle in the rail utilities.

## 2. Placement (observed: Trend line, Fib retracement, Long position)

- Trend line: two clicks — first click sets the start point (rubber-band preview follows the pointer), second click
  commits the drawing. The instruction pill says "Tap the start point, then the end point".
- Fib retracement: two clicks (start anchor, end anchor). Level 1 is placed on the first anchor, level 0 on the
  second; enabled levels span between the two anchor x positions.
- Long position: two clicks (entry, stop); the risk and reward rectangles extend to the right of the second click.
- After the second click: the drawing is created and **remains selected** (anchor handles + axis price tag + floating
  toolbar), and the rail returns to the **Cross** cursor. `Keep drawing` is a separate toggle, so whether a tool
  stays armed for consecutive drawings was not verified.
- Right-click while a draft is in progress: not verified in SLK.
- Escape closes open menus (verified: Escape closed the chart right-click menu and the Visibility flyout). The
  instruction pill has an explicit **Cancel** button for an in-progress Trend line.

## 3. Selection

- A newly created drawing becomes selected immediately.
- Selected drawing: hollow circular handles at each anchor (blue ring, white fill), a small ring around the first
  anchor, and the drawing's price level shown as a coloured tag on the price axis (e.g. `1.07220` blue tag on the
  right axis while the trend line was selected).
- Clicking an existing drawing with the Cross cursor: not exercised with the automation harness (clicking empty chart
  area was exercised; it opened the chart context menu on right click only).
- Multi-selection: no multi-selection control or modifier was observed in the accessibility tree.

## 4. Moving, resizing and editing

- Drag-to-move the drawing body and drag-to-resize an anchor handle: not exercised (no real pointer drag in the
  harness). The selected anchors are visible interactive circles, and the cursor changed to a pointer when over the
  selected drawing's hit area during placement attempts, but actual drag behaviour was not captured.
- Settings editing through the dialog: verified for the Style tab of Fib retracement (toggling a level checkbox then Ok
  was not confirmed on the live site; the dialog's controls were read as rendered).
- Coordinates editing: fields verified in the dialog for Trend line and Fib retracement (price + date/time spin boxes).
- Text editing: the Text tab exposes a `Text on the line` text box plus colour, font size, bold, italic and
  vertical/horizontal position controls (Trend line).

## 5. Deletion and duplication

- `Remove` / `Remove drawing` is available from the right-click menu (`Remove Del`) and the floating toolbar
  (trash icon, accessible name `Delete drawing`). `Del` is printed as the shortcut in the context menu.
- `Clone` is available in the floating toolbar's More menu and in the drawing right-click menu.
- `Copy` with shortcut `Ctrl + C` is in both menus; the empty-chart context menu has `Paste` with `Ctrl + V`,
  disabled when nothing has been copied.
- Whether Delete/Clone immediately update Undo state: Undo/Redo buttons in the top toolbar became enabled after a
  drawing was added (observed: Undo enabled, Redo disabled after the Trend line was created).

## 6. Lock, hide and object management

- Per drawing: `Lock` and `Hide` in the floating toolbar and right-click menu; compact lock/hide/remove buttons on
  each Object tree row.
- Bulk: rail utilities `Lock all drawings`, `Hide all drawings` (disabled when there are no drawings),
  `Remove drawings` (dropdown menu; disabled when empty).
- Object tree panel: tabs `Object tree` / `Data window`; header `EURUSD · FOREX.com, 1H`; rows show the tool name
  (e.g. `Trend line`, `Fib retracement`, `Long position`), the selected row is highlighted, and each row has lock,
  hide and trash icon buttons. Above the rows the panel shows the instrument header; when no drawings exist it shows
  a short explanatory paragraph (observed on first open: "Sign in to see the bias alerts…" — the panel opened on the
  Bias alerts tab; after drawing, the Object tree panel had a single row).
- No search, rename, grouping or reorder controls were visible in the Object tree panel during inspection.

## 7. Floating selected-drawing toolbar behaviour

- Position: top-centre of the chart, below the main toolbar (y≈96–131 px at 1440×900). Remained at top centre for
  three different drawings at different chart positions and was not anchored to anchor points.
- Contains a six-dot drag grip at the left (drag behaviour not exercised).
- Width fits its content; no wrapping was observed.
- Whether it repositions near chart boundaries was not verified (drawings were not placed at the extreme chart edges).

## 8. Favourites bar (re-verified live on 2026-12-25)

- Rail toggle: bottom utilities hold a star button between `Keep drawing` and `Lock all drawings`. With no favourites it
  is disabled, outline, labelled `Favourites bar: star a tool in a menu to add it`. Once a tool is starred the button
  is enabled, gets the active fill (`#ebebed`) with a blue filled star (`#2962ff`), aria-pressed `true` and is labelled
  `Hide favourites bar`; clicking hides the bar and the label becomes `Show favourites bar` (aria-pressed `false`).
- Adding: clicking a flyout star (`Add <tool> to favourites` → `Remove <tool> from favourites`, aria-pressed) appends the
  tool to the bar in insertion order, keeps the flyout open, and **reveals the bar even when it was hidden**. Removing
  the last favourite hides the bar and returns the rail toggle to its disabled placeholder state.
- Bar: a floating white card beside the rail (`role="toolbar"`, accessible name `Favourite drawing tools`,
  `data-orientation`, `data-size`, `data-dragging`), anchored with `left/top` percentages of the chart workspace.
  Default size for one tool: 64×44 px (chip 36×36, grip 18×36); vertical 44×102 px for two tools; `compact` swaps to
  32×32 chips (38×86 px for two tools). Tool buttons expose the tool name, `aria-pressed` mirrors the rail's active
  tool, and picking one activates the tool and updates the rail category button too.
- Grip: six-dot handle with title `Drag to move. Right-click for vertical, horizontal or compact`. Dragging moves the
  bar inside the chart workspace; the position, orientation, density, visibility and favourites all survive a reload.
  Right-click opens a three-item menu — `Vertical` (vertical list), `Horizontal` (row) and `Compact` (toggle, can be
  active together with either orientation) — with the active rows highlighted in blue.


## 8. Context menus

### Drawing menu (right click on the selected drawing)

Panel opens at the pointer. Items in order:

1. `Clone`
2. `Copy` — `Ctrl + C`
3. `Lock`
4. `Hide`
5. `Bring to front`
6. `Send to back`
7. `Visibility on timeframes` ▸
8. `Add alert on trend line…` (label uses the drawing's tool name)
9. `Object tree`
10. `Remove` — `Del`
11. `Settings…`

### Empty chart menu (right click on chart background)

1. `Reset chart view` — `Alt + R`
2. `Copy price <price>`
3. `Paste` — `Ctrl + V` (disabled when empty)
4. `Add alert on <SYMBOL> at <price>…`
5. `Flag <SYMBOL>`
6. `Object tree`
7. `Hide all drawings`
8. `Remove <N> drawing(s)`
9. `Settings…`

Menu closes on Escape (verified) and is positioned inside the viewport.

## 9. Keyboard shortcuts

Only shortcuts printed by SLK's own UI were verified:

| Shortcut | Where it was read | Action |
| --- | --- | --- |
| `Alt + R` | chart context menu / Reset chart view | Reset chart view |
| `Del` | drawing context menu / Remove | Remove the selected drawing |
| `Ctrl + C` | drawing context menu and More menu / Copy | Copy the drawing |
| `Ctrl + V` | chart context menu / Paste | Paste the copied drawing |
| `Shift` + click | Measure button tooltip | Measure on the chart |
| `Shift` (hold) | Snap-to-45° button tooltip ("turn off for any angle; Shift still snaps") | Snap drawn lines to 45° |
| `Escape` | dialogs / menus | Dismiss menus and dialogs (observed on Visibility flyout and dialogs) |

No other shortcut hints were shown in tooltips or menus during inspection. Custom keyboard shortcuts for choosing
tools were not discovered.

## 10. Templates

- Each drawing's Templates menu lists `Save drawing template as…` and `Apply default drawing template`.
- `Save drawing template as…` expands to an inline row with a `Template name` input and a `Save` button (disabled when
  the name is empty).
- The guest session exposed no saved templates list and no delete/edit-template actions. Template editing/deletion
  was therefore not verified.

## 11. Visibility and timeframes

- `More drawing options → Visibility on timeframes` lists `Hourly and above`, `Hourly and below`, `Hourly only`,
  `All timeframes` (selected) and `More timeframes…`.
- `More timeframes…` opens the drawing settings dialog on its Visibility tab with Minutes/Hours/Days/Weeks/Months
  checkboxes and from/to ranges (all units enabled, full range by default).
- Changing the chart timeframe from 1H to another timeframe was not exercised with a drawing present, so the visual
  effect of these filters was not verified.

## 12. Persistence and synchronisation

- Not verified: the site requires an authenticated account to save layouts or drawings. As a guest the Save layout
  button opens the sign-in flow. No cloud sync, reload persistence or cross-tab behaviour was observed.
- Drawing Undo/Redo buttons exist in the top toolbar and became enabled after creating a drawing.
