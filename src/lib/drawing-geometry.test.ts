import { describe, expect, it } from "vitest";
import {
  abcdRatios,
  anchoredVwapSeries,
  arcThroughPoints,
  circleFromThreePoints,
  clipLineT,
  dashArray,
  dateRangeStats,
  ellipseBox,
  fibChannelLines,
  fibTimeLines,
  gannFanRays,
  linearRegression,
  pitchforkRays,
  priceRangeStats,
  smoothPath,
} from "./drawing-geometry";

describe("dashArray", () => {
  it("maps line styles to SVG dash patterns", () => {
    expect(dashArray("solid")).toBeUndefined();
    expect(dashArray(undefined)).toBeUndefined();
    expect(dashArray("dashed")).toBe("7 5");
    expect(dashArray("dotted")).toBe("1.5 4");
  });
});

describe("clipLineT", () => {
  it("clips a diagonal line to the chart bounds", () => {
    // The line through (50,50) and (150,150) enters the 100×100 box at its corner (t = -0.5) and exits at t = 0.5.
    const t = clipLineT({ x: 50, y: 50 }, { x: 150, y: 150 }, 100, 100, -Infinity, Infinity);
    expect(t).not.toBeNull();
    expect(t![0]).toBeCloseTo(-0.5);
    expect(t![1]).toBeCloseTo(0.5);
  });

  it("returns null when the line misses the box", () => {
    expect(clipLineT({ x: 200, y: -50 }, { x: 200, y: 150 }, 100, 100, -Infinity, Infinity)).toBeNull();
  });
});

describe("ellipseBox", () => {
  it("computes centre and radii from opposite corners in any order", () => {
    expect(ellipseBox({ x: 10, y: 40 }, { x: 110, y: 0 })).toEqual({ cx: 60, cy: 20, rx: 50, ry: 20 });
  });
});

describe("pitchforkRays", () => {
  it("draws a vertical median through the midpoint with parallel tines", () => {
    const out = pitchforkRays({ x: 100, y: 100 }, { x: 80, y: 200 }, { x: 120, y: 200 }, 400, 300);
    expect(out.mid).toEqual({ x: 100, y: 200 });
    expect(out.median?.a.x).toBeCloseTo(100);
    expect(out.median?.a.y).toBeCloseTo(100);
    expect(out.median?.b.y).toBeGreaterThan(250);
    expect(out.upper?.a.x).toBeCloseTo(80);
    expect(out.lower?.a.x).toBeCloseTo(120);
  });

  it("returns empty rays when the pivot equals the midpoint", () => {
    const out = pitchforkRays({ x: 10, y: 10 }, { x: 10, y: 0 }, { x: 10, y: 20 }, 400, 300);
    expect(out.median).toBeNull();
    expect(out.upper).toBeNull();
    expect(out.lower).toBeNull();
  });
});

describe("fibChannelLines", () => {
  it("offsets the baseline by each ratio towards the width point", () => {
    const lines = fibChannelLines({ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 0, y: 50 });
    expect(lines).toHaveLength(7);
    const half = lines.find((l) => l.ratio === 0.5)!;
    expect(half.a).toEqual({ x: 0, y: 25 });
    expect(half.b).toEqual({ x: 100, y: 25 });
    const full = lines.find((l) => l.ratio === 1)!;
    expect(full.a).toEqual({ x: 0, y: 50 });
    expect(full.b).toEqual({ x: 100, y: 50 });
  });
});

describe("fibTimeLines", () => {
  it("places lines at Fibonacci multiples of the anchor unit", () => {
    const lines = fibTimeLines(10, 20);
    expect(lines.find((l) => l.step === 0)?.x).toBe(10);
    expect(lines.find((l) => l.step === 1)?.x).toBe(20);
    expect(lines.find((l) => l.step === 3)?.x).toBe(40);
    expect(lines.find((l) => l.step === 5)?.x).toBe(60);
    expect(lines.find((l) => l.step === 8)?.x).toBe(90);
  });
});

describe("priceRangeStats", () => {
  it("measures difference and percentage change", () => {
    expect(priceRangeStats(100, 110)).toEqual({ diff: 10, absDiff: 10, pct: 10 });
    const down = priceRangeStats(200, 150);
    expect(down.diff).toBe(-50);
    expect(down.absDiff).toBe(50);
    expect(down.pct).toBe(-25);
  });

  it("omits percentage when the start price is zero", () => {
    expect(priceRangeStats(0, 10).pct).toBeNull();
  });
});

describe("dateRangeStats", () => {
  it("reports absolute duration in seconds, days and bars", () => {
    const out = dateRangeStats(1_000, 1_000 + 86400 * 3, -12);
    expect(out.days).toBeCloseTo(3);
    expect(out.seconds).toBe(86400 * 3);
    expect(out.bars).toBe(12);
  });
});

describe("abcdRatios", () => {
  it("computes BC retracement and CD extension relative to AB", () => {
    expect(abcdRatios([100, 120, 110, 140])).toEqual({ bcRetracementPct: 50, cdExtensionPct: 150 });
  });

  it("returns nulls for incomplete patterns or a zero-length AB leg", () => {
    expect(abcdRatios([100, 120, 110])).toEqual({ bcRetracementPct: null, cdExtensionPct: null });
    expect(abcdRatios([100, 100, 110, 120])).toEqual({ bcRetracementPct: null, cdExtensionPct: null });
  });
});

describe("linearRegression", () => {
  it("fits a perfectly linear series with zero deviation", () => {
    const fit = linearRegression([2, 4, 6, 8]);
    expect(fit).not.toBeNull();
    expect(fit!.slope).toBeCloseTo(2, 10);
    expect(fit!.intercept).toBeCloseTo(2, 10);
    expect(fit!.stdDev).toBeCloseTo(0, 10);
  });

  it("least-squares fits noisy data and reports residual deviation", () => {
    const fit = linearRegression([1, 2, 4])!;
    expect(fit.slope).toBeCloseTo(1.5, 10);
    expect(fit.intercept).toBeCloseTo(5 / 6, 10);
    expect(fit.stdDev).toBeGreaterThan(0.2);
    expect(fit.stdDev).toBeLessThan(0.5);
  });

  it("returns null for fewer than two points", () => {
    expect(linearRegression([1])).toBeNull();
    expect(linearRegression([])).toBeNull();
  });
});

describe("anchoredVwapSeries", () => {
  const candles = [
    { time: 0, open: 10, high: 10, low: 10, close: 10, volume: 1 },
    { time: 60, open: 20, high: 20, low: 20, close: 20, volume: 3 },
    { time: 120, open: 30, high: 30, low: 30, close: 30, volume: 0 },
  ];

  it("accumulates from the anchor bar only", () => {
    const anchoredAt60 = anchoredVwapSeries(candles, 60);
    expect(anchoredAt60).toEqual([
      { time: 60, value: 20 },
      { time: 120, value: 20 },
    ]);
    const fromStart = anchoredVwapSeries(candles, 0);
    expect(fromStart[0]).toEqual({ time: 0, value: 10 });
    expect(fromStart[1]!.value).toBeCloseTo((10 * 1 + 20 * 3) / 4, 10);
    expect(fromStart[2]!.value).toBeCloseTo((10 * 1 + 20 * 3) / 4, 10);
  });

  it("returns an empty series when there is no volume (no fabricated VWAP)", () => {
    const zero = candles.map((c) => ({ ...c, volume: 0 }));
    expect(anchoredVwapSeries(zero, 0)).toEqual([]);
    expect(anchoredVwapSeries(candles, 500)).toEqual([]);
  });
});

describe("circleFromThreePoints / arcThroughPoints", () => {
  it("finds the circumcircle of three points on a unit circle", () => {
    const c = circleFromThreePoints({ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 0 });
    expect(c).not.toBeNull();
    expect(c!.cx).toBeCloseTo(1, 10);
    expect(c!.cy).toBeCloseTo(0, 10);
    expect(c!.r).toBeCloseTo(1, 10);
  });

  it("returns null for collinear points and falls back to a polyline", () => {
    expect(circleFromThreePoints({ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 2 })).toBeNull();
    expect(arcThroughPoints({ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 2 })).toBe("M 0 0 L 1 1 L 2 2");
    const arc = arcThroughPoints({ x: 0, y: 0 }, { x: 1, y: -1 }, { x: 2, y: 0 });
    expect(arc.startsWith("M 0 0 A 1 1 0 0 ")).toBe(true);
  });
});

describe("gannFanRays", () => {
  it("draws nine clipped rays anchored at the first point with the 1x1 through the second point", () => {
    const rays = gannFanRays({ x: 100, y: 100 }, { x: 200, y: 200 }, 2000, 2000);
    expect(rays).toHaveLength(9);
    expect(rays.map((r) => r.label)).toEqual(["8x1", "4x1", "3x1", "2x1", "1x1", "1x2", "1x3", "1x4", "1x8"]);
    for (const ray of rays) {
      expect(ray.a.x).toBeCloseTo(100, 6);
      expect(ray.a.y).toBeCloseTo(100, 6);
      expect(ray.b.x).toBeLessThanOrEqual(2000);
      expect(ray.b.y).toBeLessThanOrEqual(2000);
    }
    const slopeOf = (ray: { b: { x: number; y: number } }) => (ray.b.y - 100) / (ray.b.x - 100);
    expect(slopeOf(rays.find((r) => r.label === "1x1")!)).toBeCloseTo(1, 6);
    expect(slopeOf(rays.find((r) => r.label === "8x1")!)).toBeCloseTo(8, 6);
    expect(slopeOf(rays.find((r) => r.label === "1x8")!)).toBeCloseTo(0.125, 6);
  });

  it("returns no rays for degenerate anchors", () => {
    expect(gannFanRays({ x: 10, y: 10 }, { x: 10, y: 40 }, 600, 400)).toEqual([]);
  });
});

describe("smoothPath", () => {
  it("builds midpoint quadratic segments through the points", () => {
    expect(smoothPath([])).toBe("");
    expect(smoothPath([{ x: 1, y: 2 }])).toBe("M 1 2");
    expect(smoothPath([{ x: 0, y: 0 }, { x: 10, y: 0 }])).toBe("M 0 0 L 10 0");
    expect(smoothPath([{ x: 0, y: 0 }, { x: 10, y: 10 }, { x: 20, y: 0 }])).toBe("M 0 0 Q 10 10 15 5 L 20 0");
  });
});
