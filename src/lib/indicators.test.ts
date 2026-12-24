import { describe, expect, it } from "vitest";
import {
  adx,
  atr,
  bollinger,
  cci,
  computeIndicator,
  donchian,
  ema,
  ichimoku,
  INDICATOR_DEFS,
  indicatorDefaultColors,
  keltner,
  latestIndicatorSnapshot,
  macd,
  momentum,
  obv,
  psar,
  resolveVwapAnchor,
  roc,
  rsi,
  sma,
  stochastic,
  supertrend,
  trueRange,
  vwap,
  vwma,
  wma,
} from "./indicators";
import type { Candle } from "./types";

function mk(closes: number[], opts: { spread?: number; start?: number; step?: number; volume?: number } = {}): Candle[] {
  const spread = opts.spread ?? 0.5;
  const start = opts.start ?? 1_700_000_000;
  const step = opts.step ?? 3600;
  return closes.map((c, i) => ({
    time: start + i * step,
    open: i === 0 ? c : closes[i - 1]!,
    high: c + spread,
    low: c - spread,
    close: c,
    volume: opts.volume ?? 100,
  }));
}

function expectSeriesEqual(actual: Array<number | null>, expected: Array<number | null>, digits = 8) {
  expect(actual).toHaveLength(expected.length);
  actual.forEach((v, i) => {
    const e = expected[i]!;
    if (e === null) expect(v).toBeNull();
    else expect(v).not.toBeNull();
    if (e !== null && v !== null) expect(v).toBeCloseTo(e, digits);
  });
}

describe("sma", () => {
  it("computes a trailing simple moving average aligned by index", () => {
    expectSeriesEqual(sma([1, 2, 3, 4, 5], 3), [null, null, 2, 3, 4]);
  });

  it("returns all nulls when there are fewer values than the period", () => {
    expect(sma([1, 2], 3)).toEqual([null, null]);
    expect(sma([1, 2, 3], 0)).toEqual([null, null, null]);
    expect(sma([], 3)).toEqual([]);
  });
});

describe("ema", () => {
  it("seeds with the SMA and then applies the smoothing factor", () => {
    // period 2, k = 2/3: seed at index 1 = (2+4)/2 = 3; next = 8*2/3 + 3*1/3 = 19/3
    const out = ema([2, 4, 8], 2);
    expect(out[0]).toBeNull();
    expect(out[1]).toBeCloseTo(3, 10);
    expect(out[2]).toBeCloseTo(19 / 3, 10);
  });

  it("reproduces a linear series after warmup", () => {
    const out = ema([1, 2, 3, 4, 5], 3);
    expect(out.slice(0, 2)).toEqual([null, null]);
    expect(out[2]).toBeCloseTo(2, 10);
    expect(out[3]).toBeCloseTo(3, 10);
    expect(out[4]).toBeCloseTo(4, 10);
  });
});

describe("rsi", () => {
  it("is 100 for a strictly rising series and 0 for a strictly falling one", () => {
    const up = Array.from({ length: 25 }, (_, i) => 100 + i);
    const down = Array.from({ length: 25 }, (_, i) => 200 - i);
    const rUp = rsi(up, 14);
    const rDown = rsi(down, 14);
    expect(rUp.slice(0, 14).every((v) => v === null)).toBe(true);
    expect(rUp[rUp.length - 1]).toBeCloseTo(100, 8);
    expect(rDown[rDown.length - 1]).toBeCloseTo(0, 8);
  });

  it("stays within 0..100 on an oscillating series and is null before the period", () => {
    const values = [44, 44.3, 44.1, 43.6, 44.3, 44.8, 45.1, 45.4, 45.8, 46.2, 46, 46.4, 46.8, 47.1, 46.9, 47.2, 47.0, 46.6, 46.1, 46.4];
    const out = rsi(values, 14);
    expect(out.slice(0, 14).every((v) => v === null)).toBe(true);
    const defined = out.filter((v): v is number => v !== null);
    expect(defined.length).toBeGreaterThan(0);
    for (const v of defined) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(100);
    }
  });

  it("returns all nulls when there are not enough values", () => {
    expect(rsi([1, 2, 3], 14).every((v) => v === null)).toBe(true);
  });
});

describe("true range & atr", () => {
  it("uses high-low when there is no gap and includes gaps otherwise", () => {
    const candles: Candle[] = [
      { time: 1, open: 100, high: 102, low: 100, close: 101, volume: 1 },
      { time: 2, open: 101, high: 110, low: 109, close: 109, volume: 1 },
      { time: 3, open: 109, high: 109, low: 107, close: 108, volume: 1 },
    ];
    const tr = trueRange(candles);
    expect(tr[0]).toBeCloseTo(2, 10);
    expect(tr[1]).toBeCloseTo(9, 10); // max(1, 9, 8)
    expect(tr[2]).toBeCloseTo(2, 10);
  });

  it("converges to a constant range on constant candles", () => {
    const candles: Candle[] = Array.from({ length: 12 }, (_, i) => ({
      time: i,
      open: 101,
      high: 102,
      low: 100,
      close: 101,
      volume: 10,
    }));
    const out = atr(candles, 5);
    expect(out.slice(0, 4).every((v) => v === null)).toBe(true);
    expect(out[4]).toBeCloseTo(2, 10);
    expect(out[11]).toBeCloseTo(2, 10);
  });
});

describe("bollinger bands", () => {
  it("collapses to the mean for a constant series", () => {
    const { upper, middle, lower } = bollinger(Array(10).fill(100), 5, 2);
    expect(upper[4]).toBeCloseTo(100, 10);
    expect(middle[4]).toBeCloseTo(100, 10);
    expect(lower[4]).toBeCloseTo(100, 10);
    expect(upper[3]).toBeNull();
  });

  it("orders upper > middle > lower when values vary", () => {
    const values = [10, 12, 11, 13, 15, 14, 16, 18];
    const { upper, middle, lower } = bollinger(values, 4, 2);
    const i = values.length - 1;
    expect(upper[i]!).toBeGreaterThan(middle[i]!);
    expect(middle[i]!).toBeGreaterThan(lower[i]!);
    expect(middle[i]).toBeCloseTo((14 + 16 + 18 + 15) / 4, 10);
  });
});

describe("macd", () => {
  it("aligns lines to the input and histogram equals macd - signal where defined", () => {
    const values = Array.from({ length: 80 }, (_, i) => 100 + Math.sin(i / 5) * 4 + i * 0.2);
    const { macd: line, signal, histogram } = macd(values, 12, 26, 9);
    expect(line).toHaveLength(80);
    expect(signal).toHaveLength(80);
    expect(histogram).toHaveLength(80);
    expect(line[24]).toBeNull(); // needs slow (26) values
    expect(line[25]).not.toBeNull();
    let checked = 0;
    for (let i = 0; i < values.length; i++) {
      if (line[i] !== null && signal[i] !== null) {
        expect(signal[i]).not.toBeNull();
        expect(histogram[i]!).toBeCloseTo(line[i]! - signal[i]!, 9);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(20);
    expect(signal.slice(0, 33).every((v) => v === null)).toBe(true);
  });
});

describe("stochastic", () => {
  it("is near 100 in a persistent uptrend and bounded 0..100", () => {
    const candles = mk(Array.from({ length: 40 }, (_, i) => 100 + i), { spread: 0.3 });
    const { k, d } = stochastic(candles, 14, 3, 3);
    expect(k[12]).toBeNull();
    const lastK = k[k.length - 1];
    const lastD = d[d.length - 1];
    expect(lastK).not.toBeNull();
    expect(lastD).not.toBeNull();
    expect(lastK!).toBeGreaterThan(80);
    expect(lastK!).toBeLessThanOrEqual(100);
    for (const v of k) {
      if (v !== null) {
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(100);
      }
    }
  });
});

describe("vwap", () => {
  it("weights typical price by volume and resets at the UTC day boundary", () => {
    const candles: Candle[] = [
      { time: 0, open: 10, high: 10, low: 10, close: 10, volume: 1 },
      { time: 3600, open: 20, high: 20, low: 20, close: 20, volume: 3 },
      { time: 86400, open: 30, high: 30, low: 30, close: 30, volume: 1 },
    ];
    const out = vwap(candles);
    expect(out[0]).toBeCloseTo(10, 10);
    expect(out[1]).toBeCloseTo((10 * 1 + 20 * 3) / 4, 10);
    expect(out[2]).toBeCloseTo(30, 10); // new UTC day resets accumulation
  });

  it("falls back to typical price when volume is zero", () => {
    const candles: Candle[] = [{ time: 0, open: 10, high: 12, low: 8, close: 10, volume: 0 }];
    expect(vwap(candles)[0]).toBeCloseTo(10, 10);
  });
});

describe("supertrend", () => {
  it("tracks the trend direction of a clean uptrend and downtrend after warmup", () => {
    const up = supertrend(mk(Array.from({ length: 60 }, (_, i) => 100 + i * 0.8)), 10, 3);
    expect(up.value.slice(0, 9).every((v) => v === null)).toBe(true);
    expect(up.direction[59]).toBe(1);
    expect(up.value[59]).not.toBeNull();
    expect(up.value[59]!).toBeLessThan(100 + 59 * 0.8);

    const down = supertrend(mk(Array.from({ length: 60 }, (_, i) => 200 - i * 0.8)), 10, 3);
    expect(down.direction[59]).toBe(-1);
    expect(down.value[59]!).toBeGreaterThan(200 - 59 * 0.8);
  });
});

describe("ichimoku", () => {
  it("shifts senkou spans forward and the lagging span back by displacement", () => {
    const candles = mk(Array.from({ length: 120 }, (_, i) => 100 + Math.sin(i / 6) * 5 + i * 0.1));
    const ic = ichimoku(candles, 9, 26, 52, 26);
    expect(ic.tenkan[7]).toBeNull();
    expect(ic.tenkan[8]).not.toBeNull();
    expect(ic.kijun[24]).toBeNull();
    expect(ic.kijun[25]).not.toBeNull();
    expect(ic.spanA.length).toBeGreaterThan(0);
    for (const pt of ic.spanA) expect(pt.index).toBeGreaterThanOrEqual(26 + 25);
    expect(ic.chikou).toHaveLength(120 - 26);
    expect(ic.chikou[0]).toEqual({ index: 0, value: candles[26]!.close });
    expect(ic.chikou[ic.chikou.length - 1]).toEqual({ index: 120 - 1 - 26, value: candles[119]!.close });
  });
});

describe("computeIndicator & latestIndicatorSnapshot", () => {
  const candles = mk(Array.from({ length: 100 }, (_, i) => 50 + Math.sin(i / 7) * 5 + i * 0.15));

  it("returns overlay and oscillator panes with series aligned to candle times", () => {
    const smaRes = computeIndicator("sma", candles, { period: 10 });
    expect(smaRes.pane).toBe("overlay");
    expect(smaRes.series[0]!.key).toBe("sma");
    expect(smaRes.series[0]!.data).toHaveLength(100 - 10 + 1);
    expect(smaRes.series[0]!.data[0]!.time).toBe(candles[9]!.time);

    const rsiRes = computeIndicator("rsi", candles, { period: 14 });
    expect(rsiRes.pane).toBe("oscillator");
    expect(rsiRes.levels).toEqual([30, 70]);
    expect(rsiRes.series[0]!.data.length).toBe(100 - 14);
    const last = rsiRes.series[0]!.data[rsiRes.series[0]!.data.length - 1]!;
    expect(last.value).toBeGreaterThanOrEqual(0);
    expect(last.value).toBeLessThanOrEqual(100);
  });

  it("builds MACD histogram and lines, volume histogram, and skips null/NaN points", () => {
    const macdRes = computeIndicator("macd", candles);
    expect(macdRes.series.map((s) => s.key)).toEqual(["macdHist", "macd", "macdSignal"]);
    expect(macdRes.series[0]!.type).toBe("histogram");
    expect(macdRes.series[1]!.data.every((p) => Number.isFinite(p.value))).toBe(true);

    const vol = computeIndicator("volume", candles);
    expect(vol.pane).toBe("oscillator");
    expect(vol.series[0]!.data).toHaveLength(candles.length);
    expect(vol.series[0]!.data[0]!.color).toBeTruthy();

    const fib = computeIndicator("fibonacci", candles);
    expect(fib.priceLines).toHaveLength(7);
    expect(fib.series).toHaveLength(0);
  });

  it("summarises the latest readings for AI context", () => {
    const snap = latestIndicatorSnapshot("rsi", candles, { period: 14 });
    expect(snap.rsi).not.toBeNull();
    expect(snap.value).toBe(snap.rsi);
    const macdSnap = latestIndicatorSnapshot("macd", candles);
    expect(macdSnap.macdHist).not.toBeNull();
    expect(macdSnap.macd).not.toBeNull();
    expect(macdSnap.macdSignal).not.toBeNull();
  });
});

describe("expanded indicator library", () => {
  it("ships every indicator required by the indicators directive", () => {
    const types = new Set(INDICATOR_DEFS.map((d) => d.type));
    for (const required of [
      "sma",
      "ema",
      "wma",
      "vwma",
      "supertrend",
      "ichimoku",
      "psar",
      "rsi",
      "macd",
      "stochastic",
      "cci",
      "adx",
      "momentum",
      "roc",
      "bollinger",
      "atr",
      "keltner",
      "donchian",
      "volume",
      "obv",
      "vwap",
      "volumeProfile",
    ] as const) {
      expect(types.has(required)).toBe(true);
    }
    const categories = new Set(INDICATOR_DEFS.map((d) => d.category));
    expect(categories.has("Trend")).toBe(true);
    expect(categories.has("Momentum")).toBe(true);
    expect(categories.has("Volatility")).toBe(true);
    expect(categories.has("Volume")).toBe(true);
    for (const def of INDICATOR_DEFS) {
      expect(def.colors.length).toBeGreaterThan(0);
    }
    expect(indicatorDefaultColors("sma", 0)).toEqual(["#2962ff"]);
    expect(indicatorDefaultColors("sma", 1)).toEqual(["#f59e0b"]);
    expect(indicatorDefaultColors("ema", 0)).toEqual(["#f59e0b"]);
  });

  it("computes WMA with linear weights and null warmup", () => {
    expectSeriesEqual(wma([1, 2, 3], 2), [null, 5 / 3, 8 / 3]);
    expectSeriesEqual(wma([5, 5, 5, 5], 3), [null, null, 5, 5]);
    expect(wma([1, 2], 3)).toEqual([null, null]);
  });

  it("computes volume-weighted MA and returns null when volume is absent", () => {
    const candles: Candle[] = [
      { time: 1, open: 10, high: 10, low: 10, close: 10, volume: 1 },
      { time: 2, open: 20, high: 20, low: 20, close: 20, volume: 3 },
      { time: 3, open: 30, high: 30, low: 30, close: 30, volume: 1 },
    ];
    expectSeriesEqual(vwma(candles, 2), [null, (10 * 1 + 20 * 3) / 4, (20 * 3 + 30 * 1) / 4]);
    const noVolume = candles.map((c) => ({ ...c, volume: 0 }));
    expect(vwma(noVolume, 2)).toEqual([null, null, null]);
  });

  it("computes Parabolic SAR below rising prices and above falling prices", () => {
    const up = mk(Array.from({ length: 40 }, (_, i) => 100 + i * 0.8));
    const upPsar = psar(up, 0.02, 0.2);
    const last = upPsar[upPsar.length - 1];
    expect(last).not.toBeNull();
    expect(last!).toBeLessThan(up[up.length - 1]!.low);
    for (const v of upPsar) {
      if (v !== null) expect(Number.isFinite(v)).toBe(true);
    }
    const down = mk(Array.from({ length: 40 }, (_, i) => 200 - i * 0.8));
    const downPsar = psar(down, 0.02, 0.2);
    const downLast = downPsar[downPsar.length - 1];
    expect(downLast).not.toBeNull();
    expect(downLast!).toBeGreaterThan(down[down.length - 1]!.high);
  });

  it("computes CCI around zero for constant prices and positive for a steady rise", () => {
    const flat = mk(Array(30).fill(100), { spread: 0.5 });
    const flatCci = cci(flat, 20);
    expect(flatCci[18]).toBeNull();
    expect(flatCci[29]).toBeCloseTo(0, 10);
    const rising = mk(Array.from({ length: 30 }, (_, i) => 100 + i), { spread: 0.2 });
    const risingCci = cci(rising, 20);
    expect(risingCci[29]!).toBeGreaterThan(0);
  });

  it("computes ADX with +DI/-DI and confirms trend direction", () => {
    const up = mk(Array.from({ length: 80 }, (_, i) => 100 + i * 0.6), { spread: 0.4 });
    const upRes = adx(up, 14);
    expect(upRes.adx[26]).toBeNull();
    expect(upRes.adx[80 - 1]).not.toBeNull();
    expect(upRes.plusDI[79]!).toBeGreaterThan(upRes.minusDI[79]!);
    expect(upRes.adx[79]!).toBeGreaterThan(20);
    expect(upRes.plusDI[13]).toBeNull();

    const down = mk(Array.from({ length: 80 }, (_, i) => 200 - i * 0.6), { spread: 0.4 });
    const downRes = adx(down, 14);
    expect(downRes.minusDI[79]!).toBeGreaterThan(downRes.plusDI[79]!);
    expect(downRes.adx[79]!).toBeGreaterThan(20);
  });

  it("computes Momentum and ROC aligned to the lagged close", () => {
    const values = [10, 12, 15, 14, 16];
    expectSeriesEqual(momentum(values, 2), [null, null, 5, 2, 1]);
    expectSeriesEqual(roc(values, 2), [null, null, 50, (14 - 12) / 12 * 100, (16 - 15) / 15 * 100]);
    expect(roc([0, 1, 2], 1)[1]).toBeNull();
  });

  it("computes Keltner channels from EMA and ATR with ordered bands", () => {
    const candles = mk(Array.from({ length: 60 }, (_, i) => 100 + Math.sin(i / 4) * 3));
    const k = keltner(candles, 20, 10, 2);
    expect(k.upper[18]).toBeNull();
    const last = 59;
    expect(k.middle[last]).not.toBeNull();
    expect(k.upper[last]!).toBeGreaterThan(k.middle[last]!);
    expect(k.lower[last]!).toBeLessThan(k.middle[last]!);
    const expectedMiddle = ema(candles.map((c) => c.close), 20)[last]!;
    expect(k.middle[last]!).toBeCloseTo(expectedMiddle, 10);
    expect(k.upper[last]! - k.middle[last]!).toBeCloseTo(k.middle[last]! - k.lower[last]!, 10);
  });

  it("computes Donchian channel highs/lows over the rolling window", () => {
    const candles = mk([10, 11, 12, 13, 14], { spread: 1 });
    const d = donchian(candles, 3);
    expect(d.upper.slice(0, 2)).toEqual([null, null]);
    expect(d.upper[2]).toBeCloseTo(13, 10);
    expect(d.lower[2]).toBeCloseTo(9, 10);
    expect(d.middle[2]).toBeCloseTo(11, 10);
    expect(d.upper[4]).toBeCloseTo(15, 10);
    expect(d.lower[4]).toBeCloseTo(11, 10);
  });

  it("computes OBV from supplied volume and close direction", () => {
    const candles: Candle[] = [
      { time: 1, open: 10, high: 10, low: 10, close: 10, volume: 5 },
      { time: 2, open: 10, high: 12, low: 10, close: 12, volume: 7 },
      { time: 3, open: 12, high: 12, low: 10, close: 11, volume: 4 },
      { time: 4, open: 11, high: 11, low: 11, close: 11, volume: 9 },
      { time: 5, open: 11, high: 13, low: 11, close: 13, volume: 3 },
    ];
    expect(obv(candles)).toEqual([0, 7, 3, 3, 6]);
    expect(obv([])).toEqual([]);
  });

  it("supports session-aware and anchored VWAP", () => {
    const t1 = Date.UTC(2024, 0, 2, 2, 0) / 1000; // Jan 1 21:00 New York
    const t2 = Date.UTC(2024, 0, 2, 14, 0) / 1000; // Jan 2 09:00 New York (same UTC day)
    const sessionCandles: Candle[] = [
      { time: t1, open: 10, high: 10, low: 10, close: 10, volume: 1 },
      { time: t2, open: 20, high: 20, low: 20, close: 20, volume: 3 },
    ];
    const ny = vwap(sessionCandles, { anchor: "newYork" });
    expect(ny[0]).toBeCloseTo(10, 10);
    expect(ny[1]).toBeCloseTo(20, 10); // reset on the New York calendar day
    const utc = vwap(sessionCandles, { anchor: "utc" });
    expect(utc[1]).toBeCloseTo((10 * 1 + 20 * 3) / 4, 10);

    const sunday = Date.UTC(2024, 0, 7, 12, 0) / 1000;
    const monday = Date.UTC(2024, 0, 8, 12, 0) / 1000;
    const weekCandles: Candle[] = [
      { time: sunday - 3600, open: 10, high: 10, low: 10, close: 10, volume: 1 },
      { time: sunday, open: 20, high: 20, low: 20, close: 20, volume: 1 },
      { time: monday, open: 30, high: 30, low: 30, close: 30, volume: 1 },
    ];
    const weekly = vwap(weekCandles, { anchor: "week" });
    expect(weekly[1]).toBeCloseTo(15, 10);
    expect(weekly[2]).toBeCloseTo(30, 10);

    const anchoredCandles: Candle[] = [
      { time: 1, open: 10, high: 10, low: 10, close: 10, volume: 1 },
      { time: 2, open: 20, high: 20, low: 20, close: 20, volume: 1 },
      { time: 3, open: 30, high: 30, low: 30, close: 30, volume: 1 },
    ];
    const anchored = vwap(anchoredCandles, { anchor: "anchored", anchorBars: 1 });
    expect(anchored[0]).toBeNull();
    expect(anchored[1]).toBeCloseTo(20, 10);
    expect(anchored[2]).toBeCloseTo(25, 10);

    expect(resolveVwapAnchor("auto", { assetClass: "crypto" })).toBe("utc");
    expect(resolveVwapAnchor("auto", { assetClass: "stocks" })).toBe("newYork");
    expect(resolveVwapAnchor("auto", { assetClass: "forex" })).toBe("london");
    expect(resolveVwapAnchor("auto", {})).toBe("utc");
    expect(resolveVwapAnchor("tokyo", { assetClass: "stocks" })).toBe("tokyo");
  });

  it("builds series for the new indicator types through computeIndicator", () => {
    const candles = mk(Array.from({ length: 90 }, (_, i) => 100 + Math.sin(i / 6) * 5 + i * 0.15));
    const cases: Array<{ type: Parameters<typeof computeIndicator>[0]; keys: string[]; pane: "overlay" | "oscillator" }> = [
      { type: "wma", keys: ["wma"], pane: "overlay" },
      { type: "vwma", keys: ["vwma"], pane: "overlay" },
      { type: "psar", keys: ["psar"], pane: "overlay" },
      { type: "keltner", keys: ["kcUpper", "kcMiddle", "kcLower"], pane: "overlay" },
      { type: "donchian", keys: ["dcUpper", "dcMiddle", "dcLower"], pane: "overlay" },
      { type: "cci", keys: ["cci"], pane: "oscillator" },
      { type: "adx", keys: ["adx", "plusDI", "minusDI"], pane: "oscillator" },
      { type: "momentum", keys: ["momentum"], pane: "oscillator" },
      { type: "roc", keys: ["roc"], pane: "oscillator" },
      { type: "obv", keys: ["obv"], pane: "oscillator" },
    ];
    for (const c of cases) {
      const res = computeIndicator(c.type, candles, {});
      expect(res.pane).toBe(c.pane);
      expect(res.series.map((s) => s.key)).toEqual(c.keys);
      for (const s of res.series) expect(s.data.length).toBeGreaterThan(0);
    }
    const vwapRes = computeIndicator("vwap", candles, { anchor: 6, anchorBars: 20 });
    expect(vwapRes.series[0]!.label).toBe("VWAP anchored (20)");
    expect(vwapRes.series[0]!.data.length).toBe(21);
    const vpRes = computeIndicator("volumeProfile", candles, {});
    expect(vpRes.pane).toBe("overlay");
    expect(vpRes.series).toEqual([]);
  });

  it("summarises volume profile POC/VAH/VAL in the latest snapshot", () => {
    const profileCandles: Candle[] = [
      { time: 1, open: 10, high: 12, low: 10, close: 11, volume: 100 },
      { time: 2, open: 11, high: 13, low: 11, close: 12, volume: 100 },
      { time: 3, open: 12, high: 14, low: 12, close: 13, volume: 200 },
    ];
    const snap = latestIndicatorSnapshot("volumeProfile", profileCandles, { rows: 4, valueArea: 70 });
    expect(snap.supported).toBe(1);
    expect(snap.poc).toBeCloseTo(12.5, 8);
    expect(snap.vah).toBeCloseTo(14, 8);
    expect(snap.val).toBeCloseTo(11, 8);
    const unsupported = latestIndicatorSnapshot(
      "volumeProfile",
      profileCandles.map((c) => ({ ...c, volume: 0 })),
      {},
    );
    expect(unsupported.supported).toBe(0);
    expect(unsupported.poc).toBeNull();
  });
});
