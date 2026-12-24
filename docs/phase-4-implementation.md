# Phase 4 — SMC/ICT lifecycle & tests (implementation notes)

Date: 2026-12-24  
Follows: `docs/phase-0-audit.md`, `docs/phase-1-implementation.md`, `docs/phase-2-implementation.md`, `docs/phase-3-implementation.md`  
Branch: `docs/phase-0-audit`

## 1. Scope delivered

Phase 4 turned the deterministic SMC/ICT structure engine into an explicit causal lifecycle model, exposed its detection
settings in the UI, and rebuilt how SMC structure is rendered (chart overlay, overlays dialog, Structure dock panel).
UI rendering was treated as the priority: a dedicated overlay component with collision-aware label chips, a redesigned
dialog, lifecycle readouts in the Structure panel, and a fix for panel access at tablet widths (including the current
926×588 preview viewport).

### 1.1 Engine lifecycle (`src/lib/structure.ts`)

All existing analysis (causal swings, BOS/CHoCH, FVG/iFVG, order blocks/breakers, liquidity pools/sweeps, dealing range)
is preserved, with additive lifecycle data:

- **Causal swings:** every `SwingPoint` now carries `confirmedIndex` / `confirmedTime` (`index + swingLength`). Events only
  use pivots whose confirmation has elapsed, and the causal confirmation is testable.
- **BOS / CHoCH origins:** every `StructureEvent` records the originating swing (`originIndex`, `originTime`) so the overlay
  can draw the level from the actual swing to the break bar instead of a fixed look-back window.
- **FVG / iFVG lifecycle:** zones carry `state` (`fresh` → `partially_filled` → `filled`), `fillPct` (deepest penetration,
  0–100), `filledIndex`, plus the existing `mitigated` / `mitigatedIndex` (first touch) fields for backward compatibility.
  Inverted FVGs are measured from their inversion bar.
- **Order block lifecycle:** `state` (`active` → `mitigated` → `invalidated`), `mitigatedIndex` (first wick into the block),
  `invalidatedIndex` (close through the far edge) and the emitted `Breaker` block, which has its own active/mitigated state.
- **Liquidity lifecycle:** `state` (`resting` → `swept` on a wick → `broken` on a close), alongside `swept`, `sweptBy`,
  `sweptIndex`, `sweptTime`.
- **Chronological lifecycle feed:** `result.lifecycle` lists `FVG_FORMED`, `IFVG_FORMED`, `FVG_TOUCHED`, `FVG_FILLED`,
  `OB_FORMED`, `OB_TOUCHED`, `BREAKER_FORMED`, `LIQUIDITY_SWEPT`, `LIQUIDITY_BROKEN` events sorted by bar index, filtered to
  entities kept in the result (swings last 100, events last 24, FVGs last 60, OBs last 40, liquidity last 40).
- **Totals:** `StructureResult.totals` adds lifecycle counts (`freshFvgs`, `partialFvgs`, `filledFvgs`,
  `activeOrderBlocks`, `mitigatedOrderBlocks`, `invalidatedOrderBlocks`, `restingLiquidity`, `sweptLiquidity`,
  `brokenLiquidity`) and `structureSummary` exposes a nested `lifecycle` summary.
- **Options:** `DEFAULT_STRUCTURE_OPTIONS` (`swingLength 3`, `equalTolerancePct 0.15`, `rangeLookback 100`) exported;
  `analyzeStructure` accepts overrides. The chart and Structure panel now use persisted `smcOptions` from the chart store
  (clamped 1–20 / 0–2% / 10–500).

### 1.2 Chart overlay (`src/components/chart/smc-overlay.tsx`, new)

Extracted from `PriceChart.tsx` into a dedicated component and rebuilt visually:

- Cohesive **pill/chip labels** with rounded backgrounds and bordered accents instead of bare text, using theme palette
  tokens only (`surface2`, `accent`, `up`, `down`, `warn`, `purple`, `muted`).
- **Fair value gaps:** fresh and partially filled zones only (filled zones drop off), solid vs dashed borders for FVG
  vs iFVG, partial zones show the penetrated portion darkened and a chip like `FVG ▲ 57%`.
- **Order blocks / breakers:** active (untested) blocks only, left accent bar, solid vs dashed for breaker, chips `OB ▲` /
  `BRK ▼`.
- **Structure events:** level drawn from the origin swing to the break bar, dashed for CHoCH, solid for BOS, a triangle
  break marker at the break bar and a chip `BOS ▼` / `CHoCH ▲`.
- **Liquidity:** resting EQH/EQL/swing levels drawn as dotted lines with right-edge price chips, recent wick sweeps marked
  with a circled × and a `sweep` chip. Pool count limited to the last 7 to reduce clutter.
- **Swings:** pivot dots (+ ring for EQH/EQL), text labels controlled by the existing "Swing labels" toggle; collision
  avoidance skips labels that would overlap a nearby one.
- **Dealing range:** stronger premium/discount shading, boundary lines and an equilibrium pill moved to the left edge so it
  no longer collides with right-edge liquidity/profile labels.
- **Collision handling:** right-edge labels (liquidity and right-anchored event chips) are placed with vertical
  de-overlap shifts; swing labels skip when overlapping.
- Rendering order: dealing range → liquidity → FVG → order blocks → events → swings. All overlay elements remain in the
  same SVG overlay layer as the drawing tools and are included in PNG snapshots.

### 1.3 Overlays dialog (`ChartPageClient.tsx` → `SmcModal`)

- Redesigned into two bordered sections: **Chart overlays** (all seven toggles with lifecycle-aware descriptions and an
  "N of 7 active" counter) and **Detection settings** (swing length, equal tolerance %, dealing-range lookback with
  hints, bounds and a Reset button that restores `DEFAULT_STRUCTURE_OPTIONS`).
- Footer with a primary Done button; description panel explains the lifecycle model and that overlays are context, not
  signals.

### 1.4 Structure dock panel (`ChartSidePanel.tsx` → `StructurePanel`)

- Uses persisted `smcOptions` so its readings stay in sync with the chart overlay.
- New **Lifecycle** card with three rows of status chips:
  - Fair value gaps: `Fresh`, `Partial`, `Filled`
  - Order blocks: `Active`, `Tested`, `Invalid`
  - Liquidity: `Resting`, `Swept`, `Broken`
- Open FVG list now shows non-filled zones with a `Fresh` chip or `57% filled` chip, plus correct formation times.
- Active OB list shows only untested blocks/breakers; event list shows level/close/date.
- New **Lifecycle feed** list (last five transitions with colour-coded dots).
- Fixed the same epoch-seconds formatting bug found in Phase 2 for FVG, order-block and event timestamps (all now render
  real dates instead of 1970).
- Detection settings summary in the footnote (`pivot length`, `EQ tolerance`, `range`).

### 1.5 Tablet / drawer UI fixes

- Added a side-panel toggle button in the chart toolbar for `md`–`lg` widths (`lg:hidden`), so the dock can be opened at
  the 926×588 preview viewport where the right icon rail is hidden and the mobile bottom toolbar has not appeared yet.
- The dock's compact tab strip (visible below `lg`) now scrolls the active tab into view when switching panels.
- Existing panel tabs, overlay-mode close button and backdrop behaviour are unchanged.

## 2. Verification

| Check | Result |
| --- | --- |
| `pnpm typecheck` | Pass |
| `pnpm test` | Pass — 9 files, 118 tests (added 11 lifecycle tests in `structure-lifecycle.test.ts`; updated the empty-result totals test) |
| `pnpm build` | Pass — Next.js 16.5.3 (Turbopack) production build |
| Browser QA (agent-browser, `/charts`, 926×588, dark) | Pass — video `phase4-smc-lifecycle-ui-edited.mp4`: opened Chart settings → Structure overlays, enabled all seven overlays, set Swing length 2 and Range lookback 60, closed the dialog → overlay rendered 41 groups/36 rects; opened the dock via the new toolbar toggle, selected Structure tab → Lifecycle card and open FVG list rendered; after reload settings, options and overlay persisted; no console errors |

Engine test coverage added (`structure-lifecycle.test.ts`):

- Swing confirmation indices/times; BOS/CHoCH origin swing linkage.
- Bullish FVG fresh → partial (40%) → filled at the exact bars; inverse FVG partial fill (80%); lifecycle event order and
  entity references; untouched bearish gap remains fresh.
- Order block tested → invalidated with breaker event; liquidity resting vs wick sweep vs close break.
- Options effects (swing length, equal tolerance, range lookback) and prefix causality tests (no repaint of swings, events
  or zone formation/mitigation/fill indices when later bars are appended).

## 3. Feature matrix deltas (vs Phase 0 / Phase 3 notes)

| Item | Previous status | Phase 4 status | Notes |
| --- | --- | --- | --- |
| Explicit SMC lifecycle states for FVG/iFVG, OB/breaker, liquidity | Partial | Working | fresh/partial/filled (with fill %), active/tested/invalidated, resting/swept/broken |
| Causal swing confirmation metadata | Missing | Working | `confirmedIndex` / `confirmedTime` on every pivot |
| Event origin swing linkage | Missing | Working | `originIndex` / `originTime` used by overlay |
| Chronological lifecycle feed | Missing | Working | Engine `lifecycle` + Structure panel feed |
| Structure options exposed in UI and applied | Missing | Working | Chart overlay + Structure panel use persisted `smcOptions`; dialog edits/reset |
| Lifecycle/no-lookahead/repaint tests | Missing | Working | 11 tests incl. prefix causality |
| Overlay rendering polish (chips, fill %, collision avoidance, origin-based levels) | Partial | Working | Dedicated `smc-overlay.tsx` component |
| Structure panel lifecycle visibility | Partial | Working | Lifecycle card, state chips, open zones, feed, fixed timestamps |
| Tablet-width dock access + active tab visibility | Broken at 768–1023 | Working | Toolbar panel button + tab auto-scroll |
| ICT extras beyond scope (mitigation blocks, supply/demand zones, OTE, killzones/sessions, judas swing, liquidity voids) | Missing | Missing | Not added in Phase 4; candidates for a later SMC expansion phase |
| Scanner / Intelligence / Alerts using custom structure options | Partial | Partial | Those consumers still use default options; only chart/Structure panel use `smcOptions` |
| Saved layouts / cloud sync of `smcOptions` and volume profile | Missing | Missing | Saved layouts still cover indicators, appearance, SMC toggles only |
| AI context with lifecycle states | Missing | Missing | `buildAnalysisContext` still uses the Phase 0 summary fields |

## 4. Residual notes

- The overlay is intentionally dense only when all seven layers are enabled at once; normal combinations (e.g. FVG + OB +
  events) render cleanly. Collision handling covers swing labels and right-edge chips; event chips anchored to the left of
  a break can still sit close to an OB chip in rare cases.
- Structure consumers outside the chart (scanner, intelligence, alerts) continue to use default detection options for
  consistent scans; wiring their settings to `smcOptions` would make scans user-configurable and belongs with the scanner
  work (Phase 8).
- The lifecycle contracts are covered by unit tests but not yet by browser-level golden tests; the existing browser QA flow
  checks rendered DOM counts and visible states.
- The inline SMC overlay was removed from `PriceChart.tsx`; the component now imports `SmcOverlay` from
  `src/components/chart/smc-overlay.tsx`. Snapshot export composes the SVG overlay unchanged.
