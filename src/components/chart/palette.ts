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

/** Geist dark chart: #0a0a0a canvas, #1a1a1a surfaces, #2e2e2e lines, #ededed ink, blue-900 #52a8ff accent, green-900 / red-900 candles. */
const DARK: ChartPalette = {
  bg: "#0a0a0a",
  text: "#ededed",
  muted: "#a1a1a1",
  faint: "#878787",
  line: "#2e2e2e",
  lineStrong: "#454545",
  grid: "rgba(237, 237, 237, 0.055)",
  up: "#62c073",
  down: "#ff6166",
  accent: "#52a8ff",
  warn: "#f2a20d",
  info: "#52a8ff",
  purple: "#bf7af0",
  surface: "#0a0a0a",
  surface2: "#1a1a1a",
  watermark: "rgba(237, 237, 237, 0.05)",
};

/** Geist light chart: #ffffff canvas, #ebebeb lines, #171717 ink, blue-700 #0072f5 accent, green-900 / red-900 candles. */
const LIGHT: ChartPalette = {
  bg: "#ffffff",
  text: "#171717",
  muted: "#4d4d4d",
  faint: "#7d7d7d",
  line: "#ebebeb",
  lineStrong: "#c9c9c9",
  grid: "rgba(23, 23, 23, 0.055)",
  up: "#297a3a",
  down: "#cb2a2f",
  accent: "#0072f5",
  warn: "#a35200",
  info: "#0068d6",
  purple: "#7820bc",
  surface: "#ffffff",
  surface2: "#f2f2f2",
  watermark: "rgba(23, 23, 23, 0.05)",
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
  sma: ["#0072f5", "#ffb224", "#8e4ec6", "#ea3e83", "#45a557", "#12a594"],
  ema: ["#ffb224", "#0072f5", "#ea3e83", "#45a557", "#8e4ec6", "#12a594"],
  rsi: ["#bf7af0"],
  macd: ["#0072f5", "#ffb224", "#45a557"],
  atr: ["#e5484d"],
  stochastic: ["#0072f5", "#ffb224"],
  volume: ["#45a557", "#e5484d"],
  vwap: ["#bf7af0"],
  supertrend: ["#45a557", "#e5484d"],
  bollinger: ["#8f8f8f", "#0091ff", "#8f8f8f"],
  ichimoku: ["#ea3e83", "#0072f5", "#45a557", "#e5484d", "#8f8f8f"],
  fibonacci: ["#ffb224"],
};

/** Resolve palette colours for an indicator series by index (clamped to its palette length). */
export function indicatorColors(type: IndicatorType, seriesIndex: number, instanceIndex: number): string {
  const pal = TYPE_PALETTES[type];
  if (!pal || pal.length === 0) return "#0072f5";
  if (type === "sma" || type === "ema") {
    if (seriesIndex === 0) return pal[instanceIndex % pal.length]!;
    return pal[seriesIndex % pal.length]!;
  }
  if (type === "macd" && seriesIndex === 2) {
    // Histogram is coloured per bar by direction upstream; base colour fallback.
    return "#45a557";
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
      return "#ffb224";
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
      return "#0072f5";
  }
}
