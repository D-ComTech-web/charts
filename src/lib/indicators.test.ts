import { describe, expect, it } from "vitest";
import {
  atr,
  bollinger,
  computeIndicator,
  ema,
  ichimoku,
  latestIndicatorSnapshot,
  macd,
  rsi,
  sma,
  stochastic,
  supertrend,
  trueRange,
  vwap,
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
