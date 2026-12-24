import { describe, expect, it } from "vitest";
import { analyzeStructure } from "./structure";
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

function bar(high: number, low: number, close: number, open = close, time = 0): Candle {
  return { time, open, high, low, close, volume: 10 };
}

const REVERSAL_PRICES = [10, 11, 12, 11.5, 10.8, 10.2, 11, 12, 13, 14, 15, 14.5, 13.5, 12.5, 11.5, 10.5, 9.5, 9, 8.5, 8, 7.5];

describe("SMC lifecycle — swings and events", () => {
  it("stamps every swing with its causal confirmation bar", () => {
    const candles = mk(REVERSAL_PRICES);
    const r = analyzeStructure(candles, { swingLength: 2 });
    expect(r.swings.length).toBeGreaterThan(0);
    for (const s of r.swings) {
      expect(s.confirmedIndex).toBe(s.index + 2);
      expect(s.confirmedTime).toBe(candles[s.index + 2]!.time);
    }
  });

  it("links BOS/CHoCH events to the confirmed swing that defined the broken level", () => {
    const candles = mk(REVERSAL_PRICES);
    const r = analyzeStructure(candles, { swingLength: 1 });
    expect(r.events).toHaveLength(2);
    const bos = r.events[0]!;
    expect(bos.kind).toBe("BOS");
    expect(bos.index).toBe(8);
    expect(bos.originIndex).toBe(2);
    expect(bos.originTime).toBe(candles[2]!.time);
    expect(bos.level).toBeCloseTo(candles[2]!.high, 10);
    // The origin pivot was confirmed before the break bar.
    const originSwing = r.swings.find((s) => s.index === bos.originIndex);
    expect(originSwing).toBeDefined();
    expect(originSwing!.confirmedIndex).toBeLessThanOrEqual(bos.index);

    const choch = r.events[1]!;
    expect(choch.kind).toBe("CHoCH");
    expect(choch.originIndex).toBe(5);
    expect(choch.originTime).toBe(candles[5]!.time);
  });
});

describe("SMC lifecycle — fair value gaps", () => {
  /** Bullish FVG at index 2 (gap 100–105), partially filled at index 3, filled and inverted at index 4. */
  const candles: Candle[] = [
    { time: 0, open: 99, high: 100, low: 98, close: 99.5, volume: 10 },
    { time: 60, open: 99.5, high: 111, low: 99, close: 110, volume: 10 },
    { time: 120, open: 110, high: 112, low: 105, close: 111, volume: 10 },
    { time: 180, open: 111, high: 111, low: 103, close: 108, volume: 10 },
    { time: 240, open: 108, high: 109, low: 99, close: 99, volume: 10 },
    { time: 300, open: 99, high: 104, low: 98, close: 103, volume: 10 },
  ];

  it("tracks fresh → partially_filled → filled with exact indices and fill percentage", () => {
    const r = analyzeStructure(candles, { swingLength: 1 });
    const zone = r.fvgs.find((z) => z.id === "fvg-bullish-2");
    expect(zone).toBeDefined();
    expect(zone!.state).toBe("filled");
    expect(zone!.fillPct).toBe(100);
    expect(zone!.mitigated).toBe(true);
    expect(zone!.mitigatedIndex).toBe(3);
    expect(zone!.filledIndex).toBe(4);
  });

  it("records an inverse FVG when a close breaks through and tracks its partial fill", () => {
    const r = analyzeStructure(candles, { swingLength: 1 });
    const inv = r.fvgs.find((z) => z.id === "ifvg-bearish-2-4");
    expect(inv).toBeDefined();
    expect(inv!.kind).toBe("iFVG");
    expect(inv!.direction).toBe("bearish");
    expect(inv!.index).toBe(4);
    expect(inv!.state).toBe("partially_filled");
    expect(inv!.fillPct).toBeCloseTo(80, 6);
    expect(inv!.mitigatedIndex).toBe(5);
    expect(inv!.filledIndex).toBeNull();
  });

  it("emits chronological lifecycle events that reference kept entities", () => {
    const r = analyzeStructure(candles, { swingLength: 1 });
    const created = r.lifecycle.find((e) => e.type === "FVG_FORMED" && e.id === "fvg-bullish-2");
    expect(created).toMatchObject({ index: 2, time: 120, price: 100, direction: "bullish" });
    const touched = r.lifecycle.find((e) => e.type === "FVG_TOUCHED" && e.id === "fvg-bullish-2");
    expect(touched).toMatchObject({ index: 3, time: 180 });
    const filled = r.lifecycle.find((e) => e.type === "FVG_FILLED" && e.id === "fvg-bullish-2");
    expect(filled).toMatchObject({ index: 4, time: 240 });
    const invFormed = r.lifecycle.find((e) => e.type === "IFVG_FORMED" && e.id === "ifvg-bearish-2-4");
    expect(invFormed).toMatchObject({ index: 4, time: 240, direction: "bearish" });
    const invTouch = r.lifecycle.find((e) => e.type === "FVG_TOUCHED" && e.id === "ifvg-bearish-2-4");
    expect(invTouch).toMatchObject({ index: 5, time: 300 });

    const ids = new Set([...r.fvgs.map((z) => z.id), ...r.orderBlocks.map((o) => o.id), ...r.liquidity.map((l) => l.id)]);
    for (const e of r.lifecycle) expect(ids.has(e.id)).toBe(true);
    for (let i = 1; i < r.lifecycle.length; i++) expect(r.lifecycle[i]!.index).toBeGreaterThanOrEqual(r.lifecycle[i - 1]!.index);
  });

  it("leaves untouched gaps fresh with zero fill", () => {
    const bearish: Candle[] = [
      { time: 0, open: 111, high: 112, low: 110, close: 111, volume: 10 },
      { time: 60, open: 111, high: 111, low: 103, close: 104, volume: 10 },
      { time: 120, open: 104, high: 105, low: 102, close: 104.5, volume: 10 },
    ];
    const r = analyzeStructure(bearish, { swingLength: 1 });
    const fvg = r.fvgs.find((z) => z.id === "fvg-bearish-2");
    expect(fvg).toBeDefined();
    expect(fvg!.state).toBe("fresh");
    expect(fvg!.fillPct).toBe(0);
    expect(fvg!.mitigated).toBe(false);
    expect(fvg!.mitigatedIndex).toBeNull();
    expect(fvg!.filledIndex).toBeNull();
  });
});

describe("SMC lifecycle — order blocks and liquidity", () => {
  it("classifies order blocks as active / mitigated / invalidated and emits breaker events", () => {
    const r = analyzeStructure(mk(REVERSAL_PRICES), { swingLength: 1 });
    const ob = r.orderBlocks.find((o) => o.kind === "OB" && o.direction === "bullish" && o.index === 5);
    expect(ob).toBeDefined();
    expect(ob!.mitigated).toBe(true);
    expect(ob!.mitigatedIndex).toBe(15); // first wick into the 9.8–10.6 block
    expect(ob!.invalidatedIndex).toBe(16); // first close through the far edge
    expect(ob!.state).toBe("invalidated");

    const breaker = r.orderBlocks.find((o) => o.kind === "Breaker");
    expect(breaker).toBeDefined();
    expect(r.lifecycle.some((e) => e.type === "OB_FORMED" && e.id === ob!.id)).toBe(true);
    expect(r.lifecycle.some((e) => e.type === "OB_TOUCHED" && e.id === ob!.id)).toBe(true);
    expect(r.lifecycle.some((e) => e.type === "BREAKER_FORMED" && e.id === breaker!.id)).toBe(true);

    // Every OB carries a valid lifecycle state and the totals agree with the entities.
    for (const o of r.orderBlocks) expect(["active", "mitigated", "invalidated"]).toContain(o.state);
    const sumStates = r.orderBlocks.filter((o) => o.state === "active").length + r.orderBlocks.filter((o) => o.state === "mitigated").length + r.orderBlocks.filter((o) => o.state === "invalidated").length;
    expect(sumStates).toBe(r.orderBlocks.length);
    expect(r.totals.activeOrderBlocks + r.totals.mitigatedOrderBlocks + r.totals.invalidatedOrderBlocks).toBe(r.totals.orderBlocks + r.totals.breakers);
  });

  it("classifies liquidity as resting, swept (wick) or broken (close)", () => {
    const candles: Candle[] = [
      { time: 0, open: 10, high: 10.4, low: 9.6, close: 10, volume: 10 },
      { time: 60, open: 10, high: 11.4, low: 9.9, close: 11, volume: 10 },
      { time: 120, open: 11, high: 12.4, low: 10.9, close: 12, volume: 10 },
      { time: 180, open: 12, high: 11.6, low: 10.8, close: 11, volume: 10 },
      { time: 240, open: 11, high: 12.8, low: 10.9, close: 11.2, volume: 10 },
    ];
    const r = analyzeStructure(candles, { swingLength: 1 });
    const sweptHigh = r.liquidity.find((l) => l.kind === "swing_high" && l.index === 2);
    expect(sweptHigh).toBeDefined();
    expect(sweptHigh!.state).toBe("swept");
    expect(sweptHigh!.sweptBy).toBe("wick");
    expect(sweptHigh!.sweptIndex).toBe(4);
    expect(r.lifecycle.find((e) => e.type === "LIQUIDITY_SWEPT" && e.id === sweptHigh!.id)).toMatchObject({ index: 4, time: 240 });

    const reversal = analyzeStructure(mk(REVERSAL_PRICES), { swingLength: 1 });
    const broken = reversal.liquidity.find((l) => l.kind === "swing_high" && l.index === 2);
    expect(broken!.state).toBe("broken");
    expect(broken!.sweptBy).toBe("close");
    expect(reversal.lifecycle.find((e) => e.type === "LIQUIDITY_BROKEN" && e.id === broken!.id)).toMatchObject({ index: 8 });

    const equal = analyzeStructure(mk([10, 12, 10.5, 10, 12, 10.5]), { swingLength: 1 });
    const eqh = equal.liquidity.find((l) => l.id === "eqh-1-4");
    expect(eqh).toBeDefined();
    expect(eqh!.state).toBe("resting");
    expect(eqh!.swept).toBe(false);
  });
});

describe("SMC lifecycle — options and determinism", () => {
  it("applies swing length, equal tolerance and range lookback options", () => {
    const candles = mk(REVERSAL_PRICES);
    const fine = analyzeStructure(candles, { swingLength: 1 });
    const coarse = analyzeStructure(candles, { swingLength: 4 });
    expect(fine.swings.length).toBeGreaterThan(coarse.swings.length);

    const shortRange = analyzeStructure(candles, { swingLength: 1, rangeLookback: 5 });
    const fullRange = analyzeStructure(candles, { swingLength: 1, rangeLookback: 100 });
    expect(shortRange.dealingRange.high).toBeCloseTo(9.9, 8);
    expect(shortRange.dealingRange.high).toBeLessThan(fullRange.dealingRange.high);
    expect(fullRange.dealingRange.high).toBeCloseTo(15.4, 8);

    const nearEqual = mk([10, 12, 10.5, 10, 12.03, 10.5]);
    const strict = analyzeStructure(nearEqual, { swingLength: 1, equalTolerancePct: 0 });
    const loose = analyzeStructure(nearEqual, { swingLength: 1, equalTolerancePct: 0.5 });
    expect(loose.liquidity.some((l) => l.kind === "equal_highs")).toBe(true);
    expect(strict.liquidity.some((l) => l.kind === "equal_highs")).toBe(false);
  });

  it("is causal: analyzing prefixes never changes earlier swings, events or zone formation", () => {
    const prices = Array.from({ length: 56 }, (_, i) => 100 + Math.sin(i / 4) * 4 + Math.sin(i / 1.7) * 1.2 + i * 0.12);
    const all = prices.map((p, i) => ({
      time: START + i * STEP,
      open: i === 0 ? p : prices[i - 1]!,
      high: p + 0.6 + (i % 3) * 0.15,
      low: p - 0.6 - ((i + 1) % 3) * 0.1,
      close: p,
      volume: 100 + (i % 7) * 10,
    }));
    const full = analyzeStructure(all, { swingLength: 2 });
    expect(full.events.length).toBeLessThan(24);
    expect(full.fvgs.length).toBeLessThan(60);
    expect(full.swings.length).toBeGreaterThan(0);

    for (const prefix of [20, 34, 46]) {
      const part = analyzeStructure(all.slice(0, prefix), { swingLength: 2 });

      const fullSwings = full.swings
        .filter((s) => s.confirmedIndex < prefix)
        .map((s) => ({ index: s.index, price: s.price, kind: s.kind, label: s.label, confirmedIndex: s.confirmedIndex }));
      expect(fullSwings).toEqual(part.swings.map((s) => ({ index: s.index, price: s.price, kind: s.kind, label: s.label, confirmedIndex: s.confirmedIndex })));

      expect(full.events.filter((e) => e.index < prefix)).toEqual(part.events);

      const fullZones = full.fvgs.filter((z) => z.index < prefix);
      expect(fullZones.map((z) => z.id)).toEqual(part.fvgs.filter((z) => z.index < prefix).map((z) => z.id));
      for (const pz of part.fvgs) {
        const fz = full.fvgs.find((z) => z.id === pz.id);
        expect(fz).toBeDefined();
        expect({ kind: fz!.kind, direction: fz!.direction, top: fz!.top, bottom: fz!.bottom, index: fz!.index }).toEqual({
          kind: pz.kind,
          direction: pz.direction,
          top: pz.top,
          bottom: pz.bottom,
          index: pz.index,
        });
        // A zone touched/filled within the prefix keeps the same first touch / fill bar in the full run.
        if (pz.mitigatedIndex !== null) expect(fz!.mitigatedIndex).toBe(pz.mitigatedIndex);
        else expect(fz!.mitigatedIndex === null || fz!.mitigatedIndex >= prefix).toBe(true);
        if (pz.filledIndex !== null) expect(fz!.filledIndex).toBe(pz.filledIndex);
        else expect(fz!.filledIndex === null || fz!.filledIndex >= prefix).toBe(true);
      }

      for (const po of part.orderBlocks) {
        const fo = full.orderBlocks.find((o) => o.id === po.id);
        if (!fo) continue;
        if (po.mitigatedIndex !== null) expect(fo.mitigatedIndex).toBe(po.mitigatedIndex);
        if (po.invalidatedIndex !== null) expect(fo.invalidatedIndex).toBe(po.invalidatedIndex);
      }
    }
  });

  it("is deterministic including lifecycle events", () => {
    const a = analyzeStructure(mk(REVERSAL_PRICES), { swingLength: 1 });
    const b = analyzeStructure(mk(REVERSAL_PRICES), { swingLength: 1 });
    expect(JSON.stringify(a.lifecycle)).toBe(JSON.stringify(b.lifecycle));
    expect(a.lifecycle.length).toBeGreaterThan(0);
    for (const e of a.lifecycle) {
      expect(e.time).toBe(e.index >= 0 ? (mk(REVERSAL_PRICES)[e.index]?.time ?? e.time) : e.time);
    }
  });
});
