# Phase 3 — Indicators and Volume Profile

This phase expands the chart indicator system, adds per-instance styling, presets,
a safe custom-indicator DSL, session-aware VWAP and a volume profile engine.
Lightweight Charts remains the chart renderer, and the existing shared indicator
engine (`src/lib/indicators.ts`) still drives the chart, legend readouts, AI
context and scanner calculations.

## Indicator library

All indicators required by the directive are implemented as pure, deterministic
functions and exposed through `INDICATOR_DEFS` + `computeIndicator`:

| Group | Indicators |
| --- | --- |
| Trend | SMA, EMA, WMA, VWMA, Supertrend, Ichimoku Cloud, Parabolic SAR |
| Momentum | RSI, MACD, Stochastic, CCI, ADX (+DI / −DI), Momentum, ROC |
| Volatility | Bollinger Bands, ATR, Keltner Channels, Donchian Channels |
| Volume | Volume, OBV, VWAP (session-aware / anchored), Volume Profile |
| Levels | Fibonacci retracement levels |

Existing helpers (`sma`, `ema`, `rsi`, `atr`, `bollinger`, `macd`, `stochastic`,
`vwap`, `supertrend`, `ichimoku`) keep their original semantics and tests.

### VWAP anchors

`vwap(candles, options)` now supports `auto`, `utc`, `newYork`, `london`,
`tokyo`, `week` and `anchored` anchors:

- **Auto** resolves from the instrument asset class: crypto → UTC day, stocks /
  indices / commodities → New York calendar day, forex → London calendar day.
- Day boundaries use `Intl.DateTimeFormat` with IANA time zones.
- **Anchored** starts accumulation at `anchorBars` bars back from the latest bar
  and returns no values before that start.
- Volume is never synthesised. When supplied volume is zero, the existing
  typical-price fallback remains for the VWAP line (documented in its label)
  and VWMA returns no value for that window.

## Per-instance styling and management

Each `ChartIndicator` now owns an `IndicatorStyle`:

- per-plot colour (editable colour input per plot in `IndicatorManager`)
- line width (1–4), line style (solid / dashed / dotted), opacity (0.1–1)
- plot visibility toggles per plot key (hidden plots are removed from the pane
  and legend and are not drawn)
- pane assignment: auto (definition default), price pane, or separate pane

`IndicatorManager` (in `src/components/chart/IndicatorManager.tsx`, re-exported
from `ChartSidePanel.tsx`) adds search, add/remove, show/hide, parameter editing
with bounds and option selects, reorder (up/down), styling controls, preset
save/restore/delete and the custom script editor. `PriceChart.tsx` keeps the
in-place update path for parameter/style changes and rebuilds only when
structural attributes (pane assignment, plot visibility, indicator order,
custom script version) change.

### Presets and cloud sync

- Presets are stored locally in the chart store (`indicatorPresets`) and synced
  through the existing `public.indicator_presets` table
  (`id, user_id, name, data jsonb, created_at, updated_at`).
- That table already has owner-only Row Level Security
  (`indicator_presets_all_own` using `auth.uid() = user_id`); no schema change
  was required.
- Preset payloads are validated with Zod (`src/lib/cloud/indicator-preset-schema.ts`)
  before writes and when reading cloud rows; malformed cloud rows are ignored
  rather than trusted.
- Push upserts rows by id and prunes only ids removed locally; it never wipes
  the table.

## Volume Profile

Engine: `src/lib/chart/volume-profile.ts` (pure, unit-tested).

- **Method**: each candle's supplied volume is distributed across the price bins
  its high–low range overlaps, proportional to overlap width. Zero-range
  candles place volume in the bin containing the close.
- **Outputs**: POC price, Value Area High / Low (expanding outward from POC until
  the configured value-area percentage is reached), histogram bins with
  in-value-area flags, and merged HVN/LVN nodes (bins ≥ 1.3× average and
  ≤ 0.5× average).
- **Range modes**: visible (current chart viewport logical range), fixed
  (percentage of the loaded series), anchored (from an anchor percentage to the
  latest loaded bar). Range resolution is pure and tested.
- **Unsupported volume**: if any candle in the range has missing, negative or
  non-finite volume, or total volume is zero, the profile returns
  `supported: false` with a reason. No volume is ever invented. The chart legend
  shows an explicit unsupported message (`Volume data is not supplied by this
  provider for this market…`) instead of drawing a profile. This covers Yahoo
  FX series that return zero volume.
- **Rendering path decision**: Volume Profile is drawn on the existing SVG
  overlay (`src/components/chart/volume-profile-overlay.tsx`) next to drawings
  and SMC overlays. This reuses the viewport-preserving tick/redraw loop,
  coordinate conversion and the PNG snapshot compositing path. A Lightweight
  Charts series primitive would require a separate canvas lifecycle and would
  not integrate with the existing overlay snapshot pipeline for this phase.

## Custom indicator DSL

Files: `src/lib/indicator-dsl.ts`, `src/lib/indicator-dsl.test.ts`, UI in
`IndicatorManager`.

Scripts are line-oriented text with `#` comments (and optional `;` separators):

```text
pane: oscillator            # overlay (default) or oscillator
input length = 14 min 2 max 100 step 1
input smooth = 5 min 1 max 50 step 1
plot momentum = rsi(close, length)
plot signal = sma(momentum, smooth)
plot spread = momentum - signal
```

- **Metadata**: script name and description are saved alongside the source in
  the script editor; optional `name:` / `description:` / `pane:` lines are parsed.
- **Inputs**: `input <name> = <default> [min n] [max n] [step n]`. Per-instance
  parameter edits override defaults and are clamped to the declared range.
- **Outputs**: `plot <name> = <expression>`. Plots can reference earlier plots
  by name; forward/self references are rejected. Scalar plots (e.g. `plot level = 70`)
  broadcast to a horizontal line.
- **Built-in series**: `open`, `high`, `low`, `close`, `volume`, `hl2`, `hlc3`, `ohlc4`.
- **Functions**: `sma`, `ema`, `wma`, `rsi`, `stdev`, `highest`, `lowest`,
  `shift`, `change`, `roc`, `atr`, `cum`, `crossOver`, `select`, `abs`, `sqrt`,
  `log`, `round`, `floor`, `ceil`, `sign`, `pow`, `min`, `max`.
- **Operators**: arithmetic `+ - * / % ^`, comparisons `< <= > >= == !=`, logical
  `&& || !`, parentheses and unary minus.
- **Validation and errors**: parse and static checks report line/column errors
  (unknown identifiers/functions, arity, duplicate names, reserved names,
  invalid input ranges, missing plots); a deterministic trial evaluation catches
  runtime issues such as non-positive periods. Errors are shown in the editor,
  and invalid saved/missing scripts appear as an inline legend error instead of
  breaking the chart.

### Sandbox limits

The DSL is a purpose-built tokenizer → recursive-descent parser → tree-walking
evaluator over typed numbers and numeric series. There is no dynamic code
compilation or execution path, and no host-object access: scripts cannot reach
the network, storage, DOM, imports, timers or JavaScript globals.

Hard limits enforced by the interpreter:

- source length ≤ 8,000 characters
- ≤ 12 inputs, ≤ 6 plots
- ≤ 1,500 tokens per expression, nesting depth ≤ 32
- ≤ 20 collected static errors
- no loops, no user-defined functions or recursion
- evaluation step budget of 5,000,000 operations (including per-element array ops)

## Tests

- `src/lib/indicators.test.ts`: primitives and expanded library, VWAP anchors,
  volume profile snapshot.
- `src/lib/chart/volume-profile.test.ts`: distribution math, POC/VAH/VAL,
  HVN/LVN, unsupported volume, flat range, range resolution.
- `src/lib/indicator-dsl.test.ts`: parsing, validation errors/line numbers,
  sandbox rejection, computation parity with built-ins, parameters and limits.
- `src/lib/indicator-style.test.ts`: style normalization/clamping, opacity and
  plot colour helpers.
- `src/lib/chart/indicator-model.test.ts`: indicator normalization, preset Zod
  schema validation and sanitisation.
- `src/lib/chart/readouts.test.ts`: volume profile legend notes, style-aware
  readouts and custom script legends.
- `src/store/chart.test.ts`: indicator defaults, styling, reorder, presets,
  custom script lifecycle and v5 persistence.
