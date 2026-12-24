import type { Candle, ProviderId, Timeframe } from "../types";
import { timeframeSeconds } from "../types";

export interface DataQualityReport {
  provider?: ProviderId;
  inputCount: number;
  outputCount: number;
  invalidDropped: number;
  duplicatesRemoved: number;
  outOfOrderFixed: number;
  gapsDetected: number;
  volumeAvailable: boolean;
  delayed: boolean;
  synthetic: boolean;
  lastCandleTime: number | null;
  isStale: boolean;
  checks: string[];
}

export interface ValidateCandleOptions {
  provider?: ProviderId;
  timeframe?: Timeframe;
  delayed?: boolean;
  synthetic?: boolean;
  now?: number;
  /** True when the provider exposes real volume. When false every candle is annotated volumeAvailable=false. */
  volumeReported?: boolean;
}

function isValidCandle(c: Candle): boolean {
  if (![c.time, c.open, c.high, c.low, c.close, c.volume].every(Number.isFinite)) return false;
  if (c.time <= 0) return false;
  if (![c.open, c.high, c.low, c.close].every((p) => p > 0)) return false;
  if (c.high < c.low) return false;
  if (c.high < Math.max(c.open, c.close) - 1e-9) return false;
  if (c.low > Math.min(c.open, c.close) + 1e-9) return false;
  return true;
}

function isGap(prevTime: number, nextTime: number, timeframe: Timeframe | undefined): boolean {
  const diff = nextTime - prevTime;
  if (diff <= 0) return false;
  if (!timeframe) return false;
  const step = timeframeSeconds(timeframe);
  if (step <= 14400) return diff > step * 1.5;
  if (timeframe === "1d") return diff > 4 * 86400;
  if (timeframe === "1w") return diff > 15 * 86400;
  return diff > 62 * 86400;
}

/**
 * Validate, sort, de-duplicate and annotate provider candles.
 * Invalid rows are dropped (never repaired), gaps are flagged and each candle carries provenance.
 */
export function validateCandleSequence(raw: Candle[], opts: ValidateCandleOptions = {}): { candles: Candle[]; report: DataQualityReport } {
  const provider = opts.provider;
  const volumeReported = opts.volumeReported ?? true;
  const checks: string[] = [];
  let invalidDropped = 0;
  let outOfOrderFixed = 0;
  let duplicatesRemoved = 0;

  const valid: Candle[] = [];
  let prevTime = -Infinity;
  for (const c of raw) {
    if (!isValidCandle(c)) {
      invalidDropped += 1;
      continue;
    }
    if (c.time < prevTime) outOfOrderFixed += 1;
    prevTime = c.time;
    valid.push(c);
  }

  const hadOrderIssues = outOfOrderFixed > 0;
  const sorted = hadOrderIssues ? valid.slice().sort((a, b) => a.time - b.time) : valid.slice();

  const deduped: Candle[] = [];
  for (const c of sorted) {
    const last = deduped[deduped.length - 1];
    if (last && last.time === c.time) {
      duplicatesRemoved += 1;
      deduped[deduped.length - 1] = c;
    } else {
      deduped.push(c);
    }
  }

  let gapsDetected = 0;
  const candles: Candle[] = deduped.map((c, i) => {
    const prev = deduped[i - 1];
    const gap = prev ? isGap(prev.time, c.time, opts.timeframe) : false;
    if (gap) gapsDetected += 1;
    const volumeAvailable = volumeReported && c.volumeAvailable !== false;
    return {
      ...c,
      volume: volumeAvailable ? c.volume : 0,
      volumeAvailable,
      ...(provider ? { source: provider } : {}),
      ...(opts.delayed ? { delayed: true } : {}),
      ...(opts.synthetic ? { synthetic: true } : {}),
      ...(gap ? { gap: true } : {}),
    };
  });

  const last = candles[candles.length - 1];
  const nowSec = Math.floor((opts.now ?? Date.now()) / 1000);
  let isStale = false;
  if (last && opts.timeframe) {
    const step = timeframeSeconds(opts.timeframe);
    const tolerance = step <= 14400 ? step * 3 : step * 4;
    isStale = nowSec - last.time > tolerance + step;
  }

  if (invalidDropped > 0) checks.push(`${invalidDropped} invalid candle(s) dropped`);
  if (duplicatesRemoved > 0) checks.push(`${duplicatesRemoved} duplicate timestamp(s) removed`);
  if (outOfOrderFixed > 0) checks.push("out-of-order candles sorted ascending");
  if (gapsDetected > 0) checks.push(`${gapsDetected} gap(s) detected`);
  if (opts.synthetic) checks.push("synthetic DEMO data — not real market prices");
  if (opts.delayed) checks.push("delayed source");
  if (last && last.volumeAvailable === false) checks.push("volume not reported by source");
  if (checks.length === 0) checks.push("OHLC consistency checks passed");

  return {
    candles,
    report: {
      provider,
      inputCount: raw.length,
      outputCount: candles.length,
      invalidDropped,
      duplicatesRemoved,
      outOfOrderFixed,
      gapsDetected,
      volumeAvailable: volumeReported && candles.length > 0 && candles.every((c) => c.volumeAvailable !== false),
      delayed: Boolean(opts.delayed),
      synthetic: Boolean(opts.synthetic),
      lastCandleTime: last?.time ?? null,
      isStale,
      checks,
    },
  };
}

export type LiveMergeAction = "append" | "update" | "finalize" | "ignore";

export interface LiveMergeResult {
  candles: Candle[];
  action: LiveMergeAction;
  /** True when the previous bar was finalized by this update. */
  finalizedPrevious: boolean;
}

export interface LiveMergeOptions {
  /**
   * `snapshot` — the source sent the complete current OHLCV bar (Binance kline, Deriv ohlc).
   * `tick` — the source sent a single price (Twelve Data price stream).
   */
  mode?: "snapshot" | "tick";
  now?: number;
}

/**
 * Apply one live update to a candle buffer.
 * - out-of-order (older) updates are ignored
 * - duplicates for the current bar replace/merge it (never duplicate the row)
 * - finalized bars are immutable
 * - a new bar finalizes the previous one
 */
export function mergeLiveCandle(candles: Candle[], incoming: Candle, options: LiveMergeOptions = {}): LiveMergeResult {
  const mode = options.mode ?? "snapshot";
  const nowMs = options.now ?? Date.now();
  if (candles.length === 0) {
    return {
      candles: [{ ...incoming, closed: Boolean(incoming.closed), updatedAt: nowMs }],
      action: "append",
      finalizedPrevious: false,
    };
  }
  const last = candles[candles.length - 1]!;

  if (incoming.time < last.time) {
    return { candles, action: "ignore", finalizedPrevious: false };
  }

  if (incoming.time === last.time) {
    if (last.closed) return { candles, action: "ignore", finalizedPrevious: false };
    const merged: Candle =
      mode === "tick"
        ? {
            ...last,
            high: Math.max(last.high, incoming.high),
            low: Math.min(last.low, incoming.low),
            close: incoming.close,
            closed: Boolean(incoming.closed),
            updatedAt: nowMs,
            volumeAvailable: last.volumeAvailable ?? incoming.volumeAvailable,
          }
        : {
            ...last,
            open: incoming.open,
            high: incoming.high,
            low: incoming.low,
            close: incoming.close,
            volume: incoming.volumeAvailable === false ? last.volume : incoming.volume,
            volumeAvailable: incoming.volumeAvailable ?? last.volumeAvailable,
            closed: Boolean(incoming.closed ?? last.closed),
            updatedAt: nowMs,
            source: incoming.source ?? last.source,
            delayed: incoming.delayed ?? last.delayed,
            synthetic: incoming.synthetic ?? last.synthetic,
          };
    const next = candles.slice();
    next[next.length - 1] = merged;
    const finalized = !last.closed && Boolean(merged.closed);
    return { candles: next, action: finalized ? "finalize" : "update", finalizedPrevious: false };
  }

  // incoming.time > last.time: finalize the previous bar and append the new one.
  const next = candles.slice();
  if (!last.closed) next[next.length - 1] = { ...last, closed: true };
  next.push({
    ...incoming,
    closed: Boolean(incoming.closed),
    updatedAt: nowMs,
  });
  return { candles: next, action: "append", finalizedPrevious: true };
}

/** Build a candle update from a single price tick and apply it to the buffer. */
export function applyTickToCandles(
  candles: Candle[],
  tick: { price: number; time: number },
  timeframeSecondsValue: number,
  options: { now?: number } = {},
): LiveMergeResult {
  if (!Number.isFinite(tick.price) || tick.price <= 0 || !Number.isFinite(tick.time)) {
    return { candles, action: "ignore", finalizedPrevious: false };
  }
  if (timeframeSecondsValue <= 0 || candles.length === 0) {
    const step = timeframeSecondsValue > 0 ? timeframeSecondsValue : 60;
    const time = Math.floor(tick.time / step) * step;
    return mergeLiveCandle(
      candles,
      {
        time,
        open: tick.price,
        high: tick.price,
        low: tick.price,
        close: tick.price,
        volume: 0,
        volumeAvailable: false,
      },
      { mode: "tick", now: options.now },
    );
  }
  const last = candles[candles.length - 1]!;
  const bucket = Math.floor(tick.time / timeframeSecondsValue) * timeframeSecondsValue;
  if (bucket < last.time) return { candles, action: "ignore", finalizedPrevious: false };
  const base: Candle =
    bucket === last.time
      ? { ...last, high: Math.max(last.high, tick.price), low: Math.min(last.low, tick.price), close: tick.price, closed: false }
      : {
          time: bucket,
          open: tick.price,
          high: tick.price,
          low: tick.price,
          close: tick.price,
          volume: 0,
          volumeAvailable: false,
          closed: false,
        };
  return mergeLiveCandle(candles, base, { mode: "tick", now: options.now });
}

/**
 * Merge a fresh REST candle page with the live-updated cache so polling never rolls the
 * live tail backwards. Live-touched bars are identified by `updatedAt`.
 */
export function mergeCandleHistory(existing: Candle[] | undefined, fresh: Candle[]): Candle[] {
  if (!existing || existing.length === 0) return fresh;
  if (fresh.length === 0) return existing;
  const existingLast = existing[existing.length - 1]!;
  const freshLast = fresh[fresh.length - 1]!;
  if (existingLast.time < freshLast.time) return fresh;
  if (existingLast.time > freshLast.time) {
    const merged = fresh.slice();
    for (const c of existing) {
      if (c.time > freshLast.time) merged.push(c);
    }
    return merged;
  }
  // Same last timestamp: keep the live-updated bar when it has been touched more recently.
  const merged = fresh.slice();
  const liveTouched = existingLast.updatedAt !== undefined;
  if (liveTouched && (freshLast.updatedAt === undefined || existingLast.updatedAt! >= freshLast.updatedAt)) {
    merged[merged.length - 1] = existingLast;
  }
  return merged;
}

function sameCandle(a: Candle, b: Candle): boolean {
  return (
    a.time === b.time &&
    a.open === b.open &&
    a.high === b.high &&
    a.low === b.low &&
    a.close === b.close &&
    a.volume === b.volume &&
    Boolean(a.closed) === Boolean(b.closed)
  );
}

export interface CandleDiff {
  /** True when the chart series must be fully replaced with setData. */
  reset: boolean;
  /** Candles to apply with series.update() in order. */
  updates: Candle[];
}

/** Compute the minimal incremental tail update between two candle buffers. */
export function diffCandles(prev: Candle[], next: Candle[]): CandleDiff {
  if (prev.length === 0) return { reset: true, updates: [] };
  if (next.length < prev.length) return { reset: true, updates: [] };
  for (let i = 0; i < prev.length - 1; i++) {
    if (!sameCandle(prev[i]!, next[i]!)) return { reset: true, updates: [] };
  }
  const lastPrev = prev[prev.length - 1]!;
  const lastNext = next[prev.length - 1]!;
  if (next.length === prev.length) {
    if (sameCandle(lastPrev, lastNext)) return { reset: false, updates: [] };
    return { reset: false, updates: [lastNext] };
  }
  // Next has at least one new bar: update from the (possibly finalized) previous last bar onwards.
  const updates = next.slice(prev.length - 1);
  return { reset: false, updates };
}
