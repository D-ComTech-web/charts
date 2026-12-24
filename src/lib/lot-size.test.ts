import { describe, expect, it } from "vitest";
import { calculateLotSize, formatLotSize, formatPipSize, pipSizeForAssetClass, unitLabelForSlot } from "./lot-size";

const base = {
  balance: 5000,
  riskValue: 1,
  riskMode: "percent" as const,
  stopValue: 20,
  stopMode: "pips" as const,
  contractSize: 1,
  pipSize: 1,
};

describe("lot size calculator", () => {
  it("sizes a crypto position from percent risk, pips and contract size", () => {
    const r = calculateLotSize(base)!;
    expect(r.riskAmount).toBe(50);
    expect(r.stopDistance).toBe(20);
    expect(r.lotSize).toBeCloseTo(2.5, 10);
    expect(r.positionUnits).toBeCloseTo(2.5, 10);
  });

  it("supports fixed risk amounts and price-based stops", () => {
    const r = calculateLotSize({ ...base, riskMode: "fixed", riskValue: 150, stopMode: "prices", stopValue: 50 })!;
    expect(r.riskAmount).toBe(150);
    expect(r.stopDistance).toBe(50);
    expect(r.lotSize).toBeCloseTo(3, 10);
  });

  it("uses pip size for forex stops and contract size multipliers", () => {
    const forex = calculateLotSize({ ...base, balance: 10000, riskValue: 2, stopValue: 25, contractSize: 100000, pipSize: 0.0001 })!;
    expect(forex.riskAmount).toBe(200);
    expect(forex.stopDistance).toBeCloseTo(0.0025, 10);
    expect(forex.lotSize).toBeCloseTo(0.8, 10);
  });

  it("rejects incomplete or non-positive inputs", () => {
    expect(calculateLotSize({ ...base, balance: 0 })).toBeNull();
    expect(calculateLotSize({ ...base, stopValue: 0 })).toBeNull();
    expect(calculateLotSize({ ...base, riskValue: Number.NaN })).toBeNull();
    expect(calculateLotSize({ ...base, contractSize: 0 })).toBeNull();
  });

  it("derives pip sizes and unit labels per asset class", () => {
    expect(pipSizeForAssetClass("crypto")).toBe(1);
    expect(pipSizeForAssetClass("forex")).toBe(0.0001);
    expect(pipSizeForAssetClass("stocks")).toBe(0.01);
    expect(pipSizeForAssetClass(undefined)).toBe(1);
    expect(formatPipSize(1)).toBe("1.0");
    expect(formatPipSize(0.0001)).toBe("0.0001");
    expect(unitLabelForSlot("crypto", "BTCUSDT")).toBe("BTC");
    expect(unitLabelForSlot("crypto", "ETHUSDT")).toBe("ETH");
    expect(unitLabelForSlot("stocks", "AAPL")).toBe("shares");
    expect(unitLabelForSlot("forex", "EURUSD=X")).toBe("units");
  });

  it("formats lot sizes with sensible precision", () => {
    expect(formatLotSize(2.5)).toBe("2.5");
    expect(formatLotSize(1000)).toBe("1,000");
    expect(formatLotSize(0.01234)).toBe("0.01234");
    expect(formatLotSize(0.0000123)).toBe("0.0000123");
  });
});
