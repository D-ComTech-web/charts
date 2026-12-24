import type { LineStyleKind } from "@/lib/drawing-geometry";
import type { Drawing, DrawingExtra, DrawingKind } from "@/store/chart";

/**
 * Per-tool drawing settings verified against SLK Radar's drawing settings dialog
 * (Fib retracement Style tab and Long position Style tab, 2026-12-24).
 * Pure data + pure helpers so the SVG renderer and the settings dialog stay in sync.
 */

export interface FibLevel {
  value: number;
  enabled: boolean;
  color: string;
}

export type FibLevelsMode = "values" | "percent";
export type FibLabelAcross = "left" | "center" | "right";
export type FibLabelVertical = "top" | "middle" | "bottom";

export interface FibSettings {
  trendLine: boolean;
  trendLineWidth: number;
  trendLineStyle: LineStyleKind;
  levelsLineWidth: number;
  levelsLineStyle: LineStyleKind;
  extendLeft: boolean;
  extendRight: boolean;
  background: boolean;
  /** 0–100, SLK default 20%. */
  backgroundOpacity: number;
  reverse: boolean;
  prices: boolean;
  /** SLK's "Levels" checkbox: show the ratio label next to each level. */
  levelLabels: boolean;
  levelsMode: FibLevelsMode;
  labelsAcross: FibLabelAcross;
  labelsVertical: FibLabelVertical;
  fontSize: number;
  /** Null renders each level in its own colour; a hex string colours every level the same. */
  singleColor: string | null;
  levels: FibLevel[];
}

/** SLK's 24 Fib retracement levels in the order shown in its settings dialog, with its default visibility. */
export const FIB_LEVEL_DEFAULTS: readonly FibLevel[] = [
  { value: 0, enabled: true, color: "#787b86" },
  { value: 0.236, enabled: true, color: "#f23645" },
  { value: 0.382, enabled: true, color: "#ff9800" },
  { value: 0.5, enabled: true, color: "#089981" },
  { value: 0.618, enabled: true, color: "#26a69a" },
  { value: 0.786, enabled: true, color: "#00bcd4" },
  { value: 1, enabled: true, color: "#787b86" },
  { value: 1.618, enabled: true, color: "#2962ff" },
  { value: 2.618, enabled: true, color: "#f23645" },
  { value: 3.618, enabled: true, color: "#9c27b0" },
  { value: 4.236, enabled: true, color: "#e91e63" },
  { value: 1.272, enabled: false, color: "#ffcc80" },
  { value: 1.414, enabled: false, color: "#ef9a9a" },
  { value: 2.272, enabled: false, color: "#ffcc80" },
  { value: 2.414, enabled: false, color: "#a5d6a7" },
  { value: 2, enabled: false, color: "#4dd0e1" },
  { value: 3, enabled: false, color: "#80deea" },
  { value: 3.272, enabled: false, color: "#90caf9" },
  { value: 3.414, enabled: false, color: "#90caf9" },
  { value: 4, enabled: false, color: "#e1bee7" },
  { value: 4.272, enabled: false, color: "#ce93d8" },
  { value: 4.414, enabled: false, color: "#f48fb1" },
  { value: 4.618, enabled: false, color: "#ffab91" },
  { value: 4.764, enabled: false, color: "#80cbc4" },
];

export const FIB_FONT_SIZES = [10, 11, 12, 14, 16] as const;

export function defaultFibSettings(): FibSettings {
  return {
    trendLine: true,
    trendLineWidth: 1,
    trendLineStyle: "dashed",
    levelsLineWidth: 1,
    levelsLineStyle: "solid",
    extendLeft: false,
    extendRight: false,
    background: true,
    backgroundOpacity: 20,
    reverse: false,
    prices: true,
    levelLabels: true,
    levelsMode: "values",
    labelsAcross: "left",
    labelsVertical: "middle",
    fontSize: 12,
    singleColor: null,
    levels: FIB_LEVEL_DEFAULTS.map((l) => ({ ...l })),
  };
}

function finiteOr(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function pick<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === "string" && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
}

/** Merge a persisted (possibly partial or legacy) Fib configuration over the SLK defaults. */
export function resolveFibSettings(drawing: Pick<Drawing, "extra">): FibSettings {
  const base = defaultFibSettings();
  const raw = drawing.extra?.fib as Partial<FibSettings> | undefined;
  if (!raw || typeof raw !== "object") return base;
  const storedLevels = Array.isArray(raw.levels) ? raw.levels : null;
  const levels = storedLevels
    ? storedLevels
        .filter((l): l is FibLevel => Boolean(l) && Number.isFinite(Number(l.value)))
        .map((l, i) => ({
          value: Number(l.value),
          enabled: Boolean(l.enabled),
          color: typeof l.color === "string" && l.color ? l.color : base.levels[i % base.levels.length]!.color,
        }))
    : base.levels;
  return {
    trendLine: raw.trendLine ?? base.trendLine,
    trendLineWidth: Math.min(6, Math.max(1, finiteOr(raw.trendLineWidth, base.trendLineWidth))),
    trendLineStyle: pick(raw.trendLineStyle, ["solid", "dashed", "dotted"] as const, base.trendLineStyle),
    levelsLineWidth: Math.min(6, Math.max(1, finiteOr(raw.levelsLineWidth, base.levelsLineWidth))),
    levelsLineStyle: pick(raw.levelsLineStyle, ["solid", "dashed", "dotted"] as const, base.levelsLineStyle),
    extendLeft: Boolean(raw.extendLeft),
    extendRight: Boolean(raw.extendRight),
    background: raw.background ?? base.background,
    backgroundOpacity: Math.min(100, Math.max(0, finiteOr(raw.backgroundOpacity, base.backgroundOpacity))),
    reverse: Boolean(raw.reverse),
    prices: raw.prices ?? base.prices,
    levelLabels: raw.levelLabels ?? base.levelLabels,
    levelsMode: pick(raw.levelsMode, ["values", "percent"] as const, base.levelsMode),
    labelsAcross: pick(raw.labelsAcross, ["left", "center", "right"] as const, base.labelsAcross),
    labelsVertical: pick(raw.labelsVertical, ["top", "middle", "bottom"] as const, base.labelsVertical),
    fontSize: Math.min(32, Math.max(8, finiteOr(raw.fontSize, base.fontSize))),
    singleColor: typeof raw.singleColor === "string" && raw.singleColor ? raw.singleColor : null,
    levels: levels.length > 0 ? levels : base.levels,
  };
}

export function isFibDrawingKind(kind: DrawingKind): boolean {
  return kind === "fib" || kind === "fibExt";
}

/**
 * Fraction of the way from anchor 1 to anchor 2 for a Fib ratio.
 * SLK's default puts level 1 on the first click and level 0 on the second; Reverse flips that.
 */
export function fibLevelFraction(ratio: number, reverse: boolean): number {
  return reverse ? ratio : 1 - ratio;
}

export function fibLevelPrice(anchor1: number, anchor2: number, ratio: number, reverse: boolean): number {
  return anchor1 + (anchor2 - anchor1) * fibLevelFraction(ratio, reverse);
}

export function fibLevelColor(level: FibLevel, settings: FibSettings): string {
  return settings.singleColor ?? level.color;
}

export function formatFibLevelValue(level: FibLevel, settings: FibSettings): string {
  return settings.levelsMode === "percent" ? `${Number((level.value * 100).toFixed(2))}%` : String(level.value);
}

/** How a level line label is rendered: SLK's "0.382 (1.07072)" when both prices and levels are on. */
export function formatFibLabel(level: FibLevel, price: number, settings: FibSettings, formatPrice: (value: number) => string): string {
  if (settings.levelLabels && settings.prices) return `${formatFibLevelValue(level, settings)} (${formatPrice(price)})`;
  if (settings.levelLabels) return formatFibLevelValue(level, settings);
  if (settings.prices) return formatPrice(price);
  return "";
}

export interface PositionStyle {
  stopColor: string;
  targetColor: string;
  showStats: boolean;
  showPriceLabels: boolean;
}

export const DEFAULT_POSITION_STOP = "#f23645";
export const DEFAULT_POSITION_TARGET = "#089981";

export function resolvePositionStyle(drawing: Pick<Drawing, "extra">): PositionStyle {
  const raw = drawing.extra?.position;
  return {
    stopColor: typeof raw?.stopColor === "string" && raw.stopColor ? raw.stopColor : DEFAULT_POSITION_STOP,
    targetColor: typeof raw?.targetColor === "string" && raw.targetColor ? raw.targetColor : DEFAULT_POSITION_TARGET,
    showStats: raw?.showStats ?? true,
    showPriceLabels: raw?.showPriceLabels ?? true,
  };
}

export interface DrawingTemplate {
  id: string;
  name: string;
  kind?: DrawingKind;
  /** Style fields copied from the source drawing. */
  color: string;
  width: number;
  lineStyle: LineStyleKind;
  text?: string;
  extra?: DrawingExtra;
  createdAt: string;
}

/** Snapshot a drawing's style (never its geometry) for reuse as a template. */
export function captureDrawingStyle(drawing: Drawing): Omit<DrawingTemplate, "id" | "name" | "createdAt"> {
  return {
    kind: drawing.kind,
    color: drawing.color,
    width: drawing.width,
    lineStyle: drawing.lineStyle ?? "solid",
    ...(drawing.text !== undefined && drawing.kind === "icon" ? { text: drawing.text } : {}),
    ...(drawing.extra ? { extra: structuredCloneSafe(drawing.extra) } : {}),
  };
}

function structuredCloneSafe<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/** Apply a template's style to a drawing, keeping its anchors, text and visibility. */
export function applyDrawingTemplate(drawing: Drawing, template: DrawingTemplate): Drawing {
  const sameKind = templateMatchesKind(template, drawing.kind);
  return {
    ...drawing,
    color: template.color,
    width: template.width,
    lineStyle: template.lineStyle,
    ...(sameKind && template.kind === "icon" && template.text !== undefined ? { text: template.text } : {}),
    extra: sameKind && template.extra ? structuredCloneSafe(template.extra) : drawing.extra,
  };
}

/** True when the template was captured from another tool that shares no style controls with this drawing. */
export function templateMatchesKind(template: DrawingTemplate, kind: DrawingKind): boolean {
  if (!template.kind) return true;
  if (template.kind === kind) return true;
  // Fib variants and position tools share their family style.
  if (isFibDrawingKind(template.kind) && isFibDrawingKind(kind)) return true;
  const positionKinds: DrawingKind[] = ["long", "short"];
  return positionKinds.includes(template.kind) && positionKinds.includes(kind);
}
