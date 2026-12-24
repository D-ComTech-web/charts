# Phase 3 — Indicators & Volume Profile (implementation notes)

Date: 2026-12-24  
Follows: `docs/phase-0-audit.md`, `docs/phase-1-implementation.md`, `docs/phase-2-implementation.md`  
Branch: `docs/phase-0-audit`

## 1. Scope delivered

Phase 3 expanded the indicator library from 12 to 21 real studies, added a deterministic Volume Profile
engine with chart rendering and controls, added per-instance indicator styling (colour + line width),
and added saved indicator presets. All calculations remain pure TypeScript, deterministic and shared by the
chart, legend readouts and (where applicable) AI context. No `eval` or arbitrary script execution was introduced.

### 1.1 New indicators (9 added, 21 total)

| Indicator | Pane | What it computes |
| --- | --- | --- |
| WMA | Overlay | Linearly weighted moving average of close |
| HMA | Overlay | Hull moving average — WMA of `2×WMA(n/2) − WMA(n)` with `√n` smoothing |
| Keltner Channels | Overlay | EMA basis with ATR upper/lower bands |
| Donchian Channels | Overlay | Rolling highest high / lowest low with a midline |
| ADX | Oscillator | Wilder ADX with +DI and −DI, levels 20/25 |
| CCI | Oscillator | Commodity Channel Index using mean deviation of typical price, levels ±100 |
| Aroon | Oscillator | Aroon Up/Down from bars since the rolling high/low, levels 30/70 |
| OBV | Oscillator | On-balance volume cumulative signed volume |
| MFI | Oscillator | Money Flow Index (volume-weighted RSI of typical price), levels 20/80 |

- Existing **VWAP** now exposes a numeric `Reset hours` parameter (default 24 = UTC day, 1–168 hours) and resets on
  that session length instead of being fixed to 24h. Existing behaviour is unchanged at the default.
- `computeIndicator`, `INDICATOR_DEFS`, `latestIndicatorSnapshot`, indicator readouts, chart rendering and AI
  context all pick the new studies up through the existing engine — no second calculation path was added.
- Tests: `src/lib/indicators-expanded.test.ts` adds 17 tests (formulas, null warmups, pane/level metadata and a
  registry check that every definition produces output).

### 1.2 Volume Profile

`src/lib/volume-profile.ts` (new) + `src/lib/volume-profile.test.ts` (new, 11 tests):

- `computeVolumeProfile(candles, { rows, valueAreaPct })` distributes each candle's volume across the price rows its
  high–low range overlaps, weighted by overlap length. It returns rows (`priceLow`, `priceHigh`, `mid`, `volume`,
  `inValueArea`, `isPoc`), `totalVolume`, `maxVolume`, `poc`, `vah`, `val`, price range and bar count.
- **Honesty rule:** if the chosen candles have no positive volume (e.g. some Yahoo FX feeds return 0 volume), the
  result has `hasVolume: false`, no rows and null levels. The overlay shows `Volume Profile · no volume data` rather
  than synthesizing values.
- POC is the highest-volume row (ties resolve to the lower price). The value area expands contiguously from the POC
  by repeatedly adding the larger of the next upper/lower row until the requested share (default 70%, clamped
  50–95%) is covered. VAH/VAL are the upper boundary of the top included row and lower boundary of the bottom
  included row. Flat price ranges collapse to one row.
- `selectProfileCandles(candles, settings, visibleRange)` supports three modes:
  - **Visible range** — slices the loaded candles by the chart's current visible logical range;
  - **UTC session** — candles from the start of the last candle's UTC day;
  - **Fixed bars** — the last N bars (default 150, clamped 20–500).
- `profileLevels(profile)` exposes POC/VAH/VAL for UI labels.

`src/components/chart/volume-profile-overlay.tsx` (new) renders the profile inside the chart SVG overlay:
- histogram bars anchored to the right edge of the price pane (max 190 px / 22% width), value-area rows tinted with
  the accent colour, POC row brighter, out-of-area rows muted;
- dashed VAH/VAL lines and a solid POC line with price labels;
- header `Volume Profile · <range> · <total volume>`;
- rendered from real loaded candles via `selectProfileCandles` + `computeVolumeProfile` in `PriceChart`, so new bars
  and pan/zoom updates refresh the profile.

Controls live in the existing **Indicators** dialog/panel (`IndicatorManager` in `ChartSidePanel.tsx`): enable toggle,
range mode, rows (6–80), value area % (50–95) and fixed bars (20–500). Settings persist in `vantick.chart.v1`
(`volumeProfile`) and the legend gains a `VP POC / VAH / VAL` readout row while enabled.

### 1.3 Indicator styling and presets

- `ChartIndicator` now supports optional `color` (primary series override) and `lineWidth` (1–3). The Indicators
  manager offers a colour swatch and width select per indicator; readouts and chart series pick these up.
  Colours propagate through `computeIndicator`'s existing `colors` argument; multi-series indicators keep default
  colours for secondary series.
- `IndicatorPreset` (name, createdAt, indicators) is persisted in the chart store (`indicatorPresets`, max 30).
  The Indicators manager lets users save the current set (types, params, colours, widths), apply a saved preset, and
  delete presets. **Cloud sync of presets is not wired yet** — the existing `indicator_presets` table is still unused
  and will be connected with the sync overhaul (Phase 6/7 sync work); presets are local to this browser workspace.

## 2. Verification

| Check | Result |
| --- | --- |
| `pnpm typecheck` | Pass |
| `pnpm test` | Pass — 8 files, 107 tests (added 11 volume-profile + 17 expanded-indicator tests + 1 readout colour test) |
| `pnpm build` | Pass — Next.js 16.5.3 (Turbopack) production build |
| Browser QA (agent-browser, `/charts`, 1038×588, dark) | Pass — video `phase3-indicators-volume-profile-edited.mp4`: enabled Volume Profile (fixed 120 bars), closed dialog → SVG overlay present with 25 rects (24 rows + container) and text `Volume Profile · 120 bars · 104.4KVAH 47,454.67VAL 45,108.00POC 47,134.67`, legend shows `VP POC 47,134.67 VAH 47,454.67 VAL 45,108.00`; added ADX (width set to 3) and Donchian Channels; saved preset "Desk set"; removed both indicators, applied preset → both restored; after reload: indicators, preset, profile settings and overlay persisted; no console errors |

Observed persisted state after reload: `indicators = [adx(lineWidth 3), donchian]`, `indicatorPresets[0].name = "Desk set"`,
`volumeProfile.enabled = true`, `mode = fixed`, `fixedBars = 120`.

## 3. Feature matrix deltas (vs Phase 0 / Phase 2 notes)

| Item | Previous status | Phase 3 status | Notes |
| --- | --- | --- | --- |
| Volume Profile (histogram, POC, VAH/VAL, value area, rows, modes) | Missing | Working | Pure engine + SVG overlay + settings + legend + 11 tests |
| Honest handling of markets without volume | Missing | Working | `hasVolume: false` + visible notice; no fabricated volume |
| Indicator library breadth (21 studies) | Partial (12) | Working | WMA, HMA, Keltner, Donchian, ADX, CCI, Aroon, OBV, MFI added; 17 tests |
| Session-aware VWAP | Partial (UTC day fixed) | Working | `resetHours` param (default 24) |
| Per-instance indicator styling | Missing | Working | Primary colour override + line width 1–3 via UI |
| Indicator presets | Missing (dead table) | Partial | Local persisted presets with save/apply/delete; cloud sync still pending (`indicator_presets`) |
| Custom indicator scripting sandbox | Missing | Missing | Not added — no eval; a restricted declarative boundary remains future work |
| Volume delta / buy-vs-sell split | Missing | Missing | Requires trade/tick data; current candles only carry total volume, so no delta is fabricated |
| Volume profile dock pane / hover row details | Missing | Partial | Overlay includes header + POC/VAH/VAL labels; hover tooltip and separate pane deferred |
| Alerts on new indicators (ADX/CCI/MFI/Aroon) | Missing | Missing | Alert conditions unchanged in Phase 3; extend with alert work |
| AI context including volume profile | Missing | Missing | `buildAnalysisContext` not yet fed profile levels |

## 4. Residual notes

- The profile recomputes from the chart's visible logical range on pan/zoom ticks and from candles on poll updates;
  with 500 candles × ≤80 rows this is cheap, and the overlay does not intercept pointer events, so drawing tools and
  crosshair interactions are unaffected.
- The Volume Profile overlay intentionally ignores `replay` truncation concerns: it receives the already-truncated
  candle slice during replay, so it cannot see future bars within the loaded window.
- A small accessibility gap remains in the shared `Toggle` component in the Indicators dialog: the switch's
  accessible name is the generic "Toggle" rather than the visible label. It is announced via the adjacent text and
  clickable label, but the shared Toggle component should associate its label explicitly in a later UI pass.
