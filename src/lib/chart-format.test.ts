import { describe, expect, it } from "vitest";
import {
  findSessionBreaks,
  formatChartClock,
  formatChartTime,
  formatCrosshairTime,
  formatDataWindowDate,
  formatDataWindowTime,
  formatTickMark,
} from "./chart-format";
import type { Candle } from "./types";

const base: Candle = { time: Date.UTC(2026, 11, 24, 8, 6, 5) / 1000, open: 1, high: 1, low: 1, close: 1, volume: 1 };
const opts = { timeZone: "utc" as const, hourFormat: "24" as const };

describe("chart time formatting", () => {
  it("formats 24h and 12h clock strings with optional seconds", () => {
    expect(formatChartTime(base.time, opts)).toBe("08:06");
    expect(formatChartTime(base.time, { ...opts, seconds: true })).toBe("08:06:05");
    expect(formatChartTime(base.time, { timeZone: "utc", hourFormat: "12" })).toBe("8:06 AM");
    expect(formatChartTime(base.time, { timeZone: "utc", hourFormat: "12", seconds: true })).toBe("8:06:05 AM");
    const evening = Date.UTC(2026, 11, 24, 20, 0, 0) / 1000;
    expect(formatChartTime(evening, { timeZone: "utc", hourFormat: "12" })).toBe("8:00 PM");
    const midnight = Date.UTC(2026, 11, 24, 0, 5, 0) / 1000;
    expect(formatChartTime(midnight, { timeZone: "utc", hourFormat: "12" })).toBe("12:05 AM");
  });

  it("maps axis tick mark types to year, month, day and time labels", () => {
    expect(formatTickMark(base.time, 0, opts)).toBe("2026");
    expect(formatTickMark(base.time, 1, opts)).toBe("Dec");
    expect(formatTickMark(base.time, 2, opts)).toBe("24");
    expect(formatTickMark(base.time, 3, opts)).toBe("08:06");
    expect(formatTickMark(base.time, 4, { ...opts, hourFormat: "12" })).toBe("8:06:05 AM");
  });

  it("formats crosshair times and clock values", () => {
    expect(formatCrosshairTime(base.time, true, opts)).toBe("Dec 24 2026 08:06");
    expect(formatCrosshairTime(base.time, false, opts)).toBe("Dec 24 2026");
    expect(formatChartClock(base.time * 1000, opts)).toBe("08:06:05");
    expect(formatChartClock(base.time * 1000, { timeZone: "utc", hourFormat: "12" })).toBe("8:06:05 AM");
  });

  it("formats SLK-style data window date and time rows", () => {
    expect(formatDataWindowDate(base.time, opts)).toBe("Thu, 24 Dec '26");
    expect(formatDataWindowTime(base.time, opts)).toBe("08:06 UTC");
    expect(formatDataWindowTime(base.time, { timeZone: "utc", hourFormat: "12" })).toBe("8:06 AM UTC");
    expect(formatDataWindowTime(base.time, { timeZone: "local", hourFormat: "24" })).toBe("08:06 Local");
  });
});

describe("findSessionBreaks", () => {
  const hour = 3600;
  const t0 = Date.UTC(2026, 11, 21, 13, 30, 0) / 1000; // Friday 13:30 UTC

  it("returns nothing for continuous hourly crypto candles", () => {
    const bars = Array.from({ length: 12 }, (_, i) => ({ ...base, time: t0 + i * hour }));
    expect(findSessionBreaks(bars, "1h")).toEqual([]);
  });

  it("detects a weekend gap for daily equity bars", () => {
    const bars = [
      { ...base, time: t0 },
      { ...base, time: t0 + 24 * hour },
      ...[1, 2, 3].map((d) => ({ ...base, time: t0 + (d * 24 + 72) * hour })),
    ];
    const breaks = findSessionBreaks(bars, "1d");
    expect(breaks).toEqual([{ time: t0 + 96 * hour, prevTime: t0 + 24 * hour }]);
  });

  it("detects an overnight gap for intraday session bars but ignores small DST shifts", () => {
    const bars = [
      { ...base, time: t0 },
      { ...base, time: t0 + 5 * 3600 }, // 10:00 same session, 5m bars omitted -> gap > tolerance too
    ];
    expect(findSessionBreaks(bars, "5m")).toHaveLength(1);
    const dstBars = [
      { ...base, time: t0 },
      { ...base, time: t0 + 24 * hour + hour }, // 1h DST shift, within 6h daily tolerance
    ];
    expect(findSessionBreaks(dstBars, "1d")).toEqual([]);
  });

  it("does not flag calendar month boundaries", () => {
    const dec = { ...base, time: Date.UTC(2026, 11, 1) / 1000 };
    const jan = { ...base, time: Date.UTC(2027, 0, 1) / 1000 };
    expect(findSessionBreaks([dec, jan], "1M")).toEqual([]);
  });
});
