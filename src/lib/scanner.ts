import { rsi, sma } from "./indicators";
import { providerCapabilities } from "./market/capabilities";
import { fetchCandlesRouted, fetchQuoteRouted } from "./market/router";
import { instrumentLabel } from "./market/instruments";
import { analyzeStructure, structureSummary } from "./structure";
import type { Candle, DataStatus, ProviderId, Timeframe } from "./types";
import { providerInfo, timeframeLabel } from "./types";

export type ScanBias = "strong_bullish" | "bullish" | "neutral" | "bearish" | "strong_bearish";

export interface ScanResult {
  symbol: string;
  display: string;
  provider: ProviderId;
  timeframe: Timeframe;
  price: number;
  changePercent: number | null;
  bias: ScanBias;
  score: number;
  trend: "bullish" | "bearish" | "ranging";
  lastEvent: string | null;
  activeFvgs: number;
  activeOrderBlocks: number;
  rsi: number | null;
  premiumDiscount: "premium" | "discount" | "equilibrium";
  positionPct: number;
  signals: string[];
  bars: number;
  dataStatus: DataStatus;
  /** Provider that actually served the candles (differs from `provider` when the router fell back). */
  sourceProvider?: ProviderId;
  error?: string;
}

export function dataStatusForProvider(provider: ProviderId): DataStatus {
  return providerCapabilities(provider).dataStatus;
}

export function biasFromScore(score: number): ScanBias {
  if (score >= 4) return "strong_bullish";
  if (score >= 2) return "bullish";
  if (score <= -4) return "strong_bearish";
  if (score <= -2) return "bearish";
  return "neutral";
}

export const BIAS_LABEL: Record<ScanBias, string> = {
  strong_bullish: "Strong bullish",
  bullish: "Bullish",
  neutral: "Neutral",
  bearish: "Bearish",
  strong_bearish: "Strong bearish",
};

/**
 * Build a fully deterministic, explainable read of one symbol from candles.
 * The score is a simple additive checklist of observable conditions (documented in `signals`)
 * — it is a technical screen, not a prediction or recommendation.
 */
export function evaluateScan(
  symbol: string,
  provider: ProviderId,
  timeframe: Timeframe,
  candles: Candle[],
  changePercent: number | null = null,
  meta: { dataStatus?: DataStatus; sourceProvider?: ProviderId } = {},
): ScanResult {
  const display = instrumentLabel(provider, symbol);
  const n = candles.length;
  const last = n > 0 ? candles[n - 1]! : null;
  const closes = candles.map((c) => c.close);
  const structure = analyzeStructure(candles);
  const summary = structureSummary(structure);
  const rsiVals = rsi(closes, 14);
  const rsiLast = rsiVals[n - 1] ?? null;
  const sma20 = sma(closes, 20);
  const sma50 = sma(closes, 50);
  const s20 = sma20[n - 1] ?? null;
  const s50 = sma50[n - 1] ?? null;

  let score = 0;
  const signals: string[] = [];

  if (structure.lastEvent) {
    const e = structure.lastEvent;
    if (e.direction === "bullish") {
      score += e.kind === "CHoCH" ? 3 : 2;
      signals.push(`${e.kind} ${e.direction} @ ${e.price}`);
    } else {
      score -= e.kind === "CHoCH" ? 3 : 2;
      signals.push(`${e.kind} ${e.direction} @ ${e.price}`);
    }
  }
  if (structure.trend === "bullish") {
    score += 1;
    signals.push("Structure trend bullish");
  } else if (structure.trend === "bearish") {
    score -= 1;
    signals.push("Structure trend bearish");
  }

  if (last && s20 !== null) {
    if (last.close > s20) {
      score += 1;
      signals.push("Close above SMA 20");
    } else {
      score -= 1;
      signals.push("Close below SMA 20");
    }
  }
  if (s20 !== null && s50 !== null) {
    if (s20 > s50) score += 1;
    else if (s20 < s50) score -= 1;
  }

  if (rsiLast !== null) {
    if (rsiLast >= 55 && rsiLast <= 70) {
      score += 1;
      signals.push(`RSI ${rsiLast.toFixed(1)} momentum`);
    } else if (rsiLast <= 45 && rsiLast >= 30) {
      score -= 1;
      signals.push(`RSI ${rsiLast.toFixed(1)} weak`);
    } else if (rsiLast > 70) {
      signals.push(`RSI ${rsiLast.toFixed(1)} overbought`);
      score -= 1;
    } else if (rsiLast < 30) {
      signals.push(`RSI ${rsiLast.toFixed(1)} oversold`);
      score += 1;
    }
  }

  const activeFvgs = structure.fvgs.filter((z) => !z.mitigated);
  const bullFvg = activeFvgs.filter((z) => z.direction === "bullish").length;
  const bearFvg = activeFvgs.filter((z) => z.direction === "bearish").length;
  if (bullFvg > bearFvg) score += 1;
  else if (bearFvg > bullFvg) score -= 1;
  if (bullFvg + bearFvg > 0) signals.push(`${bullFvg} bullish / ${bearFvg} bearish active FVG`);

  const zone = structure.dealingRange.zone;
  if (zone === "discount") {
    score += 1;
    signals.push(`Discount zone (${structure.dealingRange.positionPct.toFixed(0)}% of range)`);
  } else if (zone === "premium") {
    score -= 1;
    signals.push(`Premium zone (${structure.dealingRange.positionPct.toFixed(0)}% of range)`);
  }

  // Recent wick sweeps: within the last 8 bars of the latest candle.
  const recentTime = last ? last.time : 0;
  const barSpan = n > 10 ? (candles[n - 1]!.time - candles[n - 10]!.time) / 9 : 0;
  for (const pool of structure.liquidity) {
    if (pool.sweptBy !== "wick" || pool.sweptTime === null) continue;
    if (barSpan > 0 && recentTime - pool.sweptTime <= barSpan * 8) {
      if (pool.kind === "equal_lows" || pool.kind === "swing_low") {
        score += 1;
        signals.push(`Wick sweep of lows near ${pool.price}`);
      } else {
        score -= 1;
        signals.push(`Wick sweep of highs near ${pool.price}`);
      }
    }
  }

  score = Math.max(-10, Math.min(10, score));
  const displaySignals = signals.slice(0, 7);
  if (summary.lastEvent) {
    // summary.lastEvent string is redundant with the structured event; keep checklist concise.
  }

  return {
    symbol,
    display,
    provider,
    timeframe,
    price: last?.close ?? NaN,
    changePercent,
    bias: biasFromScore(score),
    score,
    trend: structure.trend,
    lastEvent: summary.lastEvent,
    activeFvgs: activeFvgs.length,
    activeOrderBlocks: structure.orderBlocks.filter((o) => !o.mitigated).length,
    rsi: rsiLast,
    premiumDiscount: zone,
    positionPct: structure.dealingRange.positionPct,
    signals: displaySignals,
    bars: n,
    dataStatus: meta.dataStatus ?? dataStatusForProvider(provider),
    ...(meta.sourceProvider ? { sourceProvider: meta.sourceProvider } : {}),
  };
}

export interface ScanOptions {
  provider: ProviderId;
  timeframe: Timeframe;
  symbols: string[];
  limit?: number;
  minScore?: number;
  bias?: "all" | "bullish" | "bearish" | "neutral";
}

export async function scanSymbols(options: ScanOptions): Promise<ScanResult[]> {
  const limit = Math.min(800, Math.max(80, options.limit ?? 320));
  const settled = await Promise.allSettled(
    options.symbols.map(async (symbol): Promise<ScanResult> => {
      const [routed, quote] = await Promise.all([
        fetchCandlesRouted(options.provider, symbol, options.timeframe, limit, { timeframe: options.timeframe }),
        fetchQuoteRouted(options.provider, symbol).catch(() => null),
      ]);
      return evaluateScan(symbol, options.provider, options.timeframe, routed.candles, quote?.quote.changePercent ?? null, {
        dataStatus: routed.status,
        sourceProvider: routed.provider,
      });
    }),
  );
  const results: ScanResult[] = [];
  settled.forEach((r, i) => {
    if (r.status === "fulfilled") {
      results.push(r.value);
    } else {
      const symbol = options.symbols[i]!;
      results.push({
        symbol,
        display: instrumentLabel(options.provider, symbol),
        provider: options.provider,
        timeframe: options.timeframe,
        price: NaN,
        changePercent: null,
        bias: "neutral",
        score: 0,
        trend: "ranging",
        lastEvent: null,
        activeFvgs: 0,
        activeOrderBlocks: 0,
        rsi: null,
        premiumDiscount: "equilibrium",
        positionPct: 50,
        signals: [],
        bars: 0,
        dataStatus: dataStatusForProvider(options.provider),
        error: r.reason instanceof Error ? r.reason.message : "Failed to load data.",
      });
    }
  });
  const minScore = options.minScore ?? 0;
  const bias = options.bias ?? "all";
  return results
    .filter((r) => !r.error)
    .filter((r) => Math.abs(r.score) >= minScore)
    .filter((r) => {
      if (bias === "all") return true;
      if (bias === "bullish") return r.score > 0;
      if (bias === "bearish") return r.score < 0;
      return r.score === 0;
    })
    .sort((a, b) => Math.abs(b.score) - Math.abs(a.score) || a.symbol.localeCompare(b.symbol));
}

export function scanTitle(provider: ProviderId, timeframe: Timeframe): string {
  return `${providerInfo(provider).label} · ${timeframeLabel(timeframe)}`;
}
