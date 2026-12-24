import { describe, expect, it } from "vitest";
import type { Candle } from "@/lib/types";
import { buildIndicatorReadouts, readoutAt, shortSeriesLabel } from "./readouts";

const candles: Candle[] = [1, 2, 3, 4, 5].map((close, i) => ({
  time: 60 * (i + 1),
  open: close - 0.5,
  high: close + 0.5,
  low: close - 1,
  close,
  volume: close * 100,
}));

describe("buildIndicatorReadouts", () => {
  it("aligns indicator values to candle indices", () => {
    const readouts = buildIndicatorReadouts([{ id: "i1", type: "sma", params: { period: 2 }, visible: true }], candles);
    expect(readouts).toHaveLength(1);
    const r = readouts[0]!;
    expect(r.title).toBe("SMA 2");
    expect(r.series[0]!.values).toEqual([null, 1.5, 2.5, 3.5, 4.5]);
  });

  it("skips hidden indicators and indicator-only price-line overlays", () => {
    const readouts = buildIndicatorReadouts(
      [
        { id: "hidden", type: "ema", params: { period: 3 }, visible: false },
        { id: "fib", type: "fibonacci", params: {}, visible: true },
        { id: "rsi", type: "rsi", params: { period: 2 }, visible: true },
      ],
      candles,
    );
    expect(readouts.map((r) => r.id)).toEqual(["rsi"]);
    expect(readouts[0]!.series[0]!.key).toBe("rsi");
  });

  it("exposes short labels for multi-series indicators", () => {
    const readouts = buildIndicatorReadouts([{ id: "bb", type: "bollinger", params: { period: 2, stdDev: 2 }, visible: true }], candles);
    expect(readouts[0]!.title).toBe("Bollinger Bands");
    const at = readoutAt(readouts, 4, candles.length);
    expect(at[0]!.values.map((v) => v.label)).toEqual(["Upper", "Basis", "Lower"]);
    expect(at[0]!.values.every((v) => typeof v.value === "number")).toBe(true);
  });

  it("extracts the hovered index and falls back to the latest bar", () => {
    const readouts = buildIndicatorReadouts([{ id: "i1", type: "sma", params: { period: 2 }, visible: true }], candles);
    expect(readoutAt(readouts, 1, candles.length)[0]!.values[0]!.value).toBe(1.5);
    expect(readoutAt(readouts, -1, candles.length)[0]!.values[0]!.value).toBe(4.5);
    expect(readoutAt(readouts, 99, candles.length)[0]!.values[0]!.value).toBe(4.5);
    expect(readoutAt(readouts, 0, 0)).toEqual([]);
  });

  it("falls back to the series label for unknown keys", () => {
    expect(shortSeriesLabel("custom", "Custom line")).toBe("Custom line");
    expect(shortSeriesLabel("bbUpper", "ignored")).toBe("Upper");
  });
});

describe("readouts — volume profile, styles and custom scripts", () => {
  const volumeCandles: Candle[] = [
    { time: 1, open: 10, high: 12, low: 10, close: 11, volume: 100 },
    { time: 2, open: 11, high: 13, low: 11, close: 12, volume: 100 },
    { time: 3, open: 12, high: 14, low: 12, close: 13, volume: 200 },
  ];

  it("reports volume profile POC/VAH/VAL when volume exists", () => {
    const readouts = buildIndicatorReadouts(
      [{ id: "vp", type: "volumeProfile", params: { rows: 4, valueArea: 70, rangeMode: 0 }, visible: true }],
      volumeCandles,
    );
    expect(readouts).toHaveLength(1);
    expect(readouts[0]!.title).toBe("Volume Profile");
    expect(readouts[0]!.series.map((s) => s.key)).toEqual(["poc", "vah", "val"]);
    const at = readoutAt(readouts, 2, volumeCandles.length);
    const values = Object.fromEntries(at[0]!.values.map((v) => [v.key, v.value]));
    expect(values.poc).toBeCloseTo(12.5, 8);
    expect(values.vah).toBeCloseTo(14, 8);
    expect(values.val).toBeCloseTo(11, 8);
    expect(at[0]!.note).toBeUndefined();
  });

  it("shows an explicit unsupported note when volume is not supplied", () => {
    const noVolume = volumeCandles.map((c) => ({ ...c, volume: 0 }));
    const readouts = buildIndicatorReadouts([{ id: "vp", type: "volumeProfile", params: {}, visible: true }], noVolume);
    expect(readouts).toHaveLength(1);
    expect(readouts[0]!.series).toEqual([]);
    expect(readouts[0]!.note).toMatch(/not supplied/i);
    const at = readoutAt(readouts, 1, noVolume.length);
    expect(at).toHaveLength(1);
    expect(at[0]!.note).toMatch(/not supplied/i);
  });

  it("respects per-instance style colours and plot visibility in legend readouts", () => {
    const readouts = buildIndicatorReadouts(
      [
        {
          id: "s1",
          type: "sma",
          params: { period: 2 },
          visible: true,
          style: { colors: ["#ff0000"], lineWidth: 2, lineStyle: "solid", opacity: 0.5, plots: {}, pane: "auto" },
        },
        {
          id: "bb1",
          type: "bollinger",
          params: { period: 2, stdDev: 2 },
          visible: true,
          style: { colors: ["#111111", "#222222", "#333333"], lineWidth: 2, lineStyle: "solid", opacity: 1, plots: { bbLower: false }, pane: "auto" },
        },
        {
          id: "hiddenPlot",
          type: "sma",
          params: { period: 2 },
          visible: true,
          style: { plots: { sma: false } },
        },
      ],
      candles,
    );
    expect(readouts.map((r) => r.id)).toEqual(["s1", "bb1"]);
    expect(readouts[0]!.series[0]!.color).toBe("rgba(255, 0, 0, 0.5)");
    expect(readouts[1]!.series.map((s) => s.key)).toEqual(["bbUpper", "bbMiddle"]);
    expect(readouts[1]!.series[0]!.color).toBe("#111111");
  });

  it("computes legend values for a custom script and reports missing or invalid scripts", () => {
    const script = {
      id: "scr_1",
      name: "Custom MA",
      description: "",
      source: "input length = 2 min 2 max 10\nplot ma = sma(close, length)\nplot diff = ma - close",
      createdAt: "",
      updatedAt: "",
    };
    const readouts = buildIndicatorReadouts(
      [{ id: "c1", type: "custom", scriptId: "scr_1", params: { length: 2 }, visible: true }],
      candles,
      { customScripts: [script] },
    );
    expect(readouts).toHaveLength(1);
    expect(readouts[0]!.title).toBe("Custom MA");
    expect(readouts[0]!.series.map((s) => s.key)).toEqual(["ma", "diff"]);
    const at = readoutAt(readouts, 4, candles.length);
    expect(at[0]!.values[0]!.value).toBeCloseTo(4.5, 8);

    const missing = buildIndicatorReadouts([{ id: "c2", type: "custom", scriptId: "gone", params: {}, visible: true }], candles, { customScripts: [script] });
    expect(missing[0]!.error).toMatch(/Script not found/);

    const broken = buildIndicatorReadouts(
      [{ id: "c3", type: "custom", scriptId: "scr_bad", params: {}, visible: true }],
      candles,
      { customScripts: [{ ...script, id: "scr_bad", source: "plot a = sma(close, 0)" }] },
    );
    expect(broken[0]!.error).toMatch(/Line 1/);
    const atBroken = readoutAt(broken, 0, candles.length);
    expect(atBroken[0]!.error).toMatch(/Line 1/);
  });
});
