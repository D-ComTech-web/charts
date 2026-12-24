import { describe, expect, it } from "vitest";
import { computeIndicatorReadouts, formatIndicatorValue } from "./indicator-readouts";
import { computeIndicator } from "./indicators";
import type { Candle } from "./types";

function candles(closes: number[]): Candle[] {
  return closes.map((close, i) => ({
    time: 1_700_000_000 + i * 3600,
    open: close,
    high: close + 1,
    low: close - 1,
    close,
    volume: 100 + i,
  }));
}

describe("formatIndicatorValue", () => {
  it("renders missing and non-finite values as an em dash", () => {
    expect(formatIndicatorValue(null)).toBe("—");
    expect(formatIndicatorValue(undefined)).toBe("—");
    expect(formatIndicatorValue(Number.NaN)).toBe("—");
    expect(formatIndicatorValue(Number.POSITIVE_INFINITY)).toBe("—");
  });

  it("scales precision with magnitude", () => {
    expect(formatIndicatorValue(64_215.5)).toBe("64,215.5");
    expect(formatIndicatorValue(56.4321)).toBe("56.43");
    expect(formatIndicatorValue(2.34567)).toBe("2.346");
    expect(formatIndicatorValue(0.012345)).toBe("0.01235");
  });
});

describe("computeIndicatorReadouts", () => {
  const data = candles(Array.from({ length: 60 }, (_, i) => 100 + Math.sin(i / 4) * 5 + i * 0.2));

  it("ignores hidden indicators", () => {
    const out = computeIndicatorReadouts(
      [
        { id: "a", type: "sma", params: { period: 20 }, visible: false },
        { id: "b", type: "rsi", params: { period: 14 }, visible: true },
      ],
      data,
    );
    expect(out).toHaveLength(1);
    expect(out[0]!.type).toBe("rsi");
  });

  it("matches the values computed by the chart indicator engine", () => {
    const out = computeIndicatorReadouts([{ id: "sma", type: "sma", params: { period: 20 }, visible: true }], data);
    expect(out).toHaveLength(1);
    const expected = computeIndicator("sma", data, { period: 20 }).series[0]!.data.at(-1)!.value;
    expect(out[0]!.series).toHaveLength(1);
    expect(out[0]!.series[0]!.label).toBe("SMA 20");
    expect(out[0]!.series[0]!.value).toBe(formatIndicatorValue(expected));
  });

  it("returns a dash when there are not enough candles for the indicator", () => {
    const out = computeIndicatorReadouts([{ id: "rsi", type: "rsi", params: { period: 14 }, visible: true }], candles([100, 101]));
    expect(out).toHaveLength(1);
    expect(out[0]!.series[0]!.value).toBe("—");
  });

  it("uses the indicator colour override for the primary series", () => {
    const out = computeIndicatorReadouts([{ id: "sma", type: "sma", params: { period: 20 }, visible: true, color: "#ff0000" }], data);
    expect(out[0]!.series[0]!.color).toBe("#ff0000");
  });

  it("summarises price-line-only overlays such as Fibonacci levels", () => {
    const out = computeIndicatorReadouts([{ id: "fib", type: "fibonacci", params: { lookback: 50 }, visible: true }], data);
    expect(out).toHaveLength(1);
    expect(out[0]!.series[0]!.value).toBe("7 levels");
  });

  it("is empty when no indicators are configured", () => {
    expect(computeIndicatorReadouts([], data)).toEqual([]);
  });
});
