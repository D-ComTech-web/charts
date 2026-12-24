import { describe, expect, it } from "vitest";
import type { Candle } from "@/lib/types";
import {
  computeVolumeProfile,
  hasUsableVolume,
  resolveVolumeProfileIndices,
  volumeProfileRangeMode,
  VOLUME_PROFILE_MESSAGES,
} from "./volume-profile";

function candles(rows: Array<Partial<Candle> & { time: number; high: number; low: number; close: number }>): Candle[] {
  return rows.map((r) => ({
    time: r.time,
    open: r.open ?? r.close,
    high: r.high,
    low: r.low,
    close: r.close,
    volume: r.volume ?? 0,
  }));
}

const fixture: Candle[] = candles([
  { time: 1, high: 12, low: 10, close: 11, volume: 100 },
  { time: 2, high: 13, low: 11, close: 12, volume: 100 },
  { time: 3, high: 14, low: 12, close: 13, volume: 200 },
]);

describe("volume profile", () => {
  it("distributes each candle's supplied volume across the price bins it spans", () => {
    const profile = computeVolumeProfile(fixture, { startIndex: 0, endIndex: 2, rows: 4, valueAreaPercent: 70 });
    expect(profile.supported).toBe(true);
    expect(profile.bins.map((b) => Number(b.volume.toFixed(6)))).toEqual([50, 100, 150, 100]);
    expect(profile.totalVolume).toBeCloseTo(400, 8);
    expect(profile.maxBinVolume).toBeCloseTo(150, 8);
  });

  it("computes POC, value area high/low and HVN/LVN deterministically", () => {
    const profile = computeVolumeProfile(fixture, { startIndex: 0, endIndex: 2, rows: 4, valueAreaPercent: 70 });
    expect(profile.pocPrice).toBeCloseTo(12.5, 8);
    expect(profile.val).toBeCloseTo(11, 8);
    expect(profile.vah).toBeCloseTo(14, 8);
    expect(profile.valueAreaVolume).toBeCloseTo(350, 8);
    expect(profile.bins.map((b) => b.inValueArea)).toEqual([false, true, true, true]);
    expect(profile.bins.map((b) => b.kind)).toEqual(["lvn", "normal", "hvn", "normal"]);
    expect(profile.hvn).toHaveLength(1);
    expect(profile.hvn[0]!.priceLow).toBeCloseTo(12, 8);
    expect(profile.hvn[0]!.priceHigh).toBeCloseTo(13, 8);
    expect(profile.lvn).toHaveLength(1);
    expect(profile.lvn[0]!.priceLow).toBeCloseTo(10, 8);
    expect(profile.lvn[0]!.priceHigh).toBeCloseTo(11, 8);

    const again = computeVolumeProfile(fixture, { startIndex: 0, endIndex: 2, rows: 4, valueAreaPercent: 70 });
    expect(again).toEqual(profile);
  });

  it("keeps POC inside the value area and the value area boundary ordered", () => {
    const profile = computeVolumeProfile(fixture, { startIndex: 0, endIndex: 2, rows: 4, valueAreaPercent: 50 });
    expect(profile.pocPrice!).toBeGreaterThanOrEqual(profile.val!);
    expect(profile.pocPrice!).toBeLessThanOrEqual(profile.vah!);
    expect(profile.valueAreaVolume).toBeGreaterThanOrEqual((profile.totalVolume * 50) / 100);
  });

  it("reports unsupported when the range carries no supplied volume", () => {
    const zeroVolume = candles([{ time: 1, high: 12, low: 10, close: 11, volume: 0 }]);
    const profile = computeVolumeProfile(zeroVolume, { startIndex: 0, endIndex: 0, rows: 10 });
    expect(profile.supported).toBe(false);
    expect(profile.reason).toBe("no-volume");
    expect(profile.bins).toEqual([]);
    expect(profile.pocPrice).toBeNull();
    expect(profile.vah).toBeNull();
    expect(profile.val).toBeNull();
    expect(VOLUME_PROFILE_MESSAGES["no-volume"]).toMatch(/not supplied/i);
    expect(hasUsableVolume(zeroVolume)).toBe(false);
  });

  it("treats missing, negative or non-finite volume as unsupported instead of inventing it", () => {
    const missing = candles([{ time: 1, high: 12, low: 10, close: 11, volume: Number.NaN }]);
    const negative = candles([{ time: 1, high: 12, low: 10, close: 11, volume: -5 }]);
    expect(computeVolumeProfile(missing).reason).toBe("no-volume");
    expect(computeVolumeProfile(negative).reason).toBe("no-volume");
    expect(computeVolumeProfile([]).reason).toBe("empty-range");
    expect(computeVolumeProfile(fixture, { startIndex: 10, endIndex: 20 }).reason).toBe("invalid-range");
  });

  it("handles a flat price range without inventing a spread", () => {
    const flat = candles([{ time: 1, high: 10, low: 10, close: 10, volume: 25 }]);
    const profile = computeVolumeProfile(flat, { rows: 24 });
    expect(profile.supported).toBe(true);
    expect(profile.bins).toHaveLength(1);
    expect(profile.pocPrice).toBe(10);
    expect(profile.vah).toBe(10);
    expect(profile.val).toBe(10);
    expect(profile.hvn).toHaveLength(1);
  });

  it("respects the selected index range", () => {
    const recent = computeVolumeProfile(fixture, { startIndex: 2, endIndex: 2, rows: 4, valueAreaPercent: 70 });
    expect(recent.supported).toBe(true);
    expect(recent.totalVolume).toBeCloseTo(200, 8);
    expect(recent.pocPrice).toBeCloseTo(12.75, 8);
    expect(recent.val).toBeCloseTo(12.5, 8);
    expect(recent.vah).toBeCloseTo(14, 8);
  });
});

describe("volume profile range selection", () => {
  it("maps numeric rangeMode parameters", () => {
    expect(volumeProfileRangeMode(undefined)).toBe("visible");
    expect(volumeProfileRangeMode(0)).toBe("visible");
    expect(volumeProfileRangeMode(1)).toBe("fixed");
    expect(volumeProfileRangeMode(2)).toBe("anchored");
  });

  it("resolves visible, fixed and anchored ranges", () => {
    expect(resolveVolumeProfileIndices({ mode: "visible", startPercent: 0, endPercent: 100, length: 10, visibleFrom: 3.2, visibleTo: 7.8 })).toEqual({
      startIndex: 3,
      endIndex: 8,
    });
    expect(resolveVolumeProfileIndices({ mode: "visible", startPercent: 0, endPercent: 100, length: 10 })).toEqual({ startIndex: 0, endIndex: 9 });
    expect(resolveVolumeProfileIndices({ mode: "fixed", startPercent: 60, endPercent: 100, length: 11 })).toEqual({ startIndex: 6, endIndex: 10 });
    expect(resolveVolumeProfileIndices({ mode: "fixed", startPercent: 80, endPercent: 20, length: 11 })).toEqual({ startIndex: 2, endIndex: 8 });
    expect(resolveVolumeProfileIndices({ mode: "anchored", startPercent: 70, endPercent: 100, length: 11 })).toEqual({ startIndex: 7, endIndex: 10 });
    expect(resolveVolumeProfileIndices({ mode: "visible", startPercent: 0, endPercent: 100, length: 0 })).toEqual({ startIndex: 0, endIndex: -1 });
  });

  it("clamps visible range indices to loaded bars", () => {
    expect(resolveVolumeProfileIndices({ mode: "visible", startPercent: 0, endPercent: 100, length: 5, visibleFrom: -4, visibleTo: 99 })).toEqual({
      startIndex: 0,
      endIndex: 4,
    });
  });
});
