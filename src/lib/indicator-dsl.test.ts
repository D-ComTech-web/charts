import { describe, expect, it } from "vitest";
import type { Candle } from "./types";
import { sma } from "./indicators";
import {
  computeCustomIndicator,
  CUSTOM_SCRIPT_TEMPLATE,
  customScriptDefaults,
  DSL_LIMITS,
  parseCustomIndicator,
  validateCustomIndicator,
} from "./indicator-dsl";

function mk(closes: number[]): Candle[] {
  return closes.map((close, i) => ({
    time: 1_700_000_000 + i * 3600,
    open: i === 0 ? close : closes[i - 1]!,
    high: Math.max(close, i === 0 ? close : closes[i - 1]!) + 0.5,
    low: Math.min(close, i === 0 ? close : closes[i - 1]!) - 0.5,
    close,
    volume: 100 + i * 10,
  }));
}

describe("custom indicator DSL — validation", () => {
  it("accepts the template script and reports pane, inputs and plots", () => {
    const validation = validateCustomIndicator(CUSTOM_SCRIPT_TEMPLATE);
    expect(validation.ok).toBe(true);
    expect(validation.errors).toEqual([]);
    expect(validation.parsed).toMatchObject({
      pane: "oscillator",
      inputs: [
        { key: "length", default: 14, min: 2, max: 100, step: 1 },
        { key: "smooth", default: 5, min: 1, max: 50, step: 1 },
      ],
    });
    expect(validation.parsed?.plots.map((p) => p.key)).toEqual(["momentum", "signal", "spread"]);
  });

  it("supports name/description directives and defaults the pane to overlay", () => {
    const parsed = parseCustomIndicator("name: Test\ninput length = 3\nplot ma = sma(close, length)");
    expect(parsed).toMatchObject({ name: "Test", pane: "overlay" });
    expect(parsed?.plots).toEqual([{ key: "ma", label: "ma" }]);
  });

  it("reports syntax errors with line and column", () => {
    const result = validateCustomIndicator("pane: overlay\nplot a = sma(close, 3\nplot b = close");
    expect(result.ok).toBe(false);
    const err = result.errors[0]!;
    expect(err.line).toBe(2);
    expect(err.message).toMatch(/Expected "\)"/);
    expect(err.column).toBeGreaterThan(1);
  });

  it("rejects unknown functions, unknown identifiers, arity mismatches and forward references", () => {
    const unknownFn = validateCustomIndicator("plot a = eval(close)");
    expect(unknownFn.ok).toBe(false);
    expect(unknownFn.errors[0]!.message).toMatch(/Unknown function "eval\(\)"/);

    const unknownId = validateCustomIndicator("plot a = globalThis");
    expect(unknownId.ok).toBe(false);
    expect(unknownId.errors[0]!.message).toMatch(/Unknown identifier "globalThis"/);

    const arity = validateCustomIndicator("plot a = sma(close)");
    expect(arity.ok).toBe(false);
    expect(arity.errors[0]!.message).toMatch(/expects 2 arguments/);

    const forward = validateCustomIndicator("plot a = b + 1\nplot b = close");
    expect(forward.ok).toBe(false);
    expect(forward.errors[0]!.message).toMatch(/Unknown identifier "b"/);
  });

  it("rejects reserved names, duplicate names and missing plots", () => {
    expect(validateCustomIndicator("input close = 5\nplot a = close").ok).toBe(false);
    expect(validateCustomIndicator("plot sma = close").ok).toBe(false);
    expect(validateCustomIndicator("input len = 5\ninput len = 6\nplot a = close").ok).toBe(false);
    expect(validateCustomIndicator("pane: overlay").errors[0]!.message).toMatch(/at least one plot/);
    expect(validateCustomIndicator("plot a = close\nplot a = open").ok).toBe(false);
  });

  it("validates input parameter ranges", () => {
    const tooLow = validateCustomIndicator("input length = 1 min 2 max 10\nplot a = sma(close, length)");
    expect(tooLow.ok).toBe(false);
    expect(tooLow.errors[0]!.message).toMatch(/must be within 2\.\.10/);

    const badStep = validateCustomIndicator("input length = 5 step 0\nplot a = sma(close, length)");
    expect(badStep.ok).toBe(false);
    expect(badStep.errors[0]!.message).toMatch(/step must be positive/);

    const badMinMax = validateCustomIndicator("input length = 5 min 10 max 2\nplot a = sma(close, length)");
    expect(badMinMax.ok).toBe(false);
  });

  it("rejects unknown directives and panes", () => {
    expect(validateCustomIndicator("strategy: breakout\nplot a = close").errors[0]!.message).toMatch(/Unknown statement/);
    expect(validateCustomIndicator("pane: chart\nplot a = close").errors[0]!.message).toMatch(/Unknown pane/);
  });

  it("enforces script size, plot count, input count and nesting limits", () => {
    const long = "plot a = close\n" + "x".repeat(DSL_LIMITS.maxSourceLength);
    expect(validateCustomIndicator(long).errors[0]!.message).toMatch(/too long/);

    const manyPlots = Array.from({ length: DSL_LIMITS.maxPlots + 1 }, (_, i) => `plot p${i} = close`).join("\n");
    expect(validateCustomIndicator(manyPlots).ok).toBe(false);
    expect(validateCustomIndicator(manyPlots).errors[0]!.message).toMatch(/Too many plots/);

    const manyInputs = Array.from({ length: DSL_LIMITS.maxInputs + 1 }, (_, i) => `input i${i} = 1`).join("\n") + "\nplot a = close";
    expect(validateCustomIndicator(manyInputs).ok).toBe(false);
    expect(validateCustomIndicator(manyInputs).errors[0]!.message).toMatch(/Too many inputs/);

    const nested = "plot a = " + "(".repeat(DSL_LIMITS.maxDepth + 2) + "close" + ")".repeat(DSL_LIMITS.maxDepth + 2);
    expect(validateCustomIndicator(nested).ok).toBe(false);
    expect(validateCustomIndicator(nested).errors[0]!.message).toMatch(/too deep/);
  });

  it("rejects JavaScript-like code and host identifiers", () => {
    for (const source of [
      "plot a = process.env.SECRET",
      "plot a = constructor",
      "plot a = new Function('return 1')()",
      "plot a = import('fs')",
      "plot a = () => 1",
    ]) {
      expect(validateCustomIndicator(source).ok).toBe(false);
    }
  });

  it("catches runtime period errors during validation", () => {
    const zero = validateCustomIndicator("plot a = sma(close, 0)");
    expect(zero.ok).toBe(false);
    expect(zero.errors[0]!.message).toMatch(/positive whole number/);

    const nonScalar = validateCustomIndicator("plot a = shift(close, close)");
    expect(nonScalar.ok).toBe(false);
    expect(nonScalar.errors[0]!.message).toMatch(/constant number/);
  });
});

describe("custom indicator DSL — evaluation", () => {
  const closes = Array.from({ length: 60 }, (_, i) => 100 + Math.sin(i / 5) * 4 + i * 0.2);
  const candles = mk(closes);

  it("computes output series identical to the built-in primitives", () => {
    const source = "pane: overlay\ninput length = 10 min 2 max 100\nplot ma = sma(close, length)";
    const result = computeCustomIndicator(source, { length: 10 }, candles);
    expect(result.ok).toBe(true);
    const expected = sma(closes, 10);
    const series = result.series[0]!;
    expect(series.key).toBe("ma");
    expect(series.type).toBe("line");
    expect(series.data).toHaveLength(closes.length - 10 + 1);
    series.data.forEach((pt, idx) => {
      expect(pt.time).toBe(candles[idx + 9]!.time);
      expect(pt.value).toBeCloseTo(expected[idx + 9]!, 8);
    });
  });

  it("evaluates arithmetic, reference plots, elementwise functions and boolean comparisons", () => {
    const source = `input fast = 3 min 2 max 50
input slow = 8 min 2 max 50
plot fastMa = sma(close, fast)
plot slowMa = sma(close, slow)
plot spread = fastMa - slowMa
plot above = fastMa > slowMa
plot clipped = max(min(spread, 1), -1)
plot shifted = shift(close, 1)`;
    const result = computeCustomIndicator(source, {}, candles);
    expect(result.ok).toBe(true);
    expect(result.series.map((s) => s.key)).toEqual(["fastMa", "slowMa", "spread", "above", "clipped", "shifted"]);
    const fastMap = new Map(result.series[0]!.data.map((p) => [p.time, p.value]));
    const slowMap = new Map(result.series[1]!.data.map((p) => [p.time, p.value]));
    const spreadMap = new Map(result.series[2]!.data.map((p) => [p.time, p.value]));
    const aboveMap = new Map(result.series[3]!.data.map((p) => [p.time, p.value]));
    const clippedMap = new Map(result.series[4]!.data.map((p) => [p.time, p.value]));
    let checked = 0;
    for (const pt of result.series[2]!.data) {
      const diff = fastMap.get(pt.time)! - slowMap.get(pt.time)!;
      expect(pt.value).toBeCloseTo(diff, 8);
      expect(aboveMap.get(pt.time)).toBe(diff > 0 ? 1 : 0);
      expect(clippedMap.get(pt.time)).toBeCloseTo(Math.max(-1, Math.min(1, diff)), 8);
      checked++;
    }
    expect(checked).toBeGreaterThan(20);
    const shifted = result.series[5]!.data;
    // shift(close, 1) is undefined on the first bar (filtered), then aligns to the prior close.
    expect(shifted).toHaveLength(candles.length - 1);
    expect(shifted[0]!.time).toBe(candles[1]!.time);
    expect(shifted[0]!.value).toBeCloseTo(closes[0]!, 8);
    expect(shifted[1]!.value).toBeCloseTo(closes[1]!, 8);
    expect(shifted[2]!.value).toBeCloseTo(closes[2]!, 8);
  });

  it("broadcasts scalar plots into a constant series and supports atr/roc/crossOver/cum", () => {
    const source = `plot level = 70
plot r = roc(close, 5)
plot a = atr(14)
plot cross = crossOver(sma(close, 3), sma(close, 8))
plot running = cum(volume)`;
    const result = computeCustomIndicator(source, {}, candles);
    expect(result.ok).toBe(true);
    const level = result.series[0]!;
    expect(level.data).toHaveLength(candles.length);
    expect(level.data.every((p) => p.value === 70)).toBe(true);
    const roc = result.series[1]!;
    expect(roc.data[0]!.value).toBeCloseTo(((closes[5]! - closes[0]!) / closes[0]!) * 100, 8);
    const cross = result.series[3]!;
    expect(cross.data.every((p) => p.value === 0 || p.value === 1)).toBe(true);
    const running = result.series[4]!;
    expect(running.data[running.data.length - 1]!.value).toBeCloseTo(
      candles.reduce((sum, c) => sum + c.volume, 0),
      6,
    );
  });

  it("uses defaults, overrides per-instance params and clamps to declared ranges", () => {
    const source = "input length = 5 min 2 max 10\nplot ma = sma(close, length)";
    expect(customScriptDefaults(null, source)).toEqual({ length: 5 });
    const at5 = computeCustomIndicator(source, {}, candles);
    const at3 = computeCustomIndicator(source, { length: 3 }, candles);
    const clamped = computeCustomIndicator(source, { length: 99 }, candles);
    expect(at5.series[0]!.data.length).toBe(closes.length - 5 + 1);
    expect(at3.series[0]!.data.length).toBe(closes.length - 3 + 1);
    expect(clamped.series[0]!.data.length).toBe(closes.length - 10 + 1);
  });

  it("returns the validation errors instead of throwing for invalid scripts", () => {
    const result = computeCustomIndicator("plot a = sma(close, 0)", {}, candles);
    expect(result.ok).toBe(false);
    expect(result.series).toEqual([]);
    expect(result.errors[0]!.line).toBe(1);
  });

  it("does not use eval or Function anywhere in the DSL implementation", async () => {
    const source = await import("node:fs").then((fs) => fs.readFileSync("src/lib/indicator-dsl.ts", "utf8"));
    expect(source).not.toMatch(/\beval\s*\(/);
    expect(source).not.toMatch(/new\s+Function/);
  });
});

describe("custom indicator DSL — chained warmup handling", () => {
  const closes = Array.from({ length: 80 }, (_, i) => 100 + Math.sin(i / 5) * 5 + i * 0.2);
  const candles = mk(closes);

  it("recovers after leading warmup gaps when chaining indicators", () => {
    const source = `input length = 14 min 2 max 100
input smooth = 5 min 1 max 50
plot momentum = rsi(close, length)
plot signal = sma(momentum, smooth)
plot smoothed = ema(momentum, smooth)`;
    const result = computeCustomIndicator(source, {}, candles);
    expect(result.ok).toBe(true);
    const signal = result.series[1]!;
    const smoothed = result.series[2]!;
    expect(signal.data.length).toBeGreaterThan(0);
    expect(signal.data[signal.data.length - 1]!.time).toBe(candles[candles.length - 1]!.time);
    expect(Number.isFinite(signal.data[signal.data.length - 1]!.value)).toBe(true);
    expect(signal.data[0]!.time).toBe(candles[14 + 5 - 1]!.time);
    expect(smoothed.data.length).toBeGreaterThan(0);
    expect(Number.isFinite(smoothed.data[smoothed.data.length - 1]!.value)).toBe(true);
  });
});
