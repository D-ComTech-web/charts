import { computeIndicator, indicatorDef, type IndicatorContext, type IndicatorType } from "@/lib/indicators";
import { colorWithOpacity, normalizeIndicatorStyle, plotColor, type IndicatorStyle } from "@/lib/indicator-style";
import type { CustomIndicatorScript } from "@/lib/indicator-dsl";
import { computeCustomIndicator } from "@/lib/indicator-dsl";
import { computeVolumeProfile, resolveVolumeProfileIndices, volumeProfileRangeMode, VOLUME_PROFILE_MESSAGES } from "@/lib/chart/volume-profile";
import type { Candle } from "@/lib/types";

export interface ReadoutIndicatorInput {
  id: string;
  type: IndicatorType;
  params: Record<string, number>;
  visible: boolean;
  style?: Partial<IndicatorStyle>;
  scriptId?: string;
}

export interface ReadoutOptions {
  customScripts?: CustomIndicatorScript[];
  context?: IndicatorContext;
  /** Visible logical range of the chart, used by visible-range volume profiles. */
  visibleRange?: { from: number | null; to: number | null };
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
  note?: string;
  error?: string;
}

const SHORT_LABELS: Record<string, string> = {
  bbUpper: "Upper",
  bbMiddle: "Basis",
  bbLower: "Lower",
  kcUpper: "Upper",
  kcMiddle: "Basis",
  kcLower: "Lower",
  dcUpper: "Upper",
  dcMiddle: "Middle",
  dcLower: "Lower",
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
  plusDI: "+DI",
  minusDI: "−DI",
};

export function shortSeriesLabel(key: string, fallback: string): string {
  return SHORT_LABELS[key] ?? fallback;
}

function alignToCandles(candles: Candle[], data: Array<{ time: number; value: number }>): Array<number | null> {
  const byTime = new Map<number, number>();
  for (const pt of data) byTime.set(pt.time, pt.value);
  return candles.map((c) => {
    const v = byTime.get(c.time);
    return v !== undefined && Number.isFinite(v) ? v : null;
  });
}

function formatScriptErrors(errors: Array<{ line: number; column: number; message: string }>): string {
  if (errors.length === 0) return "Invalid script";
  return errors
    .slice(0, 2)
    .map((e) => `Line ${e.line}, col ${e.column}: ${e.message}`)
    .join(" · ");
}

/**
 * Compute legend readouts for every visible indicator, aligned to candle indices.
 * Pure and deterministic so the legend can show values for the hovered bar.
 */
export function buildIndicatorReadouts(indicators: ReadoutIndicatorInput[], candles: Candle[], options: ReadoutOptions = {}): IndicatorReadout[] {
  const out: IndicatorReadout[] = [];
  const customScripts = options.customScripts ?? [];
  for (const ind of indicators) {
    if (!ind.visible) continue;
    const def = indicatorDef(ind.type);
    const style = normalizeIndicatorStyle(ind.style, def.colors);
    const opacityColor = (color: string) => colorWithOpacity(color, style.opacity);

    if (ind.type === "volumeProfile") {
      const params = { ...Object.fromEntries(def.params.map((p) => [p.key, p.default])), ...ind.params };
      const mode = volumeProfileRangeMode(params.rangeMode);
      const range = resolveVolumeProfileIndices({
        mode,
        startPercent: mode === "anchored" ? (params.anchor ?? 70) : (params.fixedStart ?? 60),
        endPercent: params.fixedEnd ?? 100,
        length: candles.length,
        visibleFrom: options.visibleRange?.from ?? null,
        visibleTo: options.visibleRange?.to ?? null,
      });
      const profile = computeVolumeProfile(candles, {
        startIndex: range.startIndex,
        endIndex: range.endIndex,
        rows: params.rows,
        valueAreaPercent: params.valueArea,
      });
      if (!profile.supported) {
        out.push({
          id: ind.id,
          type: ind.type,
          title: "Volume Profile",
          series: [],
          note: VOLUME_PROFILE_MESSAGES[profile.reason ?? "no-volume"],
        });
        continue;
      }
      const n = candles.length;
      const fill = (value: number | null) => new Array<number | null>(n).fill(value);
      out.push({
        id: ind.id,
        type: ind.type,
        title: "Volume Profile",
        series: [
          { key: "poc", label: "POC", color: opacityColor(plotColor(style, 1, def.colors)), values: fill(profile.pocPrice) },
          { key: "vah", label: "VAH", color: opacityColor(plotColor(style, 2, def.colors)), values: fill(profile.vah) },
          { key: "val", label: "VAL", color: opacityColor(plotColor(style, 2, def.colors)), values: fill(profile.val) },
        ],
      });
      continue;
    }

    if (ind.type === "custom") {
      const script = ind.scriptId ? customScripts.find((s) => s.id === ind.scriptId) : undefined;
      if (!script) {
        out.push({ id: ind.id, type: ind.type, title: "Custom script", series: [], error: "Script not found — remove this indicator or re-add the script." });
        continue;
      }
      const colors = def.colors.map((fallback, i) => opacityColor(plotColor(style, i, def.colors.length > 0 ? def.colors : [fallback])));
      const computation = computeCustomIndicator(script.source, ind.params, candles, colors);
      if (!computation.ok) {
        out.push({ id: ind.id, type: ind.type, title: script.name || "Custom script", series: [], error: formatScriptErrors(computation.errors) });
        continue;
      }
      const series: ReadoutSeries[] = [];
      computation.series.forEach((s, i) => {
        if (style.plots[s.key] === false) return;
        // Override output colour with the per-instance style so edits reflect in the legend.
        const color = opacityColor(plotColor(style, i, def.colors));
        series.push({ key: s.key, label: s.label, color, values: alignToCandles(candles, s.data) });
      });
      if (series.length === 0) continue;
      out.push({
        id: ind.id,
        type: ind.type,
        title: script.name || "Custom script",
        series,
      });
      continue;
    }

    const res = computeIndicator(ind.type, candles, ind.params, undefined, options.context);
    if (res.series.length === 0) continue;
    const series: ReadoutSeries[] = [];
    const allKeys = res.series.map((s) => s.key);
    let visibleIndex = 0;
    res.series.forEach((s, idx) => {
      if (style.plots[s.key] === false) return;
      const color = opacityColor(plotColor(style, idx, def.colors));
      series.push({ key: s.key, label: s.label, color, values: alignToCandles(candles, s.data) });
      visibleIndex += 1;
    });
    if (series.length === 0) continue;
    const title = series.length === 1 ? series[0]!.label : def.label;
    if (allKeys.length > 0 && visibleIndex === 0) continue;
    out.push({ id: ind.id, type: ind.type, title, series });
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
  note?: string;
  error?: string;
}

/** Extract the readout values for a candle index (falls back to the latest bar). */
export function readoutAt(readouts: IndicatorReadout[], index: number, candleCount: number): IndicatorReadoutAt[] {
  const i = candleCount > 0 ? Math.max(0, Math.min(candleCount - 1, index < 0 ? candleCount - 1 : index)) : -1;
  return readouts
    .map((r) => {
      const values: ReadoutValue[] =
        i < 0
          ? []
          : r.series.map((s) => ({
              key: s.key,
              label: shortSeriesLabel(s.key, s.label),
              color: s.color,
              value: s.values[i] ?? null,
            }));
      return {
        id: r.id,
        type: r.type,
        title: r.title,
        values,
        ...(r.note ? { note: r.note } : {}),
        ...(r.error ? { error: r.error } : {}),
      };
    })
    .filter((r) => r.values.length > 0 || Boolean(r.note) || Boolean(r.error));
}
