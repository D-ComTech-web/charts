import type { AssetClass, Candle } from "./types";
import { computeVolumeProfile, resolveVolumeProfileIndices, volumeProfileRangeMode } from "./chart/volume-profile";

export type IndicatorType =
  | "sma"
  | "ema"
  | "wma"
  | "hma"
  | "vwma"
  | "vwap"
  | "supertrend"
  | "ichimoku"
  | "psar"
  | "bollinger"
  | "keltner"
  | "donchian"
  | "fibonacci"
  | "rsi"
  | "macd"
  | "stochastic"
  | "cci"
  | "adx"
  | "aroon"
  | "momentum"
  | "roc"
  | "atr"
  | "volume"
  | "obv"
  | "mfi"
  | "volumeProfile"
  | "custom";

export type IndicatorCategory = "Trend" | "Momentum" | "Volatility" | "Volume" | "Levels" | "Custom";

export interface IndicatorParamOption {
  value: number;
  label: string;
}

export interface IndicatorParamDef {
  key: string;
  label: string;
  default: number;
  min: number;
  max: number;
  step: number;
  /** "select" renders an option list while still storing a finite number. */
  kind?: "number" | "select";
  options?: IndicatorParamOption[];
  hint?: string;
  /** Only show this parameter when another parameter currently has one of these values. */
  showWhen?: { key: string; values: number[] };
}

export interface IndicatorPlotDef {
  key: string;
  label: string;
}

export interface IndicatorDef {
  type: IndicatorType;
  label: string;
  category: IndicatorCategory;
  pane: "overlay" | "oscillator";
  description: string;
  params: IndicatorParamDef[];
  colors: string[];
  plots: IndicatorPlotDef[];
}

export const VWAP_ANCHOR_OPTIONS: IndicatorParamOption[] = [
  { value: 0, label: "Auto (asset session)" },
  { value: 1, label: "UTC day" },
  { value: 2, label: "New York day" },
  { value: 3, label: "London day" },
  { value: 4, label: "Tokyo day" },
  { value: 5, label: "Week (UTC)" },
  { value: 6, label: "Anchored from bar" },
];

export const VOLUME_PROFILE_RANGE_OPTIONS: IndicatorParamOption[] = [
  { value: 0, label: "Visible range" },
  { value: 1, label: "Fixed range" },
  { value: 2, label: "Anchored range" },
];

export const CUSTOM_SCRIPT_COLORS = ["#2962ff", "#f59e0b", "#089981", "#ec4899", "#7c3aed", "#f97316"];

const INSTANCE_COLORS: Partial<Record<IndicatorType, string[]>> = {
  sma: ["#2962ff", "#f59e0b", "#7c3aed", "#ec4899", "#089981", "#f97316"],
  ema: ["#f59e0b", "#2962ff", "#ec4899", "#089981", "#7c3aed", "#f97316"],
};

export const INDICATOR_DEFS: IndicatorDef[] = [
  {
    type: "sma",
    label: "SMA",
    category: "Trend",
    pane: "overlay",
    description: "Simple moving average of close.",
    params: [{ key: "period", label: "Period", default: 20, min: 2, max: 400, step: 1 }],
    colors: ["#38bdf8"],
    plots: [{ key: "sma", label: "SMA" }],
  },
  {
    type: "ema",
    label: "EMA",
    category: "Trend",
    pane: "overlay",
    description: "Exponential moving average of close.",
    params: [{ key: "period", label: "Period", default: 50, min: 2, max: 400, step: 1 }],
    colors: ["#f59e0b"],
    plots: [{ key: "ema", label: "EMA" }],
  },
  {
    type: "wma",
    label: "WMA",
    category: "Trend",
    pane: "overlay",
    description: "Linearly weighted moving average of close.",
    params: [{ key: "period", label: "Period", default: 20, min: 2, max: 400, step: 1 }],
    colors: ["#38bdf8"],
    plots: [{ key: "wma", label: "WMA" }],
  },
  {
    type: "hma",
    label: "HMA",
    category: "Trend",
    pane: "overlay",
    description: "Hull moving average (weighted MA of 2×WMA(n/2) − WMA(n)).",
    params: [{ key: "period", label: "Period", default: 20, min: 4, max: 400, step: 1 }],
    colors: ["#f472b6"],
    plots: [{ key: "hma", label: "HMA" }],
  },
  {
    type: "aroon",
    label: "Aroon",
    category: "Momentum",
    pane: "oscillator",
    description: "Aroon Up and Aroon Down — time since the highest high and lowest low.",
    params: [{ key: "period", label: "Period", default: 14, min: 2, max: 100, step: 1 }],
    colors: ["#22c55e", "#ef4444"],
    plots: [
      { key: "aroonUp", label: "Aroon Up" },
      { key: "aroonDown", label: "Aroon Down" },
    ],
  },
  {
    type: "mfi",
    label: "MFI",
    category: "Volume",
    pane: "oscillator",
    description: "Money Flow Index — volume-weighted RSI of typical price.",
    params: [{ key: "period", label: "Period", default: 14, min: 2, max: 100, step: 1 }],
    colors: ["#f59e0b"],
    plots: [{ key: "mfi", label: "MFI" }],
  },
  {
    type: "vwma",
    label: "VWMA",
    category: "Volume",
    pane: "overlay",
    description: "Volume-weighted moving average. Needs provider volume; returns no values where volume is absent.",
    params: [{ key: "period", label: "Period", default: 20, min: 2, max: 400, step: 1 }],
    colors: ["#a78bfa"],
    plots: [{ key: "vwma", label: "VWMA" }],
  },
  {
    type: "vwap",
    label: "VWAP",
    category: "Volume",
    pane: "overlay",
    description: "Session volume-weighted average price with asset-aware session reset or an anchored start.",
    params: [
      { key: "anchor", label: "Anchor", default: 0, min: 0, max: 6, step: 1, kind: "select", options: VWAP_ANCHOR_OPTIONS, hint: "Auto uses UTC days for crypto, New York days for stocks/indices/commodities and London days for forex." },
      { key: "anchorBars", label: "Anchor bars back", default: 100, min: 0, max: 1000, step: 10, showWhen: { key: "anchor", values: [6] }, hint: "Used when anchor is set to Anchored from bar." },
    ],
    colors: ["#a78bfa"],
    plots: [{ key: "vwap", label: "VWAP" }],
  },
  {
    type: "supertrend",
    label: "Supertrend",
    category: "Trend",
    pane: "overlay",
    description: "ATR trailing trend line with long/short flips.",
    params: [
      { key: "period", label: "ATR period", default: 10, min: 2, max: 100, step: 1 },
      { key: "multiplier", label: "Multiplier", default: 3, min: 0.5, max: 10, step: 0.1 },
    ],
    colors: ["#22c55e", "#ef4444"],
    plots: [
      { key: "stUp", label: "Up" },
      { key: "stDown", label: "Down" },
    ],
  },
  {
    type: "ichimoku",
    label: "Ichimoku Cloud",
    category: "Trend",
    pane: "overlay",
    description: "Tenkan, Kijun, Senkou A/B (shifted) and lagging span.",
    params: [
      { key: "conversion", label: "Conversion", default: 9, min: 2, max: 100, step: 1 },
      { key: "base", label: "Base", default: 26, min: 2, max: 200, step: 1 },
      { key: "spanB", label: "Span B", default: 52, min: 2, max: 300, step: 1 },
      { key: "displacement", label: "Displacement", default: 26, min: 2, max: 200, step: 1 },
    ],
    colors: ["#f472b6", "#38bdf8", "#22c55e", "#ef4444", "#64748b"],
    plots: [
      { key: "tenkan", label: "Tenkan" },
      { key: "kijun", label: "Kijun" },
      { key: "spanA", label: "Senkou A" },
      { key: "spanB", label: "Senkou B" },
      { key: "chikou", label: "Chikou" },
    ],
  },
  {
    type: "psar",
    label: "Parabolic SAR",
    category: "Trend",
    pane: "overlay",
    description: "Parabolic stop-and-reverse trailing dots.",
    params: [
      { key: "step", label: "Step", default: 0.02, min: 0.005, max: 0.2, step: 0.005 },
      { key: "maxStep", label: "Max step", default: 0.2, min: 0.05, max: 1, step: 0.01 },
    ],
    colors: ["#f97316"],
    plots: [{ key: "psar", label: "PSAR" }],
  },
  {
    type: "bollinger",
    label: "Bollinger Bands",
    category: "Volatility",
    pane: "overlay",
    description: "SMA basis with standard deviation bands.",
    params: [
      { key: "period", label: "Period", default: 20, min: 2, max: 200, step: 1 },
      { key: "stdDev", label: "Std dev", default: 2, min: 0.5, max: 5, step: 0.1 },
    ],
    colors: ["#94a3b8", "#60a5fa", "#94a3b8"],
    plots: [
      { key: "bbUpper", label: "Upper" },
      { key: "bbMiddle", label: "Basis" },
      { key: "bbLower", label: "Lower" },
    ],
  },
  {
    type: "keltner",
    label: "Keltner Channels",
    category: "Volatility",
    pane: "overlay",
    description: "EMA basis with ATR-scaled channel bands.",
    params: [
      { key: "period", label: "EMA period", default: 20, min: 2, max: 200, step: 1 },
      { key: "atrPeriod", label: "ATR period", default: 10, min: 2, max: 100, step: 1 },
      { key: "multiplier", label: "Multiplier", default: 2, min: 0.5, max: 6, step: 0.1 },
    ],
    colors: ["#94a3b8", "#60a5fa", "#94a3b8"],
    plots: [
      { key: "kcUpper", label: "Upper" },
      { key: "kcMiddle", label: "Basis" },
      { key: "kcLower", label: "Lower" },
    ],
  },
  {
    type: "donchian",
    label: "Donchian Channels",
    category: "Volatility",
    pane: "overlay",
    description: "Highest high and lowest low channel over a lookback window.",
    params: [{ key: "period", label: "Period", default: 20, min: 2, max: 300, step: 1 }],
    colors: ["#94a3b8", "#60a5fa", "#94a3b8"],
    plots: [
      { key: "dcUpper", label: "Upper" },
      { key: "dcMiddle", label: "Middle" },
      { key: "dcLower", label: "Lower" },
    ],
  },
  {
    type: "fibonacci",
    label: "Fibonacci levels",
    category: "Levels",
    pane: "overlay",
    description: "Auto retracement levels of the recent swing range.",
    params: [{ key: "lookback", label: "Lookback bars", default: 100, min: 10, max: 500, step: 10 }],
    colors: ["#fbbf24"],
    plots: [{ key: "levels", label: "Levels" }],
  },
  {
    type: "rsi",
    label: "RSI",
    category: "Momentum",
    pane: "oscillator",
    description: "Wilder relative strength index.",
    params: [{ key: "period", label: "Period", default: 14, min: 2, max: 100, step: 1 }],
    colors: ["#c084fc"],
    plots: [{ key: "rsi", label: "RSI" }],
  },
  {
    type: "macd",
    label: "MACD",
    category: "Momentum",
    pane: "oscillator",
    description: "MACD line, signal line and histogram.",
    params: [
      { key: "fast", label: "Fast", default: 12, min: 2, max: 100, step: 1 },
      { key: "slow", label: "Slow", default: 26, min: 3, max: 200, step: 1 },
      { key: "signal", label: "Signal", default: 9, min: 2, max: 100, step: 1 },
    ],
    colors: ["#38bdf8", "#f59e0b", "#22c55e"],
    plots: [
      { key: "macdHist", label: "Histogram" },
      { key: "macd", label: "MACD" },
      { key: "macdSignal", label: "Signal" },
    ],
  },
  {
    type: "stochastic",
    label: "Stochastic",
    category: "Momentum",
    pane: "oscillator",
    description: "Slow stochastic %K and %D.",
    params: [
      { key: "kPeriod", label: "K period", default: 14, min: 2, max: 100, step: 1 },
      { key: "dPeriod", label: "D period", default: 3, min: 1, max: 50, step: 1 },
      { key: "smooth", label: "Smooth", default: 3, min: 1, max: 50, step: 1 },
    ],
    colors: ["#38bdf8", "#f59e0b"],
    plots: [
      { key: "stochK", label: "%K" },
      { key: "stochD", label: "%D" },
    ],
  },
  {
    type: "cci",
    label: "CCI",
    category: "Momentum",
    pane: "oscillator",
    description: "Commodity channel index of typical price deviations.",
    params: [{ key: "period", label: "Period", default: 20, min: 2, max: 200, step: 1 }],
    colors: ["#c084fc"],
    plots: [{ key: "cci", label: "CCI" }],
  },
  {
    type: "adx",
    label: "ADX",
    category: "Momentum",
    pane: "oscillator",
    description: "Average directional index with +DI and −DI lines.",
    params: [{ key: "period", label: "Period", default: 14, min: 2, max: 100, step: 1 }],
    colors: ["#38bdf8", "#22c55e", "#ef4444"],
    plots: [
      { key: "adx", label: "ADX" },
      { key: "plusDI", label: "+DI" },
      { key: "minusDI", label: "−DI" },
    ],
  },
  {
    type: "momentum",
    label: "Momentum",
    category: "Momentum",
    pane: "oscillator",
    description: "Difference between close and the close N bars ago.",
    params: [{ key: "period", label: "Period", default: 10, min: 1, max: 200, step: 1 }],
    colors: ["#38bdf8"],
    plots: [{ key: "momentum", label: "Momentum" }],
  },
  {
    type: "roc",
    label: "ROC",
    category: "Momentum",
    pane: "oscillator",
    description: "Rate of change of close over N bars, in percent.",
    params: [{ key: "period", label: "Period", default: 12, min: 1, max: 200, step: 1 }],
    colors: ["#38bdf8"],
    plots: [{ key: "roc", label: "ROC %" }],
  },
  {
    type: "atr",
    label: "ATR",
    category: "Volatility",
    pane: "oscillator",
    description: "Average true range (Wilder smoothing).",
    params: [{ key: "period", label: "Period", default: 14, min: 2, max: 100, step: 1 }],
    colors: ["#fb7185"],
    plots: [{ key: "atr", label: "ATR" }],
  },
  {
    type: "volume",
    label: "Volume",
    category: "Volume",
    pane: "oscillator",
    description: "Per-bar traded volume, coloured by candle direction.",
    params: [],
    colors: ["#26a69a", "#ef5350"],
    plots: [{ key: "volume", label: "Volume" }],
  },
  {
    type: "obv",
    label: "OBV",
    category: "Volume",
    pane: "oscillator",
    description: "On-balance volume: cumulative volume signed by close direction.",
    params: [],
    colors: ["#38bdf8"],
    plots: [{ key: "obv", label: "OBV" }],
  },
  {
    type: "volumeProfile",
    label: "Volume Profile",
    category: "Volume",
    pane: "overlay",
    description: "Volume-by-price profile with POC, value area high/low, and high/low volume nodes. Uses only provider-supplied volume.",
    params: [
      { key: "rangeMode", label: "Range", default: 0, min: 0, max: 2, step: 1, kind: "select", options: VOLUME_PROFILE_RANGE_OPTIONS, hint: "Visible follows the chart viewport; fixed and anchored use the percentages below." },
      { key: "rows", label: "Price rows", default: 24, min: 8, max: 100, step: 1 },
      { key: "valueArea", label: "Value area %", default: 70, min: 50, max: 95, step: 1 },
      { key: "fixedStart", label: "Fixed from %", default: 60, min: 0, max: 100, step: 5, showWhen: { key: "rangeMode", values: [1] } },
      { key: "fixedEnd", label: "Fixed to %", default: 100, min: 0, max: 100, step: 5, showWhen: { key: "rangeMode", values: [1] } },
      { key: "anchor", label: "Anchor at %", default: 70, min: 0, max: 100, step: 5, showWhen: { key: "rangeMode", values: [2] }, hint: "Anchored range runs from this bar position to the latest loaded bar." },
    ],
    colors: ["#2962ff", "#f59e0b", "#089981"],
    plots: [
      { key: "histogram", label: "Histogram" },
      { key: "poc", label: "POC" },
      { key: "valueArea", label: "Value area" },
    ],
  },
  {
    type: "custom",
    label: "Custom script",
    category: "Custom",
    pane: "overlay",
    description: "User-defined indicator written in the safe expression DSL (no JavaScript, no eval).",
    params: [],
    colors: CUSTOM_SCRIPT_COLORS,
    plots: [],
  },
];

export function isIndicatorType(value: unknown): value is IndicatorType {
  return typeof value === "string" && INDICATOR_DEFS.some((d) => d.type === value);
}

export function indicatorDef(type: IndicatorType): IndicatorDef {
  return INDICATOR_DEFS.find((d) => d.type === type) ?? INDICATOR_DEFS[0]!;
}

export function defaultIndicatorParams(type: IndicatorType): Record<string, number> {
  const def = indicatorDef(type);
  return Object.fromEntries(def.params.map((p) => [p.key, p.default]));
}

/** Default colours for a new instance; SMA/EMA cycle so multiple instances stay distinguishable. */
export function indicatorDefaultColors(type: IndicatorType, instanceIndex = 0): string[] {
  const cycling = INSTANCE_COLORS[type];
  if (cycling && cycling.length > 0) return [cycling[instanceIndex % cycling.length]!];
  if (type === "custom") return [...CUSTOM_SCRIPT_COLORS];
  return [...indicatorDef(type).colors];
}

export interface IndicatorPoint {
  time: number;
  value: number;
  color?: string;
}

export interface IndicatorSeries {
  key: string;
  label: string;
  type: "line" | "histogram";
  color: string;
  data: IndicatorPoint[];
  lineWidth?: number;
  priceFormat?: { type: "price"; precision: number; minMove: number };
}

export interface PriceLineSpec {
  price: number;
  color: string;
  label: string;
}

export interface IndicatorResult {
  pane: "overlay" | "oscillator";
  series: IndicatorSeries[];
  priceLines?: PriceLineSpec[];
  levels?: number[];
}

export interface IndicatorContext {
  assetClass?: AssetClass;
}

// ---------------------------------------------------------------------------
// Primitive calculations (pure, aligned to the input values by index)
// ---------------------------------------------------------------------------

export function sma(values: number[], period: number): Array<number | null> {
  const out: Array<number | null> = new Array(values.length).fill(null);
  if (!Number.isFinite(period) || period < 1 || values.length < period) return out;
  const p = Math.round(period);
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i]!;
    if (i >= p) sum -= values[i - p]!;
    if (i >= p - 1) out[i] = sum / p;
  }
  return out;
}

export function ema(values: number[], period: number): Array<number | null> {
  const out: Array<number | null> = new Array(values.length).fill(null);
  if (!Number.isFinite(period) || period < 1 || values.length < period) return out;
  const p = Math.round(period);
  const k = 2 / (p + 1);
  let prev = 0;
  for (let i = 0; i < p; i++) prev += values[i]!;
  prev /= p;
  out[p - 1] = prev;
  for (let i = p; i < values.length; i++) {
    prev = values[i]! * k + prev * (1 - k);
    out[i] = prev;
  }
  return out;
}

/** Linearly weighted moving average: weights 1..period, latest bar weighted heaviest. */
export function wma(values: number[], period: number): Array<number | null> {
  const out: Array<number | null> = new Array(values.length).fill(null);
  if (!Number.isFinite(period) || period < 1 || values.length < period) return out;
  const p = Math.round(period);
  const denom = (p * (p + 1)) / 2;
  for (let i = p - 1; i < values.length; i++) {
    let sum = 0;
    for (let j = 0; j < p; j++) sum += values[i - p + 1 + j]! * (j + 1);
    out[i] = sum / denom;
  }
  return out;
}

/** Hull moving average: WMA of (2*WMA(n/2) - WMA(n)) with sqrt(n) smoothing. */
export function hma(values: number[], period: number): Array<number | null> {
  const p = Math.max(2, Math.round(period));
  const out: Array<number | null> = new Array(values.length).fill(null);
  if (values.length < p) return out;
  const half = Math.max(1, Math.floor(p / 2));
  const sqrtP = Math.max(1, Math.round(Math.sqrt(p)));
  const wHalf = wma(values, half);
  const wFull = wma(values, p);
  const raw: number[] = [];
  for (let i = p - 1; i < values.length; i++) raw.push(2 * (wHalf[i] as number) - (wFull[i] as number));
  const smoothed = wma(raw, sqrtP);
  for (let k = 0; k < smoothed.length; k++) {
    const v = smoothed[k];
    if (v !== null && v !== undefined) out[p - 1 + k] = v;
  }
  return out;
}

/** Volume-weighted moving average. Returns null where the window has no supplied volume. */
export function vwma(candles: Candle[], period: number): Array<number | null> {
  const out: Array<number | null> = new Array(candles.length).fill(null);
  if (!Number.isFinite(period) || period < 1 || candles.length < period) return out;
  const p = Math.round(period);
  for (let i = p - 1; i < candles.length; i++) {
    let pv = 0;
    let vol = 0;
    for (let j = i - p + 1; j <= i; j++) {
      const c = candles[j]!;
      if (!Number.isFinite(c.volume) || c.volume <= 0) continue;
      pv += c.close * c.volume;
      vol += c.volume;
    }
    out[i] = vol > 0 ? pv / vol : null;
  }
  return out;
}

export function rsi(values: number[], period = 14): Array<number | null> {
  const out: Array<number | null> = new Array(values.length).fill(null);
  if (!Number.isFinite(period) || period < 1 || values.length <= period) return out;
  const p = Math.round(period);
  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= p; i++) {
    const diff = values[i]! - values[i - 1]!;
    if (diff >= 0) gain += diff;
    else loss -= diff;
  }
  gain /= p;
  loss /= p;
  out[p] = loss === 0 ? 100 : 100 - 100 / (1 + gain / loss);
  for (let i = p + 1; i < values.length; i++) {
    const diff = values[i]! - values[i - 1]!;
    const g = diff > 0 ? diff : 0;
    const l = diff < 0 ? -diff : 0;
    gain = (gain * (p - 1) + g) / p;
    loss = (loss * (p - 1) + l) / p;
    out[i] = loss === 0 ? 100 : 100 - 100 / (1 + gain / loss);
  }
  return out;
}

export function trueRange(candles: Candle[]): number[] {
  return candles.map((c, i) => {
    if (i === 0) return c.high - c.low;
    const pc = candles[i - 1]!.close;
    return Math.max(c.high - c.low, Math.abs(c.high - pc), Math.abs(c.low - pc));
  });
}

export function atr(candles: Candle[], period = 14): Array<number | null> {
  const out: Array<number | null> = new Array(candles.length).fill(null);
  if (!Number.isFinite(period) || period < 1 || candles.length < period) return out;
  const p = Math.round(period);
  const tr = trueRange(candles);
  let sum = 0;
  for (let i = 0; i < p; i++) sum += tr[i]!;
  let prev = sum / p;
  out[p - 1] = prev;
  for (let i = p; i < candles.length; i++) {
    prev = (prev * (p - 1) + tr[i]!) / p;
    out[i] = prev;
  }
  return out;
}

export function bollinger(values: number[], period = 20, stdDev = 2) {
  const middle = sma(values, period);
  const upper: Array<number | null> = new Array(values.length).fill(null);
  const lower: Array<number | null> = new Array(values.length).fill(null);
  const p = Math.round(period);
  for (let i = p - 1; i < values.length; i++) {
    const mean = middle[i];
    if (mean === null || mean === undefined) continue;
    let variance = 0;
    for (let j = i - p + 1; j <= i; j++) variance += (values[j]! - mean) ** 2;
    const sd = Math.sqrt(variance / p);
    upper[i] = mean + stdDev * sd;
    lower[i] = mean - stdDev * sd;
  }
  return { upper, middle, lower };
}

export function macd(values: number[], fast = 12, slow = 26, signal = 9) {
  const f = ema(values, fast);
  const s = ema(values, slow);
  const macdLine: Array<number | null> = values.map((_, i) => {
    const fv = f[i];
    const sv = s[i];
    return fv === null || fv === undefined || sv === null || sv === undefined ? null : fv - sv;
  });
  const first = macdLine.findIndex((v) => v !== null);
  const signalLine: Array<number | null> = new Array(values.length).fill(null);
  const histogram: Array<number | null> = new Array(values.length).fill(null);
  if (first >= 0 && values.length - first >= signal) {
    const compact = macdLine.slice(first) as number[];
    const sig = ema(compact, signal);
    for (let i = 0; i < sig.length; i++) {
      const v = sig[i];
      if (v === null || v === undefined) continue;
      signalLine[first + i] = v;
      histogram[first + i] = macdLine[first + i]! - v;
    }
  }
  return { macd: macdLine, signal: signalLine, histogram };
}

export function stochastic(candles: Candle[], kPeriod = 14, dPeriod = 3, smooth = 3) {
  const rawK: Array<number | null> = new Array(candles.length).fill(null);
  const kp = Math.max(1, Math.round(kPeriod));
  for (let i = kp - 1; i < candles.length; i++) {
    let hh = -Infinity;
    let ll = Infinity;
    for (let j = i - kp + 1; j <= i; j++) {
      hh = Math.max(hh, candles[j]!.high);
      ll = Math.min(ll, candles[j]!.low);
    }
    rawK[i] = hh === ll ? 50 : ((candles[i]!.close - ll) / (hh - ll)) * 100;
  }
  const smoothed = smoothArray(rawK, Math.max(1, Math.round(smooth)));
  const d = smoothArray(smoothed, Math.max(1, Math.round(dPeriod)));
  return { k: smoothed, d };
}

function smoothArray(values: Array<number | null>, period: number): Array<number | null> {
  const out: Array<number | null> = new Array(values.length).fill(null);
  const p = Math.max(1, Math.round(period));
  const window: number[] = [];
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    window.push(v === null || v === undefined ? NaN : v);
    if (window.length > p) window.shift();
    if (window.length === p) {
      let ok = true;
      let sum = 0;
      for (const x of window) {
        if (Number.isNaN(x)) {
          ok = false;
          break;
        }
        sum += x;
      }
      if (ok) out[i] = sum / p;
    }
  }
  return out;
}

/** Commodity channel index using typical price and mean absolute deviation. */
export function cci(candles: Candle[], period = 20): Array<number | null> {
  const out: Array<number | null> = new Array(candles.length).fill(null);
  const p = Math.round(period);
  if (!Number.isFinite(period) || p < 1 || candles.length < p) return out;
  const tp = candles.map((c) => (c.high + c.low + c.close) / 3);
  for (let i = p - 1; i < tp.length; i++) {
    let sum = 0;
    for (let j = i - p + 1; j <= i; j++) sum += tp[j]!;
    const mean = sum / p;
    let dev = 0;
    for (let j = i - p + 1; j <= i; j++) dev += Math.abs(tp[j]! - mean);
    const meanDev = dev / p;
    out[i] = meanDev === 0 ? 0 : (tp[i]! - mean) / (0.015 * meanDev);
  }
  return out;
}

export interface AdxResult {
  adx: Array<number | null>;
  plusDI: Array<number | null>;
  minusDI: Array<number | null>;
}

/** Wilder's average directional index with +DI / −DI. */
export function adx(candles: Candle[], period = 14): AdxResult {
  const n = candles.length;
  const adxOut: Array<number | null> = new Array(n).fill(null);
  const plusDI: Array<number | null> = new Array(n).fill(null);
  const minusDI: Array<number | null> = new Array(n).fill(null);
  const p = Math.round(period);
  if (!Number.isFinite(period) || p < 1 || n < p + 1) return { adx: adxOut, plusDI, minusDI };

  const tr = trueRange(candles);
  const plusDm: number[] = new Array(n).fill(0);
  const minusDm: number[] = new Array(n).fill(0);
  for (let i = 1; i < n; i++) {
    const upMove = candles[i]!.high - candles[i - 1]!.high;
    const downMove = candles[i - 1]!.low - candles[i]!.low;
    plusDm[i] = upMove > downMove && upMove > 0 ? upMove : 0;
    minusDm[i] = downMove > upMove && downMove > 0 ? downMove : 0;
  }

  let trS = 0;
  let plusS = 0;
  let minusS = 0;
  for (let i = 1; i <= p; i++) {
    trS += tr[i]!;
    plusS += plusDm[i]!;
    minusS += minusDm[i]!;
  }

  let dxSum = 0;
  let dxCount = 0;
  let prevAdx: number | null = null;
  for (let i = p; i < n; i++) {
    if (i > p) {
      trS = trS - trS / p + tr[i]!;
      plusS = plusS - plusS / p + plusDm[i]!;
      minusS = minusS - minusS / p + minusDm[i]!;
    }
    const pdi = trS > 0 ? (100 * plusS) / trS : 0;
    const mdi = trS > 0 ? (100 * minusS) / trS : 0;
    plusDI[i] = pdi;
    minusDI[i] = mdi;
    const dx = pdi + mdi > 0 ? (100 * Math.abs(pdi - mdi)) / (pdi + mdi) : 0;
    if (i < 2 * p - 1) {
      dxSum += dx;
      dxCount += 1;
    } else if (i === 2 * p - 1) {
      dxSum += dx;
      dxCount += 1;
      prevAdx = dxCount > 0 ? dxSum / dxCount : dx;
      adxOut[i] = prevAdx;
    } else {
      prevAdx = prevAdx === null ? dx : (prevAdx * (p - 1) + dx) / p;
      adxOut[i] = prevAdx;
    }
  }
  return { adx: adxOut, plusDI, minusDI };
}

export function momentum(values: number[], period = 10): Array<number | null> {
  const out: Array<number | null> = new Array(values.length).fill(null);
  const p = Math.round(period);
  if (!Number.isFinite(period) || p < 1) return out;
  for (let i = p; i < values.length; i++) out[i] = values[i]! - values[i - p]!;
  return out;
}

export function roc(values: number[], period = 12): Array<number | null> {
  const out: Array<number | null> = new Array(values.length).fill(null);
  const p = Math.round(period);
  if (!Number.isFinite(period) || p < 1) return out;
  for (let i = p; i < values.length; i++) {
    const prev = values[i - p]!;
    if (prev === 0 || !Number.isFinite(prev)) continue;
    out[i] = ((values[i]! - prev) / prev) * 100;
  }
  return out;
}

export function keltner(candles: Candle[], emaPeriod = 20, atrPeriod = 10, multiplier = 2) {
  const closes = candles.map((c) => c.close);
  const middle = ema(closes, emaPeriod);
  const a = atr(candles, atrPeriod);
  const upper: Array<number | null> = new Array(candles.length).fill(null);
  const lower: Array<number | null> = new Array(candles.length).fill(null);
  for (let i = 0; i < candles.length; i++) {
    const m = middle[i];
    const av = a[i];
    if (m === null || m === undefined || av === null || av === undefined) continue;
    upper[i] = m + multiplier * av;
    lower[i] = m - multiplier * av;
  }
  return { upper, middle, lower };
}

export function donchian(candles: Candle[], period = 20) {
  const n = candles.length;
  const upper: Array<number | null> = new Array(n).fill(null);
  const middle: Array<number | null> = new Array(n).fill(null);
  const lower: Array<number | null> = new Array(n).fill(null);
  const p = Math.round(period);
  if (!Number.isFinite(period) || p < 1 || n < p) return { upper, middle, lower };
  for (let i = p - 1; i < n; i++) {
    let hh = -Infinity;
    let ll = Infinity;
    for (let j = i - p + 1; j <= i; j++) {
      hh = Math.max(hh, candles[j]!.high);
      ll = Math.min(ll, candles[j]!.low);
    }
    upper[i] = hh;
    lower[i] = ll;
    middle[i] = (hh + ll) / 2;
  }
  return { upper, middle, lower };
}

/** On-balance volume using supplied volume only. */
export function obv(candles: Candle[]): Array<number | null> {
  const n = candles.length;
  if (n === 0) return [];
  const out: Array<number | null> = new Array(n).fill(null);
  let total = 0;
  out[0] = 0;
  for (let i = 1; i < n; i++) {
    const prev = candles[i - 1]!.close;
    const cur = candles[i]!.close;
    const vol = Number.isFinite(candles[i]!.volume) ? candles[i]!.volume : 0;
    if (cur > prev) total += vol;
    else if (cur < prev) total -= vol;
    out[i] = total;
  }
  return out;
}

/** Money Flow Index — volume-weighted RSI of typical price. */
export function mfi(candles: Candle[], period = 14): Array<number | null> {
  const n = candles.length;
  const p = Math.max(1, Math.round(period));
  const out: Array<number | null> = new Array(n).fill(null);
  if (n <= p) return out;
  const tp = candles.map((c) => (c.high + c.low + c.close) / 3);
  const flowAt = (i: number): { pos: number; neg: number } => {
    const flow = tp[i]! * Math.max(0, candles[i]!.volume);
    const diff = tp[i]! - tp[i - 1]!;
    return diff > 0 ? { pos: flow, neg: 0 } : diff < 0 ? { pos: 0, neg: flow } : { pos: 0, neg: 0 };
  };
  let pos = 0;
  let neg = 0;
  for (let i = 1; i <= p; i++) {
    const f = flowAt(i);
    pos += f.pos;
    neg += f.neg;
  }
  const calc = () => {
    if (neg <= 0) return pos > 0 ? 100 : 50;
    if (pos <= 0) return 0;
    return 100 - 100 / (1 + pos / neg);
  };
  out[p] = calc();
  for (let i = p + 1; i < n; i++) {
    const removed = flowAt(i - p);
    pos -= removed.pos;
    neg -= removed.neg;
    const added = flowAt(i);
    pos += added.pos;
    neg += added.neg;
    out[i] = calc();
  }
  return out;
}

/** Aroon Up / Aroon Down: time since the highest high and lowest low in the window. */
export function aroon(candles: Candle[], period = 14): { up: Array<number | null>; down: Array<number | null> } {
  const n = candles.length;
  const p = Math.max(1, Math.round(period));
  const up: Array<number | null> = new Array(n).fill(null);
  const down: Array<number | null> = new Array(n).fill(null);
  if (n <= p) return { up, down };
  for (let i = p; i < n; i++) {
    let hh = -Infinity;
    let hi = i;
    let ll = Infinity;
    let li = i;
    for (let j = i - p; j <= i; j++) {
      const c = candles[j]!;
      if (c.high >= hh) {
        hh = c.high;
        hi = j;
      }
      if (c.low <= ll) {
        ll = c.low;
        li = j;
      }
    }
    up[i] = ((p - (i - hi)) / p) * 100;
    down[i] = ((p - (i - li)) / p) * 100;
  }
  return { up, down };
}

export type VwapAnchor = "auto" | "utc" | "newYork" | "london" | "tokyo" | "week" | "anchored";

export interface VwapOptions {
  anchor?: VwapAnchor;
  /** Bars back from the latest bar used as the anchored start (0 = latest bar). */
  anchorBars?: number;
  context?: IndicatorContext;
}

export function vwapAnchorFromParam(value: number | undefined): VwapAnchor {
  switch (Math.round(value ?? 0)) {
    case 1:
      return "utc";
    case 2:
      return "newYork";
    case 3:
      return "london";
    case 4:
      return "tokyo";
    case 5:
      return "week";
    case 6:
      return "anchored";
    default:
      return "auto";
  }
}

export function resolveVwapAnchor(anchor: VwapAnchor, context?: IndicatorContext): Exclude<VwapAnchor, "auto"> {
  if (anchor !== "auto") return anchor;
  switch (context?.assetClass) {
    case "crypto":
      return "utc";
    case "stocks":
    case "indices":
    case "commodities":
      return "newYork";
    case "forex":
      return "london";
    default:
      return "utc";
  }
}

const ZONE_BY_ANCHOR: Partial<Record<Exclude<VwapAnchor, "auto" | "anchored" | "week" | "utc">, string>> = {
  newYork: "America/New_York",
  london: "Europe/London",
  tokyo: "Asia/Tokyo",
};

const dayKeyFormatters = new Map<string, Intl.DateTimeFormat>();

function sessionDayKey(timeSec: number, timeZone: string): number {
  let fmt = dayKeyFormatters.get(timeZone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
    dayKeyFormatters.set(timeZone, fmt);
  }
  const parts = fmt.formatToParts(new Date(timeSec * 1000));
  let y = 0;
  let m = 0;
  let d = 0;
  for (const part of parts) {
    if (part.type === "year") y = Number(part.value);
    else if (part.type === "month") m = Number(part.value);
    else if (part.type === "day") d = Number(part.value);
  }
  return y * 10000 + m * 100 + d;
}

function sessionKeyFor(timeSec: number, anchor: Exclude<VwapAnchor, "auto" | "anchored">): number {
  if (anchor === "utc") return Math.floor(timeSec / 86400);
  if (anchor === "week") return Math.floor((timeSec + 3 * 86400) / 604800);
  const zone = ZONE_BY_ANCHOR[anchor];
  return zone ? sessionDayKey(timeSec, zone) : Math.floor(timeSec / 86400);
}

export function vwap(candles: Candle[], options: VwapOptions | number = {}): Array<number | null> {
  const out: Array<number | null> = new Array(candles.length).fill(null);
  if (candles.length === 0) return out;
  if (typeof options === "number") {
    const bucketSeconds = options > 0 ? options : 86400;
    let key = Number.NaN;
    let pv = 0;
    let vol = 0;
    for (let i = 0; i < candles.length; i++) {
      const c = candles[i]!;
      const k = Math.floor(c.time / bucketSeconds);
      if (k !== key) {
        key = k;
        pv = 0;
        vol = 0;
      }
      const typical = (c.high + c.low + c.close) / 3;
      const v = Number.isFinite(c.volume) && c.volume > 0 ? c.volume : 0;
      pv += typical * v;
      vol += v;
      out[i] = vol > 0 ? pv / vol : typical;
    }
    return out;
  }
  const anchor = resolveVwapAnchor(options.anchor ?? "utc", options.context);
  if (anchor === "anchored") {
    const barsBack = Number.isFinite(options.anchorBars) ? Math.max(0, Math.round(options.anchorBars as number)) : 0;
    const start = Math.max(0, Math.min(candles.length - 1, candles.length - 1 - barsBack));
    let pv = 0;
    let vol = 0;
    for (let i = start; i < candles.length; i++) {
      const c = candles[i]!;
      const typical = (c.high + c.low + c.close) / 3;
      const v = Number.isFinite(c.volume) && c.volume > 0 ? c.volume : 0;
      pv += typical * v;
      vol += v;
      out[i] = vol > 0 ? pv / vol : typical;
    }
    return out;
  }

  let key = Number.NaN;
  let pv = 0;
  let vol = 0;
  for (let i = 0; i < candles.length; i++) {
    const c = candles[i]!;
    const k = sessionKeyFor(c.time, anchor);
    if (k !== key) {
      key = k;
      pv = 0;
      vol = 0;
    }
    const typical = (c.high + c.low + c.close) / 3;
    const v = Number.isFinite(c.volume) && c.volume > 0 ? c.volume : 0;
    pv += typical * v;
    vol += v;
    out[i] = vol > 0 ? pv / vol : typical;
  }
  return out;
}

export interface SupertrendResult {
  value: Array<number | null>;
  direction: Array<1 | -1 | null>;
}

export function supertrend(candles: Candle[], period = 10, multiplier = 3): SupertrendResult {
  const n = candles.length;
  const value: Array<number | null> = new Array(n).fill(null);
  const direction: Array<1 | -1 | null> = new Array(n).fill(null);
  const atrVals = atr(candles, period);
  let finalUpper = 0;
  let finalLower = 0;
  let dir: 1 | -1 = 1;
  let started = false;
  for (let i = 0; i < n; i++) {
    const a = atrVals[i];
    if (a === null || a === undefined) continue;
    const c = candles[i]!;
    const hl2 = (c.high + c.low) / 2;
    const basicUpper = hl2 + multiplier * a;
    const basicLower = hl2 - multiplier * a;
    if (!started) {
      finalUpper = basicUpper;
      finalLower = basicLower;
      dir = c.close >= hl2 ? 1 : -1;
      started = true;
      value[i] = dir === 1 ? finalLower : finalUpper;
      direction[i] = dir;
      continue;
    }
    const prevClose = candles[i - 1]!.close;
    finalUpper = basicUpper < finalUpper || prevClose > finalUpper ? basicUpper : finalUpper;
    finalLower = basicLower > finalLower || prevClose < finalLower ? basicLower : finalLower;
    if (dir === 1 && c.close < finalLower) dir = -1;
    else if (dir === -1 && c.close > finalUpper) dir = 1;
    value[i] = dir === 1 ? finalLower : finalUpper;
    direction[i] = dir;
  }
  return { value, direction };
}

/** Parabolic stop-and-reverse. Values are aligned to candle indices. */
export function psar(candles: Candle[], step = 0.02, maxStep = 0.2): Array<number | null> {
  const n = candles.length;
  const out: Array<number | null> = new Array(n).fill(null);
  if (n === 0) return out;
  if (n === 1) {
    out[0] = candles[0]!.low;
    return out;
  }
  const s = Math.min(0.5, Math.max(0.001, step));
  const max = Math.max(s, Math.min(1, maxStep));
  let up = candles[1]!.close >= candles[0]!.close;
  let af = s;
  let ep = up ? Math.max(candles[0]!.high, candles[1]!.high) : Math.min(candles[0]!.low, candles[1]!.low);
  let sar = up ? Math.min(candles[0]!.low, candles[1]!.low) : Math.max(candles[0]!.high, candles[1]!.high);
  out[0] = sar;
  for (let i = 1; i < n; i++) {
    const c = candles[i]!;
    const prev = candles[i - 1]!;
    sar = sar + af * (ep - sar);
    if (up) {
      sar = Math.min(sar, prev.low);
      if (i >= 2) sar = Math.min(sar, candles[i - 2]!.low);
      if (c.low < sar) {
        up = false;
        sar = ep;
        ep = c.low;
        af = s;
      } else if (c.high > ep) {
        ep = c.high;
        af = Math.min(max, af + s);
      }
    } else {
      sar = Math.max(sar, prev.high);
      if (i >= 2) sar = Math.max(sar, candles[i - 2]!.high);
      if (c.high > sar) {
        up = true;
        sar = ep;
        ep = c.high;
        af = s;
      } else if (c.low < ep) {
        ep = c.low;
        af = Math.min(max, af + s);
      }
    }
    out[i] = sar;
  }
  return out;
}

export function ichimoku(candles: Candle[], conversion = 9, base = 26, spanB = 52, displacement = 26) {
  const n = candles.length;
  const mid = (period: number): Array<number | null> =>
    candles.map((_, i) => {
      if (i < period - 1) return null;
      let hh = -Infinity;
      let ll = Infinity;
      for (let j = i - period + 1; j <= i; j++) {
        hh = Math.max(hh, candles[j]!.high);
        ll = Math.min(ll, candles[j]!.low);
      }
      return (hh + ll) / 2;
    });
  const tenkan = mid(conversion);
  const kijun = mid(base);
  const spanA: Array<{ index: number; value: number }> = [];
  const spanBPoints: Array<{ index: number; value: number }> = [];
  for (let i = 0; i < n; i++) {
    const t = tenkan[i];
    const k = kijun[i];
    if (t !== null && t !== undefined && k !== null && k !== undefined) spanA.push({ index: i + displacement, value: (t + k) / 2 });
  }
  const rawB = mid(spanB);
  for (let i = 0; i < n; i++) {
    const b = rawB[i];
    if (b !== null && b !== undefined) spanBPoints.push({ index: i + displacement, value: b });
  }
  const chikou: Array<{ index: number; value: number }> = [];
  for (let i = displacement; i < n; i++) chikou.push({ index: i - displacement, value: candles[i]!.close });
  return { tenkan, kijun, spanA, spanB: spanBPoints, chikou };
}

// ---------------------------------------------------------------------------
// Indicator result builder used by charts and AI context
// ---------------------------------------------------------------------------

function lineSeries(
  key: string,
  label: string,
  color: string,
  candles: Candle[],
  values: Array<number | null>,
  opts: { type?: "line" | "histogram"; lineWidth?: number; colors?: string[] } = {},
): IndicatorSeries {
  const data: IndicatorPoint[] = [];
  for (let i = 0; i < candles.length; i++) {
    const v = values[i];
    if (v === null || v === undefined || !Number.isFinite(v)) continue;
    const point: IndicatorPoint = { time: candles[i]!.time, value: v };
    if (opts.colors) point.color = opts.colors[i % opts.colors.length]!;
    data.push(point);
  }
  return { key, label, type: opts.type ?? "line", color, data, ...(opts.lineWidth ? { lineWidth: opts.lineWidth } : {}) };
}

export function computeIndicator(
  type: IndicatorType,
  candles: Candle[],
  params: Record<string, number> = {},
  colors?: string[],
  context?: IndicatorContext,
): IndicatorResult {
  const def = indicatorDef(type);
  const p = (key: string) => {
    const v = params[key];
    return typeof v === "number" && Number.isFinite(v) ? v : def.params.find((x) => x.key === key)?.default ?? 0;
  };
  const col = (i: number) => colors?.[i] ?? def.colors[i % def.colors.length] ?? "#38bdf8";
  const closes = candles.map((c) => c.close);

  switch (type) {
    case "sma": {
      const period = Math.max(1, Math.round(p("period")));
      return { pane: "overlay", series: [lineSeries("sma", `SMA ${period}`, col(0), candles, sma(closes, period))] };
    }
    case "ema": {
      const period = Math.max(1, Math.round(p("period")));
      return { pane: "overlay", series: [lineSeries("ema", `EMA ${period}`, col(0), candles, ema(closes, period))] };
    }
    case "wma": {
      const period = Math.max(1, Math.round(p("period")));
      return { pane: "overlay", series: [lineSeries("wma", `WMA ${period}`, col(0), candles, wma(closes, period))] };
    }
    case "hma": {
      const period = Math.max(2, Math.round(p("period")));
      return { pane: "overlay", series: [lineSeries("hma", `HMA ${period}`, col(0), candles, hma(closes, period))] };
    }
    case "vwma": {
      const period = Math.max(1, Math.round(p("period")));
      return { pane: "overlay", series: [lineSeries("vwma", `VWMA ${period}`, col(0), candles, vwma(candles, period))] };
    }
    case "vwap": {
      const anchor = vwapAnchorFromParam(p("anchor"));
      const anchorBars = Math.max(0, Math.round(p("anchorBars")));
      const values = vwap(candles, { anchor, anchorBars, context });
      const label = anchor === "anchored" ? `VWAP anchored (${anchorBars})` : "VWAP";
      return { pane: "overlay", series: [lineSeries("vwap", label, col(0), candles, values)] };
    }
    case "bollinger": {
      const period = Math.max(1, Math.round(p("period")));
      const stdDev = p("stdDev");
      const b = bollinger(closes, period, stdDev);
      return {
        pane: "overlay",
        series: [
          lineSeries("bbUpper", `BB ${period} upper`, col(0), candles, b.upper),
          lineSeries("bbMiddle", `BB ${period} basis`, col(1), candles, b.middle),
          lineSeries("bbLower", `BB ${period} lower`, col(2), candles, b.lower),
        ],
      };
    }
    case "keltner": {
      const period = Math.max(1, Math.round(p("period")));
      const atrPeriod = Math.max(1, Math.round(p("atrPeriod")));
      const k = keltner(candles, period, atrPeriod, p("multiplier"));
      return {
        pane: "overlay",
        series: [
          lineSeries("kcUpper", "Keltner upper", col(0), candles, k.upper),
          lineSeries("kcMiddle", "Keltner basis", col(1), candles, k.middle),
          lineSeries("kcLower", "Keltner lower", col(2), candles, k.lower),
        ],
      };
    }
    case "donchian": {
      const period = Math.max(1, Math.round(p("period")));
      const d = donchian(candles, period);
      return {
        pane: "overlay",
        series: [
          lineSeries("dcUpper", `Donchian ${period} high`, col(0), candles, d.upper),
          lineSeries("dcMiddle", `Donchian ${period} mid`, col(1), candles, d.middle),
          lineSeries("dcLower", `Donchian ${period} low`, col(2), candles, d.lower),
        ],
      };
    }
    case "supertrend": {
      const st = supertrend(candles, Math.max(1, Math.round(p("period"))), p("multiplier"));
      const up = lineSeries("stUp", "Supertrend up", col(0), candles, st.direction.map((d, i) => (d === 1 ? st.value[i] ?? null : null)));
      const down = lineSeries("stDown", "Supertrend down", col(1), candles, st.direction.map((d, i) => (d === -1 ? st.value[i] ?? null : null)));
      return { pane: "overlay", series: [up, down] };
    }
    case "psar": {
      const values = psar(candles, p("step"), p("maxStep"));
      return { pane: "overlay", series: [lineSeries("psar", "Parabolic SAR", col(0), candles, values)] };
    }
    case "ichimoku": {
      const displacement = Math.max(1, Math.round(p("displacement")));
      const ic = ichimoku(candles, Math.round(p("conversion")), Math.round(p("base")), Math.round(p("spanB")), displacement);
      const stepSec = candles.length > 1 ? medianStep(candles) : 3600;
      const lastTime = candles[candles.length - 1]?.time ?? 0;
      const futureTime = (index: number) => {
        if (index < candles.length) return candles[index]?.time ?? lastTime + (index - candles.length + 1) * stepSec;
        return lastTime + (index - candles.length + 1) * stepSec;
      };
      const shifted = (points: Array<{ index: number; value: number }>): IndicatorPoint[] =>
        points
          .filter((pt) => points.length > 0)
          .map((pt) => ({ time: futureTime(pt.index), value: pt.value }))
          .filter((pt, i, arr) => i === 0 || pt.time > arr[i - 1]!.time);
      return {
        pane: "overlay",
        series: [
          lineSeries("tenkan", `Tenkan ${Math.round(p("conversion"))}`, col(0), candles, ic.tenkan),
          lineSeries("kijun", `Kijun ${Math.round(p("base"))}`, col(1), candles, ic.kijun),
          { key: "spanA", label: "Senkou A", type: "line", color: col(2), data: shifted(ic.spanA) },
          { key: "spanB", label: "Senkou B", type: "line", color: col(3), data: shifted(ic.spanB) },
          { key: "chikou", label: "Chikou", type: "line", color: col(4), data: shifted(ic.chikou) },
        ],
      };
    }
    case "fibonacci": {
      const lookback = Math.max(2, Math.round(p("lookback")));
      const slice = candles.slice(-lookback);
      if (slice.length === 0) return { pane: "overlay", series: [] };
      let hi = -Infinity;
      let lo = Infinity;
      for (const c of slice) {
        hi = Math.max(hi, c.high);
        lo = Math.min(lo, c.low);
      }
      const up = slice[slice.length - 1]!.close >= slice[0]!.open;
      const ratios = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
      const priceLines: PriceLineSpec[] = ratios.map((r) => {
        const price = up ? hi - (hi - lo) * r : lo + (hi - lo) * r;
        return { price, color: col(0), label: `Fib ${r}` };
      });
      return { pane: "overlay", series: [], priceLines };
    }
    case "rsi": {
      const r = rsi(closes, Math.max(1, Math.round(p("period"))));
      return { pane: "oscillator", series: [lineSeries("rsi", `RSI ${Math.round(p("period"))}`, col(0), candles, r)], levels: [30, 70] };
    }
    case "macd": {
      const fast = Math.max(1, Math.round(p("fast")));
      const slow = Math.max(fast + 1, Math.round(p("slow")));
      const signal = Math.max(1, Math.round(p("signal")));
      const m = macd(closes, fast, slow, signal);
      const histColors = candles.map((_, i) => ((m.histogram[i] ?? 0) >= 0 ? col(2) : "#ef4444"));
      return {
        pane: "oscillator",
        series: [
          lineSeries("macdHist", "MACD histogram", col(2), candles, m.histogram, { type: "histogram", colors: histColors }),
          lineSeries("macd", "MACD", col(0), candles, m.macd),
          lineSeries("macdSignal", "Signal", col(1), candles, m.signal),
        ],
        levels: [0],
      };
    }
    case "stochastic": {
      const s = stochastic(candles, Math.round(p("kPeriod")), Math.round(p("dPeriod")), Math.round(p("smooth")));
      return {
        pane: "oscillator",
        series: [lineSeries("stochK", "Stoch %K", col(0), candles, s.k), lineSeries("stochD", "Stoch %D", col(1), candles, s.d)],
        levels: [20, 80],
      };
    }
    case "cci": {
      const values = cci(candles, Math.max(1, Math.round(p("period"))));
      return { pane: "oscillator", series: [lineSeries("cci", "CCI", col(0), candles, values)], levels: [-100, 100] };
    }
    case "adx": {
      const a = adx(candles, Math.max(1, Math.round(p("period"))));
      return {
        pane: "oscillator",
        series: [
          lineSeries("adx", "ADX", col(0), candles, a.adx),
          lineSeries("plusDI", "+DI", col(1), candles, a.plusDI),
          lineSeries("minusDI", "−DI", col(2), candles, a.minusDI),
        ],
        levels: [25],
      };
    }
    case "momentum": {
      const values = momentum(closes, Math.max(1, Math.round(p("period"))));
      return { pane: "oscillator", series: [lineSeries("momentum", "Momentum", col(0), candles, values)], levels: [0] };
    }
    case "roc": {
      const values = roc(closes, Math.max(1, Math.round(p("period"))));
      return { pane: "oscillator", series: [lineSeries("roc", "ROC %", col(0), candles, values)], levels: [0] };
    }
    case "atr": {
      const a = atr(candles, Math.max(1, Math.round(p("period"))));
      return { pane: "oscillator", series: [lineSeries("atr", `ATR ${Math.round(p("period"))}`, col(0), candles, a)] };
    }
    case "volume": {
      const data: IndicatorPoint[] = candles.map((c) => ({
        time: c.time,
        value: Number.isFinite(c.volume) ? c.volume : 0,
        color: c.close >= c.open ? col(0) : col(1),
      }));
      return { pane: "oscillator", series: [{ key: "volume", label: "Volume", type: "histogram", color: col(0), data }] };
    }
    case "aroon": {
      const period = Math.max(1, Math.round(p("period")));
      const a = aroon(candles, period);
      return {
        pane: "oscillator",
        series: [
          lineSeries("aroonUp", `Aroon Up ${period}`, col(0), candles, a.up),
          lineSeries("aroonDown", `Aroon Down ${period}`, col(1), candles, a.down),
        ],
        levels: [30, 70],
      };
    }
    case "obv": {
      return { pane: "oscillator", series: [lineSeries("obv", "OBV", col(0), candles, obv(candles))] };
    }
    case "mfi": {
      const period = Math.max(1, Math.round(p("period")));
      return { pane: "oscillator", series: [lineSeries("mfi", `MFI ${period}`, col(0), candles, mfi(candles, period))], levels: [20, 80] };
    }
    case "volumeProfile":
    case "custom":
    default:
      return { pane: "overlay", series: [] };
  }
}

function medianStep(candles: Candle[]): number {
  const diffs: number[] = [];
  for (let i = 1; i < candles.length; i++) diffs.push(candles[i]!.time - candles[i - 1]!.time);
  diffs.sort((a, b) => a - b);
  return diffs[Math.floor(diffs.length / 2)] ?? 3600;
}

/** Small summary of the latest indicator readings for AI context and tables. */
export function latestIndicatorSnapshot(type: IndicatorType, candles: Candle[], params: Record<string, number> = {}): Record<string, number | null> {
  const result = computeIndicator(type, candles, params);
  const out: Record<string, number | null> = {};
  for (const s of result.series) {
    const last = s.data[s.data.length - 1];
    out[s.key] = last?.value ?? null;
  }
  if (type === "rsi") {
    const values = result.series[0]?.data ?? [];
    const last = values[values.length - 1]?.value ?? null;
    out.value = last;
  }
  if (type === "volumeProfile") {
    // Server contexts have no viewport: visible defaults to the loaded range,
    // fixed/anchored use their configured bar percentages.
    const range = resolveVolumeProfileIndices({
      mode: volumeProfileRangeMode(params.rangeMode),
      startPercent: params.rangeMode === 2 ? (params.anchor ?? 70) : (params.fixedStart ?? 60),
      endPercent: params.fixedEnd ?? 100,
      length: candles.length,
    });
    const profile = computeVolumeProfile(candles, {
      startIndex: range.startIndex,
      endIndex: range.endIndex,
      rows: params.rows ?? 24,
      valueAreaPercent: params.valueArea ?? 70,
    });
    out.poc = profile.pocPrice;
    out.vah = profile.vah;
    out.val = profile.val;
    out.totalVolume = profile.totalVolume;
    out.supported = profile.supported ? 1 : 0;
  }
  return out;
}
