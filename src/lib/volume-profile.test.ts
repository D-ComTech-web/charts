import { describe, expect, it } from "vitest";
import { computeVolumeProfile, profileLevels, selectProfileCandles } from "./volume-profile";
import type { Candle } from "./types";

function bar(time: number, low: number, high: number, volume: number, close = (low + high) / 2): Candle {
  return { time, open: close, high, low, close, volume };
}

describe("selectProfileCandles", () => {
  const candles = Array.from({ length: 10 }, (_, i) => bar(1_700_000_000 + i * 3600, 100, 101, 10));

  it("uses the last N bars in fixed mode", () => {
    const picked = selectProfileCandles(candles, { mode: "fixed", fixedBars: 3 });
    expect(picked).toHaveLength(3);
    expect(picked[2]!.time).toBe(candles[9]!.time);
  });

  it("uses the current UTC day in session mode", () => {
    const dayStart = Math.floor(candles[9]!.time / 86400) * 86400;
    const picked = selectProfileCandles(candles, { mode: "session", fixedBars: 150 });
    expect(picked.length).toBeGreaterThan(0);
    expect(picked.every((c) => c.time >= dayStart)).toBe(true);
  });

  it("uses the visible logical range when supplied", () => {
    const picked = selectProfileCandles(candles, { mode: "visible", fixedBars: 150 }, { from: 2, to: 4.6 });
    expect(picked.map((c) => c.time)).toEqual([candles[2]!.time, candles[3]!.time, candles[4]!.time, candles[5]!.time]);
  });

  it("falls back to all candles when no range is available in visible mode", () => {
    expect(selectProfileCandles(candles, { mode: "visible", fixedBars: 150 }, null)).toHaveLength(10);
    expect(selectProfileCandles([], { mode: "visible", fixedBars: 150 })).toEqual([]);
  });
});

describe("computeVolumeProfile", () => {
  it("distributes volume across rows, conserves total volume and finds POC and value area", () => {
    // Range 100–110 in 10 rows of $1. Volume is concentrated in rows 104–105 and 105–106.
    const candles = [bar(0, 100, 101, 10), bar(3600, 104, 106, 100, 105), bar(7200, 109, 110, 10)];
    const profile = computeVolumeProfile(candles, { rows: 10, valueAreaPct: 70 });
    expect(profile.hasVolume).toBe(true);
    expect(profile.rows).toHaveLength(10);
    expect(profile.totalVolume).toBe(120);
    expect(profile.rows.reduce((s, r) => s + r.volume, 0)).toBeCloseTo(120, 9);
    expect(profile.maxVolume).toBeCloseTo(50, 9);
    // Tie between rows 4 and 5 resolves to the lower row.
    expect(profile.poc).toBeCloseTo(104.5, 9);
    expect(profile.val).toBeCloseTo(104, 9);
    expect(profile.vah).toBeCloseTo(106, 9);
    const inVa = profile.rows.filter((r) => r.inValueArea);
    expect(inVa.reduce((s, r) => s + r.volume, 0)).toBeGreaterThanOrEqual(120 * 0.7);
    expect(profile.rows.filter((r) => r.isPoc)).toHaveLength(1);
    expect(profile.priceLow).toBe(100);
    expect(profile.priceHigh).toBe(110);
    expect(profile.bars).toBe(3);
  });

  it("expands the value area until the requested share of volume is covered", () => {
    const candles = Array.from({ length: 5 }, (_, i) => bar(i, 100 + i, 100 + i + 1, 10 + i * 10));
    const profile = computeVolumeProfile(candles, { rows: 5, valueAreaPct: 95 });
    const inVa = profile.rows.filter((r) => r.inValueArea).reduce((s, r) => s + r.volume, 0);
    expect(inVa).toBeGreaterThanOrEqual(profile.totalVolume * 0.95 - 1e-9);
  });

  it("returns hasVolume false instead of fabricating volume when all volumes are zero", () => {
    const candles = [bar(0, 100, 101, 0), bar(3600, 102, 103, 0)];
    const profile = computeVolumeProfile(candles, { rows: 10 });
    expect(profile.hasVolume).toBe(false);
    expect(profile.rows).toEqual([]);
    expect(profile.poc).toBeNull();
    expect(profile.totalVolume).toBe(0);
    expect(profile.bars).toBe(2);
    expect(profileLevels(profile)).toEqual([]);
    expect(profile.priceHigh).toBe(103);
    expect(profile.priceLow).toBe(100);
  });

  it("handles empty input and ignores invalid candles", () => {
    expect(computeVolumeProfile([]).hasVolume).toBe(false);
    const withInvalid: Candle[] = [
      { time: 0, open: 10, high: Number.NaN, low: 9, close: 10, volume: 5 },
      bar(60, 10, 11, 5),
    ];
    const profile = computeVolumeProfile(withInvalid, { rows: 6 });
    expect(profile.hasVolume).toBe(true);
    expect(profile.bars).toBe(1);
    expect(profile.totalVolume).toBe(5);
  });

  it("handles a flat price range as a single row", () => {
    const candles = [
      { time: 0, open: 100, high: 100, low: 100, close: 100, volume: 4 },
      { time: 60, open: 100, high: 100, low: 100, close: 100, volume: 6 },
    ];
    const profile = computeVolumeProfile(candles, { rows: 24 });
    expect(profile.hasVolume).toBe(true);
    expect(profile.rows).toHaveLength(1);
    expect(profile.poc).toBe(100);
    expect(profile.vah).toBe(100);
    expect(profile.val).toBe(100);
    expect(profile.totalVolume).toBe(10);
  });

  it("clamps row counts and value-area percentages to safe ranges", () => {
    const candles = [bar(0, 100, 110, 50)];
    const profile = computeVolumeProfile(candles, { rows: 1, valueAreaPct: 10 });
    expect(profile.rows.length).toBeGreaterThanOrEqual(4);
    const inVa = profile.rows.filter((r) => r.inValueArea).reduce((s, r) => s + r.volume, 0);
    expect(inVa).toBeGreaterThanOrEqual(profile.totalVolume * 0.5 - 1e-9);
  });

  it("reports POC, VAH and VAL levels in order", () => {
    const profile = computeVolumeProfile([bar(0, 100, 110, 50)], { rows: 10 });
    const levels = profileLevels(profile);
    expect(levels.map((l) => l.key)).toEqual(["POC", "VAH", "VAL"]);
    expect(levels[1]!.price).toBeGreaterThanOrEqual(levels[2]!.price);
  });
});
