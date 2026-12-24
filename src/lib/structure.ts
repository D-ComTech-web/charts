import type { Candle, Timeframe } from "./types";

/**
 * Deterministic Smart-Money-style market structure engine.
 * Every value is derived from OHLCV bars with causal pivots (a pivot is only
 * confirmed `swingLength` bars after it forms) — nothing here uses an LLM.
 * Each zone, pool and swing carries explicit lifecycle timestamps so consumers
 * can render state transitions without recomputing or looking ahead.
 */

export type SwingKind = "high" | "low";
export type SwingLabel = "HH" | "HL" | "LH" | "LL" | "H" | "L" | "EQH" | "EQL";
export type StructureEventKind = "BOS" | "CHoCH";
export type Direction = "bullish" | "bearish";

export type FvgLifecycle = "fresh" | "partially_filled" | "filled";
export type OrderBlockLifecycle = "active" | "mitigated" | "invalidated";
export type LiquidityLifecycle = "resting" | "swept" | "broken";

export interface SwingPoint {
  index: number;
  time: number;
  price: number;
  kind: SwingKind;
  label: SwingLabel;
  /** Index of the first bar on which this pivot was causally confirmed (pivot index + swingLength). */
  confirmedIndex: number;
  confirmedTime: number;
}

export interface StructureEvent {
  kind: StructureEventKind;
  direction: Direction;
  index: number;
  time: number;
  price: number;
  level: number;
  /** Causal swing that defined the broken level, when available. */
  originIndex: number | null;
  originTime: number | null;
}

export interface FvgZone {
  id: string;
  kind: "FVG" | "iFVG";
  direction: Direction;
  top: number;
  bottom: number;
  index: number;
  time: number;
  /** True from the first wick that touches the zone (kept for compatibility). */
  mitigated: boolean;
  mitigatedIndex: number | null;
  filledIndex: number | null;
  /** Deepest penetration of the zone, 0–100. */
  fillPct: number;
  state: FvgLifecycle;
}

export interface OrderBlock {
  id: string;
  kind: "OB" | "Breaker";
  direction: Direction;
  top: number;
  bottom: number;
  index: number;
  time: number;
  mitigated: boolean;
  mitigatedIndex: number | null;
  /** Bar whose close invalidated the block through its far edge (OB only). */
  invalidatedIndex: number | null;
  state: OrderBlockLifecycle;
}

export interface LiquidityPool {
  id: string;
  kind: "equal_highs" | "equal_lows" | "swing_high" | "swing_low";
  price: number;
  index: number;
  time: number;
  swept: boolean;
  sweptIndex: number | null;
  sweptTime: number | null;
  sweptBy: "wick" | "close" | null;
  state: LiquidityLifecycle;
}

export type LifecycleEventType =
  | "FVG_FORMED"
  | "IFVG_FORMED"
  | "FVG_TOUCHED"
  | "FVG_FILLED"
  | "OB_FORMED"
  | "OB_TOUCHED"
  | "BREAKER_FORMED"
  | "LIQUIDITY_SWEPT"
  | "LIQUIDITY_BROKEN";

export interface StructureLifecycleEvent {
  type: LifecycleEventType;
  id: string;
  index: number;
  time: number;
  price: number;
  direction?: Direction;
  label: string;
}

export interface DealingRange {
  high: number;
  low: number;
  equilibrium: number;
  positionPct: number;
  zone: "premium" | "discount" | "equilibrium";
}

export interface StructureOptions {
  swingLength?: number;
  equalTolerancePct?: number;
  rangeLookback?: number;
}

export interface StructureResult {
  swings: SwingPoint[];
  events: StructureEvent[];
  fvgs: FvgZone[];
  orderBlocks: OrderBlock[];
  liquidity: LiquidityPool[];
  trend: "bullish" | "bearish" | "ranging";
  lastEvent: StructureEvent | null;
  dealingRange: DealingRange;
  totals: {
    swings: number;
    events: number;
    fvgs: number;
    inverseFvgs: number;
    orderBlocks: number;
    breakers: number;
    liquidityPools: number;
    sweeps: number;
    freshFvgs: number;
    partialFvgs: number;
    filledFvgs: number;
    activeOrderBlocks: number;
    mitigatedOrderBlocks: number;
    invalidatedOrderBlocks: number;
    restingLiquidity: number;
    sweptLiquidity: number;
    brokenLiquidity: number;
  };
  /** Chronological lifecycle transitions for zones and liquidity pools that survive the result limits. */
  lifecycle: StructureLifecycleEvent[];
  options: Required<StructureOptions>;
}

export const DEFAULT_STRUCTURE_OPTIONS: Required<StructureOptions> = {
  swingLength: 3,
  equalTolerancePct: 0.15,
  rangeLookback: 100,
};

export function analyzeStructure(candles: Candle[], options: StructureOptions = {}): StructureResult {
  const opts = { ...DEFAULT_STRUCTURE_OPTIONS, ...options };
  const n = candles.length;
  const L = Math.max(1, Math.round(opts.swingLength));
  const tol = Math.max(0, opts.equalTolerancePct) / 100;

  // 1) Causal pivot swings -------------------------------------------------
  const swings: SwingPoint[] = [];
  if (n > L * 2) {
    let lastHigh: number | null = null;
    let lastLow: number | null = null;
    for (let i = L; i < n - L; i++) {
      const c = candles[i]!;
      let isHigh = true;
      let isLow = true;
      for (let k = 1; k <= L; k++) {
        const prev = candles[i - k]!;
        const next = candles[i + k]!;
        if (!(c.high >= prev.high && c.high > next.high)) isHigh = false;
        if (!(c.low <= prev.low && c.low < next.low)) isLow = false;
        if (!isHigh && !isLow) break;
      }
      if (isHigh) {
        let label: SwingLabel = "H";
        if (lastHigh !== null) {
          const diff = c.high - lastHigh;
          label = Math.abs(diff) / lastHigh <= tol ? "EQH" : diff > 0 ? "HH" : "LH";
        }
        swings.push({
          index: i,
          time: c.time,
          price: c.high,
          kind: "high",
          label,
          confirmedIndex: i + L,
          confirmedTime: candles[i + L]!.time,
        });
        lastHigh = c.high;
      }
      if (isLow) {
        let label: SwingLabel = "L";
        if (lastLow !== null) {
          const diff = c.low - lastLow;
          label = Math.abs(diff) / lastLow <= tol ? "EQL" : diff > 0 ? "HL" : "LL";
        }
        swings.push({
          index: i,
          time: c.time,
          price: c.low,
          kind: "low",
          label,
          confirmedIndex: i + L,
          confirmedTime: candles[i + L]!.time,
        });
        lastLow = c.low;
      }
    }
    swings.sort((a, b) => a.index - b.index);
  }

  // 2) Break of structure / change of character (close-based) --------------
  const events: StructureEvent[] = [];
  const confirmAt = new Map<number, SwingPoint[]>();
  for (const s of swings) {
    if (s.confirmedIndex >= n) continue; // never confirmed within the data
    const list = confirmAt.get(s.confirmedIndex) ?? [];
    list.push(s);
    confirmAt.set(s.confirmedIndex, list);
  }
  let trend: "bullish" | "bearish" | "neutral" = "neutral";
  let activeHigh: SwingPoint | null = null;
  let activeLow: SwingPoint | null = null;
  for (let i = 0; i < n; i++) {
    for (const s of confirmAt.get(i) ?? []) {
      if (s.kind === "high") activeHigh = s;
      else activeLow = s;
    }
    const close = candles[i]!.close;
    if (activeHigh !== null && close > activeHigh.price) {
      const direction: Direction = "bullish";
      const kind: StructureEventKind = trend === "bearish" ? "CHoCH" : "BOS";
      events.push({
        kind,
        direction,
        index: i,
        time: candles[i]!.time,
        price: close,
        level: activeHigh.price,
        originIndex: activeHigh.index,
        originTime: activeHigh.time,
      });
      trend = "bullish";
      activeHigh = null;
    } else if (activeLow !== null && close < activeLow.price) {
      const direction: Direction = "bearish";
      const kind: StructureEventKind = trend === "bullish" ? "CHoCH" : "BOS";
      events.push({
        kind,
        direction,
        index: i,
        time: candles[i]!.time,
        price: close,
        level: activeLow.price,
        originIndex: activeLow.index,
        originTime: activeLow.time,
      });
      trend = "bearish";
      activeLow = null;
    }
  }

  // 3) Fair value gaps and inverse fair value gaps -------------------------
  const lifecycleRaw: StructureLifecycleEvent[] = [];

  const measureFill = (direction: Direction, top: number, bottom: number, fromIndex: number) => {
    const span = top - bottom;
    let mitigatedIndex: number | null = null;
    let filledIndex: number | null = null;
    let maxDepth = 0;
    if (span > 0) {
      for (let j = fromIndex + 1; j < n; j++) {
        const c = candles[j]!;
        const touched = direction === "bullish" ? c.low <= top : c.high >= bottom;
        if (touched && mitigatedIndex === null) mitigatedIndex = j;
        const rawDepth = direction === "bullish" ? (top - c.low) / span : (c.high - bottom) / span;
        if (rawDepth > maxDepth) maxDepth = Math.min(1, rawDepth);
        if (rawDepth >= 1) {
          filledIndex = j;
          break;
        }
      }
    }
    const fillPct = Math.round(Math.max(0, Math.min(1, maxDepth)) * 1000) / 10;
    const state: FvgLifecycle = filledIndex !== null ? "filled" : mitigatedIndex !== null ? "partially_filled" : "fresh";
    return { mitigated: mitigatedIndex !== null, mitigatedIndex, filledIndex, fillPct, state };
  };

  const fvgs: FvgZone[] = [];
  for (let i = 2; i < n; i++) {
    const c0 = candles[i - 2]!;
    const c2 = candles[i]!;
    let direction: Direction | null = null;
    let top = 0;
    let bottom = 0;
    if (c2.low > c0.high) {
      direction = "bullish";
      bottom = c0.high;
      top = c2.low;
    } else if (c2.high < c0.low) {
      direction = "bearish";
      bottom = c2.high;
      top = c0.low;
    }
    if (!direction) continue;
    const fill = measureFill(direction, top, bottom, i);
    const fvg: FvgZone = {
      id: `fvg-${direction}-${i}`,
      kind: "FVG",
      direction,
      top,
      bottom,
      index: i,
      time: c2.time,
      ...fill,
    };
    fvgs.push(fvg);
    lifecycleRaw.push({
      type: "FVG_FORMED",
      id: fvg.id,
      index: i,
      time: c2.time,
      price: direction === "bullish" ? bottom : top,
      direction,
      label: `FVG ${direction === "bullish" ? "▲" : "▼"} formed`,
    });
    if (fill.mitigatedIndex !== null) {
      lifecycleRaw.push({
        type: "FVG_TOUCHED",
        id: fvg.id,
        index: fill.mitigatedIndex,
        time: candles[fill.mitigatedIndex]!.time,
        price: (top + bottom) / 2,
        direction,
        label: `FVG ${direction === "bullish" ? "▲" : "▼"} touched (${fill.fillPct}%)`,
      });
    }
    if (fill.filledIndex !== null) {
      lifecycleRaw.push({
        type: "FVG_FILLED",
        id: fvg.id,
        index: fill.filledIndex,
        time: candles[fill.filledIndex]!.time,
        price: direction === "bullish" ? bottom : top,
        direction,
        label: `FVG ${direction === "bullish" ? "▲" : "▼"} filled`,
      });
    }

    // Inversion: a close through the far side flips the gap's role.
    for (let j = i + 1; j < n; j++) {
      const c = candles[j]!;
      const broken = direction === "bullish" ? c.close < bottom : c.close > top;
      if (!broken) continue;
      const invDirection: Direction = direction === "bullish" ? "bearish" : "bullish";
      const invFill = measureFill(invDirection, top, bottom, j);
      const inv: FvgZone = {
        id: `ifvg-${invDirection}-${i}-${j}`,
        kind: "iFVG",
        direction: invDirection,
        top,
        bottom,
        index: j,
        time: c.time,
        ...invFill,
      };
      fvgs.push(inv);
      lifecycleRaw.push({
        type: "IFVG_FORMED",
        id: inv.id,
        index: j,
        time: c.time,
        price: invDirection === "bearish" ? bottom : top,
        direction: invDirection,
        label: `iFVG ${invDirection === "bullish" ? "▲" : "▼"} formed`,
      });
      if (invFill.mitigatedIndex !== null) {
        lifecycleRaw.push({
          type: "FVG_TOUCHED",
          id: inv.id,
          index: invFill.mitigatedIndex,
          time: candles[invFill.mitigatedIndex]!.time,
          price: (top + bottom) / 2,
          direction: invDirection,
          label: `iFVG ${invDirection === "bullish" ? "▲" : "▼"} touched (${invFill.fillPct}%)`,
        });
      }
      if (invFill.filledIndex !== null) {
        lifecycleRaw.push({
          type: "FVG_FILLED",
          id: inv.id,
          index: invFill.filledIndex,
          time: candles[invFill.filledIndex]!.time,
          price: invDirection === "bullish" ? bottom : top,
          direction: invDirection,
          label: `iFVG ${invDirection === "bullish" ? "▲" : "▼"} filled`,
        });
      }
      break;
    }
  }

  // 4) Order blocks: last opposite candle before a structural break --------
  const orderBlocks: OrderBlock[] = [];
  const seenOb = new Set<string>();
  for (const ev of events) {
    for (let j = ev.index - 1; j >= Math.max(0, ev.index - 20); j--) {
      const c = candles[j]!;
      const opposite = ev.direction === "bullish" ? c.close < c.open : c.close > c.open;
      if (!opposite) continue;
      const id = `ob-${ev.direction}-${j}`;
      if (seenOb.has(id)) break;
      seenOb.add(id);

      let mitigatedIndex: number | null = null;
      for (let k = ev.index; k < n; k++) {
        const ck = candles[k]!;
        const touched = ev.direction === "bullish" ? ck.low <= c.high : ck.high >= c.low;
        if (touched) {
          mitigatedIndex = k;
          break;
        }
      }
      // The touched test above uses the OB candle's own high/low boundary, matching previous behaviour.
      const touchedBoundary = mitigatedIndex;
      let invalidatedIndex: number | null = null;
      let breakerCandidateIndex: number | null = null;
      for (let k = ev.index + 1; k < n; k++) {
        const ck = candles[k]!;
        const broken = ev.direction === "bullish" ? ck.close < c.low : ck.close > c.high;
        if (!broken) continue;
        invalidatedIndex = k;
        breakerCandidateIndex = k;
        break;
      }
      const obState: OrderBlockLifecycle = invalidatedIndex !== null ? "invalidated" : touchedBoundary !== null ? "mitigated" : "active";
      const ob: OrderBlock = {
        id,
        kind: "OB",
        direction: ev.direction,
        top: c.high,
        bottom: c.low,
        index: j,
        time: c.time,
        mitigated: touchedBoundary !== null,
        mitigatedIndex: touchedBoundary,
        invalidatedIndex,
        state: obState,
      };
      orderBlocks.push(ob);
      lifecycleRaw.push({
        type: "OB_FORMED",
        id: ob.id,
        index: j,
        time: c.time,
        price: (c.high + c.low) / 2,
        direction: ev.direction,
        label: `OB ${ev.direction === "bullish" ? "▲" : "▼"} formed`,
      });
      if (touchedBoundary !== null) {
        lifecycleRaw.push({
          type: "OB_TOUCHED",
          id: ob.id,
          index: touchedBoundary,
          time: candles[touchedBoundary]!.time,
          price: (c.high + c.low) / 2,
          direction: ev.direction,
          label: `OB ${ev.direction === "bullish" ? "▲" : "▼"} tested`,
        });
      }

      if (breakerCandidateIndex !== null) {
        const k = breakerCandidateIndex;
        const ck = candles[k]!;
        const flip: Direction = ev.direction === "bullish" ? "bearish" : "bullish";
        let breakerMitigatedIndex: number | null = null;
        for (let m = k + 1; m < n; m++) {
          const cm = candles[m]!;
          const touched = flip === "bullish" ? cm.low <= c.high : cm.high >= c.low;
          if (touched) {
            breakerMitigatedIndex = m;
            break;
          }
        }
        const breaker: OrderBlock = {
          id: `breaker-${flip}-${j}-${k}`,
          kind: "Breaker",
          direction: flip,
          top: c.high,
          bottom: c.low,
          index: k,
          time: ck.time,
          mitigated: breakerMitigatedIndex !== null,
          mitigatedIndex: breakerMitigatedIndex,
          invalidatedIndex: null,
          state: breakerMitigatedIndex !== null ? "mitigated" : "active",
        };
        orderBlocks.push(breaker);
        lifecycleRaw.push({
          type: "BREAKER_FORMED",
          id: breaker.id,
          index: k,
          time: ck.time,
          price: (c.high + c.low) / 2,
          direction: flip,
          label: `Breaker ${flip === "bullish" ? "▲" : "▼"} formed`,
        });
      }
      break;
    }
  }

  // 5) Liquidity: equal highs/lows plus individual swing levels -------------
  const liquidity: LiquidityPool[] = [];
  const highs = swings.filter((s) => s.kind === "high");
  const lows = swings.filter((s) => s.kind === "low");

  function sweepOf(index: number, price: number, kind: "high" | "low"): Pick<LiquidityPool, "swept" | "sweptIndex" | "sweptTime" | "sweptBy" | "state"> {
    for (let j = index + 1; j < n; j++) {
      const c = candles[j]!;
      if (kind === "high") {
        if (c.high > price && c.close < price) return { swept: true, sweptIndex: j, sweptTime: c.time, sweptBy: "wick", state: "swept" };
        if (c.close > price) return { swept: true, sweptIndex: j, sweptTime: c.time, sweptBy: "close", state: "broken" };
      } else {
        if (c.low < price && c.close > price) return { swept: true, sweptIndex: j, sweptTime: c.time, sweptBy: "wick", state: "swept" };
        if (c.close < price) return { swept: true, sweptIndex: j, sweptTime: c.time, sweptBy: "close", state: "broken" };
      }
    }
    return { swept: false, sweptIndex: null, sweptTime: null, sweptBy: null, state: "resting" };
  }

  // Equal highs
  for (let i = 1; i < highs.length; i++) {
    const a = highs[i - 1]!;
    const b = highs[i]!;
    if (Math.abs(a.price - b.price) / a.price <= tol) {
      const price = Math.max(a.price, b.price);
      liquidity.push({ id: `eqh-${a.index}-${b.index}`, kind: "equal_highs", price, index: b.index, time: b.time, ...sweepOf(b.index, price, "high") });
    }
  }
  // Equal lows
  for (let i = 1; i < lows.length; i++) {
    const a = lows[i - 1]!;
    const b = lows[i]!;
    if (Math.abs(a.price - b.price) / a.price <= tol) {
      const price = Math.min(a.price, b.price);
      liquidity.push({ id: `eql-${a.index}-${b.index}`, kind: "equal_lows", price, index: b.index, time: b.time, ...sweepOf(b.index, price, "low") });
    }
  }
  // Single swing liquidity (kept to recent levels to keep charts readable)
  for (const s of highs.slice(-20)) {
    liquidity.push({ id: `swh-${s.index}`, kind: "swing_high", price: s.price, index: s.index, time: s.time, ...sweepOf(s.index, s.price, "high") });
  }
  for (const s of lows.slice(-20)) {
    liquidity.push({ id: `swl-${s.index}`, kind: "swing_low", price: s.price, index: s.index, time: s.time, ...sweepOf(s.index, s.price, "low") });
  }

  // 6) Dealing range / premium-discount ------------------------------------
  const rangeSlice = candles.slice(-Math.max(5, Math.round(opts.rangeLookback)));
  let rangeHigh = -Infinity;
  let rangeLow = Infinity;
  for (const c of rangeSlice) {
    rangeHigh = Math.max(rangeHigh, c.high);
    rangeLow = Math.min(rangeLow, c.low);
  }
  const lastClose = n > 0 ? candles[n - 1]!.close : 0;
  const span = rangeHigh - rangeLow;
  const positionPct = span > 0 ? ((lastClose - rangeLow) / span) * 100 : 50;
  const zone = positionPct > 55 ? "premium" : positionPct < 45 ? "discount" : "equilibrium";
  const dealingRange: DealingRange = {
    high: Number.isFinite(rangeHigh) ? rangeHigh : 0,
    low: Number.isFinite(rangeLow) ? rangeLow : 0,
    equilibrium: Number.isFinite(span) ? (rangeHigh + rangeLow) / 2 : 0,
    positionPct,
    zone,
  };

  const trendOut: StructureResult["trend"] = events.length === 0 ? "ranging" : events[events.length - 1]!.direction === "bullish" ? "bullish" : "bearish";

  const fvgsSorted = fvgs.slice().sort((a, b) => a.index - b.index).slice(-60);
  const obsSorted = orderBlocks.slice().sort((a, b) => a.index - b.index).slice(-40);
  const liquiditySorted = liquidity.sort((a, b) => a.index - b.index).slice(-40);

  // Lifecycle for liquidity pools + final filtering to entities kept in the result.
  for (const pool of liquiditySorted) {
    if (!pool.swept || pool.sweptIndex === null || pool.sweptTime === null) continue;
    const isHigh = pool.kind === "equal_highs" || pool.kind === "swing_high";
    const dir: Direction = isHigh ? "bearish" : "bullish";
    const short = pool.kind === "equal_highs" ? "EQH" : pool.kind === "equal_lows" ? "EQL" : isHigh ? "Liq H" : "Liq L";
    lifecycleRaw.push({
      type: pool.sweptBy === "close" ? "LIQUIDITY_BROKEN" : "LIQUIDITY_SWEPT",
      id: pool.id,
      index: pool.sweptIndex,
      time: pool.sweptTime,
      price: pool.price,
      direction: dir,
      label: pool.sweptBy === "close" ? `${short} broken (close)` : `${short} swept (wick)`,
    });
  }
  const keptIds = new Set<string>([...fvgsSorted.map((z) => z.id), ...obsSorted.map((o) => o.id), ...liquiditySorted.map((l) => l.id)]);
  const lifecycle = lifecycleRaw.filter((e) => keptIds.has(e.id)).sort((a, b) => a.index - b.index);

  return {
    swings: swings.slice(-100),
    events: events.slice(-24),
    fvgs: fvgsSorted,
    orderBlocks: obsSorted,
    liquidity: liquiditySorted,
    trend: trendOut,
    lastEvent: events.length > 0 ? events[events.length - 1]! : null,
    dealingRange,
    totals: {
      swings: swings.length,
      events: events.length,
      fvgs: fvgs.filter((z) => z.kind === "FVG").length,
      inverseFvgs: fvgs.filter((z) => z.kind === "iFVG").length,
      orderBlocks: orderBlocks.filter((o) => o.kind === "OB").length,
      breakers: orderBlocks.filter((o) => o.kind === "Breaker").length,
      liquidityPools: liquidity.length,
      sweeps: liquidity.filter((l) => l.sweptBy === "wick").length,
      freshFvgs: fvgs.filter((z) => z.state === "fresh").length,
      partialFvgs: fvgs.filter((z) => z.state === "partially_filled").length,
      filledFvgs: fvgs.filter((z) => z.state === "filled").length,
      activeOrderBlocks: orderBlocks.filter((o) => o.state === "active").length,
      mitigatedOrderBlocks: orderBlocks.filter((o) => o.state === "mitigated").length,
      invalidatedOrderBlocks: orderBlocks.filter((o) => o.state === "invalidated").length,
      restingLiquidity: liquidity.filter((l) => l.state === "resting").length,
      sweptLiquidity: liquidity.filter((l) => l.state === "swept").length,
      brokenLiquidity: liquidity.filter((l) => l.state === "broken").length,
    },
    lifecycle,
    options: opts,
  };
}

export function structureSummary(result: StructureResult) {
  const lastEvent = result.lastEvent;
  const activeFvgs = result.fvgs.filter((z) => !z.mitigated);
  const activeObs = result.orderBlocks.filter((o) => !o.mitigated);
  const sweeps = result.liquidity.filter((l) => l.sweptBy === "wick");
  return {
    trend: result.trend,
    lastEvent: lastEvent ? `${lastEvent.kind} ${lastEvent.direction} at ${lastEvent.price}` : null,
    lastEventKind: lastEvent?.kind ?? null,
    lastEventDirection: lastEvent?.direction ?? null,
    premiumDiscount: result.dealingRange,
    activeFvgs: activeFvgs.length,
    activeOrderBlocks: activeObs.length,
    recentSweeps: sweeps.slice(-3).map((l) => ({ kind: l.kind, price: l.price, time: l.sweptTime })),
    counts: result.totals,
    lifecycle: {
      freshFvgs: result.totals.freshFvgs,
      partialFvgs: result.totals.partialFvgs,
      filledFvgs: result.totals.filledFvgs,
      restingLiquidity: result.totals.restingLiquidity,
      sweptLiquidity: result.totals.sweptLiquidity,
      brokenLiquidity: result.totals.brokenLiquidity,
      activeObs: result.totals.activeOrderBlocks,
      mitigatedObs: result.totals.mitigatedOrderBlocks,
      invalidatedObs: result.totals.invalidatedOrderBlocks,
    },
  };
}

export interface TimeframeStructure {
  timeframe: Timeframe;
  candles: number;
  result: StructureResult;
  summary: ReturnType<typeof structureSummary>;
}

export function analyzeMultiTimeframe(frames: { timeframe: Timeframe; candles: Candle[] }[]): {
  frames: TimeframeStructure[];
  alignment: "aligned_bullish" | "aligned_bearish" | "mixed" | "insufficient_data";
  detail: string;
} {
  const out: TimeframeStructure[] = frames.map((f) => {
    const result = analyzeStructure(f.candles);
    return { timeframe: f.timeframe, candles: f.candles.length, result, summary: structureSummary(result) };
  });
  const valid = out.filter((f) => f.result.lastEvent !== null);
  if (valid.length === 0) {
    return { frames: out, alignment: "insufficient_data", detail: "Not enough confirmed structure events in the supplied history." };
  }
  const bull = valid.filter((f) => f.result.lastEvent?.direction === "bullish").length;
  const bear = valid.filter((f) => f.result.lastEvent?.direction === "bearish").length;
  let alignment: "aligned_bullish" | "aligned_bearish" | "mixed" | "insufficient_data" = "mixed";
  if (bull === valid.length) alignment = "aligned_bullish";
  else if (bear === valid.length) alignment = "aligned_bearish";
  const detail = valid.map((f) => `${f.timeframe}: ${f.result.trend}${f.result.lastEvent ? ` (${f.result.lastEvent.kind} ${f.result.lastEvent.direction})` : ""}`).join(" · ");
  return { frames: out, alignment, detail };
}
