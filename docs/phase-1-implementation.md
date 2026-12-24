# Phase 1 — Chart workspace hardening (implementation notes)

Date: 2026-12-24  
Follows: `docs/phase-0-audit.md`  
Branch: `docs/phase-0-audit` (continues the Phase 0 working branch)

## 1. Scope delivered

Phase 1 focused on the two items that block every later phase: a reproducible chart engine build and a chart
workspace that does not lose the user's viewport when settings change. It also adds the first indicator legend
readouts and baseline security headers.

### 1.1 Chart engine packaging (reproducible build)

- `package.json`: pinned `lightweight-charts` to the exact published version `5.4.0` (already what `node_modules`
  resolved to and what `tsc` typechecked against).
- `package.json`: `pnpm build` now runs `next build` only. The vendored fork is still built through the explicit
  `pnpm build:engine` (or `pnpm sync:engine`) scripts when fork work is needed.
- `vercel.json`: deploy install no longer installs the vendored fork's dependencies.
- `scripts/sync-chart-engine.mjs`: docstring corrected — fork sync is documented as an optional workflow rather than
  a `file:` dependency the app requires.
- `README.md`: scripts section explains that `dev`/`build` use published `lightweight-charts@5.4.0` and the fork is
  opt-in via `build:engine`/`sync:engine`.

### 1.2 Chart workspace: viewport preservation and in-place appearance updates

`src/components/chart/PriceChart.tsx`:

- The structural build key is now `{ slotKey, chartType, indicatorSig, paneIndex }`. Theme, colours, grid, crosshair,
  volume and watermark no longer rebuild the chart.
- A new appearance effect applies `chart.applyOptions(...)` for layout, grid, crosshair, price-scale borders/margins
  and time-scale styling, applies `mainSeries.applyOptions(...)` for the active series kind, and adds/removes the
  volume histogram series in place when `showVolume` toggles. It also recolours existing volume bars.
- When a structural rebuild is still required (switching chart type, adding/removing/editing an indicator, changing
  slot), the previous chart's visible logical range is captured and restored after the new chart receives its data,
  instead of always jumping back to the most recent 150 bars. Changing instrument/timeframe (`slotKey`) still fits
  the new market normally.
- Theme changes now update the live chart colours without recreating it.

`src/lib/indicator-readouts.ts` (new) + `src/lib/indicator-readouts.test.ts` (new, 7 tests):

- `computeIndicatorReadouts()` produces the latest value per series for visible indicators using the same
  `computeIndicator` engine that draws them. Price-line-only overlays (Fibonacci levels) are summarised as a level
  count.
- PriceChart renders these readouts in the legend under the OHLC row, coloured by series, so indicator values are
  readable without hovering a point (and remain visible while panes are added).

### 1.3 Baseline security headers

`next.config.ts` now sends on all routes:

- `X-Content-Type-Options: nosniff`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `Strict-Transport-Security: max-age=63072000`
- `X-Frame-Options: SAMEORIGIN` (app has auth/state-changing UI; public showcase embedding can revisit)
- `Permissions-Policy: camera=(), microphone=(), geolocation=()`

CSP remains deferred to Phase 14 as a report-only → enforcing rollout.

## 2. Verification

| Check | Result |
| --- | --- |
| `pnpm install --lockfile-only` | Lockfile refreshed for the exact `lightweight-charts` specifier |
| `pnpm typecheck` | Pass |
| `pnpm test` | Pass — 5 files, 65 tests (previous 58 + 7 readout tests) |
| `pnpm build` | Pass — see below |
| Browser check (agent-browser, localhost:3000/charts, 1038×588, dark) | Pass: chart renders live Binance candles, 3× zoom, add RSI 14 (pane + legend readout `RSI 14 64.49`), zoom range preserved; toggle Volume histogram on (histogram appears, range preserved); switch chart type to Area (RSI pane and zoom range preserved); toggle volume off, switch theme light→dark; no console errors |
| Response headers (`curl -sI /charts`) | All five baseline headers present |

`pnpm build` was not run in Phase 0. In this phase it completed successfully: Next.js 16.5.3 (Turbopack) compiled
in 4.1s, TypeScript finished in 9.5s, 20 static pages were generated, and `/charts` plus every other route built
without errors.

## 3. Feature matrix deltas (vs `docs/phase-0-audit.md`)

| Item | Phase 0 status | Phase 1 status | Notes |
| --- | --- | --- | --- |
| Build reproducibility (fork vs registry) | Partial/Broken | Working | Published 5.4.0 pinned; `build` no longer depends on fork toolchain; fork build remains optional |
| Preserve viewport on option/indicator change | Broken/Partial | Working | Appearance applied in place; structural rebuilds restore logical range |
| Indicator values in legend | Missing | Working | `computeIndicatorReadouts` + legend row; tested |
| Security headers (static baseline) | Missing | Working (static only) | CSP report-only and RLS/authz tests remain Phase 14 |
| Per-slot appearance/indicators | Missing | Missing | Deferred to Phase 6 (needs store migration) |
| Compare overlay, tab close/reorder, time-range sync | Missing | Missing | Phase 6 |
| Extra chart types (Heikin Ashi, hollow, etc.) | Missing | Missing | Not required for Phase 1 exit; candidate for Phase 3/6 |
| Chart engine plugins/primitives for overlays | Missing | Missing | Drawings/SMC still SVG overlay; revisit in Phase 2/3 if needed |

## 4. Notes / residual risks

- The in-repo `lightweight-charts/` fork remains unbuilt in this checkout. If later phases want fork-only plugin
  code, run `pnpm build:engine` and confirm the copied build in CI/production; the app currently ships against
  published 5.4.0.
- Indicator series are still re-created on parameter/type changes (with viewport restoration). Editing a parameter
  rebuilds the indicator series inside `PriceChart` — acceptable for now; incremental series reconciliation is a
  Phase 3 refinement.
- No unit tests exist for `PriceChart` option-preservation logic beyond the browser QA video; browser evidence is
  saved at `/tmp/v0-workspace/browser/screenshots/phase1-chart-workspace-edited.mp4` during this session only.
