import { computeIndicator, defaultIndicatorParams, indicatorDef, type IndicatorType } from "./indicators";
import type { Candle } from "./types";

export interface IndicatorReadoutSeries {
  label: string;
  value: string;
  color: string;
}

export interface IndicatorReadout {
  id: string;
  type: IndicatorType;
  label: string;
  series: IndicatorReadoutSeries[];
}

export interface IndicatorLike {
  id: string;
  type: IndicatorType;
  params: Record<string, number>;
  visible: boolean;
  color?: string;
}

export function formatIndicatorValue(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  const abs = Math.abs(value);
  if (abs >= 1000) return value.toLocaleString("en-US", { maximumFractionDigits: 2 });
  if (abs >= 10) return value.toFixed(2);
  if (abs >= 1) return value.toFixed(3);
  return value.toFixed(5);
}

/** Latest value per series for the visible indicators, using the same engine that draws them. */
export function computeIndicatorReadouts(indicators: IndicatorLike[], candles: Candle[]): IndicatorReadout[] {
  const out: IndicatorReadout[] = [];
  for (const ind of indicators) {
    if (!ind.visible) continue;
    const def = indicatorDef(ind.type);
    const params = { ...defaultIndicatorParams(ind.type), ...ind.params };
    const res = computeIndicator(ind.type, candles, params, ind.color ? [ind.color] : undefined);
    const series = res.series.map((s) => {
      const last = s.data.length > 0 ? s.data[s.data.length - 1] : undefined;
      return { label: s.label, value: formatIndicatorValue(last?.value ?? null), color: s.color };
    });
    if (series.length === 0 && (res.priceLines ?? []).length > 0) {
      const lines = res.priceLines ?? [];
      out.push({
        id: ind.id,
        type: ind.type,
        label: def.label,
        series: [{ label: def.label, value: `${lines.length} levels`, color: lines[0]?.color ?? "#0072f5" }],
      });
      continue;
    }
    if (series.length === 0) continue;
    out.push({ id: ind.id, type: ind.type, label: def.label, series });
  }
  return out;
}
