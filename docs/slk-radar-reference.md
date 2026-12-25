# SLK Radar Reference Inspection & Feature Preservation Matrix

Inspection date: 2026-12-24. Reference: <https://www.slkradar.com/> and <https://www.slkradar.com/charts>
(`https://www.slkradar.com/charts?symbol=EURUSD&tf=1H&feed=forexcom`). Screenshots and DOM measurements were
captured with the local Chrome binary via Playwright at 1440×900, 1024×768 and 390×844. This document is the
source of truth for the Vantick redesign; no application files were modified before it was written.

---

## 1. Visual system measured from the live site

### 1.1 Fonts

- Both marketing and workspace use **Geist** (`Geist, "Geist Fallback", Arial, sans-serif`), 16px base.
- Tracking is tight on headlines; UI labels are 12–13.5px; numbers in the workspace use tabular figures.
- Headline weights are medium (500), not heavy: h1 62px/500, h2 46px/500, h3 20–21px/500–600.
- Small labels/buttons 12.5–15px/400–600.

### 1.2 Marketing / landing tokens (dark, fixed)

| Token | Value |
|---|---|
| Page background | `#0a0b0e` (`rgb(10,11,14)`) |
| Primary text | `#f3f5f9` (`rgb(243,245,249)`) |
| Muted text | `#a3abbb` (`rgb(163,171,187)`) |
| Footer text | `#aab4ca` |
| Accent blue / primary button | `#0b5cff` (`rgb(11,92,255)`), hover lighter, white label |
| Link blue on dark | `#6ea4ff` |
| Secondary button | `rgba(255,255,255,0.05)`, radius 10px, text `#f3f5f9` |
| Card / media surface | `#111318` (`rgb(17,19,24)`), radius 14px, thin border |
| Pill tag | bg `#111318`, radius 999px, 12.5px, padding 5px 10px |
| Content width | 1200px centered (120px side margin at 1440) |
| Header | announcement bar 44px + 72px nav; logo with 56px height; nav 15px muted, gap ~34px |
| Buttons | 46px tall, padding 0 20px, radius 10px, 15px/500 |

Homepage scroll structure (scrollHeight 13 097px at 1440; 18 595px at 390): announcement bar → nav → 62px hero
`Your charts, your alerts, your journal. One app.` → free feature section (`A full charting platform, free.`) →
paid plan → `The Process.` 4-column steps → feature bento → journal section → `Built with trust in mind.` cards →
`Four steps to your first alert.` → partner section → pricing cards → FAQ → closing CTA (`Let the radar do the
waiting.`) → footer links. Large vertical rhythm: section headers begin every ~900–1 400px, generous 46px
headings with 120px margins, thin-border dark cards with imagery.

### 1.3 Chart workspace tokens — LIGHT (default on web)

| Token | Value |
|---|---|
| Page / tab bar background | `#f4f4f5`, bottom border `#e4e4e7` (1px) |
| Toolbar / panels / chart canvas | `#ffffff` |
| Chart canvas background | `#ffffff` |
| Primary text | `#18181b` |
| Muted text / icons | `#71717a` |
| Faint text | `#a1a1aa` |
| Borders | `#e4e4e7` (buttons/panels), `#dfdfdf` (zoom controls) |
| Hover / active / selected fill | `#ebebed` |
| Active tab background | `#ffffff` |
| Accent blue | `#2962ff` (active magnet, Auto button/txt, alerts, links; alt sampled `#336aff`) |
| Candles up / down | `#089981` / `#f23645` |
| Candle wicks | same as body colors |
| Chart grid | very faint (`rgba(24,24,27,0.04–0.06)`) |
| Button radii | symbol 9px, toolbar items 8px, icon-only 6–8px, timeframe active 8px, zoom controls 4px, Auto 4px |
| Shadows | menus/modals drop shadow; zoom control group subtle 1–2px shadow |

### 1.4 Chart workspace tokens — DARK (toggled)

| Token | Value |
|---|---|
| Body background | `#000000` |
| Top tab bar / chrome | `#1e1e21` |
| Toolbar, chart canvas, panels | `#131316` |
| Hover / active / selected fill | `#27272a` |
| Text | `#fafafa` |
| Muted text | `#a1a1aa` / `#71717a` |
| Border | `#27272a` (`rgb(39,39,42)`) |
| Active timeframe fill | `#27272a`, text `#fafafa` |
| Input / symbol button bg | `#131316`, border `#27272a` |
| Candles up / down | `#089981` / `#f23645` (unchanged) |

Theme toggle is a 36×36 white bordered icon button at the right of the main toolbar (moon/sun icon).

### 1.5 Measured desktop workspace geometry (1440×900)

- **Top tab bar**: 0–36px tall, bg `#f4f4f5`, 1px `#e4e4e7` bottom border. Active tab x=8,y=6, 101×30, 13px/600,
  6px gap, icon/TF badge + `EURUSD 1H`, white rounded tab fill. `+` New tab button 28×28 at x=121, y=4, radius 7px,
  muted icon. Tabs have no sidebar; branding/nav is absent in the workspace itself.
- **Main toolbar**: y=36, height 46px, white, 1px bottom border. Items aligned at y=41 (36px tall):
  - Symbol button x=12, 132×36, bg white, 1px `#e4e4e7`, radius 9px, 13.5px/600, gap 10px.
  - Icon-only "Compare or add symbol" 36×36 at x=154, radius 8px, muted.
  - Text action buttons "Bar replay" x=200 (85×36), "Indicators" x=295 (83×36), radius 8px, 13px/400, muted `#71717a`,
    6px gap.
  - "Save layout" x=387, 117×36, bordered `#e4e4e7`, radius 8px, 13px/500, 10px horizontal padding.
  - Auth actions to the right: "Sign in" text, "Create free account" dark/black filled button.
  - Theme toggle 36×36 at x=737, white, border, radius 7px.
  - Timeframe buttons start x=788: each 33×34, radius 8px, 12.5px/600. Active fill `#ebebed`; inactive transparent
    with muted text. "All timeframes" button follows.
  - Right utility icon buttons 36×36, radius 6px: chart type, snapshot, chart settings, full screen.
  - Width fits 1440 tightly with no room for extra labelled items; compactness is essential.
- **Drawing toolbar rail**: x=0–48px (48px wide), white, full height below toolbar, right border `#e4e4e7`.
  Buttons 36×36 at x=6, starting y=86, spacing 38px (2px gaps); radius 6px; muted 16px icons. Active tool fill
  `#ebebed`; magnet active icon blue `#2962ff` on `#ebebed`. Group dividers between drawing families. Hide-toolbar
  chevron at bottom (y=860).
- **Chart region**: starts x≈48, chart canvas + price scale to x≈1060 (price scale ~50px). Chart top-left legend at
  x≈56,y≈92 (chart-local ~8–10px inset): flag/avatar + `EURUSD · 1H · FOREX.com` + green dot `Live` + OHLC row
  `O 1.06863 H 1.06899 L 1.06830 C 1.06830 4:58:19 AM GMT` in 11–12px muted, values colored by candle direction.
  Canvas overlays: faint instrument watermark centre; "Auto" 38×20 at bottom-right above time axis (blue text
  `#2962ff`, 1px blue 45% border, radius 4px, 11px/500). Time axis at bottom to y≈856.
- **Zoom controls**: bottom-left over chart at y≈840: two grouped 24×24 white buttons, 1px `#dfdfdf`, radius 4px,
  subtle shadow (zoom in/out; plus reset). Scroll/pan and wheel zoom are native on canvas.
- **Collect all data**: chart header/timeframes/OHLC/actions are rendered as floating DOM overlays, no card framing
  or drop shadows around the workspace; panels are flush boxes separated by 1px borders only.
- **Watchlist dock**: right panel from x≈1080 to 1396 (width ~316px), flush white with 1px left border. Header
  "Watchlist" 28px tall pill at top-left, hover icon buttons. Column headers `Symbol  Last  Chg%` 11–12px muted.
  Rows ~32px tall: symbol (13.5px/500), last (tabular, 13px), change % (green `#089981` / red `#f23645`). Hover row
  fill `#f4f4f5`, remove X appears on hover at right. Add market entry in panel header/footer. Panel can switch to
  other dock tabs; at 1024px viewport the watchlist panel is hidden unless toggled from the right rail.
- **Right icon rail**: 40px wide at x=1400–1440, white, 1px left border. 40×40 cells with 18px muted icons,
  active/selected cell fill `#ebebed`, radius 6px, 4px gap. Items include Watchlist, Alerts, Bias alerts, News,
  Lot size, Object tree (tooltips carry labels). At mobile and ≤~1024px the rail/dock collapse.

### 1.6 Interactions observed

- **Timeframes**: 5m, 15m, 1H, 4H, 1D visible inline; `All timeframes` ellipsis opens a compact grid popover of all
  timeframes. Active timeframe filled `#ebebed`; click updates legend immediately.
- **Chart type** icon opens a compact menu of chart styles. Snapshot downloads an image; settings opens chart
  appearance controls; full screen hides browser chrome.
- **Indicators** button opens a centered white dialog (radius ~12–14px, overlay ~black/40): searchable indicator
  library with add/remove, per-indicator settings, pane assignment. In our implementation the existing
  `IndicatorManager` is reused inside this SLK-styled dialog.
- **Bar replay**: toggles into replay mode: drawing tools greyed out; a floating bottom-center control bar appears
  (white, radius ~10px, shadow): "Select bar" select, restart/prev/play/next/step controls, progress slider with
  speed "1x 1H" and fast-forward chevrons, close X at far right. Chart truncates to the selected bar.
- **Alerts** right-rail panel: flush dock with header, active alert cards/rows, create alert form including
  condition dropdown (Crossing, Crossing up, Crossing down, Candle close, Crosses above, Crosses below, Rejects,
  Confirmation, …), price, timeframe, expiration, notification toggles. We reuse our existing alert engine/forms.
- **Watchlist** panel header dropdown switches/creates/renames lists; add-market search opens compact symbol
  combobox; row click switches the active chart and updates the tab label; remove X on hover.
- **Symbol picker** opens from the symbol button (category tabs + search); selecting updates chart, tab, legend.
- **Theme toggle** swaps light/dark instantly (persisted).
- **Save layout / auth**: "Save layout" opens save/auth prompt; signed-in users persist layouts.
- **Context menus / popovers**: white (dark `#1e1e21` in dark theme), 1px border, radius 8–10px, 6–8px inner
  padding, subtle shadow, 13px rows with hover fill `#f4f4f5` / dark `#27272a`.

### 1.7 Responsive behaviour

- **1024×768**: left drawing rail 48px, chart, right icon rail 40px remain. Watchlist dock is hidden by default and
  opens over/next to chart when its rail icon is clicked (active panel ~296–316px). Top toolbar items compress;
  labelled text actions can collapse to icons.
- **390×844**: top bar keeps only auth actions (Sign in / Create free account) or account menu; the chart fills the
  full width/height; legend overlays top-left; price scale ~44px; time axis + Auto/clock at bottom. A floating
  bottom toolbar replaces the desktop toolbars: `EURUSD` symbol pill, `1H` timeframe pill, pencil/drawing tools,
  undo, redo, panel/menu and ellipsis buttons — white/translucent 36–40px rounded buttons with subtle shadow.
  Watchlist/rail hidden. Modals become full-width sheets/drawers with internal scrolling.
- Touch targets ≥36px, no horizontal page scrolling (`document.scrollWidth === 390`).

---

## 2. Vantick design mapping (preserve branding + functionality)

- Brand: **Vantick** (wordmark + tick mark), never "SLK Radar" copy or logos. Marketing copy stays Vantick-specific.
- Default app theme becomes **light** (matching SLK workspace default); dark theme available via the same theme
  toggle and persisted in `vantick.preferences.v1`. Landing page stays fixed dark like SLK's marketing site.
- Global tokens are replaced with SLK measured zinc + blue system. Existing `bg-surface`, `border-line`,
  `text-ink/muted/faint`, `bg-accent` semantic utilities are retained so every page inherits the redesign without
  logic changes.
- Chart workspace becomes full-viewport (`100dvh`) inside the `(app)` layout with `AppShell` bypassing its normal
  chrome for `/charts`, so the layout matches SLK's tabbar/toolbar/rail/chart/dock composition.
- Fonts: Geist (via local font package, no external runtime fetch) with system fallback.
- Remaining app pages move to the same neutral light surfaces, 1px `#e4e4e7` borders, 8–10px radii, blue `#2962ff`
  primary accent, compact top navigation (no heavy colored sidebar), and keep all existing data/logic.
- Landing page rebuilt with SLK's dark `#0a0b0e` / `#0b5cff` / 62px h1 / 1200px content width / bento card rhythm.

---

## 3. Feature preservation matrix

Legend: **UI** = presentation rebuilt; **Keep** = existing implementation preserved and re-used; **Wire** = existing
store/API hooked into new UI.

| Existing feature | Current implementation (source of truth) | Redesign handling |
|---|---|---|
| Market data candles/quotes | `/api/market/candles`, `/api/market/quotes`, `lib/market/providers.ts`, `lib/client/queries.ts` (`useCandles`, `useQuotes`, polling/status/reconnect) | **Keep + Wire**: chart panes, legend, watchlist dock, quote ticker all call existing hooks; loading/error/retry/stale status preserved |
| Instruments catalog/picker | `lib/market/instruments.ts`, `/api/market/instruments`, `InstrumentPickerModal` | **UI + Keep**: SLK-style symbol dialog/search swapping `setSlotInstrument`; full catalog untouched |
| Chart rendering engine | `PriceChart.tsx` on user's `lightweight-charts` v5.4.0 fork: candles/bars/line/area/baseline, volume, indicator series/panes, crosshair bus, SMC SVG overlay, drawing SVG overlay, snapshot registry | **Keep engine**; restyle palette to SLK colors; restyle legend/chrome to SLK; add zoom/reset/Auto controls via timeScale; add replay bar overlay; keep build/apply logic |
| Chart toolbar/symbol/timeframes | `ChartPageClient.tsx`; `store/chart.ts` (`slots`, `setSlotInstrument`, `setSlotTimeframe`) | **UI rebuilt** to SLK 36px tabbar + 46px toolbar; keep all 10 `TIMEFRAMES`, add "All timeframes" popover; inline 5m/15m/1H/4H/1D; every action functional |
| Chart types | `appearance.chartType` + `updateAppearance`; chart menu/modal | **UI**: SLK-style chart-type menu/popover; keep select in appearance |
| Volume toggle | `appearance.showVolume` | **UI**: in appearance settings + quick chart settings; wired to same store |
| Appearance (colors/grid/crosshair/watermark) | `AppearanceModal`, `updateAppearance/resetAppearance` | **Keep logic**, restyle modal & fields to SLK |
| Indicators | `IndicatorManager` + `store/chart.ts` add/remove/toggle/params; `lib/indicators.ts` | **Keep**; opens in SLK dialog from "Indicators" button and dock panel; only the real 12 indicator types |
| SMC overlays | `analyzeStructure`, `SmcOverlay`, `SmcModal`, `smc` store flags (swings/labels/events/BOS/CHoCH/FVG/iFVG/order blocks/liquidity/dealing range/premium-discount) | **Keep + restyle** settings modal; dock "Structure" panel presents real computed values |
| Drawing tools | `store/chart.ts` `DRAWING_TOOLS` (14 tools), `drawing-shapes.tsx`, drawing interaction in `PriceChart`, undo/redo history 40, magnet, keepDrawing, drawings persistence | **UI**: SLK 48px left rail with tool buttons, active fill `#ebebed`; keep every tool/action; magnet/keep-drawing grouped; undo/redo in rail + shortcuts |
| Object properties / tree | `ObjectsPanel` in `ChartSidePanel` | **Restyle** into dock "Objects" mode + mobile drawer; all edit/lock/hide/delete logic unchanged |
| Layouts 1–4 charts | `layout` store, `visibleSlots`, `GRID_CLASS`, saved layouts (`saveLayout/restoreLayout/deleteLayout`, max 30, cloud sync via data-service) | **Keep**; the split grid now lives inside the active tab (chosen in the Save layout dialog and snapshotted per tab) |
| Chart tabs | `tabs` / `activeTabId` + `ChartTab` snapshots in `store/chart.ts`; `ChartTabs.tsx`; persisted with the chart store (v6) and included in backups | **New (SLK behaviour verified live 2026-12-25)**: each tab is an independent chart workspace (symbol + timeframe + split layout + indicators + appearance). `+` opens a clone of the current chart as the next tab (Alt+Shift+T); close × on the active/hovered tab (Alt+W), hidden on the last tab; selecting after close parks on the next tab (else previous); double-click renames inline; right-click menu: New tab, Duplicate tab (no custom name), Next/Previous tab (Alt+]/Alt+[), Rename…, Close tab, Close other tabs; strip scrolls horizontally with the active tab kept in view; active tab attaches to the toolbar with curved shoulders; URL mirrors the active tab (`?provider=…&symbol=…&timeframe=…`) and deep links (`?symbol=EURUSD&tf=1H&feed=forexcom`) still apply |
| Bar replay | `replayOn/replayIdx/replaySpeed/playing` in `ChartPageClient`, truncation passed to panes, real historical bars | **Keep logic**, move controls into SLK floating bottom replay bar; add range slider; select bar/speed/prev/play/next/restart/exit all functional |
| Navigation zoom/reset/scroll | Lightweight Charts built-in wheel/drag; no explicit buttons | **Add** bottom-left zoom in/out/reset and bottom-right "Auto" (fit/real-time) wired to chart `timeScale()`; preserve native scroll/pinch/pan |
| Watchlist CRUD/persistence | `store/watchlist.ts` (`lists`, `addList/renameList/removeList/addItem/removeItem/updateNote/moveItem/replaceLists`, persisted) + `/watchlist` page | **Wire** into SLK watchlist dock: active list selector/menu, live quotes grouped per provider via `useQuotes`, row click changes chart, hover remove, add market via picker, manage lists; `/watchlist` page keeps full editor and shares same store |
| Alerts (cross/close above/below/rejection/confirmation) | `lib/alerts.ts` engine, `store/alerts.ts`, `/api/alerts/evaluate` cron route, `AlertMonitor`, `alerts-client.tsx` | **Keep backend/engine**; restyle alerts page & forms; dock "Alerts" panel lists real alerts with create link/quick form reusing `useAlerts` — no fake alerts |
| AI Assistant (Groq) | `/api/ai`, `lib/ai-context.ts`, `store/ai.ts`, `assistant-client.tsx` | **Keep**; chart "AI" dock/drawer lets user open chart-aware chat with real context; no keys exposed, no fabricated data; link to full `/assistant` page with chart params |
| Scanner | `lib/scanner.ts`, `/api/scanner`, `useScanner`, `scanner` page/store presets | Keep logic; inherits SLK light tokens via globals/ui |
| MTF Intelligence | `lib/structure.ts`, `intelligence-client.tsx`, `/intelligence` | Keep; inherits new tokens; chart Structure panel links with real params |
| Journal | `store/journal.ts`, `journal-client.tsx`, screenshot upload helper, journal persistence/cloud | Keep; inherits new tokens |
| Performance | `lib/performance.ts`, `equity-chart.tsx`, `performance` page | Keep; chart palette updated; tokens inherited |
| Backtesting | `lib/backtest.ts`, `backtesting` page | Keep; inherits new tokens |
| Notifications / AlertMonitor | `AlertMonitor`, `store/alerts.ts` browser notifications, toasts | Keep mounted globally (including charts) |
| Command palette | `command-palette.tsx` | Keep mounted; restyle via tokens/ui |
| Settings / Preferences | `store/preferences.ts` (theme, default provider/symbol/timeframe, polling, compact numbers, reduce motion, etc.), `/settings` | Keep all options; default theme switched to light; restyle |
| Profile / Cloud sync / RLS | `auth-provider.tsx`, `lib/cloud/supabase.ts`, `lib/cloud/data-service.ts`, `store/sync.ts`, `sync-bridge.tsx`, `/profile`, `supabase/` migrations | Keep; restyle pages; no secrets exposed |
| Auth | `/login`, `/signup`, `/reset-password`, `/auth/callback`, `auth-shell.tsx` | Keep flows; restyle to SLK light/dark system |
| Deep links | `/charts?provider=&symbol=&timeframe=` | Keep existing params; additionally accept SLK-style `feed`→provider and `tf` (`1H`→`1h`) aliases so SLK links work while old links remain valid |
| Landing / marketing | `src/app/page.tsx` | Rewrite presentation to SLK dark system (Geist, 62px hero, blue CTA, 1200px, bento/dark cards, footer); keep accurate Vantick copy/links and feature data |
| App shell / nav | `app-shell.tsx`, `nav-config.tsx`, `brand.tsx` | Replace sidebar with SLK-like slim top navigation for non-chart pages; chart route full-bleed; keep auth menu, sync badge, command palette, theme toggle, mobile drawer |
| Design tokens / UI kit | `globals.css`, `components/ui.tsx`, `store/preferences.ts` | Replace teal/dark tokens with SLK zinc+blue light/dark, Geist; restyle primitives (Button/Input/Select/Card/Modal/Badge/Skeleton/Toggle) — every page inherits |
| Theme script / metadata | `app/layout.tsx` | Default light theme script; theme-color SLK values; Geist font |

---

## 4. Non-negotiable guardrails for implementation

1. No fabricated prices, success messages, placeholder arrays, or decorative-only controls. Every visible button
   calls real store/API/chart logic; unavailable backends show honest states (e.g. AI not configured, local mode).
2. Do not replace the Lightweight Charts fork or rewrite its build. Keep pnpm lockfile/build scripts.
3. Never expose `GROQ_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY` or other secrets; AI context only contains data we
   actually send; cloud sync remains behind existing auth/RLS.
4. Existing persisted keys (`vantick.chart.v1`, `vantick.watchlists.v1`, `vantick.preferences.v1`, journal,
   alerts, etc.) keep working; changes are additive/backward compatible.
5. After implementation: `pnpm typecheck`, `pnpm test` (≥58 existing tests), `pnpm build`, and interaction checks
   at 1440 / 1024 / 390.
