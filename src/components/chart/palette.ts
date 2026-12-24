import type { ThemeMode } from "@/store/preferences";
import type { DrawingKind } from "@/store/chart";
import type { IndicatorType } from "@/lib/indicators";

export interface ChartPalette {
  bg: string;
  text: string;
  muted: string;
  faint: string;
  line: string;
  lineStrong: string;
  grid: string;
  up: string;
  down: string;
  accent: string;
  warn: string;
  info: string;
  purple: string;
  surface: string;
  surface2: string;
  watermark: string;
}

/** Measured SLK Radar dark chart workspace (#131316 canvas, #27272a lines, #f23645 / #089981 candles). */
const DARK: ChartPalette = {
  bg: "#131316",
  text: "#fafafa",
  muted: "#a1a1aa",
  faint: "#71717a",
  line: "#27272a",
  lineStrong: "#3f3f46",
  grid: "rgba(250, 250, 250, 0.05)",
  up: "#089981",
  down: "#f23645",
  accent: "#2962ff",
  warn: "#f59e0b",
  info: "#2962ff",
  purple: "#a78bfa",
  surface: "#131316",
  surface2: "#1e1e21",
  watermark: "rgba(250, 250, 250, 0.045)",
};

/** Measured SLK Radar light chart workspace (#ffffff canvas, #e4e4e7 lines, #18181b text, #2962ff accent). */
const LIGHT: ChartPalette = {
  bg: "#ffffff",
  text: "#18181b",
  muted: "#71717a",
  faint: "#a1a1aa",
  line: "#e4e4e7",
  lineStrong: "#d4d4d8",
  grid: "rgba(24, 24, 27, 0.045)",
  up: "#089981",
  down: "#f23645",
  accent: "#2962ff",
  warn: "#d97706",
  info: "#2962ff",
  purple: "#7c3aed",
  surface: "#ffffff",
  surface2: "#f4f4f5",
  watermark: "rgba(24, 24, 27, 0.045)",
};

export function getChartPalette(theme: ThemeMode): ChartPalette {
  return theme === "light" ? LIGHT : DARK;
}

/** Hex colour → rgba string with the given alpha. Accepts #rgb or #rrggbb. */
export function withAlpha(hex: string, alpha: number): string {
  let h = hex.trim();
  if (h.startsWith("#")) h = h.slice(1);
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  if (h.length !== 6 || /[^0-9a-fA-F]/.test(h)) return hex;
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

const TYPE_PALETTES: Partial<Record<IndicatorType, string[]>> = {
  sma: ["#2962ff", "#f59e0b", "#7c3aed", "#ec4899", "#089981", "#f97316"],
  ema: ["#f59e0b", "#2962ff", "#ec4899", "#089981", "#7c3aed", "#f97316"],
  wma: ["#2962ff"],
  vwma: ["#7c3aed"],
  rsi: ["#7c3aed"],
  macd: ["#2962ff", "#f59e0b", "#089981"],
  atr: ["#f23645"],
  stochastic: ["#2962ff", "#f59e0b"],
  volume: ["#089981", "#f23645"],
  vwap: ["#7c3aed"],
  supertrend: ["#089981", "#f23645"],
  psar: ["#f97316"],
  bollinger: ["#94a3b8", "#2962ff", "#94a3b8"],
  keltner: ["#94a3b8", "#2962ff", "#94a3b8"],
  donchian: ["#94a3b8", "#2962ff", "#94a3b8"],
  ichimoku: ["#ec4899", "#2962ff", "#089981", "#f23645", "#64748b"],
  fibonacci: ["#f59e0b"],
  cci: ["#7c3aed"],
  adx: ["#2962ff", "#089981", "#f23645"],
  momentum: ["#2962ff"],
  roc: ["#2962ff"],
  obv: ["#2962ff"],
  volumeProfile: ["#2962ff", "#f59e0b", "#089981"],
  custom: ["#2962ff", "#f59e0b", "#089981", "#ec4899", "#7c3aed", "#f97316"],
};

/** Resolve palette colours for an indicator series by index (clamped to its palette length). */
export function indicatorColors(type: IndicatorType, seriesIndex: number, instanceIndex: number): string {
  const pal = TYPE_PALETTES[type];
  if (!pal || pal.length === 0) return "#2962ff";
  if (type === "sma" || type === "ema") {
    if (seriesIndex === 0) return pal[instanceIndex % pal.length]!;
    return pal[seriesIndex % pal.length]!;
  }
  if (type === "macd" && seriesIndex === 2) {
    // Histogram is coloured per bar by direction upstream; base colour fallback.
    return "#089981";
  }
  return pal[seriesIndex % pal.length]!;
}

const FIB_KINDS: DrawingKind[] = ["fib", "fibExt", "fibChannel", "fibFan", "fibArcs", "fibCircles", "fibTimeZones", "fibSpiral"];
const GANN_KINDS: DrawingKind[] = ["gannFan", "gannBox", "gannSquare", "gannFixedRange"];
const PATTERN_KINDS: DrawingKind[] = [
  "abcd",
  "headShoulders",
  "inverseHeadShoulders",
  "elliottImpulse",
  "elliottCorrection",
  "elliottTriangle",
  "trianglePattern",
];
const SHAPE_KINDS: DrawingKind[] = ["rect", "rotatedRect", "circle", "ellipse", "triangle", "polyline", "brush", "arc"];
const RANGE_KINDS: DrawingKind[] = ["measure", "priceRange", "dateRange", "datePriceRange"];
const WARN_KINDS: DrawingKind[] = ["horizontal", "horizontalRay", "vertical", "fibTimeZones", "priceMarker"];
const TEXT_KINDS: DrawingKind[] = ["text", "anchoredText", "note", "callout", "priceLabel", "arrowMarker"];

export function defaultDrawingColor(kind: DrawingKind, palette: ChartPalette): string {
  if (FIB_KINDS.includes(kind)) return "#f59e0b";
  if (GANN_KINDS.includes(kind)) return palette.purple;
  if (PATTERN_KINDS.includes(kind)) return palette.info;
  if (RANGE_KINDS.includes(kind)) return palette.purple;
  if (SHAPE_KINDS.includes(kind)) return palette.info;
  if (kind === "channel" || kind === "regressionChannel") return palette.info;
  if (kind === "pitchfork" || kind === "schiffPitchfork" || kind === "modifiedSchiffPitchfork") return palette.purple;
  if (kind === "long" || kind === "riskReward") return palette.up;
  if (kind === "short") return palette.down;
  if (WARN_KINDS.includes(kind)) return palette.warn;
  if (TEXT_KINDS.includes(kind)) return palette.text;
  if (kind === "arrow" || kind === "arrowMarker") return palette.accent;
  return palette.accent;
}
