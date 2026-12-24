import { atr } from "./indicators";
import { analyzeStructure, type FvgZone, type OrderBlock, type StructureEvent, type StructureResult } from "./structure";
import { fmtPrice } from "./format";
import { timeframeLabel, timeframeSeconds, type Candle, type Timeframe } from "./types";

/**
 * SLK Radar "Bias alerts" parity: deterministic money-flow bias reads that
 * combine a higher/lower timeframe chain with three explainable pillars —
 * Structure, Liquidity and Key level. Everything is derived from the candles
 * already loaded by the chart; nothing here is a prediction or advice.
 */

export type BiasSide = "bullish" | "bearish";
export type PillarState = "aligned" | "unclear" | "against";
export type PillarKey = "structure" | "liquidity" | "keyLevel";

export interface BiasPillar {
  key: PillarKey;
  label: string;
  state: PillarState;
  detail: string;
}

export interface BiasAlert {
  id: string;
  /** Event time in Unix epoch milliseconds. */
  time: number;
  /** Event time in Unix epoch seconds (chart time scale). */
  candleTime: number;
  side: BiasSide;
  kind: StructureEvent["kind"];
  chain: string;
  ltf: Timeframe;
  htf: Timeframe;
  /** 0–3 pillars aligned with the alert direction. */
  aligned: number;
  pillars: [BiasPillar, BiasPillar, BiasPillar];
  entry: number;
  stop: number;
  target: number;
  htfTrend: StructureResult["trend"];
}

export interface BiasSnapshot {
  side: BiasSide | "neutral";
  chain: string;
  ltf: Timeframe;
  htf: Timeframe;
  htfTrend: StructureResult["trend"];
  ltfTrend: StructureResult["trend"];
  lastEvent: StructureEvent | null;
  aligned: number;
  pillars: [BiasPillar, BiasPillar, BiasPillar];
}

export interface BiasOptions {
  ltf: Timeframe;
  htf: Timeframe;
  nowMs: number;
  lookbackDays: number;
  limit?: number;
}

const HTF_LADDER: Timeframe[] = ["5m", "15m", "1h", "4h", "1d", "1w"];
const SWEEP_WINDOW_BARS = 24;

/** Next slower timeframe at least 3× the current one: 15m → 1h, 1h → 4h, 4h → 1d. */
export function higherTimeframe(tf: Timeframe): Timeframe {
  const seconds = timeframeSeconds(tf);
  return HTF_LADDER.find((candidate) => timeframeSeconds(candidate) >= seconds * 3) ?? "1w";
}

export function chainLabel(htf: Timeframe, ltf: Timeframe): string {
  return `${timeframeLabel(htf)} → ${timeframeLabel(ltf)}`;
}

interface ZoneBox {
  kind: FvgZone["kind"] | OrderBlock["kind"];
  top: number;
  bottom: number;
}

function sameSideZones(structure: StructureResult, side: BiasSide, maxIndex: number): ZoneBox[] {
  const zones: ZoneBox[] = [];
  for (const fvg of structure.fvgs) {
    if (fvg.direction === side && fvg.state !== "filled" && fvg.index <= maxIndex) zones.push({ kind: fvg.kind, top: fvg.top, bottom: fvg.bottom });
  }
  for (const ob of structure.orderBlocks) {
    if (ob.direction === side && ob.state !== "invalidated" && ob.index <= maxIndex) zones.push({ kind: ob.kind, top: ob.top, bottom: ob.bottom });
  }
  return zones;
}

function structurePillar(event: StructureEvent, htfTrend: StructureResult["trend"], htf: Timeframe): BiasPillar {
  const htfLabel = timeframeLabel(htf);
  if (htfTrend === event.direction) {
    return { key: "structure", label: "Structure", state: "aligned", detail: `${event.kind} ${event.direction} with the ${htfLabel} trend` };
  }
  if (htfTrend === "ranging") {
    return { key: "structure", label: "Structure", state: "unclear", detail: `${event.kind} ${event.direction}; ${htfLabel} is ranging` };
  }
  return { key: "structure", label: "Structure", state: "against", detail: `${event.kind} ${event.direction} against the ${htfLabel} trend` };
}

function liquidityPillar(structure: StructureResult, side: BiasSide, index: number): BiasPillar {
  const wantsLow = side === "bullish";
  const matching = [...structure.liquidity].reverse().find((pool) => {
    if (pool.sweptBy !== "wick" || pool.sweptIndex === null) return false;
    if (pool.sweptIndex > index || index - pool.sweptIndex > SWEEP_WINDOW_BARS) return false;
    const lowSide = pool.kind === "swing_low" || pool.kind === "equal_lows";
    return wantsLow ? lowSide : !lowSide;
  });
  if (!matching) {
    return { key: "liquidity", label: "Liquidity", state: "unclear", detail: "No wick sweep inside the 24 bars before the break" };
  }
  const label = matching.kind.replace("_", " ");
  return {
    key: "liquidity",
    label: "Liquidity",
    state: "aligned",
    detail: `Wick swept ${label} at ${fmtPrice(matching.price)} before the break`,
  };
}

function keyLevelPillar(structure: StructureResult, side: BiasSide, index: number, anchor: number, tolerance: number): BiasPillar {
  const zones = sameSideZones(structure, side, index);
  if (zones.length === 0) {
    return { key: "keyLevel", label: "Key level", state: "unclear", detail: "No unmitigated FVG or order block behind the level" };
  }
  const backing = [...zones].reverse().find((zone) => anchor >= zone.bottom - tolerance && anchor <= zone.top + tolerance);
  if (backing) {
    const sideWord = side === "bullish" ? "demand" : "supply";
    return {
      key: "keyLevel",
      label: "Key level",
      state: "aligned",
      detail: `${backing.kind} ${sideWord} ${fmtPrice(backing.bottom)} – ${fmtPrice(backing.top)} backs the level`,
    };
  }
  return { key: "keyLevel", label: "Key level", state: "unclear", detail: "Price broke away from the nearest unmitigated zone" };
}

function countAligned(pillars: [BiasPillar, BiasPillar, BiasPillar]): number {
  return pillars.filter((p) => p.state === "aligned").length;
}

/** Historical bias alerts derived from the lower-timeframe breaks inside the lookback window, newest first. */
export function buildBiasAlerts(ltfCandles: Candle[], htfCandles: Candle[], options: BiasOptions): BiasAlert[] {
  if (ltfCandles.length < 30) return [];
  const ltf = analyzeStructure(ltfCandles);
  const htfTrend: StructureResult["trend"] = htfCandles.length >= 30 ? analyzeStructure(htfCandles).trend : "ranging";
  const atrSeries = atr(ltfCandles, 14);
  const fallbackAtr = Math.max(ltfCandles[ltfCandles.length - 1]!.close * 0.004, Number.EPSILON);
  const cutoff = options.nowMs - options.lookbackDays * 86_400_000;
  const chain = chainLabel(options.htf, options.ltf);
  const out: BiasAlert[] = [];

  for (const event of [...ltf.events].reverse()) {
    if (event.time * 1000 < cutoff) continue;
    const side = event.direction;
    const size = atrSeries[event.index] ?? fallbackAtr;
    const tolerance = size * 1.0;
    const pillars: [BiasPillar, BiasPillar, BiasPillar] = [
      structurePillar(event, htfTrend, options.htf),
      liquidityPillar(ltf, side, event.index),
      keyLevelPillar(ltf, side, event.index, event.level, tolerance),
    ];
    const aligned = countAligned(pillars);
    if (event.kind !== "CHoCH" && aligned < 2) continue;
    const entry = event.price;
    const risk = size * 1.5;
    const stop = side === "bullish" ? entry - risk : entry + risk;
    const target = side === "bullish" ? entry + risk * 2 : entry - risk * 2;
    out.push({
      id: `${event.kind}-${event.direction}-${event.time}`,
      time: event.time * 1000,
      candleTime: event.time,
      side,
      kind: event.kind,
      chain,
      ltf: options.ltf,
      htf: options.htf,
      aligned,
      pillars,
      entry,
      stop,
      target,
      htfTrend,
    });
    if (out.length >= (options.limit ?? 12)) break;
  }
  return out;
}

/** Live chain read shown at the top of the Bias alerts panel. */
export function buildBiasSnapshot(ltfCandles: Candle[], htfCandles: Candle[], options: Pick<BiasOptions, "ltf" | "htf">): BiasSnapshot | null {
  if (ltfCandles.length < 30) return null;
  const ltf = analyzeStructure(ltfCandles);
  const htfTrend: StructureResult["trend"] = htfCandles.length >= 30 ? analyzeStructure(htfCandles).trend : "ranging";
  const last = ltfCandles[ltfCandles.length - 1]!;
  const lastIndex = ltfCandles.length - 1;
  const atrSeries = atr(ltfCandles, 14);
  const size = atrSeries[lastIndex] ?? Math.max(last.close * 0.004, Number.EPSILON);
  const lastEvent = ltf.lastEvent;

  const side: BiasSide | "neutral" =
    htfTrend !== "ranging" ? htfTrend : lastEvent ? lastEvent.direction : ltf.trend !== "ranging" ? ltf.trend : "neutral";

  const structure: BiasPillar =
    side === "neutral"
      ? { key: "structure", label: "Structure", state: "unclear", detail: "No directional structure yet" }
      : htfTrend === side && ltf.trend === side
        ? { key: "structure", label: "Structure", state: "aligned", detail: `${timeframeLabel(options.htf)} and ${timeframeLabel(options.ltf)} structure both ${side}` }
        : htfTrend === side || ltf.trend === side
          ? { key: "structure", label: "Structure", state: "unclear", detail: `${timeframeLabel(options.htf)} ${htfTrend} · ${timeframeLabel(options.ltf)} ${ltf.trend}` }
          : { key: "structure", label: "Structure", state: "against", detail: `${timeframeLabel(options.htf)} ${htfTrend} conflicts with ${timeframeLabel(options.ltf)} ${ltf.trend}` };

  const liquidity = side === "neutral" ? { key: "liquidity" as const, label: "Liquidity", state: "unclear" as const, detail: "Direction needed to read sweeps" } : liquidityPillar(ltf, side, lastIndex);
  const keyLevel = side === "neutral" ? { key: "keyLevel" as const, label: "Key level", state: "unclear" as const, detail: "Direction needed to read key levels" } : keyLevelPillar(ltf, side, lastIndex, last.close, size);

  const pillars: [BiasPillar, BiasPillar, BiasPillar] = [structure, liquidity, keyLevel];
  return {
    side,
    chain: chainLabel(options.htf, options.ltf),
    ltf: options.ltf,
    htf: options.htf,
    htfTrend,
    ltfTrend: ltf.trend,
    lastEvent,
    aligned: countAligned(pillars),
    pillars,
  };
}
