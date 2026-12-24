import { uid } from "@/lib/format";
import { defaultIndicatorParams, indicatorDefaultColors, indicatorDef, isIndicatorType, type IndicatorType } from "@/lib/indicators";
import { normalizeIndicatorStyle, type IndicatorStyle } from "@/lib/indicator-style";
import type { CustomIndicatorScript } from "@/lib/indicator-dsl";

export type { CustomIndicatorScript };

export interface ChartIndicator {
  id: string;
  type: IndicatorType;
  params: Record<string, number>;
  visible: boolean;
  style: IndicatorStyle;
  /** Script reference for `type: "custom"` indicators. */
  scriptId?: string;
}

export interface IndicatorPreset {
  id: string;
  name: string;
  indicators: ChartIndicator[];
  createdAt: string;
  updatedAt: string;
}

function sanitizeParams(type: IndicatorType, raw: unknown): Record<string, number> {
  const input = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  if (type === "custom") {
    const out: Record<string, number> = {};
    for (const [key, value] of Object.entries(input)) {
      if (!/^[A-Za-z_][A-Za-z0-9_]{0,39}$/.test(key)) continue;
      if (typeof value !== "number" || !Number.isFinite(value)) continue;
      out[key] = Math.min(1e12, Math.max(-1e12, value));
      if (Object.keys(out).length >= 12) break;
    }
    return out;
  }
  const def = indicatorDef(type);
  const defaults = defaultIndicatorParams(type);
  const out: Record<string, number> = { ...defaults };
  for (const p of def.params) {
    const value = input[p.key];
    if (typeof value !== "number" || !Number.isFinite(value)) continue;
    if (p.kind === "select" && p.options && p.options.length > 0) {
      out[p.key] = p.options.some((o) => o.value === value) ? value : p.default;
    } else {
      out[p.key] = Math.min(p.max, Math.max(p.min, value));
    }
  }
  return out;
}

/** Validate and normalise an indicator instance from persisted or cloud data. */
export function normalizeChartIndicator(raw: unknown, instanceIndex = 0): ChartIndicator | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (!isIndicatorType(obj.type)) return null;
  const type = obj.type;
  const scriptId = typeof obj.scriptId === "string" && obj.scriptId.trim() ? obj.scriptId.trim().slice(0, 120) : undefined;
  if (type === "custom" && !scriptId) return null;
  const def = indicatorDef(type);
  const fallbackColors = indicatorDefaultColors(type, instanceIndex);
  const style = normalizeIndicatorStyle(obj.style as Partial<IndicatorStyle> | undefined, fallbackColors.length > 0 ? fallbackColors : def.colors);
  const id = typeof obj.id === "string" && obj.id.trim() ? obj.id.trim().slice(0, 120) : uid("ind");
  return {
    id,
    type,
    params: sanitizeParams(type, obj.params),
    visible: typeof obj.visible === "boolean" ? obj.visible : true,
    style,
    ...(scriptId ? { scriptId } : {}),
  };
}

/** Normalise a list, assigning default colours per SMA/EMA instance for legacy records. */
export function normalizeChartIndicators(raw: unknown): ChartIndicator[] {
  if (!Array.isArray(raw)) return [];
  const typeCounts = new Map<IndicatorType, number>();
  const out: ChartIndicator[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    const type = item && typeof item === "object" ? (item as Record<string, unknown>).type : undefined;
    const instanceIndex = isIndicatorType(type) ? typeCounts.get(type) ?? 0 : 0;
    const normalized = normalizeChartIndicator(item, instanceIndex);
    if (!normalized) continue;
    if (seen.has(normalized.id)) continue;
    seen.add(normalized.id);
    typeCounts.set(normalized.type, (typeCounts.get(normalized.type) ?? 0) + 1);
    out.push(normalized);
  }
  return out;
}

/** Clone an indicator (used for presets/layout snapshots) removing store identity. */
export function cloneChartIndicator(indicator: ChartIndicator, options: { newId?: boolean } = {}): ChartIndicator {
  const { style, params, ...rest } = indicator;
  return {
    ...rest,
    ...(options.newId ? { id: uid("ind") } : {}),
    params: { ...params },
    style: { ...style, colors: [...style.colors], plots: { ...style.plots } },
  };
}
