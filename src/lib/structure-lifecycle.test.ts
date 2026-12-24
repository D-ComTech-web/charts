import { describe, expect, it } from "vitest";
import {
  analyzeStructure,
  lifecycleStateAt,
  resolveStructureOptions,
  KILL_ZONES,
  type FvgZone,
  type LifecycleTransition,
  type LiquidityPool,
  type OrderBlock,
  type SupplyDemandZone,
} from "./structure";
import type { Candle } from "./types";

const START = Date.UTC(2026, 0, 5, 0, 0, 0) / 1000;
const HOUR = 3600;

/** Build candles from explicit [open, high, low, close] rows. */
function bars(rows: Array<[number, number, number, number]>, start = START, step = HOUR): Candle[] {
  return rows.map(([open, high, low, close], i) => ({
    time: start + i * step,
    open,
    high,
    low,
    close,
    volume: 1000,
  }));
}

function mkClosed(prices: number[], spread = 0.4, start = START, step = HOUR): Candle[] {
  return prices.map((p, i) => ({
    time: start + i * step,
    open: i === 0 ? p : prices[i - 1]!,
    high: p + spread,
    low: p - spread,
    close: p,
    volume: 1000,
  }));
}

// ---------------------------------------------------------------------------
// FVG / iFVG lifecycle, midpoint / consequent encroachment
// ---------------------------------------------------------------------------

const FVG_ROWS: Array<[number, number, number, number]> = [
  [100.0, 101.0, 99.0, 100.5], // 0
  [100.5, 102.5, 100.2, 102.0], // 1
  [102.0, 106.0, 103.5, 105.5], // 2 → bullish FVG bottom 101, top 103.5, midpoint 102.25
  [105.5, 106.0, 104.0, 105.0], // 3 above the gap
  [105.0, 105.5, 103.0, 103.2], // 4 first touch, 20% filled
  [103.2, 103.5, 102.0, 102.5], // 5 reaches the midpoint (CE)
  [102.5, 103.0, 101.0, 101.5], // 6 wick traverses the gap → mitigated
  [101.5, 102.0, 100.5, 100.8], // 7 close below bottom → invalidated + bearish iFVG
  [100.8, 101.6, 100.7, 101.3], // 8 iFVG retested → partially mitigated
  [101.3, 103.8, 101.2, 103.6], // 9 close above top → iFVG invalidated
];

function phases(lifecycle: LifecycleTransition[]): string[] {
  return lifecycle.map((t) => `${t.phase}@${t.index}`);
}

describe("FVG and inverse FVG lifecycle", () => {
  it("walks formed → active → partially mitigated → mitigated → invalidated with timestamps", () => {
    const r = analyzeStructure(bars(FVG_ROWS), { swingLength: 1 });
    const fvg = r.fvgs.find((z) => z.id === "fvg-bullish-2") as FvgZone;
    expect(fvg).toBeDefined();
    expect(fvg.top).toBeCloseTo(103.5, 10);
    expect(fvg.bottom).toBeCloseTo(101.0, 10);
    expect(fvg.midpoint).toBeCloseTo(102.25, 10);
    expect(fvg.formedIndex).toBe(2);
    expect(phases(fvg.lifecycle)).toEqual([
      "formed@2",
      "active@2",
      "partially_mitigated@4",
      "mitigated@6",
      "invalidated@7",
    ]);
    // Transition timestamps follow the candles that caused them.
    expect(fvg.lifecycle[2]!.time).toBe(START + 4 * HOUR);
    expect(fvg.lifecycle[4]!.time).toBe(START + 7 * HOUR);
    expect(fvg.state).toBe("invalidated");
    expect(fvg.firstTouchIndex).toBe(4);
    expect(fvg.mitigated).toBe(true);
    expect(fvg.mitigatedIndex).toBe(4);
    expect(fvg.ceTouchedIndex).toBe(5);
    expect(fvg.fullMitigationIndex).toBe(6);
    expect(fvg.invalidationIndex).toBe(7);
    expect(fvg.filledPct).toBe(100);
  });

  it("tracks the inverse FVG that forms when the original gap is closed through", () => {
    const r = analyzeStructure(bars(FVG_ROWS), { swingLength: 1 });
    const inv = r.fvgs.find((z) => z.id === "ifvg-bearish-2-7") as FvgZone;
    expect(inv).toBeDefined();
    expect(inv.kind).toBe("iFVG");
    expect(inv.direction).toBe("bearish");
    expect(inv.originFvgId).toBe("fvg-bullish-2");
    expect(inv.top).toBeCloseTo(103.5, 10);
    expect(inv.bottom).toBeCloseTo(101.0, 10);
    expect(phases(inv.lifecycle)).toEqual(["formed@7", "active@7", "partially_mitigated@8", "invalidated@9"]);
    expect(inv.state).toBe("invalidated");
    expect(inv.firstTouchIndex).toBe(8);
    expect(inv.invalidationIndex).toBe(9);
    expect(r.totals.inverseFvgs).toBeGreaterThanOrEqual(1);
  });

  it("publishes lifecycle transitions in the chronological event log", () => {
    const r = analyzeStructure(bars(FVG_ROWS), { swingLength: 1 });
    const log = r.eventLog.filter((e) => e.refId === "fvg-bullish-2");
    expect(log.map((e) => e.phase)).toEqual(["formed", "active", "partially_mitigated", "mitigated", "invalidated"]);
    expect(log.every((e) => e.entity === "fvg")).toBe(true);
    // Event log is sorted by bar index.
    for (let i = 1; i < r.eventLog.length; i++) {
      expect(r.eventLog[i]!.index).toBeGreaterThanOrEqual(r.eventLog[i - 1]!.index);
    }
  });

  it("state at a past bar matches prefix analysis at that bar (no repaint)", () => {
    const all = bars(FVG_ROWS);
    const full = analyzeStructure(all, { swingLength: 1 });
    const fvg = full.fvgs.find((z) => z.id === "fvg-bullish-2")!;
    const expectations: Array<[number, string]> = [
      [2, "active"],
      [3, "active"],
      [4, "partially_mitigated"],
      [6, "mitigated"],
      [9, "invalidated"],
    ];
    for (const [endIndex, expected] of expectations) {
      const prefix = analyzeStructure(all.slice(0, endIndex + 1), { swingLength: 1 });
      const pz = prefix.fvgs.find((z) => z.id === "fvg-bullish-2")!;
      expect(pz.state).toBe(expected);
      expect(lifecycleStateAt(fvg.lifecycle, endIndex)).toBe(expected);
      expect(phaseFilter(pz.lifecycle, endIndex)).toEqual(phaseFilter(fvg.lifecycle, endIndex));
    }
  });
});

function phaseFilter(lifecycle: LifecycleTransition[], maxIndex: number): LifecycleTransition[] {
  return lifecycle.filter((t) => t.index <= maxIndex);
}

// ---------------------------------------------------------------------------
// Order blocks, breakers, retests, mitigation blocks
// ---------------------------------------------------------------------------

const REVERSAL_PRICES = [10, 11, 12, 11.5, 10.8, 10.2, 11, 12, 13, 14, 15, 14.5, 13.5, 12.5, 11.5, 10.5, 9.5, 9, 8.5, 8, 7.5];

describe("order block, breaker and mitigation block lifecycle", () => {
  it("records order-block mitigation then invalidation and flips it into a breaker", () => {
    const r = analyzeStructure(mkClosed(REVERSAL_PRICES), { swingLength: 1 });
    const ob = r.orderBlocks.find((o) => o.id === "ob-bullish-5") as OrderBlock;
    expect(ob).toBeDefined();
    expect(phases(ob.lifecycle)).toEqual(["formed@8", "active@8", "partially_mitigated@15", "invalidated@16"]);
    expect(ob.state).toBe("invalidated");
    expect(ob.invalidationIndex).toBe(16);
    const breaker = r.orderBlocks.find((o) => o.id === "breaker-bearish-5-16") as OrderBlock;
    expect(breaker).toBeDefined();
    expect(breaker.kind).toBe("Breaker");
    expect(breaker.direction).toBe("bearish");
    expect(breaker.formedIndex).toBe(16);
    expect(breaker.state).toBe("active");
    expect(breaker.retests).toBe(0);
    expect(breaker.retestIndex).toBeNull();
  });

  it("counts breaker retests as distinct visits into the flipped zone", () => {
    const rows: Array<[number, number, number, number]> = [
      ...mkClosed(REVERSAL_PRICES).map((c) => [c.open, c.high, c.low, c.close] as [number, number, number, number]),
      [9.5, 10.0, 9.4, 9.9], // 21: enters breaker 9.8–10.6 → retest 1
      [9.9, 10.4, 9.7, 10.2], // 22: still inside → same visit
      [10.2, 10.3, 9.7, 9.8], // 23: still inside
      [9.8, 9.7, 9.2, 9.3], // 24: leaves the zone
      [9.3, 10.1, 9.3, 9.9], // 25: re-enters → retest 2
    ];
    const r = analyzeStructure(bars(rows), { swingLength: 1 });
    const breaker = r.orderBlocks.find((o) => o.id === "breaker-bearish-5-16") as OrderBlock;
    expect(breaker).toBeDefined();
    expect(breaker.retests).toBe(2);
    expect(breaker.retestIndex).toBe(21);
    expect(breaker.retestTime).toBe(START + 21 * HOUR);
    expect(breaker.state).toBe("partially_mitigated");
    expect(breaker.mitigated).toBe(true);
    expect(breaker.mitigatedIndex).toBe(21);
  });

  it("flags a mitigated order block that produces a break in its own direction as a mitigation block", () => {
    const rows: Array<[number, number, number, number]> = [
      [10.0, 10.6, 9.9, 10.4], // 0
      [10.4, 10.9, 10.3, 10.8], // 1 swing high 10.9
      [10.8, 10.85, 10.2, 10.3], // 2
      [10.3, 10.4, 10.1, 10.25], // 3 bearish base → OB top 10.4 / bottom 10.1
      [10.25, 10.98, 10.45, 10.95], // 4 close > 10.9 → BOS, OB forms at index 3
      [10.95, 11.0, 10.8, 10.85], // 5
      [10.85, 10.9, 10.7, 10.78], // 6 pullback stays above the OB
      [10.78, 10.85, 10.72, 10.8], // 7
      [10.8, 10.82, 10.55, 10.75], // 8 wick sweep
      [10.75, 10.78, 10.38, 10.5], // 9 first touch of OB top 10.4 → partially mitigated
      [10.5, 11.2, 10.48, 11.05], // 10 close > 11.0 → bullish break after mitigation
    ];
    const r = analyzeStructure(bars(rows), { swingLength: 1 });
    const ob = r.orderBlocks.find((o) => o.id === "ob-bullish-3") as OrderBlock;
    expect(ob).toBeDefined();
    expect(ob.firstTouchIndex).toBe(9);
    expect(ob.invalidationIndex).toBeNull();
    expect(ob.state).toBe("partially_mitigated");
    const events = r.events.map((e) => `${e.kind} ${e.direction}@${e.index}`);
    expect(events).toContain("BOS bullish@4");
    // The pullback creates a minor bearish CHoCH at 9, then the rally breaks back up at 10.
    expect(events).toContain("CHoCH bearish@9");
    expect(events).toContain("CHoCH bullish@10");
    expect(r.totals.mitigationBlocks).toBeGreaterThanOrEqual(1);
    // The OB at index 3 was first touched at 9 and the next bullish break is at 10.
    expect(ob.mitigationBlock).toBe(true);
    expect(ob.mitigationBlockIndex).toBe(10);
  });
});

// ---------------------------------------------------------------------------
// Liquidity: sides, clusters, sweeps, lifecycle
// ---------------------------------------------------------------------------

describe("liquidity lifecycle", () => {
  it("marks a buy-side pool as swept by a wick and records the transition", () => {
    const rows: Array<[number, number, number, number]> = [
      [10.0, 10.5, 9.8, 10.2], // 0
      [10.2, 12.5, 9.9, 11.0], // 1 swing high 12.5
      [11.0, 11.5, 10.8, 11.2], // 2 confirms pivot at 1
      [11.2, 12.9, 11.0, 11.5], // 3 wick above 12.5, close below → swept
      [11.5, 12.0, 11.0, 11.8], // 4
    ];
    const r = analyzeStructure(bars(rows), { swingLength: 1 });
    const pool = r.liquidity.find((l) => l.id === "swh-1") as LiquidityPool;
    expect(pool).toBeDefined();
    expect(pool.side).toBe("buy");
    expect(pool.formedIndex).toBe(2);
    expect(pool.state).toBe("swept");
    expect(pool.swept).toBe(true);
    expect(pool.sweptBy).toBe("wick");
    expect(pool.sweptIndex).toBe(3);
    expect(phases(pool.lifecycle)).toEqual(["formed@2", "active@2", "swept@3"]);
    expect(r.totals.sweeps).toBeGreaterThanOrEqual(1);
  });

  it("marks a sell-side pool as broken by a close-through", () => {
    const r = analyzeStructure(mkClosed(REVERSAL_PRICES), { swingLength: 1 });
    const low = r.liquidity.find((l) => l.id === "swl-5") as LiquidityPool;
    expect(low).toBeDefined();
    expect(low.side).toBe("sell");
    expect(low.state).toBe("broken");
    expect(low.sweptBy).toBe("close");
    expect(low.sweptIndex).toBe(16);
    const high = r.liquidity.find((l) => l.id === "swh-2") as LiquidityPool;
    expect(high!.side).toBe("buy");
    expect(high!.state).toBe("broken");
    expect(high!.sweptIndex).toBe(8);
  });

  it("clusters equal highs and reports the cluster size", () => {
    const r = analyzeStructure(mkClosed([10, 12, 10.5, 10, 12, 10.5, 11, 12.02, 10.5]), { swingLength: 1, equalTolerancePct: 0.5 });
    const eqh = r.liquidity.find((l) => l.kind === "equal_highs");
    expect(eqh).toBeDefined();
    expect(eqh!.side).toBe("buy");
    expect(eqh!.touches).toBeGreaterThanOrEqual(2);
    expect(r.swings.some((s) => s.label === "EQH")).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Displacement, supply / demand, liquidity voids
// ---------------------------------------------------------------------------

function calmThenDisplacement(): Candle[] {
  const rows: Array<[number, number, number, number]> = [];
  for (let i = 0; i < 15; i++) rows.push([100.0, 100.2, 99.6, 100.0]);
  rows.push([100.0, 100.1, 99.5, 99.8]); // 15 bearish base → demand top 100.1 / bottom 99.5
  rows.push([102.0, 106.0, 101.8, 105.8]); // 16 bullish displacement, body 3.8; gap 100.2 → 101.8
  return bars(rows);
}

describe("displacement and supply / demand", () => {
  it("detects displacement against the prior ATR(14) and builds a demand zone from the base candle", () => {
    const r = analyzeStructure(calmThenDisplacement(), { swingLength: 1 });
    const disp = r.displacements.find((d) => d.index === 16);
    expect(disp).toBeDefined();
    expect(disp!.direction).toBe("bullish");
    expect(disp!.ratio).toBeGreaterThan(1.5);
    const zone = r.supplyDemand.find((z) => z.id === "sd-bullish-15") as SupplyDemandZone;
    expect(zone).toBeDefined();
    expect(zone.kind).toBe("demand");
    expect(zone.direction).toBe("bullish");
    expect(zone.top).toBeCloseTo(100.1, 10);
    expect(zone.bottom).toBeCloseTo(99.5, 10);
    expect(zone.formedIndex).toBe(16);
    expect(zone.displacementIndex).toBe(16);
    expect(zone.state).toBe("active");
    expect(phases(zone.lifecycle)).toEqual(["formed@16", "active@16"]);
  });

  it("walks the supply / demand zone through partial, full and invalidated states", () => {
    const base = calmThenDisplacement().map((c) => [c.open, c.high, c.low, c.close] as [number, number, number, number]);
    const rows: Array<[number, number, number, number]> = [
      ...base,
      [105.8, 106.0, 101.5, 105.0], // 17 stays above the zone
      [105.0, 105.0, 100.05, 100.3], // 18 enters the zone → partially mitigated
      [100.3, 100.4, 99.3, 99.4], // 19 close below bottom → invalidated
    ];
    const r = analyzeStructure(bars(rows), { swingLength: 1 });
    const zone = r.supplyDemand.find((z) => z.id === "sd-bullish-15") as SupplyDemandZone;
    expect(phases(zone.lifecycle)).toEqual(["formed@16", "active@16", "partially_mitigated@18", "invalidated@19"]);
    expect(zone.state).toBe("invalidated");
    expect(zone.fullMitigationIndex).toBe(19);
    expect(zone.invalidationIndex).toBe(19);
    expect(zone.filledPct).toBe(100);
  });

  it("flags large gaps as liquidity voids and counts them in totals", () => {
    const loose = analyzeStructure(calmThenDisplacement(), { swingLength: 1, voidAtrMultiple: 0.5 });
    expect(loose.totals.liquidityVoids).toBeGreaterThanOrEqual(1);
    expect(loose.fvgs.some((z) => z.isVoid)).toBe(true);
    expect(loose.totals.liquidityVoids).toBe(loose.fvgs.filter((z) => z.isVoid).length);
    const strict = analyzeStructure(calmThenDisplacement(), { swingLength: 1, voidAtrMultiple: 50 });
    expect(strict.totals.liquidityVoids).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// Inducement
// ---------------------------------------------------------------------------

describe("inducement", () => {
  it("records the minor internal swing low swept before the order block is reached", () => {
    const rows: Array<[number, number, number, number]> = [
      [10.0, 10.6, 9.9, 10.4], // 0
      [10.4, 10.9, 10.3, 10.8], // 1 swing high 10.9
      [10.8, 10.85, 10.2, 10.3], // 2
      [10.3, 10.4, 10.1, 10.25], // 3 bearish base → OB top 10.4 / bottom 10.1
      [10.25, 10.98, 10.45, 10.95], // 4 BOS → OB forms, stays above the OB
      [10.95, 11.0, 10.8, 10.85], // 5
      [10.85, 10.9, 10.7, 10.78], // 6 minor swing low 10.7 (above OB top)
      [10.78, 10.85, 10.72, 10.8], // 7 confirms the pivot at 6
      [10.8, 10.82, 10.55, 10.75], // 8 wick sweeps 10.7 but closes above; OB untouched
      [10.75, 10.78, 10.38, 10.5], // 9 price reaches the OB top 10.4
    ];
    const r = analyzeStructure(bars(rows), { swingLength: 1, internalSwingLength: 1 });
    const ob = r.orderBlocks.find((o) => o.id === "ob-bullish-3") as OrderBlock;
    expect(ob).toBeDefined();
    expect(ob.firstTouchIndex).toBe(9);
    const idm = r.inducements.find((i) => i.obId === "ob-bullish-3");
    expect(idm).toBeDefined();
    expect(idm!.direction).toBe("bullish");
    expect(idm!.swingIndex).toBe(6);
    expect(idm!.price).toBeCloseTo(10.7, 10);
    expect(idm!.sweepIndex).toBe(8);
    expect(ob.inducementId).toBe(idm!.id);
    expect(r.totals.inducements).toBeGreaterThanOrEqual(1);
  });

  it("does not flag a sweep that happens before the pivot is confirmed", () => {
    const rows: Array<[number, number, number, number]> = [
      [10.0, 10.6, 9.9, 10.4],
      [10.4, 10.9, 10.3, 10.8],
      [10.8, 10.85, 10.2, 10.3],
      [10.3, 10.4, 10.1, 10.25],
      [10.25, 10.98, 10.2, 10.95], // 4 OB forms
      [10.95, 11.0, 10.8, 10.85], // 5
      [10.85, 10.9, 10.7, 10.78], // 6 pivot low 10.7
      [10.78, 10.85, 10.55, 10.8], // 7 confirms pivot AND sweeps it on the confirmation bar
      [10.8, 10.82, 10.38, 10.6], // 8 first touch of the OB
    ];
    const r = analyzeStructure(bars(rows), { swingLength: 1, internalSwingLength: 1 });
    expect(r.inducements.some((i) => i.obId === "ob-bullish-3")).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Previous day / week / month levels
// ---------------------------------------------------------------------------

describe("previous period levels", () => {
  // Daily bars in UTC. Week of Mon 2025-12-29 spans Dec 29 → Jan 2; next week starts Jan 5.
  const days: Array<{ y: number; m: number; d: number; high: number; low: number }> = [
    { y: 2025, m: 12, d: 29, high: 101, low: 95 },
    { y: 2025, m: 12, d: 30, high: 104, low: 97 },
    { y: 2025, m: 12, d: 31, high: 106, low: 99.5 },
    { y: 2026, m: 1, d: 1, high: 107, low: 98 },
    { y: 2026, m: 1, d: 2, high: 108, low: 100 },
    { y: 2026, m: 1, d: 5, high: 110, low: 100 },
    { y: 2026, m: 1, d: 6, high: 115, low: 105 },
    { y: 2026, m: 1, d: 7, high: 120, low: 108 },
    { y: 2026, m: 1, d: 8, high: 118, low: 104 },
    { y: 2026, m: 1, d: 9, high: 122, low: 110 },
  ];
  const candles: Candle[] = days.map((d) => {
    const time = Date.UTC(d.y, d.m - 1, d.d, 0, 0, 0) / 1000;
    return { time, open: d.low, high: d.high, low: d.low, close: d.high, volume: 1000 };
  });

  it("computes previous day, week and month high/low with the bar they start applying from", () => {
    const r = analyzeStructure(candles, { sessionTimezone: "UTC", rangeLookback: 5 });
    expect(r.previousLevels.day).toMatchObject({ high: 118, low: 104, midpoint: 111, appliesFromIndex: 9 });
    expect(r.previousLevels.day!.appliesFromTime).toBe(candles[9]!.time);
    expect(r.previousLevels.week).toMatchObject({ high: 108, low: 95, midpoint: 101.5, appliesFromIndex: 5 });
    expect(r.previousLevels.month).toMatchObject({ high: 106, low: 95, midpoint: 100.5, appliesFromIndex: 3 });
  });

  it("returns null when no completed prior period exists", () => {
    const r = analyzeStructure(candles.slice(0, 3), { sessionTimezone: "UTC" });
    expect(r.previousLevels.day).not.toBeNull();
    expect(r.previousLevels.week).toBeNull();
    expect(r.previousLevels.month).toBeNull();
  });

  it("respects the session timezone when grouping days", () => {
    // 2026-01-05T23:00Z is 18:00 in New York — the same local day, so the previous
    // day in New York differs from the previous UTC day once the clock ticks over.
    const hourly: Candle[] = [];
    for (let h = 0; h < 30; h++) {
      const time = Date.UTC(2026, 0, 5, 0, 0, 0) / 1000 + h * HOUR;
      hourly.push({ time, open: 100, high: 100 + h, low: 99 + h, close: 99.5 + h, volume: 1000 });
    }
    const ny = analyzeStructure(hourly, { sessionTimezone: "America/New_York" });
    const utc = analyzeStructure(hourly, { sessionTimezone: "UTC" });
    expect(ny.previousLevels.day).not.toBeNull();
    expect(utc.previousLevels.day).not.toBeNull();
    // In UTC the previous day is 2026-01-05 (bars 0..23); in NY the local day boundary is 05:00Z.
    expect(ny.previousLevels.day!.high).not.toBe(utc.previousLevels.day!.high);
    expect(utc.previousLevels.day!.appliesFromIndex).toBe(24);
  });
});

// ---------------------------------------------------------------------------
// Kill zones, opening ranges, previous session levels
// ---------------------------------------------------------------------------

describe("kill zones, opening ranges and session levels", () => {
  // 48 hourly bars starting Mon 2026-01-05T00:00Z. For bar h: high = 100 + h, low = 99 + h.
  const hourly: Candle[] = Array.from({ length: 48 }, (_, h) => ({
    time: START + h * HOUR,
    open: 99.5 + h,
    high: 100 + h,
    low: 99 + h,
    close: 99.5 + h,
    volume: 1000,
  }));
  const opts = { sessionTimezone: "UTC", openingRangeMinutes: 60, swingLength: 1 };

  it("aggregates kill zone sessions with high/low and completion state", () => {
    const r = analyzeStructure(hourly, opts);
    const london = r.killZones.find((k) => k.id === "kz-london-2026-01-05");
    expect(london).toBeDefined();
    expect(london).toMatchObject({ zone: "london", firstIndex: 2, lastIndex: 4, high: 104, low: 101, complete: true });
    const nyAm = r.killZones.find((k) => k.id === "kz-nyAm-2026-01-05");
    expect(nyAm).toMatchObject({ firstIndex: 7, lastIndex: 9, high: 109, low: 106 });
    // NY PM is 13:30–16:00 UTC: the 13:00 bar starts before the window, so 14:00 and 15:00 qualify.
    const nyPm = r.killZones.find((k) => k.id === "kz-nyPm-2026-01-05");
    expect(nyPm).toMatchObject({ firstIndex: 14, lastIndex: 15, high: 115, low: 113 });
    // Asia is 20:00–24:00 UTC.
    const asia = r.killZones.find((k) => k.id === "kz-asia-2026-01-05");
    expect(asia).toMatchObject({ firstIndex: 20, lastIndex: 23, high: 123, low: 119 });
    // The in-progress Asia session on the final day is not complete yet.
    expect(r.killZones.find((k) => k.id === "kz-asia-2026-01-06")!.complete).toBe(false);
    expect(KILL_ZONES.map((k) => k.id)).toEqual(["asia", "london", "nyAm", "nyPm"]);
  });

  it("reports the latest completed session high/low per kill zone", () => {
    const r = analyzeStructure(hourly, opts);
    const byZone = Object.fromEntries(r.sessionLevels.map((s) => [s.zone, s]));
    expect(byZone.london).toMatchObject({ dateKey: "2026-01-06", high: 128, low: 125, midpoint: 126.5 });
    expect(byZone.nyAm).toMatchObject({ dateKey: "2026-01-06", high: 133, low: 130 });
    expect(byZone.nyPm).toMatchObject({ dateKey: "2026-01-06", high: 139, low: 137 });
    expect(byZone.asia).toMatchObject({ dateKey: "2026-01-05", high: 123, low: 119 });
  });

  it("builds opening ranges from bars inside the configured window", () => {
    const r = analyzeStructure(hourly, opts);
    const day1 = r.openingRanges.find((o) => o.dateKey === "2026-01-05");
    expect(day1).toBeDefined();
    expect(day1).toMatchObject({ high: 100, low: 99, firstIndex: 0, lastIndex: 0, complete: true });
    const day2 = r.openingRanges.find((o) => o.dateKey === "2026-01-06");
    expect(day2).toMatchObject({ high: 124, low: 123, firstIndex: 24, lastIndex: 24, complete: true });
    // Bars longer than the window are skipped so the range is never overstated.
    const skipped = analyzeStructure(hourly, { ...opts, openingRangeMinutes: 30 });
    expect(skipped.openingRanges).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Dealing range: OTE, internal structure, options, filters
// ---------------------------------------------------------------------------

describe("dealing range, OTE and options", () => {
  it("derives the OTE band from the dealing range and last external break", () => {
    const r = analyzeStructure(mkClosed(REVERSAL_PRICES), { swingLength: 1, rangeLookback: 100 });
    expect(r.trend).toBe("bearish");
    expect(r.oteZone).not.toBeNull();
    expect(r.oteZone!.direction).toBe("bearish");
    const span = r.dealingRange.high - r.dealingRange.low;
    expect(r.oteZone!.bottom).toBeCloseTo(r.dealingRange.low + 0.62 * span, 8);
    expect(r.oteZone!.top).toBeCloseTo(r.dealingRange.low + 0.79 * span, 8);
    expect(r.dealingRange.zone).toBe("discount");
  });

  it("keeps internal and external structure separate", () => {
    const r = analyzeStructure(mkClosed(REVERSAL_PRICES), { swingLength: 1, internalSwingLength: 1 });
    expect(r.swings.every((s) => s.scope === "external")).toBe(true);
    expect(r.internalSwings.every((s) => s.scope === "internal")).toBe(true);
    expect(r.events.every((e) => e.scope === "external")).toBe(true);
    expect(r.internalEvents.every((e) => e.scope === "internal")).toBe(true);
    expect(r.events.every((e) => typeof e.swingIndex === "number")).toBe(true);
    expect(r.totals.internalSwings).toBeGreaterThanOrEqual(r.totals.swings);
    expect(r.totals.internalEvents).toBeGreaterThanOrEqual(r.totals.events);
    const coarse = analyzeStructure(mkClosed(REVERSAL_PRICES), { swingLength: 2, internalSwingLength: 1 });
    expect(coarse.options.swingLength).toBe(2);
    expect(coarse.totals.internalSwings).toBeGreaterThanOrEqual(coarse.totals.swings);
    // Last internal event and internal trend are exposed to the UI/dock.
    if (r.lastInternalEvent) expect(r.internalTrend).toBe(r.lastInternalEvent.direction);
  });

  it("honours the timeframe filter and historical depth", () => {
    const candles = mkClosed(REVERSAL_PRICES);
    const filtered = analyzeStructure(candles, { swingLength: 1, timeframe: "15m", timeframes: ["1h", "4h"] });
    expect(filtered.filtered).toBe(true);
    expect(filtered.fvgs).toEqual([]);
    expect(filtered.events).toEqual([]);
    expect(filtered.trend).toBe("ranging");
    const allowed = analyzeStructure(candles, { swingLength: 1, timeframe: "1h", timeframes: ["1h", "4h"] });
    expect(allowed.filtered).toBe(false);
    expect(allowed.totals.events).toBe(2);

    const shallow = analyzeStructure(candles, { swingLength: 1, historicalDepth: 6 });
    expect(shallow.totals.events).toBe(2);
    expect(shallow.fvgs.every((z) => z.formedIndex >= candles.length - 6)).toBe(true);
    expect(shallow.events.every((e) => e.index >= candles.length - 6)).toBe(true);
    expect(shallow.orderBlocks.every((o) => o.formedIndex >= candles.length - 6)).toBe(true);
  });

  it("clamps resolved options and falls back on invalid timezones", () => {
    const opts = resolveStructureOptions({
      swingLength: 0,
      internalSwingLength: 999,
      equalTolerancePct: 99,
      rangeLookback: 1,
      displacementAtr: 0,
      voidAtrMultiple: 100,
      openingRangeMinutes: 1,
      historicalDepth: -5,
      sessionTimezone: "Not/AZone",
      timeframes: ["1h", "bogus" as never],
    });
    expect(opts).toMatchObject({
      swingLength: 1,
      internalSwingLength: 25,
      equalTolerancePct: 5,
      rangeLookback: 5,
      displacementAtr: 0.2,
      voidAtrMultiple: 20,
      openingRangeMinutes: 5,
      historicalDepth: 0,
      sessionTimezone: "America/New_York",
      timeframes: ["1h"],
    });
  });
});

// ---------------------------------------------------------------------------
// Causality, no-repaint and prefix invariance on a seeded random walk
// ---------------------------------------------------------------------------

function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function randomWalk(count: number, seed = 42): Candle[] {
  const rng = seeded(seed);
  const out: Candle[] = [];
  let price = 100;
  for (let i = 0; i < count; i++) {
    const open = price;
    const drift = (rng() - 0.5) * 2.2;
    const close = Math.max(1, open + drift);
    const high = Math.max(open, close) + rng() * 0.6;
    const low = Math.min(open, close) - rng() * 0.6;
    out.push({ time: START + i * HOUR, open, high, low, close, volume: 1000 });
    price = close;
  }
  return out;
}

function byId<T extends { id: string }>(list: T[]): Map<string, T> {
  return new Map(list.map((x) => [x.id, x]));
}

describe("causality, no-repaint and replay invariance", () => {
  const all = randomWalk(240);
  const baseOpts = { swingLength: 2, internalSwingLength: 1, sessionTimezone: "UTC" };
  const full = analyzeStructure(all, baseOpts);

  it("produces a rich fixture to compare across prefixes", () => {
    expect(full.totals.internalSwings).toBeGreaterThan(full.totals.swings);
    expect(full.fvgs.length).toBeGreaterThan(5);
    expect(full.orderBlocks.length).toBeGreaterThan(3);
    expect(full.liquidity.length).toBeGreaterThan(3);
    expect(full.events.length).toBeGreaterThan(2);
  });

  it("every prefix reproduces the full-run lifecycle up to that bar", () => {
    for (const k of [90, 120, 150, 180, 210]) {
      const prefix = analyzeStructure(all.slice(0, k), baseOpts);
      const maxIndex = k - 1;

      // Zones
      const pairs: Array<[string, Array<{ id: string; formedIndex: number; lifecycle: LifecycleTransition[]; state: string }>]> = [
        ["fvgs", full.fvgs],
        ["orderBlocks", full.orderBlocks],
        ["supplyDemand", full.supplyDemand],
        ["liquidity", full.liquidity],
      ];
      let compared = 0;
      for (const [name, fullList] of pairs) {
        const prefixList = prefix[name as "fvgs" | "orderBlocks" | "supplyDemand" | "liquidity"] as Array<{
          id: string;
          formedIndex: number;
          lifecycle: LifecycleTransition[];
          state: string;
        }>;
        const prefixMap = byId(prefixList);
        for (const entity of fullList) {
          if (entity.formedIndex > maxIndex) continue;
          const p = prefixMap.get(entity.id);
          expect(p, `${name} ${entity.id} missing in prefix ${k}`).toBeDefined();
          compared++;
          expect(p!.lifecycle, `${name} ${entity.id} prefix ${k}`).toEqual(phaseFilter(entity.lifecycle, maxIndex));
          expect(p!.state).toBe(lifecycleStateAt(entity.lifecycle, maxIndex));
        }
        // Prefix entities also exist in the full run with identical histories.
        const fullMap = byId(fullList);
        for (const entity of prefixList) {
          const f = fullMap.get(entity.id);
          if (!f) continue; // display caps only keep recent entities
          expect(phaseFilter(f.lifecycle, maxIndex)).toEqual(entity.lifecycle);
        }
      }
      expect(compared).toBeGreaterThan(3);

      // Swings confirmed inside the prefix are identical.
      const prefixSwings = new Set(prefix.swings.map((s) => `${s.kind}-${s.index}-${s.price}-${s.label}`));
      const confirmedFull = full.swings.filter((s) => s.confirmIndex <= maxIndex);
      expect(confirmedFull.length).toBeGreaterThan(0);
      for (const s of confirmedFull) {
        if (prefix.swings.length === 0) break;
        // Only compare entries the prefix still retains after its display cap.
        const retained = prefix.swings.some((ps) => ps.index === s.index && ps.kind === s.kind);
        if (retained) expect(prefixSwings.has(`${s.kind}-${s.index}-${s.price}-${s.label}`)).toBe(true);
      }

      // Structure events inside the prefix are identical.
      for (const e of prefix.events) {
        const match = full.events.find((f) => f.index === e.index && f.kind === e.kind && f.direction === e.direction);
        if (match) {
          expect(match.level).toBeCloseTo(e.level, 10);
          expect(match.price).toBeCloseTo(e.price, 10);
        }
      }
      expect(prefix.events.length).toBeGreaterThan(0);
    }
  });

  it("appending a new candle never changes earlier lifecycle transitions", () => {
    const bit = all.slice(0, 200);
    const before = analyzeStructure(bit, baseOpts);
    const after = analyzeStructure(bit.concat(all.slice(200, 201)), baseOpts);
    const afterMap = byId(after.fvgs);
    for (const z of before.fvgs) {
      const next = afterMap.get(z.id);
      expect(next, `FVG ${z.id} disappeared after appending a bar`).toBeDefined();
      expect(phaseFilter(next!.lifecycle, 199)).toEqual(z.lifecycle);
    }
    const beforeOb = byId(before.orderBlocks);
    for (const o of after.orderBlocks) {
      const prev = beforeOb.get(o.id);
      if (!prev) continue;
      expect(phaseFilter(o.lifecycle, 199)).toEqual(prev.lifecycle);
    }
    // Determinism: identical inputs produce identical output.
    expect(JSON.stringify(analyzeStructure(all, baseOpts))).toBe(JSON.stringify(full));
  });

  it("is stable for multi-timeframe analysis with explicit options", () => {
    const res = analyzeStructure(all.slice(-60), baseOpts);
    expect(res.filtered).toBe(false);
    expect(res.options.swingLength).toBe(2);
    expect(res.options.timeframes).toEqual([]);
  });
});
