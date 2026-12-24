export type IndicatorLineStyle = "solid" | "dashed" | "dotted";
export type IndicatorPane = "auto" | "main" | "own";

export interface IndicatorStyle {
  /** Per-plot colour, indexed by the indicator's plot definitions. */
  colors: string[];
  /** Line width in pixels (1–4). */
  lineWidth: number;
  lineStyle: IndicatorLineStyle;
  /** 0.1–1 opacity applied to plots. */
  opacity: number;
  /** Per-plot visibility keyed by plot key; missing keys are visible. */
  plots: Record<string, boolean>;
  /** "auto" follows the indicator definition; "main"/"own" override the pane. */
  pane: IndicatorPane;
}

export const INDICATOR_LINE_STYLES: IndicatorLineStyle[] = ["solid", "dashed", "dotted"];
export const INDICATOR_PANE_OPTIONS: Array<{ value: IndicatorPane; label: string }> = [
  { value: "auto", label: "Auto pane" },
  { value: "main", label: "Price pane" },
  { value: "own", label: "Separate pane" },
];

const HEX_RE = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;
const RGB_RE = /^rgba?\(([^)]+)\)$/i;

export function isHexColor(value: unknown): value is string {
  return typeof value === "string" && HEX_RE.test(value.trim());
}

function clampNumber(value: unknown, fallback: number, min: number, max: number): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export function defaultIndicatorStyle(fallbackColors: string[]): IndicatorStyle {
  const colors = fallbackColors.length > 0 ? [...fallbackColors] : ["#2962ff"];
  return { colors, lineWidth: 2, lineStyle: "solid", opacity: 1, plots: {}, pane: "auto" };
}

/**
 * Normalises a partial/legacy style against the indicator's default colours.
 * Unknown or malformed values fall back to safe defaults instead of persisting.
 */
export function normalizeIndicatorStyle(style: Partial<IndicatorStyle> | undefined, fallbackColors: string[]): IndicatorStyle {
  const base = defaultIndicatorStyle(fallbackColors);
  if (!style || typeof style !== "object") return base;
  const rawColors = Array.isArray(style.colors) ? style.colors : [];
  const colors = base.colors.map((fallback, i) => {
    const candidate = rawColors[i];
    return typeof candidate === "string" && candidate.trim() ? candidate.trim().slice(0, 40) : fallback;
  });
  // Keep extra user colours for scripts whose plots grew since the style was saved.
  for (let i = base.colors.length; i < rawColors.length && i < 12; i++) {
    const candidate = rawColors[i];
    if (typeof candidate === "string" && candidate.trim()) colors.push(candidate.trim().slice(0, 40));
  }
  const plots: Record<string, boolean> = {};
  if (style.plots && typeof style.plots === "object") {
    for (const [key, visible] of Object.entries(style.plots)) {
      if (/^[A-Za-z_][A-Za-z0-9_]{0,39}$/.test(key) && typeof visible === "boolean") plots[key] = visible;
    }
  }
  return {
    colors,
    lineWidth: Math.round(clampNumber(style.lineWidth, base.lineWidth, 1, 4)),
    lineStyle: style.lineStyle === "dashed" || style.lineStyle === "dotted" ? style.lineStyle : "solid",
    opacity: Math.round(clampNumber(style.opacity, base.opacity, 0.1, 1) * 100) / 100,
    plots,
    pane: style.pane === "main" || style.pane === "own" ? style.pane : "auto",
  };
}

/** Resolve the colour for plot index `i`, falling back cyclically to the palette. */
export function plotColor(style: Pick<IndicatorStyle, "colors">, index: number, fallback: string[]): string {
  return style.colors[index] ?? fallback[index % Math.max(1, fallback.length)] ?? fallback[0] ?? "#2962ff";
}

/** Apply alpha to a hex or rgb/rgba colour. Non-colour strings are returned unchanged. */
export function colorWithOpacity(color: string, opacity: number): string {
  const alpha = Math.min(1, Math.max(0, opacity));
  if (alpha >= 0.999) return color;
  const trimmed = color.trim();
  if (isHexColor(trimmed)) {
    let h = trimmed.slice(1);
    if (h.length === 3) h = h.split("").map((c) => c + c).join("");
    const r = parseInt(h.slice(0, 2), 16);
    const g = parseInt(h.slice(2, 4), 16);
    const b = parseInt(h.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${Number(alpha.toFixed(3))})`;
  }
  const rgb = RGB_RE.exec(trimmed);
  if (rgb) {
    const parts = rgb[1]!.split(",").map((p) => p.trim());
    const [r, g, b] = parts;
    if (r !== undefined && g !== undefined && b !== undefined) return `rgba(${r}, ${g}, ${b}, ${Number(alpha.toFixed(3))})`;
  }
  return color;
}

export function isPlotVisible(style: Pick<IndicatorStyle, "plots">, key: string): boolean {
  return style.plots[key] !== false;
}
