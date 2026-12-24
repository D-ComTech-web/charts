import type { Candle } from "@/lib/types";
import type { DrawingKind, DrawingLineStyle, DrawingPoint } from "./drawing-catalog";

export interface Pt {
  x: number;
  y: number;
}

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

// ---------------------------------------------------------------------------
// Candle-space helpers (shared by magnet snapping and drag translation)
// ---------------------------------------------------------------------------

/** Index of the candle nearest to `time` (binary search; -1 for an empty list). */
export function nearestCandleIndex(candles: Candle[], time: number): number {
  const n = candles.length;
  if (n === 0) return -1;
  let lo = 0;
  let hi = n - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (candles[mid]!.time < time) lo = mid + 1;
    else hi = mid;
  }
  if (lo > 0 && Math.abs(candles[lo - 1]!.time - time) <= Math.abs(candles[lo]!.time - time)) return lo - 1;
  return lo;
}

export function clampCandleIndex(candles: Candle[], index: number): number {
  if (candles.length === 0) return 0;
  return Math.max(0, Math.min(candles.length - 1, Math.round(index)));
}

export function nearestOhlcPrice(candle: Candle, price: number): number {
  const values = [candle.open, candle.high, candle.low, candle.close];
  let best = values[0]!;
  for (const v of values) if (Math.abs(v - price) < Math.abs(best - price)) best = v;
  return best;
}

/** Magnet mode snaps a raw price to the nearest OHLC value of the candle under the cursor. */
export function snapPriceToCandle(candle: Candle | null | undefined, price: number, magnet: boolean): number {
  if (!magnet || !candle || !Number.isFinite(price)) return price;
  return nearestOhlcPrice(candle, price);
}

export function nearestCandle(candles: Candle[], time: number): Candle | null {
  const idx = nearestCandleIndex(candles, time);
  return idx >= 0 ? candles[idx] ?? null : null;
}

// ---------------------------------------------------------------------------
// Drag / placement math
// ---------------------------------------------------------------------------

/**
 * Translates every anchor of a drawing by a bar offset and a price offset.
 * Horizontal lines only move in price; vertical lines and Fibonacci time zones
 * only move in time; everything else moves in both axes.
 */
export function translateBodyPoints(
  kind: DrawingKind,
  origin: DrawingPoint[],
  start: DrawingPoint,
  current: DrawingPoint,
  candles: Candle[],
): DrawingPoint[] {
  if (candles.length === 0) return origin.map((p) => ({ ...p }));
  const startIdx = nearestCandleIndex(candles, start.time);
  const curIdx = nearestCandleIndex(candles, current.time);
  const barDelta = curIdx - startIdx;
  const priceDelta = current.price - start.price;
  const priceOnly = kind === "horizontal" || kind === "horizontalRay" || kind === "priceLabel" || kind === "priceMarker" || kind === "arrowMarker" || kind === "note";
  const timeOnly = kind === "vertical" || kind === "dateRange" || kind === "fibTimeZones";
  return origin.map((point) => {
    let time = point.time;
    let price = point.price;
    if (!timeOnly) price = point.price + priceDelta;
    if (!priceOnly) {
      const idx = clampCandleIndex(candles, nearestCandleIndex(candles, point.time) + barDelta);
      time = candles[idx]!.time;
    }
    return { time, price };
  });
}

/** Moves a single anchor while keeping the rest of the drawing untouched. */
export function moveAnchor(points: DrawingPoint[], index: number, next: DrawingPoint): DrawingPoint[] {
  return points.map((p, i) => (i === index ? { ...next } : { ...p }));
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

export function normalizeLineStyle(value: unknown): DrawingLineStyle {
  return value === "dashed" || value === "dotted" ? value : "solid";
}

export function dashArrayFor(style: DrawingLineStyle | undefined): string | undefined {
  switch (style) {
    case "dashed":
      return "7 4";
    case "dotted":
      return "1.5 3.5";
    default:
      return undefined;
  }
}

export function clampUnit(value: number, fallback = 0.14): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(1, Math.max(0, value));
}

// ---------------------------------------------------------------------------
// Line clipping and angles
// ---------------------------------------------------------------------------

/** Clips an infinite/ray line to the [0,W]×[0,H] viewport and returns the parametric segment. */
export function clipSegment(
  p0: Pt,
  p1: Pt,
  W: number,
  H: number,
  mode: "segment" | "ray" | "extended",
): { a: Pt; b: Pt } | null {
  if (mode === "segment") return { a: { ...p0 }, b: { ...p1 } };
  const dx = p1.x - p0.x;
  const dy = p1.y - p0.y;
  let t0 = mode === "ray" ? 0 : -1e6;
  let t1 = 1e6;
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
  if (clip(-dx, p0.x) && clip(dx, W - p0.x) && clip(-dy, p0.y) && clip(dy, H - p0.y) && t0 <= t1) {
    return {
      a: { x: p0.x + dx * t0, y: p0.y + dy * t0 },
      b: { x: p0.x + dx * t1, y: p0.y + dy * t1 },
    };
  }
  return null;
}

/** End point of the ray from `origin` through `through` at the target x coordinate. */
export function extendToX(origin: Pt, through: Pt, xEnd: number): Pt {
  const dx = through.x - origin.x;
  if (Math.abs(dx) < 1e-9) return { x: origin.x, y: through.y };
  const t = (xEnd - origin.x) / dx;
  return { x: xEnd, y: origin.y + (through.y - origin.y) * t };
}

/** Angle in degrees between a horizontal ray to the right and the vector origin→point. */
export function trendAngleDegrees(origin: Pt, point: Pt): number {
  const dx = point.x - origin.x;
  const dy = point.y - origin.y;
  if (Math.abs(dx) < 1e-9 && Math.abs(dy) < 1e-9) return 0;
  return (Math.atan2(-dy, dx) * 180) / Math.PI;
}

// ---------------------------------------------------------------------------
// Composite geometry
// ---------------------------------------------------------------------------

export interface RotatedRectCorners {
  base0: Pt;
  base1: Pt;
  top1: Pt;
  top0: Pt;
}

/** Rectangle whose base edge is p0→p1 and whose height is the signed distance from p2 to that edge. */
export function rotatedRectCorners(p0: Pt, p1: Pt, p2: Pt): RotatedRectCorners {
  const dx = p1.x - p0.x;
  const dy = p1.y - p0.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return { base0: p0, base1: p1, top1: p1, top0: p0 };
  const nx = -dy / len;
  const ny = dx / len;
  const dist = (p2.x - p0.x) * nx + (p2.y - p0.y) * ny;
  const off = { x: nx * dist, y: ny * dist };
  return {
    base0: { ...p0 },
    base1: { ...p1 },
    top1: { x: p1.x + off.x, y: p1.y + off.y },
    top0: { x: p0.x + off.x, y: p0.y + off.y },
  };
}

export type PitchforkVariant = "pitchfork" | "schiffPitchfork" | "modifiedSchiffPitchfork";

export interface PitchforkGeometry {
  median: { from: Pt; to: Pt };
  prongs: Array<{ from: Pt; to: Pt }>;
}

/**
 * Pitchfork geometry in pixel space. The median line passes through the origin
 * and the midpoint of the two reaction points; prongs are parallel lines
 * through each reaction point. Schiff moves the origin to the P0/P1 midpoint,
 * Modified Schiff only moves it halfway in time.
 */
export function pitchforkGeometry(p0: Pt, p1: Pt, p2: Pt, variant: PitchforkVariant, xEnd: number): PitchforkGeometry {
  const mid = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
  let origin: Pt = p0;
  if (variant === "schiffPitchfork") origin = { x: (p0.x + p1.x) / 2, y: (p0.y + p1.y) / 2 };
  if (variant === "modifiedSchiffPitchfork") origin = { x: (p0.x + p1.x) / 2, y: p0.y };
  const dx = mid.x - origin.x;
  const dy = mid.y - origin.y;
  const medianTo = Math.abs(dx) < 1e-9 ? { x: origin.x, y: xEnd > origin.x ? mid.y : origin.y } : extendToX(origin, mid, xEnd);
  const prong = (from: Pt) => {
    if (Math.abs(dx) < 1e-9) return { from, to: { x: from.x, y: from.y + dy } };
    // Parallel to the median: same slope, anchored at the reaction point.
    const t = (xEnd - from.x) / dx;
    return { from, to: { x: xEnd, y: from.y + dy * t } };
  };
  return { median: { from: origin, to: medianTo }, prongs: [prong(p1), prong(p2)] };
}

export interface RegressionChannel {
  timeStart: number;
  timeEnd: number;
  midStart: number;
  midEnd: number;
  upperStart: number;
  upperEnd: number;
  lowerStart: number;
  lowerEnd: number;
  sigma: number;
  slope: number;
  bars: number;
}

/**
 * Least-squares regression over candle closes between two anchor times.
 * Bands sit at ±`mult` standard deviations of the residuals.
 */
export function linearRegressionChannel(
  candles: Candle[],
  timeA: number,
  timeB: number,
  mult = 1,
): RegressionChannel | null {
  const lo = Math.min(timeA, timeB);
  const hi = Math.max(timeA, timeB);
  const selected = candles.filter((c) => c.time >= lo && c.time <= hi);
  if (selected.length < 2) return null;
  const n = selected.length;
  const meanX = (n - 1) / 2;
  const meanY = selected.reduce((s, c) => s + c.close, 0) / n;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    num += (i - meanX) * (selected[i]!.close - meanY);
    den += (i - meanX) ** 2;
  }
  const slope = den === 0 ? 0 : num / den;
  const intercept = meanY - slope * meanX;
  let variance = 0;
  for (let i = 0; i < n; i++) {
    const predicted = intercept + slope * i;
    variance += (selected[i]!.close - predicted) ** 2;
  }
  const sigma = Math.sqrt(variance / n);
  const midStart = intercept;
  const midEnd = intercept + slope * (n - 1);
  return {
    timeStart: selected[0]!.time,
    timeEnd: selected[n - 1]!.time,
    midStart,
    midEnd,
    upperStart: midStart + mult * sigma,
    upperEnd: midEnd + mult * sigma,
    lowerStart: midStart - mult * sigma,
    lowerEnd: midEnd - mult * sigma,
    sigma,
    slope,
    bars: n,
  };
}

// ---------------------------------------------------------------------------
// Fib / Gann level sets
// ---------------------------------------------------------------------------

export const FIB_RETRACEMENT_LEVELS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
export const FIB_EXTENSION_LEVELS = [0, 0.618, 1, 1.272, 1.618, 2, 2.618];
export const FIB_TIME_LEVELS = [0, 1, 2, 3, 5, 8, 13, 21];
export const GANN_FAN_RATIOS: Array<{ label: string; multiplier: number }> = [
  { label: "8×1", multiplier: 1 / 8 },
  { label: "4×1", multiplier: 1 / 4 },
  { label: "3×1", multiplier: 1 / 3 },
  { label: "2×1", multiplier: 1 / 2 },
  { label: "1×1", multiplier: 1 },
  { label: "1×2", multiplier: 2 },
  { label: "1×3", multiplier: 3 },
  { label: "1×4", multiplier: 4 },
  { label: "1×8", multiplier: 8 },
];
export const GANN_DIVISIONS = [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1];

/** Ray end point for a Gann fan angle, clipped to xEnd. 1×1 uses the direction p1-p0. */
export function gannFanRayEnd(origin: Pt, anchor: Pt, multiplier: number, xEnd: number): Pt {
  const dx = anchor.x - origin.x;
  if (Math.abs(dx) < 1e-9) return { x: origin.x, y: anchor.y };
  const slope = (anchor.y - origin.y) / dx;
  const x = xEnd >= origin.x ? xEnd : origin.x + dx;
  return { x, y: origin.y + slope * multiplier * (x - origin.x) };
}

/** Gann square bounds anchored at p0 with side length |p1-p0| along both axes. */
export function gannSquareRect(p0: Pt, p1: Pt): Bounds & { side: number } {
  const side = Math.max(Math.abs(p1.x - p0.x), Math.abs(p1.y - p0.y));
  const dirX = p1.x >= p0.x ? 1 : -1;
  const dirY = p1.y >= p0.y ? 1 : -1;
  const minX = dirX > 0 ? p0.x : p0.x - side;
  const minY = dirY > 0 ? p0.y : p0.y - side;
  return { minX, minY, maxX: minX + side, maxY: minY + side, side };
}

// ---------------------------------------------------------------------------
// Arc through three points
// ---------------------------------------------------------------------------

export interface ArcGeometry {
  cx: number;
  cy: number;
  r: number;
  largeArc: 0 | 1;
  sweep: 0 | 1;
}

/** Circle arc passing through p0 → p1 → p2. Returns null when the points are collinear. */
export function arcThroughPoints(p0: Pt, p1: Pt, p2: Pt): ArcGeometry | null {
  const d = 2 * (p0.x * (p1.y - p2.y) + p1.x * (p2.y - p0.y) + p2.x * (p0.y - p1.y));
  if (Math.abs(d) < 1e-6) return null;
  const s0 = p0.x * p0.x + p0.y * p0.y;
  const s1 = p1.x * p1.x + p1.y * p1.y;
  const s2 = p2.x * p2.x + p2.y * p2.y;
  const cx = (s0 * (p1.y - p2.y) + s1 * (p2.y - p0.y) + s2 * (p0.y - p1.y)) / d;
  const cy = (s0 * (p2.x - p1.x) + s1 * (p0.x - p2.x) + s2 * (p1.x - p0.x)) / d;
  const r = Math.hypot(p0.x - cx, p0.y - cy);
  const norm = (a: number) => ((a % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  const a0 = Math.atan2(p0.y - cy, p0.x - cx);
  const a1 = Math.atan2(p1.y - cy, p1.x - cx);
  const a2 = Math.atan2(p2.y - cy, p2.x - cx);
  const ccwToEnd = norm(a2 - a0);
  const ccwToMid = norm(a1 - a0);
  if (ccwToMid <= ccwToEnd) {
    return { cx, cy, r, largeArc: ccwToEnd > Math.PI ? 1 : 0, sweep: 1 };
  }
  const cwToEnd = norm(a0 - a2);
  return { cx, cy, r, largeArc: cwToEnd > Math.PI ? 1 : 0, sweep: 0 };
}

// ---------------------------------------------------------------------------
// Screen-space bounding boxes (marquee selection)
// ---------------------------------------------------------------------------

const EXTENDS_RIGHT: DrawingKind[] = [
  "ray",
  "horizontalRay",
  "extended",
  "fib",
  "fibExt",
  "fibChannel",
  "fibFan",
  "fibArcs",
  "fibCircles",
  "fibSpiral",
  "gannFan",
  "pitchfork",
  "schiffPitchfork",
  "modifiedSchiffPitchfork",
  "regressionChannel",
  "trianglePattern",
  "headShoulders",
  "inverseHeadShoulders",
  "callout",
  "infoLine",
];

/** Approximate pixel bounds for selecting/erasing a drawing in a marquee. */
export function drawingPixelBounds(
  kind: DrawingKind,
  points: Array<Pt & { price?: number }>,
  W: number,
  H: number,
  rr = 2,
): Bounds | null {
  if (points.length === 0) return null;
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  let minX = Math.min(...xs);
  let maxX = Math.max(...xs);
  let minY = Math.min(...ys);
  let maxY = Math.max(...ys);
  const pad = 6;
  if (kind === "horizontal" || kind === "priceLabel") {
    minX = 0;
    maxX = W;
  } else if (kind === "vertical") {
    minY = 0;
    maxY = H;
  } else if (kind === "horizontalRay") {
    minX = points[0]!.x;
    maxX = W;
  } else if (EXTENDS_RIGHT.includes(kind)) {
    maxX = W;
  }
  if ((kind === "long" || kind === "short" || kind === "riskReward") && points.length >= 2) {
    const p0 = points[0]!;
    const p1 = points[1]!;
    const isLong = kind === "short" ? p1.price! > p0.price! : p1.price! < p0.price!;
    const riskPx = Math.abs(p1.y - p0.y);
    const targetY = kind === "riskReward" ? (isLong ? p0.y - rr * riskPx : p0.y + rr * riskPx) : isLong ? p0.y - rr * riskPx : p0.y + rr * riskPx;
    minY = Math.min(minY, targetY);
    maxY = Math.max(maxY, targetY);
  }
  if (kind === "circle" || kind === "ellipse" || kind === "fibArcs" || kind === "fibCircles") {
    const p0 = points[0]!;
    const p1 = points[1]!;
    const r = Math.hypot(p1.x - p0.x, p1.y - p0.y);
    const rx = kind === "ellipse" ? Math.abs(p1.x - p0.x) : Math.max(r, 1);
    const ry = kind === "ellipse" ? Math.abs(p1.y - p0.y) : Math.max(r, 1);
    minX = p0.x - rx;
    maxX = p0.x + rx;
    minY = p0.y - ry;
    maxY = p0.y + ry;
  }
  if (kind === "fibTimeZones" && points.length >= 2) {
    const span = points[1]!.x - points[0]!.x;
    maxX = Math.max(maxX, points[0]!.x + span * FIB_TIME_LEVELS[FIB_TIME_LEVELS.length - 1]!);
  }
  return {
    minX: Math.max(0, minX - pad),
    maxX: Math.min(W, maxX + pad),
    minY: Math.max(0, minY - pad),
    maxY: Math.min(H, maxY + pad),
  };
}

export function rectsIntersect(a: Bounds, b: Bounds): boolean {
  return a.minX <= b.maxX && a.maxX >= b.minX && a.minY <= b.maxY && a.maxY >= b.minY;
}

export function boundsFromPoints(a: Pt, b: Pt): Bounds {
  return {
    minX: Math.min(a.x, b.x),
    minY: Math.min(a.y, b.y),
    maxX: Math.max(a.x, b.x),
    maxY: Math.max(a.y, b.y),
  };
}
