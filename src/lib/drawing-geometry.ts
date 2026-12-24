import type { Candle } from "./types";

export type LineStyleKind = "solid" | "dashed" | "dotted";

export interface Pt {
  x: number;
  y: number;
}

export const FIB_RETRACEMENT_RATIOS: readonly number[] = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
export const FIB_EXTENSION_RATIOS: readonly number[] = [0, 0.618, 1, 1.272, 1.618, 2, 2.618];
export const FIB_CHANNEL_RATIOS: readonly number[] = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
export const FIB_TIME_STEPS: readonly number[] = [0, 1, 2, 3, 5, 8, 13, 21, 34, 55, 89];

export function dashArray(style: LineStyleKind | undefined): string | undefined {
  if (style === "dashed") return "7 5";
  if (style === "dotted") return "1.5 4";
  return undefined;
}

/** Liang–Barsky style clipping of the infinite line p0→p1 to the box [0,W]×[0,H]. */
export function clipLineT(p0: Pt, p1: Pt, W: number, H: number, tMinAllowed: number, tMaxAllowed: number): [number, number] | null {
  const dx = p1.x - p0.x;
  const dy = p1.y - p0.y;
  let t0 = tMinAllowed;
  let t1 = tMaxAllowed;
  const clip = (p: number, q: number): boolean => {
    if (Math.abs(p) < 1e-9) return q >= 0;
    const r = q / p;
    if (p < 0) {
      if (r > t1) return false;
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return false;
      if (r < t1) t1 = r;
    }
    return true;
  };
  if (clip(-dx, p0.x) && clip(dx, W - p0.x) && clip(-dy, p0.y) && clip(dy, H - p0.y) && t0 <= t1) return [t0, t1];
  return null;
}

export function ellipseBox(a: Pt, b: Pt): { cx: number; cy: number; rx: number; ry: number } {
  return { cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, rx: Math.abs(b.x - a.x) / 2, ry: Math.abs(b.y - a.y) / 2 };
}

export interface Ray {
  a: Pt;
  b: Pt;
}

/**
 * Andrews pitchfork: a median ray from the pivot through the midpoint of the two swing points, plus two
 * parallel tines through each swing point. Rays are clipped to the visible chart box.
 */
export function pitchforkRays(
  pivot: Pt,
  p1: Pt,
  p2: Pt,
  W: number,
  H: number,
): { mid: Pt; median: Ray | null; upper: Ray | null; lower: Ray | null } {
  const mid: Pt = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
  const dir = { x: mid.x - pivot.x, y: mid.y - pivot.y };
  if (Math.hypot(dir.x, dir.y) < 1e-6) return { mid, median: null, upper: null, lower: null };
  const ray = (start: Pt): Ray | null => {
    const end = { x: start.x + dir.x * 1e5, y: start.y + dir.y * 1e5 };
    const t = clipLineT(start, end, W, H, 0, 1e6);
    if (!t) return null;
    return {
      a: { x: start.x + (end.x - start.x) * t[0], y: start.y + (end.y - start.y) * t[0] },
      b: { x: start.x + (end.x - start.x) * t[1], y: start.y + (end.y - start.y) * t[1] },
    };
  };
  return { mid, median: ray(pivot), upper: ray(p1), lower: ray(p2) };
}

/** Parallel Fibonacci channel lines: baseline p0→p1, width defined by the offset to p2. */
export function fibChannelLines(p0: Pt, p1: Pt, p2: Pt, ratios: readonly number[] = FIB_CHANNEL_RATIOS): Array<{ ratio: number; a: Pt; b: Pt }> {
  const offset = { x: p2.x - p0.x, y: p2.y - p0.y };
  return ratios.map((ratio) => ({
    ratio,
    a: { x: p0.x + offset.x * ratio, y: p0.y + offset.y * ratio },
    b: { x: p1.x + offset.x * ratio, y: p1.y + offset.y * ratio },
  }));
}

/** Vertical Fibonacci time-zone lines at multiples of the unit between the two anchor points. */
export function fibTimeLines(x0: number, x1: number): Array<{ step: number; x: number }> {
  const unit = x1 - x0;
  return FIB_TIME_STEPS.map((step) => ({ step, x: x0 + unit * step }));
}

export function priceRangeStats(price0: number, price1: number): { diff: number; absDiff: number; pct: number | null } {
  const diff = price1 - price0;
  return { diff, absDiff: Math.abs(diff), pct: price0 !== 0 ? (diff / price0) * 100 : null };
}

export function dateRangeStats(t0: number, t1: number, bars: number): { seconds: number; days: number; bars: number } {
  const seconds = Math.abs(t1 - t0);
  return { seconds, days: seconds / 86400, bars: Math.abs(bars) };
}

/** BC retracement and CD extension of an ABCD pattern, expressed as percentages of leg AB. */
export function abcdRatios(prices: number[]): { bcRetracementPct: number | null; cdExtensionPct: number | null } {
  if (prices.length < 4) return { bcRetracementPct: null, cdExtensionPct: null };
  const [a, b, c, d] = prices as [number, number, number, number];
  const ab = Math.abs(b - a);
  if (!Number.isFinite(ab) || ab <= 0) return { bcRetracementPct: null, cdExtensionPct: null };
  return {
    bcRetracementPct: (Math.abs(c - b) / ab) * 100,
    cdExtensionPct: (Math.abs(d - c) / ab) * 100,
  };
}

/** Least-squares fit of y = intercept + slope·x with x = 0..n-1 plus the population residual deviation. */
export function linearRegression(values: number[]): { slope: number; intercept: number; stdDev: number } | null {
  const n = values.length;
  if (n < 2) return null;
  const meanX = (n - 1) / 2;
  let meanY = 0;
  for (const v of values) meanY += v;
  meanY /= n;
  let sxx = 0;
  let sxy = 0;
  for (let i = 0; i < n; i++) {
    const dx = i - meanX;
    sxx += dx * dx;
    sxy += dx * (values[i]! - meanY);
  }
  if (sxx <= 0) return null;
  const slope = sxy / sxx;
  const intercept = meanY - slope * meanX;
  let variance = 0;
  for (let i = 0; i < n; i++) {
    const residual = values[i]! - (intercept + slope * i);
    variance += residual * residual;
  }
  return { slope, intercept, stdDev: Math.sqrt(variance / n) };
}

export interface AnchoredVwapPoint {
  time: number;
  value: number;
}

/**
 * Volume-weighted average price anchored at `anchorTime`. Bars with zero volume are carried forward once
 * accumulation has started; an anchor window with no volume at all returns an empty series (no fabrication).
 */
export function anchoredVwapSeries(candles: Candle[], anchorTime: number): AnchoredVwapPoint[] {
  let pv = 0;
  let volume = 0;
  const out: AnchoredVwapPoint[] = [];
  for (const c of candles) {
    if (c.time < anchorTime) continue;
    const typical = (c.high + c.low + c.close) / 3;
    const v = Number.isFinite(c.volume) && c.volume > 0 ? c.volume : 0;
    if (v > 0) {
      pv += typical * v;
      volume += v;
    }
    if (volume > 0) out.push({ time: c.time, value: pv / volume });
  }
  return out;
}

export function circleFromThreePoints(a: Pt, b: Pt, c: Pt): { cx: number; cy: number; r: number } | null {
  const d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y));
  if (Math.abs(d) < 1e-9) return null;
  const a2 = a.x * a.x + a.y * a.y;
  const b2 = b.x * b.x + b.y * b.y;
  const c2 = c.x * c.x + c.y * c.y;
  const cx = (a2 * (b.y - c.y) + b2 * (c.y - a.y) + c2 * (a.y - b.y)) / d;
  const cy = (a2 * (c.x - b.x) + b2 * (a.x - c.x) + c2 * (b.x - a.x)) / d;
  const r = Math.hypot(a.x - cx, a.y - cy);
  if (!Number.isFinite(r) || r <= 0) return null;
  return { cx, cy, r };
}

export interface GannFanRay {
  multiplier: number;
  label: string;
  a: Pt;
  b: Pt;
}

export const GANN_FAN_RATIOS: ReadonlyArray<{ multiplier: number; label: string }> = [
  { multiplier: 8, label: "8x1" },
  { multiplier: 4, label: "4x1" },
  { multiplier: 3, label: "3x1" },
  { multiplier: 2, label: "2x1" },
  { multiplier: 1, label: "1x1" },
  { multiplier: 1 / 2, label: "1x2" },
  { multiplier: 1 / 3, label: "1x3" },
  { multiplier: 1 / 4, label: "1x4" },
  { multiplier: 1 / 8, label: "1x8" },
];

export const GANN_BOX_RATIOS: readonly number[] = [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1];

/** Gann fan rays from p0, where the vector p0→p1 defines the 1x1 angle. Rays are clipped to the chart box. */
export function gannFanRays(p0: Pt, p1: Pt, W: number, H: number): GannFanRay[] {
  const dx = p1.x - p0.x;
  const dy = p1.y - p0.y;
  if (Math.hypot(dx, dy) < 1e-6 || Math.abs(dx) < 1e-6) return [];
  const baseSlope = dy / dx;
  const dir = dx >= 0 ? 1 : -1;
  const rays: GannFanRay[] = [];
  for (const { multiplier, label } of GANN_FAN_RATIOS) {
    const slope = baseSlope * multiplier;
    const end = { x: p0.x + dir * 1e5, y: p0.y + slope * dir * 1e5 };
    const t = clipLineT(p0, end, W, H, 0, 1e6);
    if (!t) continue;
    rays.push({
      multiplier,
      label,
      a: { x: p0.x + (end.x - p0.x) * t[0], y: p0.y + (end.y - p0.y) * t[0] },
      b: { x: p0.x + (end.x - p0.x) * t[1], y: p0.y + (end.y - p0.y) * t[1] },
    });
  }
  return rays;
}

/** Smooth SVG path through every point using midpoint quadratic segments. */
export function smoothPath(points: Pt[]): string {
  if (points.length === 0) return "";
  const first = points[0]!;
  if (points.length === 1) return `M ${first.x} ${first.y}`;
  if (points.length === 2) return `M ${points[0]!.x} ${points[0]!.y} L ${points[1]!.x} ${points[1]!.y}`;
  let d = `M ${first.x} ${first.y}`;
  for (let i = 1; i < points.length - 1; i++) {
    const current = points[i]!;
    const next = points[i + 1]!;
    const mid = { x: (current.x + next.x) / 2, y: (current.y + next.y) / 2 };
    d += ` Q ${current.x} ${current.y} ${mid.x} ${mid.y}`;
  }
  const last = points[points.length - 1]!;
  d += ` L ${last.x} ${last.y}`;
  return d;
}

/** SVG arc path from p0 to p2 that passes through p1, falling back to a polyline when collinear. */
export function arcThroughPoints(p0: Pt, p1: Pt, p2: Pt): string {
  const circle = circleFromThreePoints(p0, p1, p2);
  if (!circle) return `M ${p0.x} ${p0.y} L ${p1.x} ${p1.y} L ${p2.x} ${p2.y}`;
  const a0 = Math.atan2(p0.y - circle.cy, p0.x - circle.cx);
  const a1 = Math.atan2(p1.y - circle.cy, p1.x - circle.cx);
  const a2 = Math.atan2(p2.y - circle.cy, p2.x - circle.cx);
  const norm = (a: number) => ((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  const cwTotal = norm(a2 - a0);
  const cwMid = norm(a1 - a0);
  const sweep = cwMid <= cwTotal ? 1 : 0;
  const largeArc = sweep ? (cwTotal > Math.PI ? 1 : 0) : Math.PI * 2 - cwTotal > Math.PI ? 1 : 0;
  return `M ${p0.x} ${p0.y} A ${circle.r} ${circle.r} 0 ${largeArc} ${sweep} ${p2.x} ${p2.y}`;
}

