# Phase 11 — Every chart tool uses SLK Radar's own glyphs and picker

Date: 2026-12-24
Reference inspected live at `https://www.slkradar.com/charts?symbol=EURUSD&tf=1H&feed=forexcom`
(left rail, all 8 drawing-tools flyouts, the Emojis and icons picker, right rail, toolbar, zoom controls).

Phase 10 rebuilt only the Long / Short position tools with SLK's own glyphs. This phase extends that to **every**
tool and chrome control, and ports SLK's Emojis and icons picker with its real Twemoji emoji art and icon set.

## 1. Imported SLK assets (verbatim from the live chart workspace)

| File | Contents |
| --- | --- |
| `src/components/chart/slk-tool-glyphs.ts` | All 61 drawing-tool glyphs (28×28, 1px stroke): cursor, eraser and the 59 drawing kinds across Cursors, Trend, Gann & Fibonacci, Patterns, Forecasting, Geometric shapes and Annotation flyouts, plus Measure. |
| `src/components/chart/slk-ui-glyphs.ts` | 39 chrome glyphs: undo/redo, magnet + options chevron, keep drawing, favourites star, lock all / hide all / remove drawings / hide rail, flyout chevron, New tab, compare, replay, indicators, save layout, theme, all timeframes, chart type, snapshot, chart settings, fullscreen, panel toggle, flag, zoom in/out, reset view, scroll controls, go to, add alert, and the six right-rail panels (watchlist, alerts, bias alerts, news, lot size, object tree). |
| `src/lib/slk-glyph-picker.ts` | SLK's picker catalogue: 244 emojis in 8 categories (Smileys & people 54, Animals & nature 32, Food & drink 14, Activities 16, Travel & places 20, Objects 40, Symbols 48, Flags 20) and 120 icon glyphs in 5 categories (Gestures & smileys 19, Symbols & flags 35, Nature 15, Currency & charts 21, Objects 30), with each category's tab glyph. |
| `public/emoji/*.svg` | The 244 Twemoji SVGs the picker serves at `/emoji/<codepoint>.svg` (same art SLK uses, CC BY 4.0 — credited in the picker footer). |

`src/components/chart/slk-tool-icons.tsx` renders any of those strings through `SlkGlyph` / `SlkToolGlyph` / `SlkUiGlyph`
(`dangerouslySetInnerHTML` on static captured markup, scaled to `size` and inheriting `currentColor`), and exposes
`slkToolIcon(tool)`, `slkUiIcon(name)` factories plus `SlkIconToolGlyph` (SLK's rail button for Icons is the Twemoji
beaming-face image, not a line glyph).

## 2. Where they are wired

- **Left rail & flyouts** — `ChartPageClient`'s `TOOL_ICONS` is now built from `DRAWING_TOOLS` with `slkToolIcon`
  for every tool (icon → `SlkIconToolGlyph`), so the rail, category flyouts, favourites bar, active-tool badge and
  the mobile tools sheet all draw SLK's own glyphs. The rail action buttons (Undo, Redo, Magnet + options, Keep
  drawing, Lock all, Hide all, Remove, Hide toolbar) and the flyout trigger chevrons use `SlkUiGlyph`.
- **Toolbar** — New tab, compare/add symbol, Bar replay, Indicators, Save layout, theme, All timeframes, Chart type,
  Snapshot, Chart settings, Fullscreen, tablet panel toggle, Undo/Redo.
- **Zoom controls** — `PriceChart` zoom in / zoom out / reset view use SLK's glyphs.
- **Right rail** — Watchlist, Alerts, Bias alerts, News, Lot size and Object tree use SLK's panel glyphs
  (Structure, Indicators and AI keep their existing icons).
- **Favourites star** — generic flyouts and the glyph picker star use SLK's favourites glyph.

## 3. Emojis and icons picker (SLK parity)

`src/components/chart/SlkGlyphPicker.tsx` replaces the earlier 14-glyph text palette:

- Search header (magnifier glyph, placeholder `Search`, aria-label `Search emojis and icons`) searches **both**
  tabs at once and lists emojis first, then icons — matching SLK (searching "heart" returns Heart eyes, Red heart,
  Broken heart, Green heart, Black heart, then Heart, Broken heart).
- Category bar: 8 Twemoji category tabs on the Emojis tab, 5 SLK icon glyph tabs on the Icons tab; clicking scrolls
  the section into view.
- **Recently used** — every glyph picked from the picker is pushed into `useChart.recentGlyphs` (most recent first,
  deduped, capped at 18, persisted in `vantick.chart.v1`). When that tab has picks, SLK's clock category tab and a
  `Recently used` section lead the tab (emojis and icons tracked separately), like SLK does after using a glyph.
- Body: section headings + 6-column grid of `26px` glyph cells (Twemoji `<img>` for emojis, inline SLK SVG for
  icons) with `aria-pressed` state for the active glyph.
- Footer: `Emojis` | `Icons` tabs (`role="tab"`), SLK's favourites star (`Add Icons to favourites` — adds the
  Icons tool to the rail favourites) and the credit line `Emoji art: Twemoji (CC BY 4.0)`.
- Glyph storage is backwards compatible: `Drawing.text` holds `emoji:<codepoint>` or `icon:<slug>`; legacy unicode
  glyphs (e.g. `◉`, `▲`) still render as text.
- `drawing-shapes.tsx` renders emojis as an SVG `<image href="/emoji/<id>.svg">` and SLK icons as their inline SVG
  translated/scaled around the anchor (24→28px) in the drawing colour, with a 32px hit area — matching the placed
  marker SLK draws.
- Editing: the side panel's "Marker glyph" field embeds the picker inline, the chart settings dialog's **Text** tab
  embeds it too, and the object tree (both the dock and the Objects tab) shows the emoji/icon preview with the
  glyph's label ("Heart", "Rocket", "Candlesticks") instead of a generic "Icons" row.

## 4. Store / API changes

- `useChart.activeIcon` defaults to `emoji:1f601` (SLK's rail marker) and `setActiveIcon` accepts encoded ids
  (48 chars) instead of slicing to 4 characters. Existing persisted values (e.g. `◉`) still work.
- New helpers in `src/lib/slk-glyphs.ts`: `SLK_EMOJIS`, `SLK_ICONS`, `encodeEmojiGlyph`, `encodeIconGlyph`,
  `parseIconGlyph`, `iconGlyphLabel`, `searchSlkGlyphs`, `SLK_DEFAULT_ICON_GLYPH`.

## 5. Verification

- `pnpm exec tsc --noEmit` — clean.
- `pnpm exec vitest run` — 46 files / 563 tests passing, including new suites:
  - `src/lib/slk-glyphs.test.ts` (6 tests): catalogue sizes/order, 120 icon SVGs, encode/parse round-trip,
    legacy unicode fallback, `Recently used` resolution, search "heart" results.
  - `src/store/chart.test.ts` (+2 tests): `pushRecentGlyph` dedupe/order/validation and the 18-glyph cap.
  - `src/components/chart/slk-tool-icons.test.ts` (2 tests): every `DRAWING_TOOLS` kind + cursor + eraser maps to an
    SLK 28×28 glyph with no leftovers, and the rail/toolbar/right-rail chrome glyphs are present.
- Browser checks on `http://localhost:3000/charts?provider=yahoo&symbol=EURUSD%3DX&timeframe=1h` (1440×900, light and
  dark; 390×844 mobile):
  - Left rail, Trend tools and Forecasting flyouts show SLK's own glyphs for every tool (identical Long/Short icons
    from phase 10, plus the rest).
  - Emojis and icons flyout renders SLK's picker (244 emojis in 8 sections, category tabs, footer tabs + star +
    Twemoji credit); search "heart" returns 7 mixed results; picking the Heart icon places the SLK heart marker on
    the chart; picking the Rocket emoji places the Twemoji rocket.
  - After picking Rocket (emoji) and Heart (icon), reopening the picker shows a highlighted clock "Recently used"
    category tab and a `RECENTLY USED` section on the matching tab only (`Rocket` on Emojis, `Heart` on Icons),
    ahead of the normal category sections.
  - Selecting a marker shows the SLK selection box + floating toolbar; the object tree lists `Heart` / `Rocket` /
    `Candlesticks` with their glyph previews; Settings → Text embeds the picker, and switching the rocket to the
    Candlesticks icon persisted `icon:candlesticks`.
  - Light theme, right rail and zoom controls render the SLK glyphs; mobile bottom bar shows them at 390×844.
  - Console clean after reload (no React/Next errors).

## 6. Not ported

- Timeframe visibility filters, trend-line text styling, snap-to-45° and Shift+click Measure remain as noted in
  `docs/slk-research/DRAWING_IMPLEMENTATION_STATUS.md`.
- The "Recently used" clock tab glyph is rebuilt in SLK's 24-viewBox / 1.6px stroke style from the captured
  attributes (the live capture truncated its clock hands).
