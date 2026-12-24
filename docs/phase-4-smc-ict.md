# Phase 4 — Smart Money Concepts (SMC) and ICT

This phase extends the existing deterministic structure engine (`src/lib/structure.ts`)
with explicit lifecycle state machines, an event log, the missing ICT concepts and
configurable settings exposed in the UI. It reuses the Phase 1–3 engine (causal pivots,
close-based BOS/CHoCH, FVG/iFVG, order blocks, breakers, liquidity, dealing range)
rather than replacing it, and there is no AI or randomness anywhere in detection.

The same `analyzeStructure()` result feeds:

- the chart overlay (`src/components/chart/smc-overlay.tsx`),
- the structure dock (`StructurePanel` in `ChartSidePanel.tsx`),
- the scanner (`src/lib/scanner.ts`), alerts (`src/lib/alerts.ts`),
- the Intelligence page (`analyzeMultiTimeframe`) and AI context (`src/lib/ai-context.ts`).

## Inputs and causality

- **Inputs**: OHLCV candles (open, high, low, close, time in epoch seconds, volume is
  not used by any SMC detection) and `StructureOptions`.
- **Supported timeframes**: every timeframe the chart supports (`1m` … `1M`). Detections
  are computed on the loaded bars of the active timeframe; an optional timeframe filter
  can hide overlays on selected timeframes.
- **Causality**: nothing looks ahead.
  - A swing pivot at bar `i` is only confirmed at `i + swingLength`.
  - BOS/CHoCH are only evaluated on the close of the confirming bar.
  - Every zone transition is recorded at the bar that caused it (no repainting: a
    prefix of the data reproduces the same transitions the full series has up to that
    bar — covered by tests).
  - ATR(14) used by displacement and liquidity voids is the mean true range of the
    **previous** 14 bars, never including the current bar.
- **No AI**: the AI layer only receives the computed JSON context; it never computes
  SMC/ICT structures or scanner signals.

## Engine options (`StructureOptions`)

| Option | Default | Meaning |
| --- | --- | --- |
| `swingLength` | 3 | External pivot length (bars on each side). Confirmation delay = this value. |
| `internalSwingLength` | 1 | Internal pivot length used for internal structure and inducements. |
| `equalTolerancePct` | 0.15 | Relative tolerance for EQH/EQL, EQ labels and equal clusters. |
| `rangeLookback` | 100 | Bars used for the dealing range / premium–discount / OTE. |
| `displacementAtr` | 1.5 | Minimum candle body as a multiple of prior ATR(14). |
| `voidAtrMultiple` | 2 | Minimum FVG height as a multiple of prior ATR(14) to be flagged a liquidity void. |
| `openingRangeMinutes` | 30 | Opening range window from the session-day open. |
| `sessionTimezone` | `America/New_York` | IANA zone used for kill zones, session levels, opening ranges and previous-period grouping. Invalid values fall back to the default. |
| `historicalDepth` | 0 | When > 0, returned entities must have formed within the last N bars. 0 = all loaded bars. `totals` always count the full loaded history. |
| `timeframe` / `timeframes` | — / `[]` | Overlay filtering: if `timeframes` is non-empty and `timeframe` is not included, the result is empty with `filtered: true`. |

Persisted UI settings live in `SmcSettings` (store `vantick.chart.v1`, version 6):
visibility toggles, `colors` (`bullish`, `bearish`, `zone`, `neutral`; empty follows the
chart palette), `options` (the numeric/session options above) and `timeframes`.
Legacy v5 objects (seven booleans) are migrated by `normalizeSmcSettings`: existing
values are kept and new controls receive defaults; saved layouts and backup imports are
normalised the same way.

## Lifecycle state machines

Every zone stores a `state` (phase at the last bar of the dataset) and a `lifecycle`
array of `{ phase, index, time, price }`, ordered by bar index.

| Phase | Meaning |
| --- | --- |
| `formed` | Detected at the close of the formation bar. |
| `active` | Tradable from the close of the formation bar. |
| `partially_mitigated` | Price has traded back into the zone (first touch recorded, `filledPct` > 0). |
| `mitigated` | Price wicked through the far edge of the zone (full traversal); the zone can still be `invalidated` later. |
| `invalidated` | Price **closed** beyond the far edge. Terminal. |
| `swept` | Liquidity pool: wick beyond the level with a close back inside. Terminal. |
| `broken` | Liquidity pool: close beyond the level. Terminal. |

Legacy boolean fields (`mitigated`, `mitigatedIndex`, `swept`, `sweptIndex`, `sweptBy`)
are retained for the scanner/alerts and equal "first touch" semantics; the lifecycle is
authoritative for state.

`eventLog` is a flat chronological list (`entity`, `refId`, `direction`, `phase`,
`index`, `time`, `price`, `label`) combining structure events, every lifecycle
transition, mitigation blocks, displacements, inducements and sweeps. It is capped to
the last 300 entries.

Helper: `lifecycleStateAt(lifecycle, index)` returns the phase at the close of any bar.

## Detection definitions

### Swing pivots and structure

- **External swing high**: bar `i` whose high is `>=` both `swingLength` previous highs
  and `>` the following `swingLength` highs. **Low** is the mirror (`<=` previous,
  `<` next). Pivots are pushed to `swings` only when the full window exists.
- **Labels**: first high/low is `H`/`L`; later ones compare with the previous high/low
  of the same kind: within `equalTolerancePct` → `EQH`/`EQL`, else `HH`/`LH` or
  `HL`/`LL`. `EQH`/`EQL` also seed equal-high/equal-low liquidity pools.
- **Internal structure**: same detection with `internalSwingLength`, stored separately
  (`internalSwings`, `internalEvents`, `internalTrend`). External fields keep their
  original meaning (`swings`, `events`, `trend`, `lastEvent`).
- **BOS / CHoCH**: for each confirmed swing, its level becomes the active high/low.
  - Close `>` active high → bullish break; close `<` active low → bearish break.
  - Break in the same direction as the current trend → `BOS`; in the opposite
    direction → `CHoCH`. The trend starts neutral, so the first break is a `BOS`.
  - Events carry `scope`, `swingIndex` (broken pivot) and the close `price`/`level`.
- **Trend**: direction of the last external break (`ranging` if none).

### Fair value gaps, inverse FVGs, midpoint / consequent encroachment, voids

- **Bullish FVG** at bar `i`: `c[i].low > c[i-2].high`; zone `bottom = c[i-2].high`,
  `top = c[i].low`. **Bearish FVG**: `c[i].high < c[i-2].low`; `top = c[i-2].low`,
  `bottom = c[i].high`. Detection bar is `index = i`; the zone becomes active for the
  next bar (`scanFrom = i + 1`).
- **FVG lifecycle**: entry when `low <= top` (bullish) / `high >= bottom` (bearish);
  full mitigation when the wick reaches the far edge; invalidation on a close beyond
  the far edge. `filledPct` is the deepest penetration (0–100).
- **Midpoint / consequent encroachment (CE)**: `midpoint = (top + bottom) / 2`.
  `ceTouchedIndex` is the first bar whose wick reaches the midpoint.
- **Inverse FVG (iFVG)**: when a close trades through the far edge of an FVG (bullish
  FVG closed below `bottom`, bearish FVG closed above `top`), an iFVG is created at
  that bar with the opposite direction, the same `top`/`bottom`/`midpoint` and
  `originFvgId`. Its lifecycle runs from the following bar against the flipped role
  (bearish iFVG entered by `high >= bottom`, invalidated by `close > top`).
- **Liquidity void**: an FVG whose height is `>= voidAtrMultiple × prior ATR(14)`.
  Flagged `isVoid`; voids reuse the FVG lifecycle (no separate engine).

### Order blocks, breakers, retest information, mitigation blocks

- **Order block (OB)**: for each external break event, scan backwards from
  `event.index - 1` (up to 20 bars) for the nearest candle whose close is opposite to
  the break direction (bearish candle for a bullish break, bullish for a bearish
  break). The block is the full high–low range of that candle. It is formed at
  `event.index` and scanned from the break bar itself (`scanFrom = event.index`), so a
  break bar that already dips into the block counts as its first touch. Ids are
  `ob-<direction>-<candleIndex>`; a block is only created once per candle.
- **OB lifecycle**: entry `low <= top` (bullish) / `high >= bottom` (bearish) →
  `partially_mitigated`; wick through the far edge → `mitigated`; close through the far
  edge → `invalidated`.
- **Breaker**: when an OB is invalidated (close beyond its far edge) the same range is
  flipped to the opposite direction with formation at the invalidation bar; ids are
  `breaker-<flippedDirection>-<obIndex>-<invalidationIndex>`. Breakers have their own
  lifecycle (scanned from the bar after formation).
- **Retest information**: `retests` counts distinct visits into the breaker zone after
  formation (a consecutive run of bars inside the zone is one visit); `retestIndex` and
  `retestTime` mark the first visit. `mitigated`/`mitigatedIndex` equal the first touch.
- **Mitigation block**: an OB that was touched (`firstTouchIndex` not null) and then
  saw a break in its own direction before any invalidation (`mitigationBlockIndex` is
  that event's index). Tagged `mitigationBlock: true`; it remains in `orderBlocks`.

### Supply / demand

- **Displacement candle**: `|close - open| >= displacementAtr × prior ATR(14)` (at least
  14 prior bars required); direction from the candle body.
- **Supply / demand zone**: for each displacement candle, the nearest opposite-colour
  candle in the 5 prior bars is the base; the zone is the base candle's high–low
  (`demand` for bullish displacement, `supply` for bearish). Deduplicated per base
  candle. Formed at the displacement bar, scanned from the following bar (the
  displacement candle itself cannot mitigate its own base). Lifecycle is the shared
  zone machine (`partially_mitigated` → `mitigated` / `invalidated`). Unlike an order
  block, a supply/demand zone does not require a structural break.

### Liquidity

- **Pools**: `swing_high` / `swing_low` from the last 20 external highs/lows
  (`side: buy` for highs, `sell` for lows) and `equal_highs` / `equal_lows` for every
  adjacent pair of external swings within `equalTolerancePct` (price = max of highs /
  min of lows). Equal pairs carry `touches` = size of the equal cluster ending at that
  swing.
- **Sweep**: from the bar the pool is confirmed (`formedIndex` = pivot confirmation bar)
  forward:
  - buy-side: `high > price && close < price` → `swept` (wick); `close > price` →
    `broken` (close). Sell-side is the mirror.
  - The first qualifying bar ends the pool's lifecycle.
- **Liquidity voids**: see FVG section.

### Inducement

For each order block, consider internal swing lows (bullish OB) / highs (bearish OB)
that:
1. formed after the OB candle and before its first touch (`firstTouchIndex`, or the
   last bar if never touched),
2. were confirmed before that limit (`confirmIndex < limit`),
3. sit on the far side of the block (low `>` OB top for bullish; high `<` OB bottom for
   bearish), and
4. are swept by a wick (`low < swing low && close > swing low` for bullish; mirror for
   bearish) at or after confirmation and at or before the limit.

The candidate nearest the block (lowest low above a bullish OB, highest high below a
bearish OB) is recorded as the inducement (`idm-<obId>`), linked via
`ob.inducementId`. The inducement must be swept before the block is reached, never
before the pivot was confirmable.

### Dealing range, premium / discount, equilibrium, OTE

- **Dealing range**: high/low of the last `rangeLookback` bars (default 100).
- **Position**: `positionPct = (lastClose − low) / (high − low) × 100`; `> 55` premium,
  `< 45` discount, otherwise equilibrium. Equilibrium = range midpoint.
- **OTE (optimal trade entry)**: only when there is a trend and range > 0. Bullish:
  `top = high − 0.62 × span`, `bottom = high − 0.79 × span`. Bearish:
  `bottom = low + 0.62 × span`, `top = low + 0.79 × span`.

### Kill zones, opening ranges, session highs/lows, previous period levels

All time-of-day logic uses `sessionTimezone` (default New York, matching ICT kill
zones). Bars are classified by the local time of the bar's open timestamp.

- **Kill zones** (`KILL_ZONES`):
  - Asia 20:00–24:00, London 02:00–05:00, NY AM 07:00–10:00, NY PM 13:30–16:00.
  - Each (zone, local date) group aggregates `high`, `low`, `firstIndex`, `lastIndex`,
    `startTime`, `endTime`. `complete` is true once the zone window has ended (later
    local date, or the last bar's local minute-of-day is at/after the window end).
- **Session highs/lows** (`sessionLevels`): for each zone, the latest complete session
  (date key, high, low, midpoint). Used for previous Asia/London/NY session liquidity.
- **Opening ranges**: per local date, the bars whose open minute-of-day is inside
  `[00:00, openingRangeMinutes)`. Bars whose duration (median spacing) is longer than
  the window are skipped so the range is never overstated. `complete` is true once a
  bar exists after the window or a later date is present.
- **Previous day / week / month levels**: bars are grouped by local date, ISO week
  (Monday start of the local date) and calendar month. For the current (last) group,
  the previous group's high/low/midpoint are returned with the period key and the bar
  index/time at which they start applying (`appliesFromIndex/Time`). Returns `null`
  when no completed prior group exists. Only periods present in the loaded series are
  used (a weekend gap does not invent a period).

### Displacement list

`displacements` returns each qualifying candle with `index`, `time`, `direction`,
`body`, prior `atr` and `ratio`. Supply/demand zones are built from this list.

## Output caps and history limits

Returned arrays are capped for rendering while `totals` counts the full series:
swings 100, internal swings 160, events 24, internal events 48, FVGs/iFVGs 60, order
blocks/breakers 40, supply/demand 30, liquidity 40, inducements 30, displacements 40,
kill zones 12, opening ranges 3, event log 300. `historicalDepth` filters these arrays
before the caps.

## UI settings (Structure overlays modal)

- Visibility toggles for every overlay group (structure, internal structure, labels,
  BOS/CHoCH, FVG, FVG midpoint, order blocks & breakers, mitigation block tags,
  supply/demand, liquidity voids, liquidity pools & sweeps, displacement, inducement,
  dealing range, OTE, kill zones, opening ranges, previous day/week/month levels,
  previous session levels). Each toggle draws its own overlay and is wired in
  `SmcOverlay`; `Reset structure settings` restores defaults.
- Colours for bullish, bearish, liquidity/warn accents and neutral levels with
  per-colour "Theme" reset.
- Detection options: external/internal swing length, equal tolerance, range lookback,
  displacement ATR multiple, void ATR multiple, opening range minutes, historical
  depth, session timezone.
- Timeframe filter chips: empty = all timeframes; a non-empty list hides overlays and
  shows a filter notice in the structure dock on other timeframes.

The structure dock (`StructurePanel`) additionally shows lifecycle counts, previous
period levels, session levels, the OTE badge, the latest opening range and the most
recent lifecycle event log entries.

## Tests

- `src/lib/structure.test.ts` — original detection tests (BOS/CHoCH, FVG, OB/breaker,
  liquidity, EQH, dealing range, summary, multi-timeframe).
- `src/lib/structure-lifecycle.test.ts` — lifecycle transitions and timestamps, iFVG
  lifecycle, midpoint/CE, breaker retest counting, mitigation blocks, supply/demand
  lifecycle, liquidity voids, inducement (including a sweep before pivot
  confirmation being rejected), previous day/week/month levels (UTC and New York),
  kill zones / session levels / opening ranges, OTE, internal vs external structure,
  timeframe filter, historical depth, option clamping, and prefix/no-repaint/replay
  invariance on a seeded random walk.
- `src/store/chart.test.ts` — legacy SMC normalisation, clamping, nested updates,
  reset, v5 → v6 persisted-state and saved-layout migration, and persist version.

## Validation

`pnpm typecheck`, `pnpm test` and `pnpm build` must pass. No schema changes were
required for Phase 4 (settings persist in the existing chart store and backup format;
no Supabase migration was added). No new dependencies were added.
