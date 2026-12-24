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
