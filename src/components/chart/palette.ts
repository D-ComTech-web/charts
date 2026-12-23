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

const DARK: ChartPalette = {
  bg: "#0d131d",
  text: "#e6edf7",
  muted: "#8fa1b9",
  faint: "#5d6e85",
  line: "#1f2a3c",
  lineStrong: "#2b3a52",
  grid: "rgba(143, 161, 185, 0.065)",
  up: "#0ecb81",
  down: "#f6465d",
  accent: "#2dd4bf",
  warn: "#f59e0b",
  info: "#60a5fa",
  purple: "#a78bfa",
  surface: "#0d131d",
  surface2: "#121a27",
  watermark: "rgba(143, 161, 185, 0.055)",
};

const LIGHT: ChartPalette = {
  bg: "#ffffff",
  text: "#0f1826",
  muted: "#52607a",
  faint: "#7b899d",
  line: "#d9e2ee",
  lineStrong: "#bfcbdb",
  grid: "rgba(15, 24, 38, 0.06)",
  up: "#059669",
  down: "#dc2626",
  accent: "#0d9488",
  warn: "#d97706",
  info: "#2563eb",
  purple: "#7c3aed",
  surface: "#ffffff",
  surface2: "#f5f8fc",
  watermark: "rgba(15, 24, 38, 0.05)",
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
  sma: ["#38bdf8", "#f59e0b", "#a78bfa", "#f472b6", "#34d399", "#fb923c"],
  ema: ["#f59e0b", "#38bdf8", "#f472b6", "#34d399", "#a78bfa", "#fb923c"],
  rsi: ["#c084fc"],
  macd: ["#38bdf8", "#f59e0b", "#22c55e"],
  atr: ["#fb7185"],
  stochastic: ["#38bdf8", "#f59e0b"],
  volume: ["#26a69a", "#ef5350"],
  vwap: ["#a78bfa"],
  supertrend: ["#22c55e", "#ef4444"],
  bollinger: ["#94a3b8", "#60a5fa", "#94a3b8"],
  ichimoku: ["#f472b6", "#38bdf8", "#22c55e", "#ef4444"],
  fibonacci: ["#fbbf24"],
};

/** Resolve palette colours for an indicator series by index (clamped to its palette length). */
export function indicatorColors(type: IndicatorType, seriesIndex: number, instanceIndex: number): string {
  const pal = TYPE_PALETTES[type];
  if (!pal || pal.length === 0) return "#38bdf8";
  if (type === "sma" || type === "ema") {
    if (seriesIndex === 0) return pal[instanceIndex % pal.length]!;
    return pal[seriesIndex % pal.length]!;
  }
  if (type === "macd" && seriesIndex === 2) {
    // Histogram is coloured per bar by direction upstream; base colour fallback.
    return "#22c55e";
  }
  return pal[seriesIndex % pal.length]!;
}

export function defaultDrawingColor(kind: DrawingKind, palette: ChartPalette): string {
  switch (kind) {
    case "fib":
    case "fibExt":
      return "#f59e0b";
    case "long":
      return palette.up;
    case "short":
      return palette.down;
    case "measure":
      return palette.purple;
    case "text":
      return palette.text;
    case "rect":
    case "channel":
      return palette.info;
    case "horizontal":
    case "vertical":
      return palette.warn;
    case "arrow":
      return palette.accent;
    default:
      return "#38bdf8";
  }
}
