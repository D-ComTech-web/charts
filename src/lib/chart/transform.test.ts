import { describe, expect, it } from "vitest";
import type { Candle } from "@/lib/types";
import { chartSourceCandles, isOhlcChartType, renkoBrickSize, toHeikinAshi, toRenko } from "./transform";

function candle(time: number, open: number, high: number, low: number, close: number, volume = 10): Candle {
  return { time, open, high, low, close, volume };
}

describe("toHeikinAshi", () => {
  it("computes HA open/close/high/low from prior HA values", () => {
    const src = [candle(60, 10, 13, 9, 12), candle(120, 12, 15, 11, 14)];
    const ha = toHeikinAshi(src);
    // bar 1: close = (10+13+9+12)/4 = 11, open = (10+12)/2 = 11
    expect(ha[0]!.close).toBeCloseTo(11, 10);
    expect(ha[0]!.open).toBeCloseTo(11, 10);
    expect(ha[0]!.high).toBe(13);
    expect(ha[0]!.low).toBe(9);
    // bar 2: close = (12+15+11+14)/4 = 13, open = (11+11)/2 = 11
    expect(ha[1]!.close).toBeCloseTo(13, 10);
    expect(ha[1]!.open).toBeCloseTo(11, 10);
    expect(ha[1]!.high).toBe(15);
    expect(ha[1]!.low).toBe(11);
  });

  it("preserves timestamps and volume", () => {
    const src = [candle(60, 10, 13, 9, 12, 42), candle(120, 12, 15, 11, 14, 7)];
    const ha = toHeikinAshi(src);
    expect(ha.map((c) => c.time)).toEqual([60, 120]);
    expect(ha.map((c) => c.volume)).toEqual([42, 7]);
  });
});

describe("toRenko", () => {
  it("emits bricks only on full brick-size moves and reverses symmetrically", () => {
    const brickSize = 10;
    const closes = [100, 105, 111, 109, 99, 88, 99, 111];
    const src = closes.map((close, i) => candle(i * 60, close, close + 1, close - 1, close, 20));
    const bricks = toRenko(src, brickSize);

    expect(bricks).toHaveLength(5);
    // 100 -> 110 (up), 110 -> 100 (down), 100 -> 90 (down), 90 -> 100 (up), 100 -> 110 (up)
    expect(bricks.map((b) => [b.open, b.close])).toEqual([
      [100, 110],
      [110, 100],
      [100, 90],
      [90, 100],
      [100, 110],
    ]);
    // Every brick is a full, wick-less body.
    for (const b of bricks) {
      expect(Math.abs(b.close - b.open)).toBeCloseTo(brickSize, 8);
      expect(b.high).toBe(Math.max(b.open, b.close));
      expect(b.low).toBe(Math.min(b.open, b.close));
    }
    // Timestamps are strictly ascending and never precede the previous brick.
    for (let i = 1; i < bricks.length; i++) {
      expect(bricks[i]!.time).toBeGreaterThan(bricks[i - 1]!.time);
    }
    // Volume is distributed across bricks completed by the same candle.
    const totalVolume = bricks.reduce((sum, b) => sum + b.volume, 0);
    expect(totalVolume).toBeGreaterThan(0);
  });

  it("returns no bricks when price never moves a full brick", () => {
    const src = [100, 101, 102, 103].map((close, i) => candle(i * 60, close, close, close, close));
    expect(toRenko(src, 10)).toEqual([]);
  });

  it("derives a positive deterministic ATR-based brick size", () => {
    const src: Candle[] = [];
    let price = 100;
    for (let i = 0; i < 40; i++) {
      const delta = i % 2 === 0 ? 1.5 : -0.8;
      price += delta;
      src.push(candle(i * 3600, price - 0.5, price + 1, price - 1, price));
    }
    const a = renkoBrickSize(src);
    const b = renkoBrickSize(src);
    expect(a).toBeGreaterThan(0);
    expect(a).toBe(b);
    const bricks = toRenko(src);
    expect(bricks.length).toBeGreaterThan(0);
    for (let i = 1; i < bricks.length; i++) {
      expect(bricks[i]!.time).toBeGreaterThan(bricks[i - 1]!.time);
    }
    for (const brick of bricks) {
      expect(Math.abs(brick.close - brick.open)).toBeCloseTo(a, 6);
      expect(brick.high).toBeGreaterThanOrEqual(brick.low);
    }
  });

  it("handles empty and single-candle inputs", () => {
    expect(toRenko([])).toEqual([]);
    expect(toRenko([candle(60, 100, 101, 99, 100)])).toEqual([]);
  });
});

describe("chartSourceCandles", () => {
  const src = [candle(60, 10, 13, 9, 12), candle(120, 12, 15, 11, 14)];

  it("returns original candles for raw types", () => {
    expect(chartSourceCandles(src, "candles")).toBe(src);
    expect(chartSourceCandles(src, "hollow")).toBe(src);
    expect(chartSourceCandles(src, "bars")).toBe(src);
  });

  it("transforms Heikin Ashi and Renko data", () => {
    expect(chartSourceCandles(src, "heikinAshi")).not.toBe(src);
    expect(chartSourceCandles(src, "heikinAshi")[0]!.close).toBeCloseTo(11, 10);
    expect(Array.isArray(chartSourceCandles(src, "renko"))).toBe(true);
  });

  it("classifies OHLC chart types", () => {
    expect(isOhlcChartType("candles")).toBe(true);
    expect(isOhlcChartType("hollow")).toBe(true);
    expect(isOhlcChartType("heikinAshi")).toBe(true);
    expect(isOhlcChartType("renko")).toBe(true);
    expect(isOhlcChartType("bars")).toBe(true);
    expect(isOhlcChartType("line")).toBe(false);
    expect(isOhlcChartType("area")).toBe(false);
    expect(isOhlcChartType("baseline")).toBe(false);
  });
});
