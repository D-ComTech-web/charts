import { describe, expect, it } from "vitest";
import type { Candle } from "../types";
import { aggregateCalendar, aggregateCandles, aggregateForTimeframe, timezoneOffsetSeconds, zonedDateStartEpoch } from "./aggregate";

const candle = (time: number, open: number, close: number, volume = 1, extra: Partial<Candle> = {}): Candle => ({
  time,
  open,
  high: Math.max(open, close) + 1,
  low: Math.min(open, close) - 1,
  close,
  volume,
  ...extra,
});

const utc = (iso: string) => Math.floor(Date.parse(iso) / 1000);

describe("aggregateCandles", () => {
  it("aggregates into UTC epoch-aligned buckets (default behaviour)", () => {
    const t0 = utc("2024-01-15T03:00:00Z");
    const candles = [
      candle(t0, 10, 12, 2),
      candle(t0 + 600, 12, 11, 3),
      candle(t0 + 1200, 11, 15, 4),
      candle(t0 + 3600, 15, 16, 5),
    ];
    const out = aggregateCandles(candles, 3600);
    expect(out).toHaveLength(2);
    expect(out[0]).toMatchObject({ time: utc("2024-01-15T03:00:00Z"), open: 10, high: 16, low: 9, close: 15, volume: 9 });
    expect(out[1]).toMatchObject({ time: utc("2024-01-15T04:00:00Z"), open: 15, close: 16, volume: 5 });
  });

  it("returns an empty array for invalid buckets or empty input", () => {
    expect(aggregateCandles([], 60)).toEqual([]);
    expect(aggregateCandles([candle(1, 1, 2)], 0)).toEqual([]);
  });

  it("propagates volumeAvailable=false when any source bar lacks volume", () => {
    const t0 = utc("2024-01-15T03:00:00Z");
    const out = aggregateCandles(
      [candle(t0, 10, 11, 5, { volumeAvailable: false }), candle(t0 + 60, 11, 12, 4, { volumeAvailable: true })],
      3600,
    );
    expect(out).toHaveLength(1);
    expect(out[0]!.volumeAvailable).toBe(false);
    expect(out[0]!.volume).toBe(4);
  });

  it("preserves provenance annotations on the aggregated bar", () => {
    const t0 = utc("2024-01-15T03:00:00Z");
    const out = aggregateCandles([candle(t0, 10, 11, 5, { source: "yahoo", delayed: true }), candle(t0 + 60, 11, 12, 4)], 3600);
    expect(out[0]).toMatchObject({ source: "yahoo", delayed: true });
  });
});

describe("timezone and session aware aggregation", () => {
  it("computes timezone offsets and local date starts", () => {
    const winter = utc("2024-01-15T12:00:00Z");
    expect(timezoneOffsetSeconds(winter, "America/New_York")).toBe(-5 * 3600);
    expect(timezoneOffsetSeconds(winter, "UTC")).toBe(0);
    expect(zonedDateStartEpoch(2024, 1, 15, "America/New_York")).toBe(utc("2024-01-15T05:00:00Z"));
  });

  it("aligns daily buckets to local midnight in America/New_York", () => {
    const candles = [
      candle(utc("2024-01-15T03:00:00Z"), 10, 11), // Jan 14 22:00 EST
      candle(utc("2024-01-15T14:00:00Z"), 11, 12), // Jan 15 09:00 EST
      candle(utc("2024-01-16T03:00:00Z"), 12, 13), // Jan 15 22:00 EST (still Jan 15 local)
    ];
    const out = aggregateCandles(candles, 86400, { timezone: "America/New_York" });
    expect(out).toHaveLength(2);
    expect(out[0]!.time).toBe(utc("2024-01-14T05:00:00Z"));
    expect(out[0]!.open).toBe(10);
    expect(out[0]!.close).toBe(11);
    expect(out[1]!.time).toBe(utc("2024-01-15T05:00:00Z"));
    expect(out[1]!.open).toBe(11);
    expect(out[1]!.close).toBe(13);
  });

  it("aligns intraday buckets to a session open offset (09:30 New York)", () => {
    const candles = [
      candle(utc("2024-01-15T14:30:00Z"), 100, 101), // 09:30 EST
      candle(utc("2024-01-15T15:10:00Z"), 101, 102), // 10:10 EST → same 1h session bucket
      candle(utc("2024-01-15T15:35:00Z"), 102, 103), // 10:35 EST → next bucket
    ];
    const out = aggregateCandles(candles, 3600, { timezone: "America/New_York", sessionOpenMinutes: 9 * 60 + 30 });
    expect(out.map((c) => c.time)).toEqual([utc("2024-01-15T14:30:00Z"), utc("2024-01-15T15:30:00Z")]);
    expect(out[0]).toMatchObject({ open: 100, close: 102 });
    expect(out[1]).toMatchObject({ open: 102, close: 103 });
  });

  it("aggregates calendar weeks starting Monday UTC", () => {
    const candles = [
      candle(utc("2024-01-15T00:00:00Z"), 10, 11), // Monday
      candle(utc("2024-01-16T12:00:00Z"), 11, 12),
      candle(utc("2024-01-21T23:00:00Z"), 12, 13), // Sunday
      candle(utc("2024-01-22T00:00:00Z"), 13, 14), // next Monday
    ];
    const out = aggregateCalendar(candles, "week", "UTC");
    expect(out).toHaveLength(2);
    expect(out[0]!.time).toBe(utc("2024-01-15T00:00:00Z"));
    expect(out[0]).toMatchObject({ open: 10, close: 13 });
    expect(out[1]!.time).toBe(utc("2024-01-22T00:00:00Z"));
  });

  it("aggregates calendar months", () => {
    const candles = [
      candle(utc("2024-01-31T00:00:00Z"), 10, 11),
      candle(utc("2024-02-01T00:00:00Z"), 11, 12),
      candle(utc("2024-02-15T00:00:00Z"), 12, 13),
    ];
    const out = aggregateCalendar(candles, "month", "UTC");
    expect(out).toHaveLength(2);
    expect(out[0]!.time).toBe(utc("2024-01-01T00:00:00Z"));
    expect(out[1]!.time).toBe(utc("2024-02-01T00:00:00Z"));
    expect(out[1]).toMatchObject({ open: 11, close: 13 });
  });

  it("aggregates daily candles to weekly via aggregateForTimeframe", () => {
    const candles = [candle(utc("2024-01-15T00:00:00Z"), 10, 11), candle(utc("2024-01-16T00:00:00Z"), 11, 12)];
    const out = aggregateForTimeframe(candles, "1d", "1w");
    expect(out).toHaveLength(1);
    expect(out[0]!.time).toBe(utc("2024-01-15T00:00:00Z"));
    expect(aggregateForTimeframe(candles, "1h", "5m")).toBe(candles);
  });
});
