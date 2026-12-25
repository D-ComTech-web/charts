import { describe, expect, it } from "vitest";
import {
  buildPositionStatLines,
  computePositionMetrics,
  defaultPipSizeForPrice,
  defaultPositionSettings,
  formatPositionPill,
  resolvePositionSettings,
  targetPriceFor,
} from "./position-settings";

// The live SLK Radar Long position inspected on EURUSD 1H (account 1000, lot 100000, risk 25%).
const slkEntry = 1.0722;
const slkStop = 1.06982;
const slkSettings = defaultPositionSettings();

function slkMetrics(currentPrice: number | null = 1.06988) {
  const target = targetPriceFor(true, slkEntry, slkStop, 1);
  return computePositionMetrics({
    isLong: true,
    entry: slkEntry,
    stop: slkStop,
    target,
    settings: slkSettings,
    currentPrice,
  });
}

describe("position settings", () => {
  it("defaults to SLK's Inputs and Style values", () => {
    const s = defaultPositionSettings();
    expect(s).toMatchObject({
      accountSize: 1000,
      lotSize: 100000,
      risk: 25,
      riskUnit: "percent",
      leverage: 10000,
      qtyPrecision: 2,
      stopColor: "#f23645",
      targetColor: "#089981",
      linesColor: "#787b86",
      fontSize: 12,
      compactStats: false,
      alwaysShowStats: false,
      showTradeArrow: true,
      showPriceLabels: true,
    });
    expect(s.stats).not.toContain("tpPnl");
    expect(s.stats).not.toContain("slPnl");
    expect(s.stats).toContain("tpPriceOffset");
    expect(s.stats).toContain("slAmount");
  });

  it("resolves legacy and partial stored position data", () => {
    const legacy = resolvePositionSettings({ extra: { position: { stopColor: "#111111", showStats: false } } });
    expect(legacy.stopColor).toBe("#111111");
    expect(legacy.showStats).toBe(false);
    expect(legacy.targetColor).toBe("#089981");
    expect(legacy.accountSize).toBe(1000);

    const partial = resolvePositionSettings({ extra: { position: { stats: ["qty", "not-a-stat" as never], qtyPrecision: 9, riskUnit: "fixed" } } });
    expect(partial.stats).toEqual(["qty"]);
    expect(partial.qtyPrecision).toBe(4);
    expect(partial.riskUnit).toBe("fixed");
  });

  it("derives a pip size from the price when the instrument is unknown", () => {
    expect(defaultPipSizeForPrice(1.0722)).toBe(0.0001);
    expect(defaultPipSizeForPrice(151.2)).toBe(0.01);
    expect(defaultPipSizeForPrice(96500)).toBe(1);
  });
});

describe("position metrics", () => {
  it("reproduces the SLK long position numbers", () => {
    const m = slkMetrics();
    expect(m.target).toBeCloseTo(1.07458, 6);
    expect(m.stopDistance).toBeCloseTo(0.00238, 6);
    expect(m.stopPips).toBeCloseTo(23.8, 1);
    expect(m.targetPips).toBeCloseTo(23.8, 1);
    expect(m.stopPercent).toBeCloseTo(0.222, 3);
    expect(m.rr).toBeCloseTo(1, 6);
    expect(m.qty).toBe(1.05);
    expect(Math.round(m.amountAtTarget)).toBe(1250);
    expect(Math.round(m.amountAtStop)).toBe(750);
    expect(m.openPnl).toBeCloseTo(-0.00232, 5);
  });

  it("mirrors levels for a short position", () => {
    const target = targetPriceFor(false, 1.07039, 1.07277, 1);
    expect(target).toBeCloseTo(1.06801, 5);
    const m = computePositionMetrics({
      isLong: false,
      entry: 1.07039,
      stop: 1.07277,
      target,
      settings: slkSettings,
      currentPrice: 1.0695,
    });
    expect(m.stopPips).toBeCloseTo(23.8, 1);
    expect(m.targetPips).toBeCloseTo(23.8, 1);
    expect(m.openPnl).toBeGreaterThan(0);
    expect(m.amountAtTarget).toBeGreaterThan(slkSettings.accountSize);
    expect(m.amountAtStop).toBeLessThan(slkSettings.accountSize);
  });

  it("serves fixed risk amounts and custom R:R multiples", () => {
    const target = targetPriceFor(true, 100, 98, 2);
    const m = computePositionMetrics({
      isLong: true,
      entry: 100,
      stop: 98,
      target,
      pipSize: 0.01,
      settings: { ...slkSettings, riskUnit: "fixed", risk: 200, accountSize: 5000, lotSize: 100, qtyPrecision: 1 },
    });
    expect(target).toBe(104);
    expect(m.stopPips).toBe(200);
    expect(m.rr).toBe(2);
    expect(m.riskAmount).toBe(200);
    expect(m.qty).toBe(1);
    expect(m.amountAtTarget).toBe(5400);
    expect(m.amountAtStop).toBe(4800);
  });
});

describe("position labels", () => {
  it("formats the target and stop pills like SLK", () => {
    const m = slkMetrics();
    expect(formatPositionPill(m, slkSettings, "target")).toBe("Target: 0.00238 (0.222%) 23.8 pips, Amount: 1250");
    expect(formatPositionPill(m, slkSettings, "stop")).toBe("Stop: 0.00238 (0.222%) 23.8 pips, Amount: 750");
  });

  it("drops deselected stats from the pills", () => {
    const m = slkMetrics();
    const settings = { ...slkSettings, stats: ["tpPips", "tpPnl"] as typeof slkSettings.stats };
    expect(formatPositionPill(m, settings, "target")).toBe("Target: 23.8 pips, PnL: +0.00238");
    expect(formatPositionPill(m, settings, "stop")).toBe("");
  });

  it("builds the SLK stats box rows and compact mode", () => {
    const m = slkMetrics();
    expect(buildPositionStatLines(m, slkSettings)).toEqual(["Open PnL: −0.00232, Qty: 1.05", "Risk/reward ratio: 1"]);
    expect(buildPositionStatLines(m, { ...slkSettings, compactStats: true })).toEqual(["Open PnL: −0.00232, Qty: 1.05, Risk/reward ratio: 1"]);
    expect(buildPositionStatLines(m, { ...slkSettings, stats: [] })).toEqual([]);
    expect(buildPositionStatLines({ ...m, openPnl: null }, slkSettings)).toEqual(["Qty: 1.05", "Risk/reward ratio: 1"]);
  });
});
