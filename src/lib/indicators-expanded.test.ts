import { describe, expect, it } from "vitest";
import {
  INDICATOR_DEFS,
  adx,
  aroon,
  cci,
  computeIndicator,
  donchian,
  hma,
  keltner,
  mfi,
  obv,
  vwap,
  wma,
} from "./indicators";
import type { Candle } from "./types";

function mk(closes: number[], opts: { spread?: number; step?: number; volume?: number; start?: number } = {}): Candle[] {
  const spread = opts.spread ?? 0.5;
  const step = opts.step ?? 3600;
  const start = opts.start ?? 1_700_000_000;
  return closes.map((c, i) => ({
    time: start + i * step,
    open: i === 0 ? c : closes[i - 1]!,
    high: c + spread,
    low: c - spread,
    close: c,
    volume: opts.volume ?? 100,
  }));
}

describe("wma", () => {
  it("weights recent values linearly", () => {
    const out = wma([1, 2, 3, 4], 3);
    expect(out[0]).toBeNull();
    expect(out[1]).toBeNull();
    expect(out[2]).toBeCloseTo((1 * 1 + 2 * 2 + 3 * 3) / 6, 10);
    expect(out[3]).toBeCloseTo((2 * 1 + 3 * 2 + 4 * 3) / 6, 10);
  });

  it("returns all nulls when the series is too short", () => {
    expect(wma([1, 2], 3)).toEqual([null, null]);
    expect(wma([], 3)).toEqual([]);
  });
});

describe("hma", () => {
  it("starts after the warmup window and tracks a linear series closely", () => {
    const values = Array.from({ length: 40 }, (_, i) => 100 + i);
    const out = hma(values, 9);
    // WMA(9) starts at index 8, WMA(sqrt(9)=3) of that starts two bars later.
    expect(out[8]).toBeNull();
    expect(out[9]).toBeNull();
    expect(out[10]).not.toBeNull();
    expect(out[39]!).toBeCloseTo(values[39]!, 0);
  });

  it("returns all nulls when there are fewer values than the period", () => {
    expect(hma([1, 2, 3], 9).every((v) => v === null)).toBe(true);
  });
});

describe("session vwap", () => {
  it("resets on the configured session length instead of only UTC days", () => {
    const candles: Candle[] = [
      { time: 0, open: 10, high: 10, low: 10, close: 10, volume: 1 },
      { time: 3600, open: 20, high: 20, low: 20, close: 20, volume: 1 },
      { time: 14400, open: 30, high: 30, low: 30, close: 30, volume: 1 },
      { time: 18000, open: 40, high: 40, low: 40, close: 40, volume: 1 },
    ];
    const out = vwap(candles, 4 * 3600);
    expect(out[1]).toBeCloseTo(15, 10);
    expect(out[2]).toBeCloseTo(30, 10); // new 4h bucket at 14400
    expect(out[3]).toBeCloseTo(35, 10);
  });
});

describe("donchian", () => {
  it("uses rolling highs, lows and their midpoint", () => {
    const candles = mk([10, 12, 11, 15, 13], { spread: 1 });
    const d = donchian(candles, 3);
    expect(d.upper[1]).toBeNull();
    expect(d.upper[2]).toBeCloseTo(13, 10); // max high among closes 10,12,11 => 12+1
    expect(d.lower[2]).toBeCloseTo(9, 10);
    expect(d.middle[2]).toBeCloseTo(11, 10);
    expect(d.upper[4]).toBeCloseTo(16, 10); // window closes 11, 15, 13 → highs 12, 16, 14 → 16
    expect(d.lower[4]).toBeCloseTo(10, 10); // window lows 10, 14, 12 → 10
  });
});

describe("keltner", () => {
  it("wraps the EMA in ATR bands", () => {
    const candles = mk(Array.from({ length: 40 }, () => 100), { spread: 1 });
    const k = keltner(candles, 10, 2);
    expect(k.upper[8]).toBeNull();
    expect(k.middle[20]).toBeCloseTo(100, 8);
    expect(k.upper[20]).toBeCloseTo(104, 8);
    expect(k.lower[20]).toBeCloseTo(96, 8);
  });
});

describe("adx", () => {
  it("measures directional strength in a clean uptrend", () => {
    const up = adx(mk(Array.from({ length: 80 }, (_, i) => 100 + i * 0.8)), 14);
    expect(up.plusDI[13]).toBeNull();
    expect(up.plusDI[14]).not.toBeNull();
    expect(up.adx[26]).toBeNull();
    expect(up.adx[27]).not.toBeNull();
    expect(up.plusDI[79]!).toBeGreaterThan(up.minusDI[79]!);
    expect(up.adx[79]!).toBeGreaterThan(80);
    expect(up.adx[79]!).toBeLessThanOrEqual(100);
  });

  it("flips directional dominance in a clean downtrend", () => {
    const down = adx(mk(Array.from({ length: 80 }, (_, i) => 300 - i * 0.8)), 14);
    expect(down.minusDI[79]!).toBeGreaterThan(down.plusDI[79]!);
    expect(down.adx[79]!).toBeGreaterThan(80);
  });
});

describe("cci", () => {
  it("is zero for a flat series and positive when price runs above its mean", () => {
    const flat = cci(mk(Array.from({ length: 30 }, () => 100), { spread: 0.5 }), 20);
    expect(flat[18]).toBeNull();
    expect(flat[25]).toBeCloseTo(0, 10);

    const rising = cci(mk(Array.from({ length: 30 }, (_, i) => 100 + i), { spread: 0.5 }), 20);
    expect(rising[29]!).toBeGreaterThan(50);
  });
});

describe("obv", () => {
  it("accumulates signed volume by close direction", () => {
    const candles: Candle[] = [10, 11, 11, 9, 10].map((c, i) => ({ time: i * 60, open: c, high: c, low: c, close: c, volume: 5 }));
    expect(obv(candles)).toEqual([0, 5, 5, 0, 5]);
    expect(obv([])).toEqual([]);
  });
});

describe("mfi", () => {
  it("reads 100 in a persistent rise, 0 in a persistent fall and 50 when flat", () => {
    const up = mfi(mk(Array.from({ length: 20 }, (_, i) => 100 + i), { spread: 0.5, volume: 10 }), 5);
    expect(up[4]).toBeNull();
    expect(up[19]).toBeCloseTo(100, 8);
    const down = mfi(mk(Array.from({ length: 20 }, (_, i) => 200 - i), { spread: 0.5, volume: 10 }), 5);
    expect(down[19]).toBeCloseTo(0, 8);
    const flat = mfi(mk(Array.from({ length: 20 }, () => 100), { spread: 0.5, volume: 10 }), 5);
    expect(flat[19]).toBeCloseTo(50, 8);
  });
});

describe("aroon", () => {
  it("reports 100/0 in clean trends and is null before warmup", () => {
    const up = aroon(mk(Array.from({ length: 40 }, (_, i) => 100 + i)), 14);
    expect(up.up[13]).toBeNull();
    expect(up.up[39]).toBeCloseTo(100, 10);
    expect(up.down[39]).toBeCloseTo(0, 10);
    const down = aroon(mk(Array.from({ length: 40 }, (_, i) => 200 - i)), 14);
    expect(down.down[39]).toBeCloseTo(100, 10);
    expect(down.up[39]).toBeCloseTo(0, 10);
  });
});

describe("computeIndicator for expanded studies", () => {
  const candles = mk(Array.from({ length: 120 }, (_, i) => 100 + Math.sin(i / 5) * 4 + i * 0.1));

  it("registers every definition with a matching compute case", () => {
    expect(INDICATOR_DEFS.length).toBeGreaterThanOrEqual(21);
    for (const def of INDICATOR_DEFS) {
      if (def.type === "volumeProfile" || def.type === "custom") continue;
      const res = computeIndicator(def.type, candles);
      const hasOutput = res.series.length > 0 || (res.priceLines ?? []).length > 0;
      expect(hasOutput, `indicator ${def.type} produced no output`).toBe(true);
    }
  });

  it("renders oscillators in their own pane with levels", () => {
    const adxRes = computeIndicator("adx", candles, { period: 14 });
    expect(adxRes.pane).toBe("oscillator");
    expect(adxRes.series.map((s) => s.key)).toEqual(["adx", "plusDI", "minusDI"]);
    expect(adxRes.levels).toEqual([25]);

    const cciRes = computeIndicator("cci", candles, { period: 20 });
    expect(cciRes.series[0]!.key).toBe("cci");
    expect(cciRes.levels).toEqual([-100, 100]);

    expect(computeIndicator("mfi", candles).series[0]!.key).toBe("mfi");
    expect(computeIndicator("obv", candles).series[0]!.key).toBe("obv");
    expect(computeIndicator("aroon", candles).series.map((s) => s.key)).toEqual(["aroonUp", "aroonDown"]);
  });

  it("renders channel overlays with three series", () => {
    const donchianRes = computeIndicator("donchian", candles, { period: 20 });
    expect(donchianRes.pane).toBe("overlay");
    expect(donchianRes.series.map((s) => s.key)).toEqual(["dcUpper", "dcMiddle", "dcLower"]);

    const keltnerRes = computeIndicator("keltner", candles, { period: 20, multiplier: 2 });
    expect(keltnerRes.pane).toBe("overlay");
    expect(keltnerRes.series.map((s) => s.key)).toEqual(["kcUpper", "kcMiddle", "kcLower"]);

    expect(computeIndicator("wma", candles).series[0]!.label).toBe("WMA 20");
    expect(computeIndicator("hma", candles).series[0]!.label).toBe("HMA 20");
  });

  it("applies VWAP reset hours from params", () => {
    const res = computeIndicator("vwap", candles, { resetHours: 4 });
    expect(res.series[0]!.data.length).toBe(candles.length);
    expect(res.series[0]!.data.every((p) => Number.isFinite(p.value))).toBe(true);
  });
});
