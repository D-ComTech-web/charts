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
