import { describe, expect, it } from "vitest";
import { formatCrosshairTime, formatTickLabel, formatZoned, sessionKey, sessionMarkers } from "./time";

const T = Date.UTC(2026, 11, 24, 13, 45, 0) / 1000; // 2026-12-24 13:45 UTC

describe("formatZoned", () => {
  it("formats in an explicit IANA timezone", () => {
    const utc = formatZoned(T, "UTC", { hour: "2-digit", minute: "2-digit", hour12: false });
    const tokyo = formatZoned(T, "Asia/Tokyo", { hour: "2-digit", minute: "2-digit", hour12: false });
    expect(utc).toContain("13:45");
    expect(tokyo).toContain("22:45");
  });

  it("falls back safely for an unknown timezone", () => {
    expect(() => formatZoned(T, "Not/AZone", { year: "numeric" })).not.toThrow();
  });
});

describe("formatCrosshairTime", () => {
  it("formats intraday and daily readouts in the chosen zone", () => {
    expect(formatCrosshairTime(T, "UTC", true)).toBe("Dec 24, 13:45");
    expect(formatCrosshairTime(T, "UTC", false)).toBe("Dec 24, 2026");
  });
});

describe("formatTickLabel", () => {
  it("formats tick kinds", () => {
    expect(formatTickLabel(T, "UTC", true, "year")).toBe("2026");
    expect(formatTickLabel(T, "UTC", true, "month")).toBe("Dec");
    expect(formatTickLabel(T, "UTC", true, "day")).toBe("24");
    expect(formatTickLabel(T, "UTC", true, "time")).toBe("13:45");
    expect(formatTickLabel(T, "UTC", true, "seconds")).toBe("13:45:00");
  });

  it("uses a date tick for non-intraday charts", () => {
    expect(formatTickLabel(T, "UTC", false, "time")).toBe("Dec 24");
  });
});

describe("sessionKey and sessionMarkers", () => {
  it("groups candles by calendar day in the selected timezone", () => {
    const late = Date.UTC(2026, 11, 24, 23, 0, 0) / 1000;
    const early = Date.UTC(2026, 11, 25, 1, 0, 0) / 1000;
    expect(sessionKey(late, "UTC")).not.toBe(sessionKey(early, "UTC"));
    expect(sessionKey(late, "UTC")).toBe(sessionKey(Date.UTC(2026, 11, 24, 1, 0, 0) / 1000, "UTC"));
    expect(sessionKey(late, "Asia/Tokyo")).toBe(sessionKey(early, "Asia/Tokyo"));
  });

  it("emits the first bar of every session with a date label", () => {
    const times = [
      Date.UTC(2026, 11, 24, 22, 0, 0) / 1000,
      Date.UTC(2026, 11, 24, 23, 0, 0) / 1000,
      Date.UTC(2026, 11, 25, 0, 0, 0) / 1000,
      Date.UTC(2026, 11, 25, 1, 0, 0) / 1000,
    ];
    const candles = times.map((time) => ({ time, open: 1, high: 2, low: 0.5, close: 1.5, volume: 1 }));
    const markers = sessionMarkers(candles, "UTC");
    expect(markers.map((m) => m.time)).toEqual([times[0], times[2]]);
    expect(markers[0]!.label).toBe("Dec 24");
    expect(markers[1]!.label).toBe("Dec 25");
  });

  it("returns no markers for empty input", () => {
    expect(sessionMarkers([], "UTC")).toEqual([]);
  });
});
