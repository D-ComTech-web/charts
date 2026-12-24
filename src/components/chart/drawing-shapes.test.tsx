import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import type { Candle } from "@/lib/types";
import type { Drawing, DrawingKind, DrawingPoint } from "@/lib/chart/drawing-catalog";
import { DRAWING_TOOLS, drawingToolMeta } from "@/lib/chart/drawing-catalog";
import { renderDrawingShape, type PxPoint, type ShapeCtx } from "./drawing-shapes";
import { getChartPalette } from "./palette";

const pal = getChartPalette("dark");

const candles: Candle[] = Array.from({ length: 30 }, (_, i) => ({
  time: 1_700_000_000 + i * 3600,
  open: 100 + i * 0.4,
  high: 102 + i * 0.4,
  low: 98 + i * 0.4,
  close: 101 + i * 0.4 + (i % 3 === 0 ? 0.6 : -0.4),
  volume: 100 + i,
}));

const ctx: ShapeCtx = {
  W: 800,
  H: 500,
  cursorMode: false,
  selected: false,
  palette: pal,
  rr: 2,
  barsBetween: (a, b) => Math.max(1, Math.round(Math.abs(b - a) / 3600)),
  onShapePointerDown: () => {},
  candles,
  priceToY: (price) => 250 - (price - 100) * 4,
};

function anchorPoints(kind: DrawingKind): DrawingPoint[] {
  const meta = drawingToolMeta(kind);
  const count = meta.points === "variable" ? 5 : meta.points;
  return Array.from({ length: count }, (_, i) => ({
    time: candles[Math.min(candles.length - 1, 4 + i * 4)]!.time,
    price: 100 + ((i % 3) + 1) * 1.5 + i * 0.4,
  }));
}

function toPx(points: DrawingPoint[]): PxPoint[] {
  return points.map((p, i) => ({ x: 120 + i * 85, y: 110 + ((i * 37) % 190), price: p.price, time: p.time }));
}

function makeDrawing(kind: DrawingKind, overrides: Partial<Drawing> = {}): Drawing {
  return {
    id: `d-${kind}`,
    kind,
    points: anchorPoints(kind),
    color: "#2962ff",
    width: 1.6,
    text: "Sample",
    extra: kind === "arrowMarker" ? { arrowDir: "up" } : kind === "long" || kind === "short" || kind === "riskReward" ? { rr: 2 } : undefined,
    createdAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

const SHAPE_TAGS = /<(line|rect|circle|path|polygon|polyline|ellipse|text)\b/;

describe("renderDrawingShape — every tool renders visible geometry", () => {
  it.each(DRAWING_TOOLS.map((t) => t.kind))("%s renders non-empty SVG geometry", (kind) => {
    const drawing = makeDrawing(kind);
    const html = renderToString(<>{renderDrawingShape(drawing, toPx(drawing.points), ctx)}</>);
    expect(html.length).toBeGreaterThan(20);
    expect(html).toMatch(SHAPE_TAGS);
  });

  it.each(DRAWING_TOOLS.map((t) => t.kind))("%s renders a preview without hit targets", (kind) => {
    const drawing = makeDrawing(kind);
    const html = renderToString(
      <>
        {renderDrawingShape(drawing, toPx(drawing.points), { ...ctx, preview: true, cursorMode: true })}
      </>,
    );
    expect(html).toMatch(SHAPE_TAGS);
    expect(html).not.toContain('pointer-events="all"');
  });
});

describe("renderDrawingShape — styles and compatibility", () => {
  it("applies line style, fill opacity and text settings", () => {
    const drawing = makeDrawing("rect", { lineStyle: "dashed", fillOpacity: 0.5, color: "#ff0000", text: "Zone", textColor: "#00ff00", fontSize: 16 });
    const html = renderToString(<>{renderDrawingShape(drawing, toPx(drawing.points), ctx)}</>);
    expect(html).toContain('stroke-dasharray="7 4"');
    expect(html).toContain("rgba(255, 0, 0, 0.5)");
    expect(html).toContain('fill="#00ff00"');
    // Rect labels render at fontSize - 1.5 for hierarchy inside the shape.
    expect(html).toContain('font-size="14.5"');
    expect(html).toContain("Zone");
    const text = makeDrawing("text", { text: "Big note", fontSize: 20, textColor: "#00ff00" });
    const textHtml = renderToString(<>{renderDrawingShape(text, toPx(text.points), ctx)}</>);
    expect(textHtml).toContain('font-size="20"');
    expect(textHtml).toContain("Big note");
  });

  it("renders legacy two-point channels and fib extensions saved before Phase 2", () => {
    const channel = makeDrawing("channel", { points: anchorPoints("trend") });
    const fibExt = makeDrawing("fibExt", { points: anchorPoints("fib") });
    for (const d of [channel, fibExt]) {
      const html = renderToString(<>{renderDrawingShape(d, toPx(d.points), ctx)}</>);
      expect(html).toMatch(SHAPE_TAGS);
    }
  });

  it("exposes hit targets only in pointer/eraser mode", () => {
    const drawing = makeDrawing("trend");
    const interactive = renderToString(<>{renderDrawingShape(drawing, toPx(drawing.points), { ...ctx, cursorMode: true })}</>);
    const passive = renderToString(<>{renderDrawingShape(drawing, toPx(drawing.points), ctx)}</>);
    expect(interactive).toContain('pointer-events="stroke"');
    expect(passive).not.toContain('pointer-events="stroke"');
    const eraser = renderToString(<>{renderDrawingShape(drawing, toPx(drawing.points), { ...ctx, cursorMode: true, eraserMode: true })}</>);
    expect(eraser).toContain("cursor:cell");
  });

  it("uses the configured risk/reward for position tools and flags wrong-side stops", () => {
    const long = makeDrawing("long", {
      points: [
        { time: candles[3]!.time, price: 100 },
        { time: candles[6]!.time, price: 98 },
      ],
      extra: { rr: 3 },
    });
    const px = toPx(long.points);
    const html = renderToString(<>{renderDrawingShape(long, px, { ...ctx, rr: 3 })}</>);
    expect(html).toContain("R:R 3.00");
    expect(html).toContain("Target");
    // Stop above entry is flagged for long positions.
    const broken = makeDrawing("long", { points: [long.points[0]!, { time: long.points[1]!.time, price: 102 }] });
    const brokenHtml = renderToString(<>{renderDrawingShape(broken, toPx(broken.points), ctx)}</>);
    expect(brokenHtml).toContain("stop on wrong side");
  });

  it("keeps text drawings readable when the text is empty", () => {
    for (const kind of ["text", "note", "callout", "anchoredText", "priceLabel", "priceMarker", "arrowMarker"] as DrawingKind[]) {
      const d = makeDrawing(kind, { text: "" });
      const html = renderToString(<>{renderDrawingShape(d, toPx(d.points), ctx)}</>);
      expect(html).toMatch(SHAPE_TAGS);
    }
  });
});
