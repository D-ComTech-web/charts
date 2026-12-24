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
  grid: "rgba(250, 250, 250, 0.03)",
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
  grid: "rgba(24, 24, 27, 0.028)",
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
  rsi: ["#7c3aed"],
  macd: ["#2962ff", "#f59e0b", "#089981"],
  atr: ["#f23645"],
  stochastic: ["#2962ff", "#f59e0b"],
  volume: ["#089981", "#f23645"],
  vwap: ["#7c3aed"],
  supertrend: ["#089981", "#f23645"],
  bollinger: ["#94a3b8", "#2962ff", "#94a3b8"],
  ichimoku: ["#ec4899", "#2962ff", "#089981", "#f23645"],
  fibonacci: ["#f59e0b"],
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

export function defaultDrawingColor(kind: DrawingKind, palette: ChartPalette): string {
  switch (kind) {
    case "fib":
    case "fibExt":
    case "fibChannel":
    case "fibTimeZone":
    case "gannBox":
    case "gannFan":
    case "abcd":
    case "xabcd":
    case "headShoulders":
    case "trianglePattern":
    case "threeDrives":
    case "elliottImpulse":
    case "elliottCorrection":
    case "flatTopBottom":
      return "#f59e0b";
    case "ellipse":
    case "triangle":
    case "priceRange":
    case "datePriceRange":
      return palette.info;
    case "pitchfork":
    case "schiffPitchfork":
    case "disjointChannel":
    case "regressionTrend":
    case "anchoredVwap":
    case "dateRange":
      return palette.purple;
    case "callout":
    case "brush":
    case "highlighter":
    case "note":
      return palette.accent;
    case "long":
    case "arrowUp":
      return palette.up;
    case "short":
    case "arrowDown":
      return palette.down;
    case "measure":
      return palette.purple;
    case "text":
      return palette.text;
    case "rect":
    case "channel":
    case "fixedRangeVolumeProfile":
    case "anchoredVolumeProfile":
      return palette.info;
    case "horizontal":
    case "vertical":
    case "horizontalRay":
    case "crossLine":
    case "infoLine":
    case "trendAngle":
    case "priceNote":
    case "priceLabel":
    case "flagMark":
    case "arrowMarker":
      return palette.warn;
    case "arrow":
    case "icon":
      return palette.accent;
    case "circle":
    case "arc":
    case "curve":
    case "path":
    case "polyline":
    case "rotatedRect":
      return palette.accent;
    default:
      return "#2962ff";
  }
}
