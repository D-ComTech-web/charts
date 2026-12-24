import { describe, expect, it } from "vitest";
import { cloneChartIndicator, normalizeChartIndicator, normalizeChartIndicators } from "./indicator-model";
import { IndicatorPresetDataSchema, presetIndicatorsToRow, sanitizePresetIndicators } from "@/lib/cloud/indicator-preset-schema";

describe("normalizeChartIndicator", () => {
  it("rejects unknown types and custom indicators without a script reference", () => {
    expect(normalizeChartIndicator({ id: "a", type: "nope" })).toBeNull();
    expect(normalizeChartIndicator({ id: "a", type: "custom" })).toBeNull();
    expect(normalizeChartIndicator(null)).toBeNull();
    expect(normalizeChartIndicator([])).toBeNull();
  });

  it("fills default params, clamps numeric parameters and normalizes style", () => {
    const ind = normalizeChartIndicator({
      id: "r1",
      type: "rsi",
      params: { period: 9999, bogus: 1 },
      visible: false,
      style: { colors: ["#123456"], lineWidth: 9, opacity: 0.01, plots: { rsi: false }, pane: "own" },
    });
    expect(ind).not.toBeNull();
    expect(ind!.params).toEqual({ period: 100 });
    expect(ind!.visible).toBe(false);
    expect(ind!.style).toMatchObject({
      colors: ["#123456"],
      lineWidth: 4,
      opacity: 0.1,
      plots: { rsi: false },
      pane: "own",
    });
  });

  it("validates select parameters against their allowed options", () => {
    const vwap = normalizeChartIndicator({ id: "v1", type: "vwap", params: { anchor: 99, anchorBars: -50 } });
    expect(vwap!.params.anchor).toBe(0);
    expect(vwap!.params.anchorBars).toBe(0);
  });

  it("assigns instance-aware default colours for legacy SMA/EMA records", () => {
    expect(normalizeChartIndicator({ id: "a", type: "sma" }, 0)!.style.colors).toEqual(["#2962ff"]);
    expect(normalizeChartIndicator({ id: "b", type: "ema" }, 0)!.style.colors).toEqual(["#f59e0b"]);
    expect(normalizeChartIndicator({ id: "c", type: "rsi" }, 0)!.style.colors).toEqual(["#c084fc"]);
  });

  it("keeps custom indicators with a scriptId and sanitizes custom params", () => {
    const ind = normalizeChartIndicator({
      id: "c1",
      type: "custom",
      scriptId: "scr_1",
      params: { length: 14, "bad key": 1, nonFinite: Number.NaN, huge: 1e30 },
    });
    expect(ind).not.toBeNull();
    expect(ind!.scriptId).toBe("scr_1");
    expect(ind!.params).toEqual({ length: 14, huge: 1e12 });
    expect(ind!.style.colors.length).toBe(6);
  });

  it("deduplicates ids and drops invalid entries in a list", () => {
    const list = normalizeChartIndicators([
      { id: "dup", type: "sma" },
      { id: "dup", type: "ema" },
      { id: "bad", type: "unknown" },
      { id: "r", type: "rsi" },
    ]);
    expect(list.map((i) => `${i.id}:${i.type}`)).toEqual(["dup:sma", "r:rsi"]);
  });

  it("deep-clones styles and params for presets", () => {
    const base = normalizeChartIndicator({ id: "x", type: "macd" })!;
    const clone = cloneChartIndicator(base, { newId: true });
    expect(clone.id).not.toBe(base.id);
    expect(clone.params).not.toBe(base.params);
    expect(clone.style).not.toBe(base.style);
    expect(clone.style.colors).not.toBe(base.style.colors);
    expect(clone.style.plots).not.toBe(base.style.plots);
    expect(clone.params).toEqual(base.params);
  });
});

describe("indicator preset schema validation", () => {
  const valid = [{ id: "i1", type: "sma", params: { period: 20 }, visible: true, style: { colors: ["#2962ff"], lineWidth: 2, lineStyle: "solid", opacity: 1, plots: {}, pane: "auto" } }];

  it("serialises valid indicator stacks", () => {
    const parsed = IndicatorPresetDataSchema.parse(valid);
    expect(parsed).toHaveLength(1);
    expect(presetIndicatorsToRow(valid as never)).toEqual(valid);
  });

  it("rejects malformed data before writing to Supabase", () => {
    expect(() => presetIndicatorsToRow([{ id: "i1", type: "not-real", params: {}, visible: true }] as never)).toThrow(/Invalid indicator preset data/);
    expect(() => presetIndicatorsToRow([{ id: "i1", type: "sma", params: { period: Number.NaN }, visible: true }] as never)).toThrow();
  });

  it("sanitises untrusted cloud preset arrays and drops invalid presets", () => {
    expect(sanitizePresetIndicators(null)).toEqual([]);
    expect(sanitizePresetIndicators([{ id: "bad", type: "nope" }])).toEqual([]);
    const cleaned = sanitizePresetIndicators([
      { id: "i1", type: "rsi", params: { period: 14 }, visible: true },
      { id: "i2", type: "custom", scriptId: "scr_1", params: { length: 5 }, visible: true },
    ]);
    expect(cleaned.map((i) => i.type)).toEqual(["rsi", "custom"]);
    expect(cleaned[0]!.style).toBeDefined();
  });
});
