import { describe, expect, it } from "vitest";
import {
  abcdRatios,
  clipLineT,
  dashArray,
  dateRangeStats,
  ellipseBox,
  fibChannelLines,
  fibTimeLines,
  pitchforkRays,
  priceRangeStats,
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
