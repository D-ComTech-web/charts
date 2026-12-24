import type { Candle, Timeframe } from "./types";

/**
 * Deterministic Smart-Money / ICT structure engine.
 *
 * Every value is derived from OHLCV bars with causal rules:
 * - a pivot is only confirmed `swingLength` bars after it forms;
 * - structure breaks are close-based and evaluated on the bar that closes through;
 * - zone lifecycle transitions are recorded at the bar that caused them, so the
 *   engine never looks ahead and never repaints earlier transitions.
 * Nothing in this file calls an AI model or random source.
 *
 * Full definitions and worked examples live in docs/phase-4-smc-ict.md.
 */

export type SwingKind = "high" | "low";
export type SwingLabel = "HH" | "HL" | "LH" | "LL" | "H" | "L" | "EQH" | "EQL";
export type StructureEventKind = "BOS" | "CHoCH";
export type Direction = "bullish" | "bearish";
export type StructureScope = "external" | "internal";
export type StructureTrend = "bullish" | "bearish" | "ranging";

/**
 * Explicit lifecycle phases shared by every zone type.
 * formed → active → partially_mitigated → mitigated | invalidated
 * liquidity pools replace the mitigation branch with swept | broken.
 */
export type ZonePhase =
  | "formed"
  | "active"
  | "partially_mitigated"
  | "mitigated"
  | "invalidated"
  | "swept"
  | "broken";

export type LiquidityState = "active" | "swept" | "broken";

export interface LifecycleTransition {
  phase: ZonePhase;
  index: number;
  time: number;
  price: number;
}

export interface SwingPoint {
  index: number;
  time: number;
  price: number;
  kind: SwingKind;
  label: SwingLabel;
  scope: StructureScope;
  /** First bar at which this pivot could be confirmed (index + swing length). */
  confirmIndex: number;
}

export interface StructureEvent {
  kind: StructureEventKind;
  direction: Direction;
  index: number;
  time: number;
  price: number;
  level: number;
  scope: StructureScope;
  /** Index of the swing point whose level was broken. */
  swingIndex: number;
}

export interface FvgZone {
  id: string;
  kind: "FVG" | "iFVG";
  direction: Direction;
  top: number;
  bottom: number;
  /** 50% level — the consequent encroachment (CE) of the gap. */
  midpoint: number;
  index: number;
  time: number;
  formedIndex: number;
  state: ZonePhase;
  /** Legacy boolean: true once price has traded back into the zone. */
  mitigated: boolean;
  mitigatedIndex: number | null;
  firstTouchIndex: number | null;
  /** First bar whose wick traversed the zone to its far edge. */
  fullMitigationIndex: number | null;
  /** First bar that closed beyond the far edge (invalidation / inversion). */
  invalidationIndex: number | null;
  /** First bar that reached the consequent encroachment (midpoint). */
  ceTouchedIndex: number | null;
  /** Deepest penetration of the zone since formation, 0–100. */
  filledPct: number;
  /** Liquidity void: gap height ≥ voidAtrMultiple × prior ATR(14). */
  isVoid: boolean;
  /** For inverse FVGs: id of the original FVG that inverted. */
  originFvgId: string | null;
  lifecycle: LifecycleTransition[];
}

export interface OrderBlock {
  id: string;
  kind: "OB" | "Breaker";
  direction: Direction;
  top: number;
  bottom: number;
  index: number;
  time: number;
  formedIndex: number;
  state: ZonePhase;
  mitigated: boolean;
  mitigatedIndex: number | null;
  firstTouchIndex: number | null;
  fullMitigationIndex: number | null;
  invalidationIndex: number | null;
  /** For breakers: number of distinct visits back into the flipped zone. */
  retests: number;
  retestIndex: number | null;
  retestTime: number | null;
  /** Mitigation block: mitigated order block that then produced a break in its direction. */
  mitigationBlock: boolean;
  mitigationBlockIndex: number | null;
  inducementId: string | null;
  lifecycle: LifecycleTransition[];
}

export interface SupplyDemandZone {
  id: string;
  kind: "supply" | "demand";
  direction: Direction;
  top: number;
  bottom: number;
  midpoint: number;
  index: number;
  time: number;
  formedIndex: number;
  displacementIndex: number;
  state: ZonePhase;
  firstTouchIndex: number | null;
  fullMitigationIndex: number | null;
  invalidationIndex: number | null;
  filledPct: number;
  lifecycle: LifecycleTransition[];
}

export interface LiquidityPool {
  id: string;
  kind: "equal_highs" | "equal_lows" | "swing_high" | "swing_low";
  side: "buy" | "sell";
  price: number;
  index: number;
  time: number;
  formedIndex: number;
  /** Number of swings in the equal-high / equal-low cluster (1 for single swings). */
  touches: number;
  state: LiquidityState;
  swept: boolean;
  sweptIndex: number | null;
  sweptTime: number | null;
  sweptBy: "wick" | "close" | null;
  lifecycle: LifecycleTransition[];
}

export interface Displacement {
  index: number;
  time: number;
  direction: Direction;
  body: number;
  atr: number;
  ratio: number;
}

export interface Inducement {
  id: string;
  obId: string;
  /** Order-block direction the inducement belongs to (bullish OB → low-side inducement). */
  direction: Direction;
  price: number;
  time: number;
  swingIndex: number;
  sweepIndex: number;
  sweepTime: number;
}

export type KillZoneId = "asia" | "london" | "nyAm" | "nyPm";

export interface KillZoneDef {
  id: KillZoneId;
  label: string;
  startMinute: number;
  endMinute: number;
}

/** ICT kill zones, expressed in the configured session timezone (default New York). */
export const KILL_ZONES: KillZoneDef[] = [
  { id: "asia", label: "Asia", startMinute: 20 * 60, endMinute: 24 * 60 },
  { id: "london", label: "London", startMinute: 2 * 60, endMinute: 5 * 60 },
  { id: "nyAm", label: "NY AM", startMinute: 7 * 60, endMinute: 10 * 60 },
  { id: "nyPm", label: "NY PM", startMinute: 13 * 60 + 30, endMinute: 16 * 60 },
];

export interface KillZoneSession {
  id: string;
  zone: KillZoneId;
  label: string;
  dateKey: string;
  high: number;
  low: number;
  firstIndex: number;
  lastIndex: number;
  startTime: number;
  endTime: number;
  complete: boolean;
}

export interface OpeningRange {
  id: string;
  dateKey: string;
  high: number;
  low: number;
  midpoint: number;
  firstIndex: number;
  lastIndex: number;
  startTime: number;
  endTime: number;
  complete: boolean;
}

export interface SessionLevel {
  zone: KillZoneId;
  label: string;
  dateKey: string;
  high: number;
  low: number;
  midpoint: number;
}

export interface PreviousLevels {
  high: number;
  low: number;
  midpoint: number;
  periodKey: string;
  periodStart: number;
  periodEnd: number;
  appliesFromIndex: number;
  appliesFromTime: number;
}

export interface PeriodLevelSet {
  day: PreviousLevels | null;
  week: PreviousLevels | null;
  month: PreviousLevels | null;
}

export interface DealRangeOte {
  direction: Direction;
  top: number;
  bottom: number;
  fromPct: number;
  toPct: number;
}

export interface DealingRange {
  high: number;
  low: number;
  equilibrium: number;
  positionPct: number;
  zone: "premium" | "discount" | "equilibrium";
}

export type EventLogEntity =
  | "structure"
  | "internalStructure"
  | "fvg"
  | "ifvg"
  | "orderBlock"
  | "breaker"
  | "supplyDemand"
  | "liquidity"
  | "inducement"
  | "displacement";

export type EventLogPhase = ZonePhase | StructureEventKind | "induced" | "displaced";

export interface LifecycleLogEntry {
  id: string;
  entity: EventLogEntity;
  refId: string;
  direction: Direction;
  phase: EventLogPhase;
  index: number;
  time: number;
  price: number;
  label: string;
}

export interface StructureOptions {
  /** External swing pivot length (bars on each side), default 3. */
  swingLength?: number;
  /** Internal swing pivot length, default 1. */
  internalSwingLength?: number;
  /** Equal-high / equal-low tolerance in percent, default 0.15. */
  equalTolerancePct?: number;
  /** Dealing range lookback in bars, default 100. */
  rangeLookback?: number;
  /** Displacement threshold in ATR(14) body multiples, default 1.5. */
  displacementAtr?: number;
  /** Liquidity-void threshold in ATR(14) gap-height multiples, default 2. */
  voidAtrMultiple?: number;
  /** Opening range window in minutes from the session day open, default 30. */
  openingRangeMinutes?: number;
  /** IANA timezone used for sessions, kill zones and previous-period levels. */
  sessionTimezone?: string;
  /** Only return entities formed within the last N bars (0 = all loaded bars). */
  historicalDepth?: number;
  /** Active chart timeframe, used with `timeframes` for overlay filtering. */
  timeframe?: Timeframe;
  /** Timeframes on which structure detection is enabled (empty = all). */
  timeframes?: Timeframe[];
}

export interface ResolvedStructureOptions extends Required<Omit<StructureOptions, "timeframe" | "timeframes">> {
  timeframes: Timeframe[];
  timeframe?: Timeframe;
}

export const DEFAULT_STRUCTURE_OPTIONS = {
  swingLength: 3,
  internalSwingLength: 1,
  equalTolerancePct: 0.15,
  rangeLookback: 100,
  displacementAtr: 1.5,
  voidAtrMultiple: 2,
  openingRangeMinutes: 30,
  sessionTimezone: "America/New_York",
  historicalDepth: 0,
} as const;

export interface StructureTotals {
  swings: number;
  events: number;
  fvgs: number;
  inverseFvgs: number;
  orderBlocks: number;
  breakers: number;
  liquidityPools: number;
  sweeps: number;
  internalSwings: number;
  internalEvents: number;
  mitigationBlocks: number;
  supplyDemand: number;
  liquidityVoids: number;
  displacements: number;
  inducements: number;
}

export interface StructureResult {
  swings: SwingPoint[];
  internalSwings: SwingPoint[];
  events: StructureEvent[];
  internalEvents: StructureEvent[];
  fvgs: FvgZone[];
  orderBlocks: OrderBlock[];
  supplyDemand: SupplyDemandZone[];
  liquidity: LiquidityPool[];
  inducements: Inducement[];
  displacements: Displacement[];
  killZones: KillZoneSession[];
  openingRanges: OpeningRange[];
  sessionLevels: SessionLevel[];
  previousLevels: PeriodLevelSet;
  dealingRange: DealingRange;
  oteZone: DealRangeOte | null;
  trend: StructureTrend;
  internalTrend: StructureTrend;
  lastEvent: StructureEvent | null;
  lastInternalEvent: StructureEvent | null;
  eventLog: LifecycleLogEntry[];
  totals: StructureTotals;
  options: ResolvedStructureOptions;
  /** True when the active timeframe is excluded by `timeframes`. */
  filtered: boolean;
}

// ---------------------------------------------------------------------------
// Options & time helpers
// ---------------------------------------------------------------------------

const TF_VALUES: Timeframe[] = ["1m", "5m", "15m", "30m", "1h", "2h", "4h", "1d", "1w", "1M"];

function clampNumber(v: unknown, fallback: number, min: number, max: number): number {
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

const formatterCache = new Map<string, Intl.DateTimeFormat>();

export function isValidSessionTimezone(tz: unknown): tz is string {
  if (typeof tz !== "string" || tz.trim() === "") return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz }).format(0);
    return true;
  } catch {
    return false;
  }
}

function formatterFor(tz: string): Intl.DateTimeFormat {
  const cached = formatterCache.get(tz);
  if (cached) return cached;
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
  formatterCache.set(tz, fmt);
  return fmt;
}

interface ZonedParts {
  y: number;
  mo: number;
  d: number;
  minuteOfDay: number;
  dateKey: string;
}

function zonedParts(fmt: Intl.DateTimeFormat, timeSec: number): ZonedParts {
  let y = 1970;
  let mo = 1;
  let d = 1;
  let h = 0;
  let mi = 0;
  for (const part of fmt.formatToParts(new Date(timeSec * 1000))) {
    if (part.type === "year") y = Number(part.value);
    else if (part.type === "month") mo = Number(part.value);
    else if (part.type === "day") d = Number(part.value);
    else if (part.type === "hour") h = Number(part.value) % 24;
    else if (part.type === "minute") mi = Number(part.value);
  }
  const pad = (v: number) => String(v).padStart(2, "0");
  return { y, mo, d, minuteOfDay: h * 60 + mi, dateKey: `${y}-${pad(mo)}-${pad(d)}` };
}

function weekKeyOf(z: ZonedParts): string {
  const dt = new Date(Date.UTC(z.y, z.mo - 1, z.d));
  const dow = (dt.getUTCDay() + 6) % 7;
  dt.setUTCDate(dt.getUTCDate() - dow);
  const pad = (v: number) => String(v).padStart(2, "0");
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

export function resolveStructureOptions(input: StructureOptions = {}): ResolvedStructureOptions {
  const tz = isValidSessionTimezone(input.sessionTimezone) ? input.sessionTimezone : DEFAULT_STRUCTURE_OPTIONS.sessionTimezone;
  const timeframes = Array.isArray(input.timeframes) ? input.timeframes.filter((t): t is Timeframe => TF_VALUES.includes(t)) : [];
  const resolved: ResolvedStructureOptions = {
    swingLength: Math.round(clampNumber(input.swingLength, DEFAULT_STRUCTURE_OPTIONS.swingLength, 1, 50)),
    internalSwingLength: Math.round(clampNumber(input.internalSwingLength, DEFAULT_STRUCTURE_OPTIONS.internalSwingLength, 1, 25)),
    equalTolerancePct: clampNumber(input.equalTolerancePct, DEFAULT_STRUCTURE_OPTIONS.equalTolerancePct, 0, 5),
    rangeLookback: Math.round(clampNumber(input.rangeLookback, DEFAULT_STRUCTURE_OPTIONS.rangeLookback, 5, 1000)),
    displacementAtr: clampNumber(input.displacementAtr, DEFAULT_STRUCTURE_OPTIONS.displacementAtr, 0.2, 10),
    voidAtrMultiple: clampNumber(input.voidAtrMultiple, DEFAULT_STRUCTURE_OPTIONS.voidAtrMultiple, 0.5, 20),
    openingRangeMinutes: Math.round(clampNumber(input.openingRangeMinutes, DEFAULT_STRUCTURE_OPTIONS.openingRangeMinutes, 5, 240)),
    sessionTimezone: tz,
    historicalDepth: Math.round(clampNumber(input.historicalDepth, DEFAULT_STRUCTURE_OPTIONS.historicalDepth, 0, 5000)),
    timeframes,
  };
  if (input.timeframe) resolved.timeframe = input.timeframe;
  return resolved;
}

function isFilteredOut(opts: ResolvedStructureOptions): boolean {
  if (opts.timeframes.length === 0) return false;
  if (!opts.timeframe) return false;
  return !opts.timeframes.includes(opts.timeframe);
}

// ---------------------------------------------------------------------------
// Indicators of causality
// ---------------------------------------------------------------------------

/** Simple average true range of the previous `period` bars, never including bar i. */
function causalAtr(candles: Candle[], period = 14): (number | null)[] {
  const n = candles.length;
  const out: (number | null)[] = new Array(n).fill(null);
  const trs: number[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const c = candles[i]!;
    const prev = i > 0 ? candles[i - 1]! : null;
    trs[i] = prev
      ? Math.max(c.high - c.low, Math.abs(c.high - prev.close), Math.abs(c.low - prev.close))
      : c.high - c.low;
    if (i >= period) {
      let sum = 0;
      for (let k = i - period; k < i; k++) sum += trs[k]!;
      out[i] = sum / period;
    }
  }
  return out;
}

function detectSwings(candles: Candle[], length: number, scope: StructureScope, tol: number): SwingPoint[] {
  const swings: SwingPoint[] = [];
  const n = candles.length;
  const L = Math.max(1, Math.round(length));
  if (n <= L * 2) return swings;
  let lastHigh: number | null = null;
  let lastLow: number | null = null;
  for (let i = L; i < n - L; i++) {
    const c = candles[i]!;
    let isHigh = true;
    let isLow = true;
    for (let k = 1; k <= L; k++) {
      const prev = candles[i - k]!;
      const next = candles[i + k]!;
      if (!(c.high >= prev.high && c.high > next.high)) isHigh = false;
      if (!(c.low <= prev.low && c.low < next.low)) isLow = false;
      if (!isHigh && !isLow) break;
    }
    if (isHigh) {
      let label: SwingLabel = "H";
      if (lastHigh !== null) {
        const diff = c.high - lastHigh;
        label = Math.abs(diff) / lastHigh <= tol ? "EQH" : diff > 0 ? "HH" : "LH";
      }
      swings.push({ index: i, time: c.time, price: c.high, kind: "high", label, scope, confirmIndex: i + L });
      lastHigh = c.high;
    }
    if (isLow) {
      let label: SwingLabel = "L";
      if (lastLow !== null) {
        const diff = c.low - lastLow;
        label = Math.abs(diff) / lastLow <= tol ? "EQL" : diff > 0 ? "HL" : "LL";
      }
      swings.push({ index: i, time: c.time, price: c.low, kind: "low", label, scope, confirmIndex: i + L });
      lastLow = c.low;
    }
  }
  swings.sort((a, b) => a.index - b.index);
  return swings;
}

function detectEvents(candles: Candle[], swings: SwingPoint[], scope: StructureScope): StructureEvent[] {
  const events: StructureEvent[] = [];
  const n = candles.length;
  const confirmAt = new Map<number, SwingPoint[]>();
  for (const s of swings) {
    if (s.confirmIndex >= n) continue;
    const list = confirmAt.get(s.confirmIndex) ?? [];
    list.push(s);
    confirmAt.set(s.confirmIndex, list);
  }
  let trend: "bullish" | "bearish" | "neutral" = "neutral";
  let activeHigh: number | null = null;
  let activeLow: number | null = null;
  let activeHighSwing = 0;
  let activeLowSwing = 0;
  for (let i = 0; i < n; i++) {
    for (const s of confirmAt.get(i) ?? []) {
      if (s.kind === "high") {
        activeHigh = s.price;
        activeHighSwing = s.index;
      } else {
        activeLow = s.price;
        activeLowSwing = s.index;
      }
    }
    const close = candles[i]!.close;
    if (activeHigh !== null && close > activeHigh) {
      const kind: StructureEventKind = trend === "bearish" ? "CHoCH" : "BOS";
      events.push({ kind, direction: "bullish", index: i, time: candles[i]!.time, price: close, level: activeHigh, scope, swingIndex: activeHighSwing });
      trend = "bullish";
      activeHigh = null;
    } else if (activeLow !== null && close < activeLow) {
      const kind: StructureEventKind = trend === "bullish" ? "CHoCH" : "BOS";
      events.push({ kind, direction: "bearish", index: i, time: candles[i]!.time, price: close, level: activeLow, scope, swingIndex: activeLowSwing });
      trend = "bearish";
      activeLow = null;
    }
  }
  return events;
}

// ---------------------------------------------------------------------------
// Generic zone lifecycle runner
// ---------------------------------------------------------------------------

interface ZoneScanSpec {
  direction: Direction;
  top: number;
  bottom: number;
  formedIndex: number;
  scanFrom: number;
  trackCe?: boolean;
}

interface ZoneScan {
  state: ZonePhase;
  transitions: LifecycleTransition[];
  firstTouchIndex: number | null;
  firstTouchPrice: number | null;
  fullMitigationIndex: number | null;
  invalidationIndex: number | null;
  ceTouchedIndex: number | null;
  filledPct: number;
}

/**
 * Run the deterministic zone state machine:
 *   formed → active → partially_mitigated → mitigated | invalidated
 * A bullish zone is demand below price (entered by `low <= top`, far edge `bottom`,
 * invalidated by `close < bottom`); a bearish zone is the mirror image.
 * `scanFrom` is the first bar allowed to affect the zone (so e.g. a gap can never
 * be mitigated by its own formation bar).
 */
function scanZone(candles: Candle[], spec: ZoneScanSpec): ZoneScan {
  const n = candles.length;
  const { direction, top, bottom, formedIndex } = spec;
  const height = top - bottom;
  const bullish = direction === "bullish";
  const formed = candles[Math.min(n - 1, Math.max(0, formedIndex))];
  const formedTime = formed ? formed.time : 0;
  const formedPrice = formed ? formed.close : top;
  const transitions: LifecycleTransition[] = [
    { phase: "formed", index: formedIndex, time: formedTime, price: formedPrice },
    { phase: "active", index: formedIndex, time: formedTime, price: formedPrice },
  ];
  let state: ZonePhase = "active";
  let firstTouchIndex: number | null = null;
  let firstTouchPrice: number | null = null;
  let fullMitigationIndex: number | null = null;
  let invalidationIndex: number | null = null;
  let ceTouchedIndex: number | null = null;
  let filledPct = 0;
  const midpoint = (top + bottom) / 2;
  const start = Math.max(formedIndex, spec.scanFrom);
  for (let j = start; j < n; j++) {
    const c = candles[j]!;
    const entered = bullish ? c.low <= top : c.high >= bottom;
    if (!entered) continue;
    const extreme = bullish ? c.low : c.high;
    if (firstTouchIndex === null) {
      firstTouchIndex = j;
      firstTouchPrice = extreme;
      transitions.push({ phase: "partially_mitigated", index: j, time: c.time, price: extreme });
      state = "partially_mitigated";
    }
    if (height > 0) {
      const penetration = bullish ? top - Math.min(c.low, top) : Math.max(c.high, bottom) - bottom;
      filledPct = Math.max(filledPct, Math.min(100, (penetration / height) * 100));
    }
    if (spec.trackCe && ceTouchedIndex === null && (bullish ? c.low <= midpoint : c.high >= midpoint)) {
      ceTouchedIndex = j;
    }
    const reachedFar = bullish ? c.low <= bottom : c.high >= top;
    const closeBeyond = bullish ? c.close < bottom : c.close > top;
    if (reachedFar) {
      if (fullMitigationIndex === null) fullMitigationIndex = j;
      if (closeBeyond) {
        invalidationIndex = j;
        filledPct = 100;
        state = "invalidated";
        transitions.push({ phase: "invalidated", index: j, time: c.time, price: c.close });
        break;
      }
      if (state === "partially_mitigated") {
        state = "mitigated";
        filledPct = 100;
        transitions.push({ phase: "mitigated", index: j, time: c.time, price: extreme });
      }
    }
  }
  return { state, transitions, firstTouchIndex, firstTouchPrice, fullMitigationIndex, invalidationIndex, ceTouchedIndex, filledPct };
}

/** Phase of a lifecycle at the close of bar `index` (used for replay/prefix checks). */
export function lifecycleStateAt(lifecycle: LifecycleTransition[], index: number): ZonePhase {
  let phase: ZonePhase = lifecycle[0]?.phase ?? "formed";
  for (const t of lifecycle) {
    if (t.index <= index) phase = t.phase;
    else break;
  }
  return phase;
}

function emptyResult(opts: ResolvedStructureOptions, filtered: boolean): StructureResult {
  return {
    swings: [],
    internalSwings: [],
    events: [],
    internalEvents: [],
    fvgs: [],
    orderBlocks: [],
    supplyDemand: [],
    liquidity: [],
    inducements: [],
    displacements: [],
    killZones: [],
    openingRanges: [],
    sessionLevels: [],
    previousLevels: { day: null, week: null, month: null },
    dealingRange: { high: 0, low: 0, equilibrium: 0, positionPct: 50, zone: "equilibrium" },
    oteZone: null,
    trend: "ranging",
    internalTrend: "ranging",
    lastEvent: null,
    lastInternalEvent: null,
    eventLog: [],
    totals: {
      swings: 0,
      events: 0,
      fvgs: 0,
      inverseFvgs: 0,
      orderBlocks: 0,
      breakers: 0,
      liquidityPools: 0,
      sweeps: 0,
      internalSwings: 0,
      internalEvents: 0,
      mitigationBlocks: 0,
      supplyDemand: 0,
      liquidityVoids: 0,
      displacements: 0,
      inducements: 0,
    },
    options: opts,
    filtered,
  };
}

function estimateStepSeconds(candles: Candle[]): number {
  if (candles.length < 2) return 0;
  const diffs: number[] = [];
  for (let i = 1; i < candles.length; i++) {
    const d = candles[i]!.time - candles[i - 1]!.time;
    if (d > 0) diffs.push(d);
  }
  if (diffs.length === 0) return 0;
  diffs.sort((a, b) => a - b);
  return diffs[Math.floor(diffs.length / 2)]!;
}

// ---------------------------------------------------------------------------
// Main analysis
// ---------------------------------------------------------------------------

export function analyzeStructure(candles: Candle[], options: StructureOptions = {}): StructureResult {
  const opts = resolveStructureOptions(options);
  const n = candles.length;
  if (n === 0) return emptyResult(opts, isFilteredOut(opts));
  if (isFilteredOut(opts)) return emptyResult(opts, true);

  const L = opts.swingLength;
  const Li = opts.internalSwingLength;
  const tol = opts.equalTolerancePct / 100;
  const atr = causalAtr(candles, 14);

  // 1) Swings, external & internal ----------------------------------------
  const swings = detectSwings(candles, L, "external", tol);
  const internalSwings = detectSwings(candles, Li, "internal", tol);

  // 2) Break of structure / change of character (close-based) --------------
  const events = detectEvents(candles, swings, "external");
  const internalEvents = detectEvents(candles, internalSwings, "internal");

  // 3) Fair value gaps, inverse FVGs, liquidity voids ----------------------
  const fvgs: FvgZone[] = [];
  for (let i = 2; i < n; i++) {
    const c0 = candles[i - 2]!;
    const c2 = candles[i]!;
    let direction: Direction | null = null;
    let top = 0;
    let bottom = 0;
    if (c2.low > c0.high) {
      direction = "bullish";
      bottom = c0.high;
      top = c2.low;
    } else if (c2.high < c0.low) {
      direction = "bearish";
      bottom = c2.high;
      top = c0.low;
    }
    if (!direction) continue;
    const height = top - bottom;
    const midpoint = (top + bottom) / 2;
    const priorAtr = atr[i] ?? null;
    const isVoid = priorAtr !== null && priorAtr > 0 && height >= opts.voidAtrMultiple * priorAtr;
    const scan = scanZone(candles, { direction, top, bottom, formedIndex: i, scanFrom: i + 1, trackCe: true });
    const fvg: FvgZone = {
      id: `fvg-${direction}-${i}`,
      kind: "FVG",
      direction,
      top,
      bottom,
      midpoint,
      index: i,
      time: c2.time,
      formedIndex: i,
      state: scan.state,
      mitigated: scan.firstTouchIndex !== null,
      mitigatedIndex: scan.firstTouchIndex,
      firstTouchIndex: scan.firstTouchIndex,
      fullMitigationIndex: scan.fullMitigationIndex,
      invalidationIndex: scan.invalidationIndex,
      ceTouchedIndex: scan.ceTouchedIndex,
      filledPct: scan.filledPct,
      isVoid,
      originFvgId: null,
      lifecycle: scan.transitions,
    };
    fvgs.push(fvg);

    // Inversion: the first close through the far side flips the gap's role.
    for (let j = i + 1; j < n; j++) {
      const c = candles[j]!;
      const broken = direction === "bullish" ? c.close < bottom : c.close > top;
      if (!broken) continue;
      const invDirection: Direction = direction === "bullish" ? "bearish" : "bullish";
      const invScan = scanZone(candles, { direction: invDirection, top, bottom, formedIndex: j, scanFrom: j + 1, trackCe: true });
      fvgs.push({
        id: `ifvg-${invDirection}-${i}-${j}`,
        kind: "iFVG",
        direction: invDirection,
        top,
        bottom,
        midpoint,
        index: j,
        time: c.time,
        formedIndex: j,
        state: invScan.state,
        mitigated: invScan.firstTouchIndex !== null,
        mitigatedIndex: invScan.firstTouchIndex,
        firstTouchIndex: invScan.firstTouchIndex,
        fullMitigationIndex: invScan.fullMitigationIndex,
        invalidationIndex: invScan.invalidationIndex,
        ceTouchedIndex: invScan.ceTouchedIndex,
        filledPct: invScan.filledPct,
        isVoid: false,
        originFvgId: fvg.id,
        lifecycle: invScan.transitions,
      });
      break;
    }
  }

  // 4) Order blocks, breakers, mitigation blocks ---------------------------
  const orderBlocks: OrderBlock[] = [];
  const seenOb = new Set<string>();
  for (const ev of events) {
    for (let j = ev.index - 1; j >= Math.max(0, ev.index - 20); j--) {
      const c = candles[j]!;
      const opposite = ev.direction === "bullish" ? c.close < c.open : c.close > c.open;
      if (!opposite) continue;
      const id = `ob-${ev.direction}-${j}`;
      if (seenOb.has(id)) break;
      seenOb.add(id);
      const top = c.high;
      const bottom = c.low;
      const scan = scanZone(candles, { direction: ev.direction, top, bottom, formedIndex: ev.index, scanFrom: ev.index });
      let mitigationBlock = false;
      let mitigationBlockIndex: number | null = null;
      if (scan.firstTouchIndex !== null) {
        const breakAfter = events.find(
          (e) =>
            e.direction === ev.direction &&
            e.index > scan.firstTouchIndex! &&
            (scan.invalidationIndex === null || e.index < scan.invalidationIndex),
        );
        if (breakAfter) {
          mitigationBlock = true;
          mitigationBlockIndex = breakAfter.index;
        }
      }
      const ob: OrderBlock = {
        id,
        kind: "OB",
        direction: ev.direction,
        top,
        bottom,
        index: j,
        time: c.time,
        formedIndex: ev.index,
        state: scan.state,
        mitigated: scan.firstTouchIndex !== null,
        mitigatedIndex: scan.firstTouchIndex,
        firstTouchIndex: scan.firstTouchIndex,
        fullMitigationIndex: scan.fullMitigationIndex,
        invalidationIndex: scan.invalidationIndex,
        retests: 0,
        retestIndex: null,
        retestTime: null,
        mitigationBlock,
        mitigationBlockIndex,
        inducementId: null,
        lifecycle: scan.transitions,
      };
      orderBlocks.push(ob);

      // Breaker: a close through the far edge invalidates the block and flips it.
      if (scan.invalidationIndex !== null) {
        const k = scan.invalidationIndex;
        const ck = candles[k]!;
        const flip: Direction = ev.direction === "bullish" ? "bearish" : "bullish";
        const bScan = scanZone(candles, { direction: flip, top, bottom, formedIndex: k, scanFrom: k + 1 });
        let retests = 0;
        let retestIndex: number | null = null;
        let retestTime: number | null = null;
        let inside = false;
        for (let m = k + 1; m < n; m++) {
          const cm = candles[m]!;
          const entered = flip === "bullish" ? cm.low <= top : cm.high >= bottom;
          if (entered && !inside) {
            retests++;
            if (retestIndex === null) {
              retestIndex = m;
              retestTime = cm.time;
            }
          }
          inside = entered;
        }
        orderBlocks.push({
          id: `breaker-${flip}-${j}-${k}`,
          kind: "Breaker",
          direction: flip,
          top,
          bottom,
          index: k,
          time: ck.time,
          formedIndex: k,
          state: bScan.state,
          mitigated: bScan.firstTouchIndex !== null,
          mitigatedIndex: bScan.firstTouchIndex,
          firstTouchIndex: bScan.firstTouchIndex,
          fullMitigationIndex: bScan.fullMitigationIndex,
          invalidationIndex: bScan.invalidationIndex,
          retests,
          retestIndex,
          retestTime,
          mitigationBlock: false,
          mitigationBlockIndex: null,
          inducementId: null,
          lifecycle: bScan.transitions,
        });
      }
      break;
    }
  }

  // 5) Displacement & supply / demand zones --------------------------------
  const displacements: Displacement[] = [];
  for (let i = 1; i < n; i++) {
    const c = candles[i]!;
    const a = atr[i] ?? null;
    if (a === null || a <= 0) continue;
    const body = Math.abs(c.close - c.open);
    if (body <= 0) continue;
    const ratio = body / a;
    if (ratio < opts.displacementAtr) continue;
    displacements.push({ index: i, time: c.time, direction: c.close > c.open ? "bullish" : "bearish", body, atr: a, ratio });
  }
  const supplyDemand: SupplyDemandZone[] = [];
  const seenSd = new Set<string>();
  for (const disp of displacements) {
    for (let j = disp.index - 1; j >= Math.max(0, disp.index - 5); j--) {
      const c = candles[j]!;
      const opposite = disp.direction === "bullish" ? c.close < c.open : c.close > c.open;
      if (!opposite) continue;
      const id = `sd-${disp.direction}-${j}`;
      if (seenSd.has(id)) break;
      seenSd.add(id);
      const top = c.high;
      const bottom = c.low;
      const scan = scanZone(candles, { direction: disp.direction, top, bottom, formedIndex: disp.index, scanFrom: disp.index + 1 });
      supplyDemand.push({
        id,
        kind: disp.direction === "bullish" ? "demand" : "supply",
        direction: disp.direction,
        top,
        bottom,
        midpoint: (top + bottom) / 2,
        index: j,
        time: c.time,
        formedIndex: disp.index,
        displacementIndex: disp.index,
        state: scan.state,
        firstTouchIndex: scan.firstTouchIndex,
        fullMitigationIndex: scan.fullMitigationIndex,
        invalidationIndex: scan.invalidationIndex,
        filledPct: scan.filledPct,
        lifecycle: scan.transitions,
      });
      break;
    }
  }

  // 6) Liquidity: equal highs/lows, swing levels, clusters, sweeps ---------
  const liquidity: LiquidityPool[] = [];
  const highs = swings.filter((s) => s.kind === "high");
  const lows = swings.filter((s) => s.kind === "low");

  const buildPool = (args: {
    id: string;
    kind: LiquidityPool["kind"];
    side: "buy" | "sell";
    price: number;
    index: number;
    time: number;
    formedIndex: number;
    touches: number;
  }): LiquidityPool => {
    const { id, kind, side, price, index, time } = args;
    const formedIndex = Math.min(n - 1, Math.max(0, args.formedIndex));
    const formed = candles[formedIndex]!;
    const transitions: LifecycleTransition[] = [
      { phase: "formed", index: formedIndex, time: formed.time, price },
      { phase: "active", index: formedIndex, time: formed.time, price },
    ];
    let swept = false;
    let sweptIndex: number | null = null;
    let sweptTime: number | null = null;
    let sweptBy: "wick" | "close" | null = null;
    let state: LiquidityState = "active";
    for (let j = formedIndex; j < n; j++) {
      const c = candles[j]!;
      if (side === "buy") {
        if (c.high > price && c.close < price) {
          swept = true;
          sweptIndex = j;
          sweptTime = c.time;
          sweptBy = "wick";
          state = "swept";
          transitions.push({ phase: "swept", index: j, time: c.time, price: c.high });
          break;
        }
        if (c.close > price) {
          swept = true;
          sweptIndex = j;
          sweptTime = c.time;
          sweptBy = "close";
          state = "broken";
          transitions.push({ phase: "broken", index: j, time: c.time, price: c.close });
          break;
        }
      } else {
        if (c.low < price && c.close > price) {
          swept = true;
          sweptIndex = j;
          sweptTime = c.time;
          sweptBy = "wick";
          state = "swept";
          transitions.push({ phase: "swept", index: j, time: c.time, price: c.low });
          break;
        }
        if (c.close < price) {
          swept = true;
          sweptIndex = j;
          sweptTime = c.time;
          sweptBy = "close";
          state = "broken";
          transitions.push({ phase: "broken", index: j, time: c.time, price: c.close });
          break;
        }
      }
    }
    return {
      id,
      kind,
      side,
      price,
      index,
      time,
      formedIndex,
      touches: args.touches,
      state,
      swept,
      sweptIndex,
      sweptTime,
      sweptBy,
      lifecycle: transitions,
    };
  };

  const highCluster = new Array<number>(highs.length).fill(1);
  for (let i = 1; i < highs.length; i++) {
    const a = highs[i - 1]!;
    const b = highs[i]!;
    if (Math.abs(a.price - b.price) / a.price <= tol) highCluster[i] = highCluster[i - 1]! + 1;
  }
  const lowCluster = new Array<number>(lows.length).fill(1);
  for (let i = 1; i < lows.length; i++) {
    const a = lows[i - 1]!;
    const b = lows[i]!;
    if (Math.abs(a.price - b.price) / a.price <= tol) lowCluster[i] = lowCluster[i - 1]! + 1;
  }

  for (let i = 1; i < highs.length; i++) {
    const a = highs[i - 1]!;
    const b = highs[i]!;
    if (Math.abs(a.price - b.price) / a.price <= tol) {
      liquidity.push(
        buildPool({
          id: `eqh-${a.index}-${b.index}`,
          kind: "equal_highs",
          side: "buy",
          price: Math.max(a.price, b.price),
          index: b.index,
          time: b.time,
          formedIndex: b.confirmIndex,
          touches: highCluster[i]!,
        }),
      );
    }
  }
  for (let i = 1; i < lows.length; i++) {
    const a = lows[i - 1]!;
    const b = lows[i]!;
    if (Math.abs(a.price - b.price) / a.price <= tol) {
      liquidity.push(
        buildPool({
          id: `eql-${a.index}-${b.index}`,
          kind: "equal_lows",
          side: "sell",
          price: Math.min(a.price, b.price),
          index: b.index,
          time: b.time,
          formedIndex: b.confirmIndex,
          touches: lowCluster[i]!,
        }),
      );
    }
  }
  for (const s of highs.slice(-20)) {
    liquidity.push(
      buildPool({ id: `swh-${s.index}`, kind: "swing_high", side: "buy", price: s.price, index: s.index, time: s.time, formedIndex: s.confirmIndex, touches: 1 }),
    );
  }
  for (const s of lows.slice(-20)) {
    liquidity.push(
      buildPool({ id: `swl-${s.index}`, kind: "swing_low", side: "sell", price: s.price, index: s.index, time: s.time, formedIndex: s.confirmIndex, touches: 1 }),
    );
  }

  // 7) Inducement: minor internal liquidity swept before an order block ----
  const inducements: Inducement[] = [];
  for (const ob of orderBlocks) {
    if (ob.kind !== "OB") continue;
    const limit = ob.firstTouchIndex ?? n - 1;
    const wantKind: SwingKind = ob.direction === "bullish" ? "low" : "high";
    let best: { swing: SwingPoint; sweepIndex: number } | null = null;
    for (const s of internalSwings) {
      if (s.kind !== wantKind) continue;
      if (s.index <= ob.index || s.index >= limit) continue;
      if (s.confirmIndex >= limit) continue;
      if (ob.direction === "bullish" ? s.price <= ob.top : s.price >= ob.bottom) continue;
      let sweepAt: number | null = null;
      for (let m = s.confirmIndex; m <= limit; m++) {
        const c = candles[m]!;
        const taken = ob.direction === "bullish" ? c.low < s.price && c.close > s.price : c.high > s.price && c.close < s.price;
        if (taken) {
          sweepAt = m;
          break;
        }
      }
      if (sweepAt === null) continue;
      if (!best || (ob.direction === "bullish" ? s.price < best.swing.price : s.price > best.swing.price)) {
        best = { swing: s, sweepIndex: sweepAt };
      }
    }
    if (best) {
      const id = `idm-${ob.id}`;
      inducements.push({
        id,
        obId: ob.id,
        direction: ob.direction,
        price: best.swing.price,
        time: best.swing.time,
        swingIndex: best.swing.index,
        sweepIndex: best.sweepIndex,
        sweepTime: candles[best.sweepIndex]!.time,
      });
      ob.inducementId = id;
    }
  }

  // 8) Dealing range, premium/discount/equilibrium, OTE ---------------------
  const rangeSlice = candles.slice(-Math.max(5, opts.rangeLookback));
  let rangeHigh = -Infinity;
  let rangeLow = Infinity;
  for (const c of rangeSlice) {
    rangeHigh = Math.max(rangeHigh, c.high);
    rangeLow = Math.min(rangeLow, c.low);
  }
  const lastClose = candles[n - 1]!.close;
  const span = rangeHigh - rangeLow;
  const positionPct = span > 0 ? ((lastClose - rangeLow) / span) * 100 : 50;
  const zone = positionPct > 55 ? "premium" : positionPct < 45 ? "discount" : "equilibrium";
  const dealingRange: DealingRange = {
    high: Number.isFinite(rangeHigh) ? rangeHigh : 0,
    low: Number.isFinite(rangeLow) ? rangeLow : 0,
    equilibrium: Number.isFinite(span) ? (rangeHigh + rangeLow) / 2 : 0,
    positionPct,
    zone,
  };
  const trendOut: StructureTrend = events.length === 0 ? "ranging" : events[events.length - 1]!.direction === "bullish" ? "bullish" : "bearish";
  const internalTrendOut: StructureTrend =
    internalEvents.length === 0 ? "ranging" : internalEvents[internalEvents.length - 1]!.direction === "bullish" ? "bullish" : "bearish";
  let oteZone: DealRangeOte | null = null;
  if (trendOut !== "ranging" && Number.isFinite(span) && span > 0) {
    if (trendOut === "bullish") {
      oteZone = { direction: "bullish", top: rangeHigh - 0.62 * span, bottom: rangeHigh - 0.79 * span, fromPct: 62, toPct: 79 };
    } else {
      oteZone = { direction: "bearish", top: rangeLow + 0.79 * span, bottom: rangeLow + 0.62 * span, fromPct: 62, toPct: 79 };
    }
  }

  // 9) Sessions: kill zones, previous session levels, opening ranges -------
  const zoned: ZonedParts[] = candles.map((c) => zonedParts(formatterFor(opts.sessionTimezone), c.time));
  const lastZoned = zoned[n - 1]!;
  const lastDateKey = lastZoned.dateKey;
  const stepSec = estimateStepSeconds(candles);

  interface ZoneBucket {
    zone: KillZoneDef;
    dateKey: string;
    high: number;
    low: number;
    firstIndex: number;
    lastIndex: number;
    startTime: number;
    endTime: number;
  }
  const bucketMap = new Map<string, ZoneBucket>();
  const bucketOrder: ZoneBucket[] = [];
  for (let i = 0; i < n; i++) {
    const z = zoned[i]!;
    const c = candles[i]!;
    for (const def of KILL_ZONES) {
      if (z.minuteOfDay < def.startMinute || z.minuteOfDay >= def.endMinute) continue;
      const key = `${def.id}|${z.dateKey}`;
      const existing = bucketMap.get(key);
      if (existing) {
        existing.high = Math.max(existing.high, c.high);
        existing.low = Math.min(existing.low, c.low);
        existing.lastIndex = i;
        existing.endTime = c.time;
      } else {
        const bucket: ZoneBucket = {
          zone: def,
          dateKey: z.dateKey,
          high: c.high,
          low: c.low,
          firstIndex: i,
          lastIndex: i,
          startTime: c.time,
          endTime: c.time,
        };
        bucketMap.set(key, bucket);
        bucketOrder.push(bucket);
      }
    }
  }
  const killZones: KillZoneSession[] = bucketOrder.map((b) => {
    const complete = b.dateKey !== lastDateKey || lastZoned.minuteOfDay >= b.zone.endMinute;
    return {
      id: `kz-${b.zone.id}-${b.dateKey}`,
      zone: b.zone.id,
      label: b.zone.label,
      dateKey: b.dateKey,
      high: b.high,
      low: b.low,
      firstIndex: b.firstIndex,
      lastIndex: b.lastIndex,
      startTime: b.startTime,
      endTime: b.endTime,
      complete,
    };
  });
  const sessionLevels: SessionLevel[] = [];
  for (const def of KILL_ZONES) {
    const sessions = killZones.filter((k) => k.zone === def.id && k.complete);
    const latest = sessions[sessions.length - 1];
    if (!latest) continue;
    sessionLevels.push({
      zone: def.id,
      label: def.label,
      dateKey: latest.dateKey,
      high: latest.high,
      low: latest.low,
      midpoint: (latest.high + latest.low) / 2,
    });
  }

  const openingRanges: OpeningRange[] = [];
  if (stepSec > 0 && stepSec <= opts.openingRangeMinutes * 60) {
    interface OrAcc {
      dateKey: string;
      high: number;
      low: number;
      firstIndex: number;
      lastIndex: number;
      startTime: number;
      endTime: number;
    }
    const orMap = new Map<string, OrAcc>();
    const orOrder: OrAcc[] = [];
    const orLimit = opts.openingRangeMinutes;
    for (let i = 0; i < n; i++) {
      const z = zoned[i]!;
      if (z.minuteOfDay >= orLimit) continue;
      const c = candles[i]!;
      const existing = orMap.get(z.dateKey);
      if (existing) {
        existing.high = Math.max(existing.high, c.high);
        existing.low = Math.min(existing.low, c.low);
        existing.lastIndex = i;
        existing.endTime = c.time;
      } else {
        const acc: OrAcc = { dateKey: z.dateKey, high: c.high, low: c.low, firstIndex: i, lastIndex: i, startTime: c.time, endTime: c.time };
        orMap.set(z.dateKey, acc);
        orOrder.push(acc);
      }
    }
    const seenDayAfter = new Set<string>();
    for (let i = 0; i < n; i++) {
      if (zoned[i]!.minuteOfDay >= orLimit) seenDayAfter.add(zoned[i]!.dateKey);
    }
    for (const acc of orOrder) {
      const complete = seenDayAfter.has(acc.dateKey) || acc.dateKey !== lastDateKey;
      openingRanges.push({
        id: `or-${acc.dateKey}`,
        dateKey: acc.dateKey,
        high: acc.high,
        low: acc.low,
        midpoint: (acc.high + acc.low) / 2,
        firstIndex: acc.firstIndex,
        lastIndex: acc.lastIndex,
        startTime: acc.startTime,
        endTime: acc.endTime,
        complete,
      });
    }
  }

  const buildPrevious = (keyOf: (z: ZonedParts) => string): PreviousLevels | null => {
    interface Group {
      key: string;
      firstIndex: number;
      high: number;
      low: number;
      startTime: number;
      endTime: number;
    }
    const groups: Group[] = [];
    for (let i = 0; i < n; i++) {
      const key = keyOf(zoned[i]!);
      const c = candles[i]!;
      const last = groups[groups.length - 1];
      if (last && last.key === key) {
        last.high = Math.max(last.high, c.high);
        last.low = Math.min(last.low, c.low);
        last.endTime = c.time;
      } else {
        groups.push({ key, firstIndex: i, high: c.high, low: c.low, startTime: c.time, endTime: c.time });
      }
    }
    if (groups.length < 2) return null;
    const prev = groups[groups.length - 2]!;
    const cur = groups[groups.length - 1]!;
    return {
      high: prev.high,
      low: prev.low,
      midpoint: (prev.high + prev.low) / 2,
      periodKey: prev.key,
      periodStart: prev.startTime,
      periodEnd: prev.endTime,
      appliesFromIndex: cur.firstIndex,
      appliesFromTime: cur.startTime,
    };
  };

  const previousLevels: PeriodLevelSet = {
    day: buildPrevious((z) => z.dateKey),
    week: buildPrevious(weekKeyOf),
    month: buildPrevious((z) => `${z.y}-${String(z.mo).padStart(2, "0")}`),
  };

  // 10) Totals (full history before depth filtering / display caps) --------
  const totals: StructureTotals = {
    swings: swings.length,
    events: events.length,
    fvgs: fvgs.filter((z) => z.kind === "FVG").length,
    inverseFvgs: fvgs.filter((z) => z.kind === "iFVG").length,
    orderBlocks: orderBlocks.filter((o) => o.kind === "OB").length,
    breakers: orderBlocks.filter((o) => o.kind === "Breaker").length,
    liquidityPools: liquidity.length,
    sweeps: liquidity.filter((l) => l.sweptBy === "wick").length,
    internalSwings: internalSwings.length,
    internalEvents: internalEvents.length,
    mitigationBlocks: orderBlocks.filter((o) => o.mitigationBlock).length,
    supplyDemand: supplyDemand.length,
    liquidityVoids: fvgs.filter((z) => z.isVoid).length,
    displacements: displacements.length,
    inducements: inducements.length,
  };

  // 11) Historical depth filter + display caps ------------------------------
  const minIndex = opts.historicalDepth > 0 ? Math.max(0, n - opts.historicalDepth) : 0;
  const withinDepth = <T,>(list: T[], idx: (item: T) => number): T[] => (minIndex > 0 ? list.filter((item) => idx(item) >= minIndex) : list);

  const outSwings = withinDepth(swings, (s) => s.index).slice(-100);
  const outInternalSwings = withinDepth(internalSwings, (s) => s.index).slice(-160);
  const outEvents = withinDepth(events, (e) => e.index).slice(-24);
  const outInternalEvents = withinDepth(internalEvents, (e) => e.index).slice(-48);
  const outFvgs = withinDepth(fvgs, (z) => z.formedIndex).slice().sort((a, b) => a.index - b.index).slice(-60);
  const outObs = withinDepth(orderBlocks, (o) => o.formedIndex).slice().sort((a, b) => a.index - b.index).slice(-40);
  const outSd = withinDepth(supplyDemand, (z) => z.formedIndex).slice().sort((a, b) => a.index - b.index).slice(-30);
  const outLiquidity = withinDepth(liquidity, (l) => l.formedIndex).slice().sort((a, b) => a.index - b.index).slice(-40);
  const outInducements = withinDepth(inducements, (i) => i.swingIndex).slice(-30);
  const outDisplacements = withinDepth(displacements, (d) => d.index).slice(-40);
  const outKillZones = withinDepth(killZones, (k) => k.lastIndex).slice(-12);
  const outOpeningRanges = withinDepth(openingRanges, (o) => o.lastIndex).slice(-3);

  // 12) Chronological lifecycle event log -----------------------------------
  const eventLog: LifecycleLogEntry[] = [];
  const pushLog = (entity: EventLogEntity, refId: string, direction: Direction, phase: EventLogPhase, index: number, time: number, price: number, label: string) => {
    eventLog.push({ id: `${entity}-${refId}-${phase}-${index}`, entity, refId, direction, phase, index, time, price, label });
  };
  for (const e of outEvents) pushLog("structure", `${e.kind}-${e.index}`, e.direction, e.kind, e.index, e.time, e.price, `${e.kind} ${e.direction}`);
  for (const e of outInternalEvents) pushLog("internalStructure", `${e.kind}-${e.index}`, e.direction, e.kind, e.index, e.time, e.price, `Internal ${e.kind} ${e.direction}`);
  for (const z of outFvgs) {
    const entity: EventLogEntity = z.kind === "iFVG" ? "ifvg" : "fvg";
    for (const t of z.lifecycle) pushLog(entity, z.id, z.direction, t.phase, t.index, t.time, t.price, `${z.kind} ${z.direction} ${t.phase.replace("_", " ")}`);
  }
  for (const o of outObs) {
    const entity: EventLogEntity = o.kind === "Breaker" ? "breaker" : "orderBlock";
    for (const t of o.lifecycle) pushLog(entity, o.id, o.direction, t.phase, t.index, t.time, t.price, `${o.kind} ${o.direction} ${t.phase.replace("_", " ")}`);
    if (o.mitigationBlock && o.mitigationBlockIndex !== null) {
      pushLog("orderBlock", o.id, o.direction, "mitigated", o.mitigationBlockIndex, candles[o.mitigationBlockIndex]!.time, (o.top + o.bottom) / 2, `Mitigation block ${o.direction}`);
    }
  }
  for (const z of outSd) {
    for (const t of z.lifecycle) pushLog("supplyDemand", z.id, z.direction, t.phase, t.index, t.time, t.price, `${z.kind} ${t.phase.replace("_", " ")}`);
  }
  for (const l of outLiquidity) {
    for (const t of l.lifecycle) pushLog("liquidity", l.id, l.side === "buy" ? "bearish" : "bullish", t.phase, t.index, t.time, t.price, `${l.kind.replace("_", " ")} ${t.phase}`);
  }
  for (const d of outDisplacements) {
    pushLog("displacement", `disp-${d.index}`, d.direction, "displaced", d.index, d.time, d.body, `Displacement ${d.direction}`);
  }
  for (const i of outInducements) {
    pushLog("inducement", i.id, i.direction, "induced", i.sweepIndex, i.sweepTime, i.price, `Inducement swept @ ${i.price}`);
  }
  eventLog.sort((a, b) => a.index - b.index);

  return {
    swings: outSwings,
    internalSwings: outInternalSwings,
    events: outEvents,
    internalEvents: outInternalEvents,
    fvgs: outFvgs,
    orderBlocks: outObs,
    supplyDemand: outSd,
    liquidity: outLiquidity,
    inducements: outInducements,
    displacements: outDisplacements,
    killZones: outKillZones,
    openingRanges: outOpeningRanges,
    sessionLevels,
    previousLevels,
    dealingRange,
    oteZone,
    trend: trendOut,
    internalTrend: internalTrendOut,
    lastEvent: outEvents.length > 0 ? outEvents[outEvents.length - 1]! : null,
    lastInternalEvent: outInternalEvents.length > 0 ? outInternalEvents[outInternalEvents.length - 1]! : null,
    eventLog: eventLog.slice(-300),
    totals,
    options: opts,
    filtered: false,
  };
}

// ---------------------------------------------------------------------------
// Summaries & multi-timeframe
// ---------------------------------------------------------------------------

export function structureSummary(result: StructureResult) {
  const lastEvent = result.lastEvent;
  const activeFvgs = result.fvgs.filter((z) => !z.mitigated);
  const activeObs = result.orderBlocks.filter((o) => !o.mitigated);
  const sweeps = result.liquidity.filter((l) => l.sweptBy === "wick");
  const phaseCount = (list: Array<{ state: string }>, phase: string) => list.filter((x) => x.state === phase).length;
  return {
    trend: result.trend,
    internalTrend: result.internalTrend,
    lastEvent: lastEvent ? `${lastEvent.kind} ${lastEvent.direction} at ${lastEvent.price}` : null,
    lastEventKind: lastEvent?.kind ?? null,
    lastEventDirection: lastEvent?.direction ?? null,
    lastInternalEvent: result.lastInternalEvent ? `${result.lastInternalEvent.kind} ${result.lastInternalEvent.direction} at ${result.lastInternalEvent.price}` : null,
    premiumDiscount: result.dealingRange,
    oteZone: result.oteZone,
    activeFvgs: activeFvgs.length,
    partiallyMitigatedFvgs: phaseCount(result.fvgs, "partially_mitigated"),
    activeOrderBlocks: activeObs.length,
    partiallyMitigatedOrderBlocks: phaseCount(result.orderBlocks, "partially_mitigated"),
    mitigationBlocks: result.orderBlocks.filter((o) => o.mitigationBlock).length,
    activeSupplyDemand: result.supplyDemand.filter((z) => z.state === "active" || z.state === "partially_mitigated").length,
    liquidityVoids: result.fvgs.filter((z) => z.isVoid && z.state !== "invalidated").length,
    inducements: result.inducements.length,
    recentDisplacements: result.displacements.slice(-3).map((d) => ({ direction: d.direction, time: d.time, ratio: d.ratio })),
    previousLevels: result.previousLevels,
    sessionLevels: result.sessionLevels,
    openingRange: result.openingRanges[result.openingRanges.length - 1] ?? null,
    recentSweeps: sweeps.slice(-3).map((l) => ({ kind: l.kind, price: l.price, time: l.sweptTime })),
    counts: result.totals,
  };
}

export interface TimeframeStructure {
  timeframe: Timeframe;
  candles: number;
  result: StructureResult;
  summary: ReturnType<typeof structureSummary>;
}

export function analyzeMultiTimeframe(
  frames: { timeframe: Timeframe; candles: Candle[] }[],
  options: StructureOptions = {},
): {
  frames: TimeframeStructure[];
  alignment: "aligned_bullish" | "aligned_bearish" | "mixed" | "insufficient_data";
  detail: string;
} {
  const out: TimeframeStructure[] = frames.map((f) => {
    const result = analyzeStructure(f.candles, { ...options, timeframe: f.timeframe });
    return { timeframe: f.timeframe, candles: f.candles.length, result, summary: structureSummary(result) };
  });
  const valid = out.filter((f) => f.result.lastEvent !== null);
  if (valid.length === 0) {
    return { frames: out, alignment: "insufficient_data", detail: "Not enough confirmed structure events in the supplied history." };
  }
  const bull = valid.filter((f) => f.result.lastEvent?.direction === "bullish").length;
  const bear = valid.filter((f) => f.result.lastEvent?.direction === "bearish").length;
  let alignment: "aligned_bullish" | "aligned_bearish" | "mixed" | "insufficient_data" = "mixed";
  if (bull === valid.length) alignment = "aligned_bullish";
  else if (bear === valid.length) alignment = "aligned_bearish";
  const detail = valid.map((f) => `${f.timeframe}: ${f.result.trend}${f.result.lastEvent ? ` (${f.result.lastEvent.kind} ${f.result.lastEvent.direction})` : ""}`).join(" · ");
  return { frames: out, alignment, detail };
}
