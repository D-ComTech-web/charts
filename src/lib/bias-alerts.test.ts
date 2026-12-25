import { describe, expect, it } from "vitest";
import { chainLabel, higherTimeframe, buildBiasAlerts, buildBiasSnapshot } from "./bias-alerts";
import type { Candle } from "./types";

const NOW = Date.UTC(2026, 11, 24, 12, 0);

function candleSeries(closes: number[], stepSeconds: number, startTime: number): Candle[] {
  return closes.map((close, i) => {
    const open = i === 0 ? close : closes[i - 1]!;
    const high = Math.max(open, close) + 0.35;
    const low = Math.min(open, close) - 0.35;
    return {
      time: startTime + i * stepSeconds,
      open,
      high,
      low,
      close,
      volume: 1000,
      volumeAvailable: true,
    };
  });
}

/** Zig-zag rally: 6 up bars then 3 pullback bars, repeated — produces confirmed swings and BOS events. */
function zigzag(start: number, cycles: number, drift: number): number[] {
  const out: number[] = [];
  let price = start;
  for (let c = 0; c < cycles; c++) {
    for (let i = 0; i < 6; i++) {
      price += drift;
      out.push(price);
    }
    for (let i = 0; i < 3; i++) {
      price -= drift * 0.35;
      out.push(price);
    }
  }
  return out;
}

describe("two-timeframe chain", () => {
  it("maps each timeframe to the next slower one at least 3× longer", () => {
    expect(higherTimeframe("5m")).toBe("15m");
    expect(higherTimeframe("15m")).toBe("1h");
    expect(higherTimeframe("1h")).toBe("4h");
    expect(higherTimeframe("4h")).toBe("1d");
    expect(higherTimeframe("1d")).toBe("1w");
    expect(higherTimeframe("1w")).toBe("1w");
  });

  it("labels the chain like the reference (4H → 1H)", () => {
    expect(chainLabel("4h", "1h")).toBe("4H → 1H");
  });
});

describe("buildBiasAlerts", () => {
  const ltfCloses = zigzag(100, 12, 0.9);
  const htfCloses = zigzag(100, 10, 3.5);
  const start = Math.floor(NOW / 1000) - ltfCloses.length * 3600;
  const ltfCandles = candleSeries(ltfCloses, 3600, start);
  const htfCandles = candleSeries(htfCloses, 4 * 3600, start);
  const opts = { ltf: "1h" as const, htf: "4h" as const, nowMs: NOW + 86_400_000, lookbackDays: 30 };

  it("returns explainable, self-consistent alerts", () => {
    const alerts = buildBiasAlerts(ltfCandles, htfCandles, opts);
    expect(alerts.length).toBeGreaterThan(0);
    for (const alert of alerts) {
      expect(alert.pillars).toHaveLength(3);
      expect(alert.aligned).toBe(alert.pillars.filter((p) => p.state === "aligned").length);
      expect(alert.chain).toBe("4H → 1H");
      if (alert.side === "bullish") {
        expect(alert.stop).toBeLessThan(alert.entry);
        expect(alert.target).toBeGreaterThan(alert.entry);
      } else {
        expect(alert.stop).toBeGreaterThan(alert.entry);
        expect(alert.target).toBeLessThan(alert.entry);
      }
      expect(alert.kind === "CHoCH" || alert.aligned >= 2).toBe(true);
      // newest first
      expect(alert.time).toBeLessThanOrEqual(opts.nowMs);
    }
    const times = alerts.map((a) => a.time);
    expect([...times].sort((a, b) => b - a)).toEqual(times);
  });

  it("drops older alerts when the lookback window narrows", () => {
    const recent = buildBiasAlerts(ltfCandles, htfCandles, { ...opts, lookbackDays: 1 });
    const wide = buildBiasAlerts(ltfCandles, htfCandles, { ...opts, lookbackDays: 30 });
    expect(recent.length).toBeLessThanOrEqual(wide.length);
  });

  it("returns nothing without enough history", () => {
    expect(buildBiasAlerts(ltfCandles.slice(0, 10), htfCandles, opts)).toEqual([]);
    expect(buildBiasAlerts([], [], opts)).toEqual([]);
  });
});

describe("buildBiasSnapshot", () => {
  const closes = zigzag(100, 12, 0.9);
  const start = Math.floor(NOW / 1000) - closes.length * 3600;
  const ltfCandles = candleSeries(closes, 3600, start);
  const htfCandles = candleSeries(zigzag(100, 10, 3.5), 4 * 3600, start);

  it("always reports three pillars and a countable alignment", () => {
    const snapshot = buildBiasSnapshot(ltfCandles, htfCandles, { ltf: "1h", htf: "4h" });
    expect(snapshot).not.toBeNull();
    expect(snapshot!.pillars.map((p) => p.key)).toEqual(["structure", "liquidity", "keyLevel"]);
    expect(snapshot!.aligned).toBe(snapshot!.pillars.filter((p) => p.state === "aligned").length);
    expect(snapshot!.chain).toBe("4H → 1H");
  });

  it("is null until enough candles are loaded", () => {
    expect(buildBiasSnapshot(ltfCandles.slice(0, 12), htfCandles, { ltf: "1h", htf: "4h" })).toBeNull();
  });
});
