import { describe, expect, it } from "vitest";
import type { Candle } from "../types";
import { applyTickToCandles, diffCandles, mergeCandleHistory, mergeLiveCandle, validateCandleSequence } from "./quality";

const c = (time: number, open: number, close: number, extra: Partial<Candle> = {}): Candle => ({
  time,
  open,
  high: Math.max(open, close),
  low: Math.min(open, close),
  close,
  volume: 10,
  ...extra,
});

const T = 1_700_000_000;

describe("validateCandleSequence", () => {
  it("sorts ascending, removes duplicates and drops invalid OHLC rows", () => {
    const raw = [
      c(T + 120, 10, 12),
      c(T + 60, 11, 10),
      c(T + 60, 11, 13),
      { ...c(T + 180, 12, 13), high: 1 }, // invalid: high below open/close
      { ...c(T + 240, 12, 13), close: Number.NaN },
    ];
    const { candles, report } = validateCandleSequence(raw, { provider: "binance", timeframe: "1m", now: (T + 300) * 1000 });
    expect(report.inputCount).toBe(5);
    expect(report.invalidDropped).toBe(2);
    expect(report.duplicatesRemoved).toBe(1);
    expect(report.outOfOrderFixed).toBeGreaterThan(0);
    expect(candles.map((x) => x.time)).toEqual([T + 60, T + 120]);
    expect(candles[0]!.close).toBe(13);
    expect(candles.every((x) => x.source === "binance")).toBe(true);
    expect(report.outputCount).toBe(2);
    expect(report.checks.some((m) => m.includes("invalid"))).toBe(true);
  });

  it("detects gaps and flags the bar after the gap", () => {
    const raw = [c(T, 10, 11), c(T + 60, 11, 12), c(T + 600, 12, 13)];
    const { candles, report } = validateCandleSequence(raw, { timeframe: "1m", now: (T + 660) * 1000 });
    expect(report.gapsDetected).toBe(1);
    expect(candles[2]!.gap).toBe(true);
    expect(candles[1]!.gap).toBeUndefined();
  });

  it("does not flag normal weekend gaps on daily candles", () => {
    const raw = [c(T, 10, 11), c(T + 3 * 86400, 11, 12)];
    const { report } = validateCandleSequence(raw, { timeframe: "1d" });
    expect(report.gapsDetected).toBe(0);
  });

  it("never fabricates volume: unavailable volume is zeroed and flagged", () => {
    const raw = [c(T, 10, 11, { volume: 0, volumeAvailable: false }), c(T + 60, 11, 12, { volume: 55 })];
    const { candles, report } = validateCandleSequence(raw, { provider: "deriv", timeframe: "1m", volumeReported: false });
    expect(candles[1]!.volume).toBe(0);
    expect(candles.every((x) => x.volumeAvailable === false)).toBe(true);
    expect(report.volumeAvailable).toBe(false);
    expect(report.checks).toContain("volume not reported by source");
  });

  it("labels delayed and synthetic sources", () => {
    const { candles, report } = validateCandleSequence([c(T, 10, 11)], { provider: "yahoo", delayed: true });
    expect(candles[0]!.delayed).toBe(true);
    expect(report.delayed).toBe(true);
    const synthetic = validateCandleSequence([c(T, 10, 11)], { provider: "yahoo", synthetic: true });
    expect(synthetic.candles[0]!.synthetic).toBe(true);
    expect(synthetic.report.checks.some((m) => m.includes("synthetic data"))).toBe(true);
  });

  it("flags stale data when the last bar is far behind now", () => {
    const fresh = validateCandleSequence([c(T, 10, 11)], { timeframe: "1h", now: (T + 3600) * 1000 });
    expect(fresh.report.isStale).toBe(false);
    const old = validateCandleSequence([c(T, 10, 11)], { timeframe: "1h", now: (T + 10 * 3600) * 1000 });
    expect(old.report.isStale).toBe(true);
  });
});

describe("mergeLiveCandle", () => {
  it("updates the current bar without duplicating it", () => {
    const base = [c(T, 10, 11)];
    const update = { ...c(T, 10, 13), high: 14, low: 9, volume: 25 };
    const res = mergeLiveCandle(base, update, { now: 1000 });
    expect(res.action).toBe("update");
    expect(res.candles).toHaveLength(1);
    expect(res.candles[0]).toMatchObject({ open: 10, close: 13, high: 14, low: 9, volume: 25, updatedAt: 1000 });
    expect(base[0]!.close).toBe(11); // immutable input
  });

  it("finalizes the previous bar and appends a new one", () => {
    const base = [c(T, 10, 11)];
    const next = mergeLiveCandle(base, c(T + 3600, 11, 12), { now: 2000 });
    expect(next.action).toBe("append");
    expect(next.finalizedPrevious).toBe(true);
    expect(next.candles).toHaveLength(2);
    expect(next.candles[0]!.closed).toBe(true);
    expect(next.candles[1]!.closed).toBe(false);
  });

  it("marks a bar finalized when the source closes it", () => {
    const base = [c(T, 10, 11)];
    const res = mergeLiveCandle(base, { ...c(T, 10, 11.5), closed: true, volume: 20 }, { now: 1500 });
    expect(res.action).toBe("finalize");
    expect(res.candles[0]!.closed).toBe(true);
    expect(res.candles[0]!.close).toBe(11.5);
  });

  it("ignores updates to bars that are already finalized", () => {
    const base = [{ ...c(T, 10, 11), closed: true }];
    const res = mergeLiveCandle(base, c(T, 10, 99), { now: 2000 });
    expect(res.action).toBe("ignore");
    expect(res.candles[0]!.close).toBe(11);
  });

  it("ignores out-of-order updates for older bars", () => {
    const base = [c(T, 10, 11), c(T + 3600, 11, 12)];
    const res = mergeLiveCandle(base, c(T, 10, 50), { now: 2000 });
    expect(res.action).toBe("ignore");
    expect(res.candles).toBe(base);
  });

  it("merges ticks without inventing volume", () => {
    const base = [{ ...c(T, 10, 11), volume: 42, volumeAvailable: true }];
    const tick = { ...c(T, 11, 12.5), high: 12.5, low: 11, volume: 0, volumeAvailable: false };
    const res = mergeLiveCandle(base, tick, { mode: "tick", now: 3000 });
    expect(res.action).toBe("update");
    expect(res.candles[0]).toMatchObject({ open: 10, high: 12.5, low: 10, close: 12.5, volume: 42, volumeAvailable: true });
  });
});

describe("applyTickToCandles", () => {
  const A = Math.floor(T / 3600) * 3600;
  it("updates the active bucket and rolls over when the timeframe boundary passes", () => {
    const base = [c(A, 10, 11, { volumeAvailable: true })];
    const first = applyTickToCandles(base, { price: 12, time: A + 30 }, 3600, { now: 1000 });
    expect(first.action).toBe("update");
    expect(first.candles[0]).toMatchObject({ high: 12, close: 12, open: 10, volume: 10 });
    const second = applyTickToCandles(first.candles, { price: 9, time: A + 3600 + 5 }, 3600, { now: 2000 });
    expect(second.action).toBe("append");
    expect(second.finalizedPrevious).toBe(true);
    expect(second.candles).toHaveLength(2);
    expect(second.candles[1]).toMatchObject({ time: A + 3600, open: 9, close: 9, volume: 0, volumeAvailable: false });
  });

  it("ignores late ticks from an older bucket", () => {
    const base = [c(A + 3600, 10, 11)];
    const res = applyTickToCandles(base, { price: 5, time: A + 10 }, 3600, { now: 1000 });
    expect(res.action).toBe("ignore");
    expect(res.candles).toBe(base);
  });

  it("rejects invalid tick prices", () => {
    const base = [c(A, 10, 11)];
    const res = applyTickToCandles(base, { price: Number.NaN, time: A }, 3600);
    expect(res.action).toBe("ignore");
  });
});

describe("mergeCandleHistory", () => {
  it("keeps a live-appended bar that a polled REST response does not know about yet", () => {
    const existing = [c(T, 10, 11), c(T + 3600, 11, 12, { updatedAt: 5000 })];
    const fresh = [c(T, 10, 11), c(T + 3600, 11, 11.5)];
    const merged = mergeCandleHistory(existing, fresh);
    expect(merged).toHaveLength(2);
    expect(merged[1]!.close).toBe(12);
    expect(merged[1]!.updatedAt).toBe(5000);
  });

  it("keeps a live-touched last bar over a stale REST snapshot", () => {
    const existing = [c(T, 10, 13, { updatedAt: 9000 })];
    const fresh = [c(T, 10, 11)];
    expect(mergeCandleHistory(existing, fresh)[0]!.close).toBe(13);
  });

  it("accepts a fresher REST page", () => {
    const existing = [c(T, 10, 11)];
    const fresh = [c(T, 10, 11), c(T + 3600, 11, 12)];
    expect(mergeCandleHistory(existing, fresh)).toEqual(fresh);
  });
});

describe("diffCandles", () => {
  it("returns only the tail when a bar is appended", () => {
    const prev = [c(T, 10, 11), c(T + 60, 11, 12)];
    const next = [c(T, 10, 11), { ...c(T + 60, 11, 12), closed: true }, c(T + 120, 12, 13)];
    const diff = diffCandles(prev, next);
    expect(diff.reset).toBe(false);
    expect(diff.updates.map((x) => x.time)).toEqual([T + 60, T + 120]);
  });

  it("returns just the last bar when it changes in place", () => {
    const prev = [c(T, 10, 11), c(T + 60, 11, 12)];
    const next = [c(T, 10, 11), c(T + 60, 11, 15)];
    const diff = diffCandles(prev, next);
    expect(diff.reset).toBe(false);
    expect(diff.updates).toHaveLength(1);
    expect(diff.updates[0]!.close).toBe(15);
  });

  it("requests a reset when history changes or shrinks", () => {
    const prev = [c(T, 10, 11), c(T + 60, 11, 12)];
    expect(diffCandles(prev, [c(T + 60, 11, 12)]).reset).toBe(true);
    expect(diffCandles(prev, [c(T, 10, 99), c(T + 60, 11, 12)]).reset).toBe(true);
    expect(diffCandles([], prev).reset).toBe(true);
  });
});
