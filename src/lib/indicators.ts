import type { Candle } from "./types";

export type IndicatorType =
  | "sma"
  | "ema"
  | "rsi"
  | "macd"
  | "bollinger"
  | "vwap"
  | "atr"
  | "stochastic"
  | "volume"
  | "supertrend"
  | "ichimoku"
  | "fibonacci";

export interface IndicatorParamDef {
  key: string;
  label: string;
  default: number;
  min: number;
  max: number;
  step: number;
}

export interface IndicatorDef {
  type: IndicatorType;
  label: string;
  category: "Moving averages" | "Trend" | "Oscillators" | "Volatility" | "Volume" | "Levels";
  pane: "overlay" | "oscillator";
  description: string;
  params: IndicatorParamDef[];
  colors: string[];
}

export const INDICATOR_DEFS: IndicatorDef[] = [
  { type: "sma", label: "SMA", category: "Moving averages", pane: "overlay", description: "Simple moving average of close.", params: [{ key: "period", label: "Period", default: 20, min: 2, max: 400, step: 1 }], colors: ["#38bdf8"] },
  { type: "ema", label: "EMA", category: "Moving averages", pane: "overlay", description: "Exponential moving average of close.", params: [{ key: "period", label: "Period", default: 50, min: 2, max: 400, step: 1 }], colors: ["#f59e0b"] },
  { type: "vwap", label: "VWAP", category: "Volume", pane: "overlay", description: "Session VWAP (UTC day anchor) using typical price.", params: [], colors: ["#a78bfa"] },
  { type: "supertrend", label: "Supertrend", category: "Trend", pane: "overlay", description: "ATR trailing trend line with long/short flips.", params: [{ key: "period", label: "ATR period", default: 10, min: 2, max: 100, step: 1 }, { key: "multiplier", label: "Multiplier", default: 3, min: 0.5, max: 10, step: 0.1 }], colors: ["#22c55e", "#ef4444"] },
  { type: "bollinger", label: "Bollinger Bands", category: "Volatility", pane: "overlay", description: "SMA basis with standard deviation bands.", params: [{ key: "period", label: "Period", default: 20, min: 2, max: 200, step: 1 }, { key: "stdDev", label: "Std dev", default: 2, min: 0.5, max: 5, step: 0.1 }], colors: ["#94a3b8", "#60a5fa", "#94a3b8"] },
  { type: "ichimoku", label: "Ichimoku Cloud", category: "Trend", pane: "overlay", description: "Tenkan, Kijun, Senkou A/B (shifted) and lagging span.", params: [{ key: "conversion", label: "Conversion", default: 9, min: 2, max: 100, step: 1 }, { key: "base", label: "Base", default: 26, min: 2, max: 200, step: 1 }, { key: "spanB", label: "Span B", default: 52, min: 2, max: 300, step: 1 }, { key: "displacement", label: "Displacement", default: 26, min: 2, max: 200, step: 1 }], colors: ["#f472b6", "#38bdf8", "#22c55e", "#ef4444"] },
  { type: "fibonacci", label: "Fibonacci levels", category: "Levels", pane: "overlay", description: "Auto retracement levels of the recent swing range.", params: [{ key: "lookback", label: "Lookback bars", default: 100, min: 10, max: 500, step: 10 }], colors: ["#fbbf24"] },
  { type: "rsi", label: "RSI", category: "Oscillators", pane: "oscillator", description: "Wilder relative strength index.", params: [{ key: "period", label: "Period", default: 14, min: 2, max: 100, step: 1 }], colors: ["#c084fc"] },
  { type: "macd", label: "MACD", category: "Oscillators", pane: "oscillator", description: "MACD line, signal line and histogram.", params: [{ key: "fast", label: "Fast", default: 12, min: 2, max: 100, step: 1 }, { key: "slow", label: "Slow", default: 26, min: 3, max: 200, step: 1 }, { key: "signal", label: "Signal", default: 9, min: 2, max: 100, step: 1 }], colors: ["#38bdf8", "#f59e0b", "#22c55e"] },
  { type: "atr", label: "ATR", category: "Volatility", pane: "oscillator", description: "Average true range (Wilder smoothing).", params: [{ key: "period", label: "Period", default: 14, min: 2, max: 100, step: 1 }], colors: ["#fb7185"] },
  { type: "stochastic", label: "Stochastic", category: "Oscillators", pane: "oscillator", description: "Slow stochastic %K and %D.", params: [{ key: "kPeriod", label: "K period", default: 14, min: 2, max: 100, step: 1 }, { key: "dPeriod", label: "D period", default: 3, min: 1, max: 50, step: 1 }, { key: "smooth", label: "Smooth", default: 3, min: 1, max: 50, step: 1 }], colors: ["#38bdf8", "#f59e0b"] },
  { type: "volume", label: "Volume", category: "Volume", pane: "oscillator", description: "Per-bar traded volume, coloured by candle direction.", params: [], colors: ["#26a69a", "#ef5350"] },
];

export function indicatorDef(type: IndicatorType): IndicatorDef {
  return INDICATOR_DEFS.find((d) => d.type === type) ?? INDICATOR_DEFS[0]!;
}

export function defaultIndicatorParams(type: IndicatorType): Record<string, number> {
  const def = indicatorDef(type);
  return Object.fromEntries(def.params.map((p) => [p.key, p.default]));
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

// ---------------------------------------------------------------------------
// Primitive calculations (pure, aligned to the input values by index)
// ---------------------------------------------------------------------------

export function sma(values: number[], period: number): Array<number | null> {
  const out: Array<number | null> = new Array(values.length).fill(null);
  if (!Number.isFinite(period) || period < 1 || values.length < period) return out;
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i]!;
    if (i >= period) sum -= values[i - period]!;
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}

export function ema(values: number[], period: number): Array<number | null> {
  const out: Array<number | null> = new Array(values.length).fill(null);
  if (!Number.isFinite(period) || period < 1 || values.length < period) return out;
  const k = 2 / (period + 1);
  let prev = 0;
  for (let i = 0; i < period; i++) prev += values[i]!;
  prev /= period;
  out[period - 1] = prev;
  for (let i = period; i < values.length; i++) {
    prev = values[i]! * k + prev * (1 - k);
    out[i] = prev;
  }
  return out;
}

export function rsi(values: number[], period = 14): Array<number | null> {
  const out: Array<number | null> = new Array(values.length).fill(null);
  if (!Number.isFinite(period) || period < 1 || values.length <= period) return out;
  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= period; i++) {
    const diff = values[i]! - values[i - 1]!;
    if (diff >= 0) gain += diff;
    else loss -= diff;
  }
  gain /= period;
  loss /= period;
  out[period] = loss === 0 ? 100 : 100 - 100 / (1 + gain / loss);
  for (let i = period + 1; i < values.length; i++) {
    const diff = values[i]! - values[i - 1]!;
    const g = diff > 0 ? diff : 0;
    const l = diff < 0 ? -diff : 0;
    gain = (gain * (period - 1) + g) / period;
    loss = (loss * (period - 1) + l) / period;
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
  const tr = trueRange(candles);
  let sum = 0;
  for (let i = 0; i < period; i++) sum += tr[i]!;
  let prev = sum / period;
  out[period - 1] = prev;
  for (let i = period; i < candles.length; i++) {
    prev = (prev * (period - 1) + tr[i]!) / period;
    out[i] = prev;
  }
  return out;
}

export function bollinger(values: number[], period = 20, stdDev = 2) {
  const middle = sma(values, period);
  const upper: Array<number | null> = new Array(values.length).fill(null);
  const lower: Array<number | null> = new Array(values.length).fill(null);
  for (let i = period - 1; i < values.length; i++) {
    const mean = middle[i];
    if (mean === null || mean === undefined) continue;
    let variance = 0;
    for (let j = i - period + 1; j <= i; j++) variance += (values[j]! - mean) ** 2;
    const sd = Math.sqrt(variance / period);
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
  // EMA of the MACD line (skip leading nulls)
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
  for (let i = kPeriod - 1; i < candles.length; i++) {
    let hh = -Infinity;
    let ll = Infinity;
    for (let j = i - kPeriod + 1; j <= i; j++) {
      hh = Math.max(hh, candles[j]!.high);
      ll = Math.min(ll, candles[j]!.low);
    }
    rawK[i] = hh === ll ? 50 : ((candles[i]!.close - ll) / (hh - ll)) * 100;
  }
  // %K = SMA of raw %K over `smooth`, %D = SMA of %K over `dPeriod`
  const smoothed = smoothArray(rawK, smooth);
  const d = smoothArray(smoothed, dPeriod);
  return { k: smoothed, d };
}

function smoothArray(values: Array<number | null>, period: number): Array<number | null> {
  const out: Array<number | null> = new Array(values.length).fill(null);
  let sum = 0;
  let count = 0;
  const window: number[] = [];
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    window.push(v === null || v === undefined ? NaN : v);
    if (window.length > period) window.shift();
    if (window.length === period) {
      let ok = true;
      sum = 0;
      for (const x of window) {
        if (Number.isNaN(x)) {
          ok = false;
          break;
        }
        sum += x;
      }
      count = ok ? period : 0;
      if (ok) out[i] = sum / period;
    }
  }
  return out;
}

export function vwap(candles: Candle[]): Array<number | null> {
  const out: Array<number | null> = new Array(candles.length).fill(null);
  let day = -1;
  let pv = 0;
  let vol = 0;
  for (let i = 0; i < candles.length; i++) {
    const c = candles[i]!;
    const d = Math.floor(c.time / 86400);
    if (d !== day) {
      day = d;
      pv = 0;
      vol = 0;
    }
    const typical = (c.high + c.low + c.close) / 3;
    pv += typical * c.volume;
    vol += c.volume;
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
  // Senkou span A/B shifted forward by `displacement`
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
  // Lagging span: close shifted back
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
    case "vwap": {
      return { pane: "overlay", series: [lineSeries("vwap", "VWAP", col(0), candles, vwap(candles))] };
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
    case "supertrend": {
      const st = supertrend(candles, Math.max(1, Math.round(p("period"))), p("multiplier"));
      const up = lineSeries("stUp", "Supertrend up", col(0), candles, st.direction.map((d, i) => (d === 1 ? st.value[i] ?? null : null)), { colors: undefined });
      const down = lineSeries("stDown", "Supertrend down", col(1), candles, st.direction.map((d, i) => (d === -1 ? st.value[i] ?? null : null)));
      return { pane: "overlay", series: [up, down] };
    }
    case "ichimoku": {
      const displacement = Math.max(1, Math.round(p("displacement")));
      const ic = ichimoku(candles, Math.round(p("conversion")), Math.round(p("base")), Math.round(p("spanB")), displacement);
      // Extend the time axis virtually for shifted spans by attaching them to the candle at the shifted index,
      // or future timestamps derived from the median bar spacing.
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
          { key: "chikou", label: "Chikou", type: "line", color: "#64748b", data: shifted(ic.chikou) },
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
        // Retracement from the latest swing extreme back toward the origin.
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
    case "atr": {
      const a = atr(candles, Math.max(1, Math.round(p("period"))));
      return { pane: "oscillator", series: [lineSeries("atr", `ATR ${Math.round(p("period"))}`, col(0), candles, a)] };
    }
    case "stochastic": {
      const s = stochastic(candles, Math.round(p("kPeriod")), Math.round(p("dPeriod")), Math.round(p("smooth")));
      return {
        pane: "oscillator",
        series: [lineSeries("stochK", "Stoch %K", col(0), candles, s.k), lineSeries("stochD", "Stoch %D", col(1), candles, s.d)],
        levels: [20, 80],
      };
    }
    case "volume": {
      const data: IndicatorPoint[] = candles.map((c) => ({
        time: c.time,
        value: c.volume,
        color: c.close >= c.open ? col(0) : col(1),
      }));
      return { pane: "oscillator", series: [{ key: "volume", label: "Volume", type: "histogram", color: col(0), data }] };
    }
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
    out[s.key] = s.type === "histogram" && s.data.length > 0 ? last?.value ?? null : last?.value ?? null;
  }
  if (type === "rsi") {
    const values = result.series[0]?.data ?? [];
    const last = values[values.length - 1]?.value ?? null;
    out.value = last;
  }
  return out;
}
