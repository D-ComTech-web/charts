import { describe, expect, it } from "vitest";
import {
  analyzeStructure,
  analyzeMultiTimeframe,
  structureSummary,
} from "./structure";
import type { Candle } from "./types";

const START = 1_700_000_000;
const STEP = 3600;

function mk(prices: number[], spread = 0.4, start = START, step = STEP): Candle[] {
  return prices.map((p, i) => ({
    time: start + i * step,
    open: i === 0 ? p : prices[i - 1]!,
    high: p + spread,
    low: p - spread,
    close: p,
    volume: 1000,
  }));
}

// 21-price reversal sequence (swingLength = 1):
//   swing low at index 5 (low 9.8), swing high at index 2 (high 12.4), swing high at index 10 (high 15.4)
//   → bullish BOS at index 8 (first close above 12.4)
//   → bearish CHoCH at index 16 (first close below the protected swing low 9.8)
const REVERSAL_PRICES = [10, 11, 12, 11.5, 10.8, 10.2, 11, 12, 13, 14, 15, 14.5, 13.5, 12.5, 11.5, 10.5, 9.5, 9, 8.5, 8, 7.5];

describe("analyzeStructure", () => {
  it("handles empty and tiny inputs without throwing", () => {
    const empty = analyzeStructure([]);
    expect(empty.swings).toEqual([]);
    expect(empty.events).toEqual([]);
    expect(empty.fvgs).toEqual([]);
    expect(empty.orderBlocks).toEqual([]);
    expect(empty.liquidity).toEqual([]);
    expect(empty.trend).toBe("ranging");
    expect(empty.lastEvent).toBeNull();
    expect(empty.dealingRange).toEqual({ high: 0, low: 0, equilibrium: 0, positionPct: 50, zone: "equilibrium" });
    expect(empty.totals).toEqual({
      swings: 0,
      events: 0,
      fvgs: 0,
      inverseFvgs: 0,
      orderBlocks: 0,
      breakers: 0,
      liquidityPools: 0,
      sweeps: 0,
      internalSwings: 0,
      internalEvents: 0,
      mitigationBlocks: 0,
      supplyDemand: 0,
      liquidityVoids: 0,
      displacements: 0,
      inducements: 0,
    });
    expect(empty.internalSwings).toEqual([]);
    expect(empty.supplyDemand).toEqual([]);
    expect(empty.eventLog).toEqual([]);
    expect(empty.oteZone).toBeNull();
    expect(empty.filtered).toBe(false);
    expect(empty.previousLevels).toEqual({ day: null, week: null, month: null });

    const tiny = analyzeStructure(mk([10, 10.5]));
    expect(tiny.swings).toEqual([]);
    expect(tiny.events).toEqual([]);
  });

  it("is deterministic for the same input", () => {
    const a = analyzeStructure(mk(REVERSAL_PRICES), { swingLength: 1 });
    const b = analyzeStructure(mk(REVERSAL_PRICES), { swingLength: 1 });
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it("detects an uptrend break (BOS) and then a bearish change of character (CHoCH)", () => {
    const candles = mk(REVERSAL_PRICES);
    const r = analyzeStructure(candles, { swingLength: 1 });

    const highs = r.swings.filter((s) => s.kind === "high");
    const lows = r.swings.filter((s) => s.kind === "low");
    expect(highs.map((s) => s.index)).toEqual([2, 10]);
    expect(highs.map((s) => s.price)).toEqual([12.4, 15.4]);
    expect(highs[1]!.label).toBe("HH");
    expect(lows.map((s) => s.index)).toEqual([5]);
    expect(lows[0]!.price).toBeCloseTo(9.8, 10);

    expect(r.events).toHaveLength(2);
    // BOS at index 8, first close above the swing high 12.4
    expect(r.events[0]).toMatchObject({ kind: "BOS", direction: "bullish", index: 8 });
    // CHoCH at index 16, first close below the protected swing low 9.8
    expect(r.events[1]).toMatchObject({ kind: "CHoCH", direction: "bearish", index: 16 });
    expect(r.lastEvent).toEqual(r.events[1]);
    expect(r.trend).toBe("bearish");
    expect(r.totals.events).toBe(2);
  });

  it("builds fair value gaps with top > bottom and tracks mitigation causally", () => {
    const r = analyzeStructure(mk(REVERSAL_PRICES), { swingLength: 1 });
    expect(r.fvgs.length).toBeGreaterThan(0);
    for (const z of r.fvgs) {
      expect(z.top).toBeGreaterThan(z.bottom);
      expect(z.index).toBeGreaterThanOrEqual(2);
      if (z.mitigated) {
        expect(z.mitigatedIndex).not.toBeNull();
        expect(z.mitigatedIndex!).toBeGreaterThan(z.index);
      } else {
        expect(z.mitigatedIndex).toBeNull();
      }
    }
    // The sell-off creates bearish FVGs that are never revisited → active.
    const activeBearish = r.fvgs.filter((z) => z.kind === "FVG" && z.direction === "bearish" && !z.mitigated);
    expect(activeBearish.length).toBeGreaterThan(0);
  });

  it("creates an order block from the last opposite candle before a break and flags a breaker on invalidation", () => {
    const r = analyzeStructure(mk(REVERSAL_PRICES), { swingLength: 1 });
    const bullishOb = r.orderBlocks.find((o) => o.kind === "OB" && o.direction === "bullish" && o.index === 5);
    expect(bullishOb).toBeDefined();
    expect(bullishOb!.top).toBeCloseTo(10.6, 10);
    expect(bullishOb!.bottom).toBeCloseTo(9.8, 10);
    // The later price close below 9.8 mitigates this OB.
    expect(bullishOb!.mitigated).toBe(true);

    // Two events → two order blocks total.
    expect(r.totals.orderBlocks).toBe(2);
    expect(r.totals.breakers).toBe(1);
  });

  it("records swing liquidity and classifies sweeps (close-through vs wick-only)", () => {
    const r = analyzeStructure(mk(REVERSAL_PRICES), { swingLength: 1 });
    const oldHigh = r.liquidity.find((l) => l.kind === "swing_high" && l.index === 2);
    expect(oldHigh).toBeDefined();
    expect(oldHigh!.price).toBeCloseTo(12.4, 10);
    // In this data the high at index 2 is swept by close at index 8.
    expect(oldHigh!.swept).toBe(true);
    expect(oldHigh!.sweptBy).toBe("close");
    expect(oldHigh!.sweptIndex).toBe(8);

    const oldLow = r.liquidity.find((l) => l.kind === "swing_low" && l.index === 5);
    expect(oldLow).toBeDefined();
    expect(oldLow!.swept).toBe(true);
    expect(oldLow!.sweptBy).toBe("close");
    expect(oldLow!.sweptIndex).toBe(16);

    expect(r.totals.sweeps).toBe(r.liquidity.filter((l) => l.sweptBy === "wick").length);
  });

  it("labels an equal highs within tolerance", () => {
    const eq = analyzeStructure(mk([10, 12, 10.5, 10, 12, 10.5]), { swingLength: 1 });
    const eqh = eq.liquidity.find((l) => l.kind === "equal_highs" && l.id === "eqh-1-4");
    expect(eqh).toBeDefined();
    expect(eqh!.price).toBeCloseTo(12.4, 10);
    expect(eqh!.swept).toBe(false);
    const labels = eq.swings.map((s) => s.label);
    expect(labels).toContain("EQH");
  });

  it("computes the dealing range, equilibrium and premium/discount zone", () => {
    const r = analyzeStructure(mk(REVERSAL_PRICES), { swingLength: 1, rangeLookback: 100 });
    expect(r.dealingRange.high).toBeCloseTo(15.4, 8);
    expect(r.dealingRange.low).toBeCloseTo(7.1, 8);
    expect(r.dealingRange.equilibrium).toBeCloseTo((15.4 + 7.1) / 2, 8);
    expect(r.dealingRange.positionPct).toBeCloseTo(((7.5 - 7.1) / (15.4 - 7.1)) * 100, 8);
    expect(r.dealingRange.zone).toBe("discount");
  });

  it("summarises active zones and counts", () => {
    const r = analyzeStructure(mk(REVERSAL_PRICES), { swingLength: 1 });
    const s = structureSummary(r);
    expect(s.trend).toBe(r.trend);
    expect(s.lastEventKind).toBe("CHoCH");
    expect(s.lastEventDirection).toBe("bearish");
    expect(s.activeFvgs).toBe(r.fvgs.filter((z) => !z.mitigated).length);
    expect(s.activeOrderBlocks).toBe(r.orderBlocks.filter((o) => !o.mitigated).length);
    expect(s.counts).toBe(r.totals);
  });
});

describe("analyzeMultiTimeframe", () => {
  it("returns insufficient_data when no timeframe has a confirmed event", () => {
    const res = analyzeMultiTimeframe([
      { timeframe: "1h", candles: mk([10, 10.1, 10.2]) },
      { timeframe: "4h", candles: mk([5, 5.1]) },
    ]);
    expect(res.alignment).toBe("insufficient_data");
    expect(res.frames).toHaveLength(2);
    expect(res.frames[0]!.summary.trend).toBe("ranging");
    expect(res.frames[0]!.candles).toBe(3);
  });

  it("can analyze multiple timeframes in the same session", () => {
    // Minimal analysis that completes without error.
    const simple = analyzeMultiTimeframe([
      { timeframe: "1h", candles: mk([10, 11, 12]) },
      { timeframe: "4h", candles: mk([5, 6]) },
    ]);
    expect(simple).toBeDefined();
  });
});
