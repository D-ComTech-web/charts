import { computeIndicator, indicatorDef, type IndicatorType } from "@/lib/indicators";
import type { Candle } from "@/lib/types";

export interface ReadoutIndicatorInput {
  id: string;
  type: IndicatorType;
  params: Record<string, number>;
  visible: boolean;
}

export interface ReadoutSeries {
  key: string;
  label: string;
  color: string;
  /** Latest value per candle index (null when the indicator has no value there). */
  values: Array<number | null>;
}

export interface IndicatorReadout {
  id: string;
  type: IndicatorType;
  title: string;
  series: ReadoutSeries[];
}

const SHORT_LABELS: Record<string, string> = {
  bbUpper: "Upper",
  bbMiddle: "Basis",
  bbLower: "Lower",
  macdHist: "Hist",
  macd: "MACD",
  macdSignal: "Signal",
  stochK: "%K",
  stochD: "%D",
  stUp: "Up",
  stDown: "Down",
  tenkan: "Tenkan",
  kijun: "Kijun",
  spanA: "Span A",
  spanB: "Span B",
  chikou: "Chikou",
};

export function shortSeriesLabel(key: string, fallback: string): string {
  return SHORT_LABELS[key] ?? fallback;
}

/**
 * Compute legend readouts for every visible indicator, aligned to candle indices.
 * Pure and deterministic so the legend can show values for the hovered bar.
 */
export function buildIndicatorReadouts(indicators: ReadoutIndicatorInput[], candles: Candle[]): IndicatorReadout[] {
  const out: IndicatorReadout[] = [];
  for (const ind of indicators) {
    if (!ind.visible) continue;
    const res = computeIndicator(ind.type, candles, ind.params);
    if (res.series.length === 0) continue;
    const series: ReadoutSeries[] = res.series.map((s) => {
      const byTime = new Map<number, number>();
      for (const pt of s.data) byTime.set(pt.time, pt.value);
      const values = candles.map((c) => {
        const v = byTime.get(c.time);
        return v !== undefined && Number.isFinite(v) ? v : null;
      });
      return { key: s.key, label: s.label, color: s.color, values };
    });
    out.push({
      id: ind.id,
      type: ind.type,
      title: series.length === 1 ? series[0]!.label : indicatorDef(ind.type).label,
      series,
    });
  }
  return out;
}

export interface ReadoutValue {
  key: string;
  label: string;
  color: string;
  value: number | null;
}

export interface IndicatorReadoutAt {
  id: string;
  type: IndicatorType;
  title: string;
  values: ReadoutValue[];
}

/** Extract the readout values for a candle index (falls back to the latest bar). */
export function readoutAt(readouts: IndicatorReadout[], index: number, candleCount: number): IndicatorReadoutAt[] {
  const i = candleCount > 0 ? Math.max(0, Math.min(candleCount - 1, index < 0 ? candleCount - 1 : index)) : -1;
  if (i < 0) return [];
  return readouts.map((r) => ({
    id: r.id,
    type: r.type,
    title: r.title,
    values: r.series.map((s) => ({
      key: s.key,
      label: shortSeriesLabel(s.key, s.label),
      color: s.color,
      value: s.values[i] ?? null,
    })),
  }));
}
