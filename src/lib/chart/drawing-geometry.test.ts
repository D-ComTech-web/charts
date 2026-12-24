import { describe, expect, it } from "vitest";
import type { Candle } from "@/lib/types";
import {
  arcThroughPoints,
  boundsFromPoints,
  clampCandleIndex,
  clampUnit,
  clipSegment,
  dashArrayFor,
  drawingPixelBounds,
  extendToX,
  gannFanRayEnd,
  gannSquareRect,
  linearRegressionChannel,
  moveAnchor,
  nearestCandleIndex,
  nearestOhlcPrice,
  normalizeLineStyle,
  pitchforkGeometry,
  rectsIntersect,
  rotatedRectCorners,
  snapPriceToCandle,
  translateBodyPoints,
  trendAngleDegrees,
} from "./drawing-geometry";

function candles(count: number, startTime = 1_700_000_000, step = 3600): Candle[] {
  return Array.from({ length: count }, (_, i) => ({
    time: startTime + i * step,
    open: 100 + i,
    high: 102 + i,
    low: 99 + i,
    close: 101 + i * 0.5,
    volume: 10,
  }));
}

describe("candle helpers", () => {
  const list = candles(5);

  it("finds the nearest candle index", () => {
    expect(nearestCandleIndex([], 0)).toBe(-1);
    expect(nearestCandleIndex(list, list[0]!.time)).toBe(0);
    expect(nearestCandleIndex(list, list[2]!.time + 60)).toBe(2);
    expect(nearestCandleIndex(list, list[4]!.time + 10000)).toBe(4);
    expect(nearestCandleIndex(list, list[1]!.time - 10000)).toBe(0);
  });

  it("clamps candle indexes into range", () => {
    expect(clampCandleIndex(list, -4)).toBe(0);
    expect(clampCandleIndex(list, 99)).toBe(4);
    expect(clampCandleIndex(list, 2.4)).toBe(2);
    expect(clampCandleIndex([], 5)).toBe(0);
  });

  it("snaps prices to the nearest OHLC value only when magnet is on", () => {
    const candle = { time: 1, open: 100, high: 110, low: 90, close: 105, volume: 1 };
    expect(nearestOhlcPrice(candle, 108)).toBe(110);
    expect(nearestOhlcPrice(candle, 91)).toBe(90);
    expect(snapPriceToCandle(candle, 108, true)).toBe(110);
    expect(snapPriceToCandle(candle, 108, false)).toBe(108);
    expect(snapPriceToCandle(null, 108, true)).toBe(108);
  });
});

describe("drag math", () => {
  const list = candles(20);
  const t0 = list[5]!.time;
  const t1 = list[10]!.time;

  it("moves two-point studies by bar and price deltas", () => {
    const origin = [
      { time: t0, price: 105 },
      { time: t1, price: 110 },
    ];
    const moved = translateBodyPoints("trend", origin, { time: t0, price: 100 }, { time: list[7]!.time, price: 103 }, list);
    expect(moved[0]).toEqual({ time: list[7]!.time, price: 108 });
    expect(moved[1]).toEqual({ time: list[12]!.time, price: 113 });
  });

  it("moves horizontal lines only in price and vertical lines only in time", () => {
    const horizontal = translateBodyPoints("horizontal", [{ time: t0, price: 105 }], { time: t0, price: 100 }, { time: list[9]!.time, price: 104 }, list);
    expect(horizontal[0]).toEqual({ time: t0, price: 109 });

    const vertical = translateBodyPoints("vertical", [{ time: t0, price: 105 }], { time: t0, price: 100 }, { time: list[9]!.time, price: 130 }, list);
    expect(vertical[0]).toEqual({ time: list[9]!.time, price: 105 });
  });

  it("clamps dragged anchors to the available candle range", () => {
    const moved = translateBodyPoints("trend", [{ time: list[18]!.time, price: 100 }], { time: list[18]!.time, price: 100 }, { time: list[19]!.time, price: 100 }, list);
    expect(moved[0]!.time).toBe(list[19]!.time);
  });

  it("moves a single anchor without touching the rest", () => {
    const points = [
      { time: t0, price: 100 },
      { time: t1, price: 110 },
      { time: t1 + 3600, price: 120 },
    ];
    const next = moveAnchor(points, 1, { time: t1 + 7200, price: 115 });
    expect(next[0]).toEqual(points[0]);
    expect(next[1]).toEqual({ time: t1 + 7200, price: 115 });
    expect(next[2]).toEqual(points[2]);
  });
});

describe("line studies", () => {
  it("clips rays and extended lines to the viewport", () => {
    const ray = clipSegment({ x: 50, y: 50 }, { x: 100, y: 50 }, 400, 300, "ray");
    expect(ray).toEqual({ a: { x: 50, y: 50 }, b: { x: 400, y: 50 } });
    expect(clipSegment({ x: 50, y: 50 }, { x: 100, y: 50 }, 400, 300, "segment")).toEqual({ a: { x: 50, y: 50 }, b: { x: 100, y: 50 } });
    const ext = clipSegment({ x: 100, y: 100 }, { x: 200, y: 200 }, 400, 300, "extended");
    expect(ext?.a.x).toBeCloseTo(0);
    expect(ext?.b.y).toBeCloseTo(300);
    expect(ext?.b.x).toBeCloseTo(300);
    expect(clipSegment({ x: 150, y: 400 }, { x: 160, y: 500 }, 400, 300, "ray")).toBeNull();
  });

  it("extends a line to a target x", () => {
    expect(extendToX({ x: 0, y: 0 }, { x: 10, y: 5 }, 100)).toEqual({ x: 100, y: 50 });
  });

  it("measures trend angles with price up as positive", () => {
    expect(trendAngleDegrees({ x: 0, y: 100 }, { x: 100, y: 100 })).toBeCloseTo(0);
    expect(trendAngleDegrees({ x: 0, y: 100 }, { x: 100, y: 0 })).toBeCloseTo(45);
    expect(trendAngleDegrees({ x: 0, y: 100 }, { x: 100, y: 200 })).toBeCloseTo(-45);
  });

  it("builds rotated rectangle corners from a base edge and height point", () => {
    const c = rotatedRectCorners({ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 0, y: -40 });
    expect(c.base0).toEqual({ x: 0, y: 0 });
    expect(c.base1).toEqual({ x: 100, y: 0 });
    expect(c.top0).toEqual({ x: 0, y: -40 });
    expect(c.top1).toEqual({ x: 100, y: -40 });
  });

  it("computes pitchfork variants", () => {
    const p0 = { x: 0, y: 100 };
    const p1 = { x: 50, y: 50 };
    const p2 = { x: 100, y: 100 };
    const original = pitchforkGeometry(p0, p1, p2, "pitchfork", 300);
    expect(original.median.from).toEqual(p0);
    expect(original.median.to.x).toBe(300);
    // Median target at x=300: origin (0,100) through midpoint (75,75) → slope (75-100)/75 = -1/3 → y = 0 at x=300.
    expect(original.median.to.y).toBeCloseTo(0);
    expect(original.prongs[0]!.from).toEqual(p1);
    // Prong parallel to the median through (50,50): 50 + (-1/3) × 250.
    expect(original.prongs[0]!.to.y).toBeCloseTo(50 - 250 / 3);

    const schiff = pitchforkGeometry(p0, p1, p2, "schiffPitchfork", 300);
    expect(schiff.median.from).toEqual({ x: 25, y: 75 });

    const modified = pitchforkGeometry(p0, p1, p2, "modifiedSchiffPitchfork", 300);
    expect(modified.median.from).toEqual({ x: 25, y: 100 });
  });

  it("fits a linear regression channel with symmetric sigma bands", () => {
    const linear: Candle[] = Array.from({ length: 10 }, (_, i) => ({
      time: 1000 + i * 60,
      open: 10 + i,
      high: 10 + i,
      low: 10 + i,
      close: 10 + i,
      volume: 1,
    }));
    const reg = linearRegressionChannel(linear, 1000, 1000 + 9 * 60, 1);
    expect(reg).not.toBeNull();
    expect(reg!.bars).toBe(10);
    expect(reg!.midStart).toBeCloseTo(10);
    expect(reg!.midEnd).toBeCloseTo(19);
    expect(reg!.slope).toBeCloseTo(1);
    expect(reg!.sigma).toBeCloseTo(0);

    const noisy = linear.map((c, i) => ({ ...c, close: c.close + (i % 2 === 0 ? 1 : -1) }));
    const banded = linearRegressionChannel(noisy, 1000, 1000 + 9 * 60, 1)!;
    expect(banded.sigma).toBeGreaterThan(0);
    expect(banded.upperStart - banded.midStart).toBeCloseTo(banded.sigma);
    expect(banded.midStart - banded.lowerStart).toBeCloseTo(banded.sigma);
    expect(linearRegressionChannel(linear, 1000, 1000)).toBeNull();
  });
});

describe("arcs, fib and gann helpers", () => {
  it("computes an arc passing through three points", () => {
    const arc = arcThroughPoints({ x: 0, y: 0 }, { x: 50, y: -50 }, { x: 100, y: 0 });
    expect(arc).not.toBeNull();
    expect(arc!.cx).toBeCloseTo(50);
    expect(arc!.cy).toBeCloseTo(0);
    expect(arc!.r).toBeCloseTo(50);
    expect(arc!.sweep).toBe(1);
    expect(arc!.largeArc).toBe(0);
    expect(arcThroughPoints({ x: 0, y: 0 }, { x: 50, y: 50 }, { x: 100, y: 100 })).toBeNull();
  });

  it("projects gann fan rays and squares", () => {
    const end = gannFanRayEnd({ x: 0, y: 100 }, { x: 100, y: 0 }, 1, 200);
    expect(end).toEqual({ x: 200, y: -100 });
    const half = gannFanRayEnd({ x: 0, y: 100 }, { x: 100, y: 0 }, 0.5, 200);
    expect(half.y).toBeCloseTo(0);
    expect(gannFanRayEnd({ x: 0, y: 100 }, { x: 100, y: 0 }, 8, 200).y).toBeCloseTo(-1500);
    const sq = gannSquareRect({ x: 10, y: 10 }, { x: 60, y: 40 });
    expect(sq.side).toBe(50);
    expect(sq).toMatchObject({ minX: 10, minY: 10, maxX: 60, maxY: 60 });
  });

  it("normalizes styles and clamps fill alpha", () => {
    expect(normalizeLineStyle("dotted")).toBe("dotted");
    expect(normalizeLineStyle("nope")).toBe("solid");
    expect(dashArrayFor("solid")).toBeUndefined();
    expect(dashArrayFor("dashed")).toBeTruthy();
    expect(clampUnit(4)).toBe(1);
    expect(clampUnit(-2)).toBe(0);
    expect(clampUnit(Number.NaN, 0.2)).toBe(0.2);
  });
});

describe("pixel bounds for selection", () => {
  it("builds bounds for marquee selection and detects intersections", () => {
    const bounds = drawingPixelBounds("trend", [{ x: 100, y: 100 }, { x: 200, y: 150 }], 800, 600);
    expect(bounds).toMatchObject({ minX: 94, maxX: 206, minY: 94, maxY: 156 });
    const box = boundsFromPoints({ x: 150, y: 120 }, { x: 300, y: 200 });
    expect(rectsIntersect(box, bounds!)).toBe(true);
    expect(rectsIntersect(boundsFromPoints({ x: 300, y: 300 }, { x: 320, y: 320 }), bounds!)).toBe(false);
  });

  it("extends bounds for horizontal, vertical, ray and circular drawings", () => {
    expect(drawingPixelBounds("horizontal", [{ x: 100, y: 200 }], 800, 600)).toMatchObject({ minX: 0, maxX: 800, minY: 194 });
    expect(drawingPixelBounds("vertical", [{ x: 100, y: 200 }], 800, 600)).toMatchObject({ minY: 0, maxY: 600 });
    expect(drawingPixelBounds("horizontalRay", [{ x: 100, y: 200 }], 800, 600)).toMatchObject({ minX: 94, maxX: 800 });
    const circle = drawingPixelBounds("circle", [{ x: 100, y: 100 }, { x: 130, y: 140 }], 800, 600);
    expect(circle!.maxX).toBeGreaterThan(100 + 40);
    expect(drawingPixelBounds("trend", [], 800, 600)).toBeNull();
  });
});
