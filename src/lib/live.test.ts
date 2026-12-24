import { describe, expect, it } from "vitest";
import {
  formatCountdown,
  formatSpreadBps,
  formatSpreadPrice,
  formatUtcClock,
  mergeLiveTick,
  nextBarClose,
  parseBinanceStreamMessage,
  spreadInfo,
} from "./live";
import { TIMEFRAME_GROUPS, TIMEFRAMES, isTimeframe } from "./types";
import type { Candle } from "./types";

const candle = (time: number, overrides: Partial<Candle> = {}): Candle => ({
  time,
  open: 100,
  high: 102,
  low: 99,
  close: 101,
  volume: 10,
  ...overrides,
});

describe("timeframe catalog", () => {
  it("offers 20 timeframes grouped into minutes, hours, days, and longer", () => {
    expect(TIMEFRAMES).toHaveLength(20);
    expect(TIMEFRAMES.map((t) => t.id)).toEqual([
      "1m",
      "2m",
      "3m",
      "5m",
      "10m",
      "15m",
      "30m",
      "45m",
      "1h",
      "2h",
      "3h",
      "4h",
      "6h",
      "8h",
      "12h",
      "1d",
      "2d",
      "3d",
      "1w",
      "1M",
    ]);
    expect(TIMEFRAME_GROUPS.map((g) => g.label)).toEqual(["Minutes", "Hours", "Days", "Weeks & months"]);
    expect(TIMEFRAME_GROUPS.reduce((n, g) => n + g.items.length, 0)).toBe(TIMEFRAMES.length);
    for (const tf of TIMEFRAMES) {
      expect(isTimeframe(tf.id)).toBe(true);
      expect(tf.seconds).toBeGreaterThan(0);
    }
    expect(isTimeframe("7m")).toBe(false);
  });
});

describe("parseBinanceStreamMessage", () => {
  it("parses wrapped bookTicker messages (string numbers included)", () => {
    const out = parseBinanceStreamMessage({
      stream: "btcusdt@bookTicker",
      data: { u: 1, s: "BTCUSDT", b: "47000.10", B: "1.25", a: "47000.40", A: "0.75" },
    });
    expect(out).toEqual({ bid: 47000.1, ask: 47000.4, bidQty: 1.25, askQty: 0.75 });
  });

  it("parses wrapped trade messages with millisecond timestamps", () => {
    const out = parseBinanceStreamMessage({
      stream: "btcusdt@trade",
      data: { e: "trade", s: "BTCUSDT", p: "47000.25", q: "0.01", T: 1_700_000_123_456 },
    });
    expect(out).toEqual({ last: 47000.25, lastTime: 1_700_000_123 });
  });

  it("accepts raw payloads and rejects unrelated or malformed messages", () => {
    expect(parseBinanceStreamMessage({ b: "1.5", a: "1.6", B: "2", A: "3" })).toEqual({ bid: 1.5, ask: 1.6, bidQty: 2, askQty: 3 });
    expect(parseBinanceStreamMessage({ e: "kline", k: {} })).toBeNull();
    expect(parseBinanceStreamMessage({ stream: "btcusdt@bookTicker", data: { b: "nope" } })).toBeNull();
    expect(parseBinanceStreamMessage(null)).toBeNull();
  });
});

describe("nextBarClose / countdown", () => {
  it("uses fixed intervals for intraday and day timeframes", () => {
    expect(nextBarClose("1h", 1_700_000_400)).toBe(1_700_000_400 + 3600);
    expect(nextBarClose("45m", 1_700_000_400)).toBe(1_700_000_400 + 2700);
    expect(nextBarClose("3d", 1_700_000_400)).toBe(1_700_000_400 + 259200);
    expect(nextBarClose("1w", 1_700_000_400)).toBe(1_700_000_400 + 604800);
  });

  it("uses the next calendar month for 1M candles", () => {
    const dec = Date.UTC(2026, 11, 1) / 1000;
    expect(nextBarClose("1M", dec)).toBe(Date.UTC(2027, 0, 1) / 1000);
    const feb = Date.UTC(2024, 1, 1) / 1000;
    expect(nextBarClose("1M", feb)).toBe(Date.UTC(2024, 2, 1) / 1000);
  });

  it("formats countdowns compactly and clamps negatives", () => {
    expect(formatCountdown(59)).toBe("00:59");
    expect(formatCountdown(65)).toBe("01:05");
    expect(formatCountdown(3661)).toBe("01:01:01");
    expect(formatCountdown(3 * 86400 + 3605)).toBe("3d 01:00:05");
    expect(formatCountdown(-5)).toBe("00:00");
    expect(formatCountdown(Number.NaN)).toBe("00:00");
  });

  it("formats UTC clock time with zero padding", () => {
    expect(formatUtcClock(new Date(Date.UTC(2026, 11, 24, 7, 6, 5)))).toBe("07:06:05");
  });
});

describe("mergeLiveTick", () => {
  const hourOpen = Math.floor(Date.UTC(2026, 11, 24, 7, 0, 0) / 1000);

  it("updates the current candle close, high and low with a live trade", () => {
    const bars = [candle(hourOpen - 3600, { close: 100 }), candle(hourOpen, { open: 100, high: 102, low: 99, close: 101 })];
    const next = mergeLiveTick(bars, { last: 104.5, lastTime: hourOpen + 120 }, "1h");
    expect(next).toHaveLength(2);
    expect(next[1]).toMatchObject({ time: hourOpen, open: 100, high: 104.5, low: 99, close: 104.5 });
    expect(bars[1]!.close).toBe(101);
  });

  it("lowers the low when a trade prints below it", () => {
    const bars = [candle(hourOpen, { high: 102, low: 99, close: 101 })];
    expect(mergeLiveTick(bars, { last: 97.5, lastTime: hourOpen + 1800 }, "1h")[0]).toMatchObject({ high: 102, low: 97.5, close: 97.5 });
  });

  it("rolls exactly one new bar when a trade crosses the bar boundary", () => {
    const bars = [candle(hourOpen, { close: 101 })];
    const next = mergeLiveTick(bars, { last: 103, lastTime: hourOpen + 3601 }, "1h");
    expect(next).toHaveLength(2);
    expect(next[1]).toMatchObject({ time: hourOpen + 3600, open: 101, high: 103, low: 101, close: 103, volume: 0 });
  });

  it("does not fabricate bars across a multi-bar stream gap, stale trades, or missing ticks", () => {
    const bars = [candle(hourOpen)];
    expect(mergeLiveTick(bars, { last: 103, lastTime: hourOpen + 7201 }, "1h")).toBe(bars);
    expect(mergeLiveTick(bars, { last: 103, lastTime: hourOpen - 10 }, "1h")).toBe(bars);
    expect(mergeLiveTick(bars, { last: null, lastTime: hourOpen + 10 }, "1h")).toBe(bars);
    expect(mergeLiveTick([], { last: 1, lastTime: hourOpen }, "1h")).toEqual([]);
  });

  it("rolls a monthly candle at the calendar month boundary", () => {
    const decOpen = Date.UTC(2026, 11, 1) / 1000;
    const bars = [candle(decOpen, { close: 500 })];
    const next = mergeLiveTick(bars, { last: 512, lastTime: Date.UTC(2027, 0, 1) / 1000 + 10 }, "1M");
    expect(next).toHaveLength(2);
    expect(next[1]).toMatchObject({ time: Date.UTC(2027, 0, 1) / 1000, open: 500, close: 512 });
  });
});

describe("spreadInfo", () => {
  it("computes absolute and basis-point spread around the mid", () => {
    const s = spreadInfo(100, 100.1)!;
    expect(s.abs).toBeCloseTo(0.1, 10);
    expect(s.bps).toBeCloseTo((0.1 / 100.05) * 10_000, 8);
  });

  it("returns null for missing, non-positive or crossed quotes", () => {
    expect(spreadInfo(null, 100)).toBeNull();
    expect(spreadInfo(100, null)).toBeNull();
    expect(spreadInfo(100, 99)).toBeNull();
    expect(spreadInfo(0, 100)).toBeNull();
  });

  it("formats tick-sized spreads and basis points without noisy trailing zeros", () => {
    expect(formatSpreadPrice(0.01)).toBe("0.01");
    expect(formatSpreadPrice(0.00012)).toBe("0.00012");
    expect(formatSpreadPrice(1.2345)).toBe("1.23");
    expect(formatSpreadPrice(25)).toBe("25");
    expect(formatSpreadPrice(0)).toBe("0");
    expect(formatSpreadBps(0)).toBe("0 bp");
    expect(formatSpreadBps(0.002)).toBe("<0.01 bp");
    expect(formatSpreadBps(1.234)).toBe("1.23 bp");
    expect(formatSpreadBps(12.34)).toBe("12.3 bp");
  });
});
