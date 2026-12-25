import { createElement, Fragment, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { renderDrawingShape, type ShapeCtx } from "./drawing-shapes";
import { defaultDrawingColor, getChartPalette } from "./palette";
import { DRAWING_TOOLS, type Drawing, type DrawingKind, type DrawingPoint } from "@/store/chart";

const pal = getChartPalette("dark");
const W = 900;
const H = 520;
const T0 = 1_700_000_000;
const STEP = 3600;
const candles = Array.from({ length: 40 }, (_, i) => ({
  time: T0 + i * STEP,
  open: 100 + i * 0.5,
  high: 101.2 + i * 0.5,
  low: 98.8 + i * 0.5,
  close: 100.4 + i * 0.5,
  volume: 10 + i,
}));

function xOfTime(time: number): number {
  const i = (time - T0) / STEP;
  return 70 + (i / 39) * (W - 130);
}
function yOfPrice(price: number): number {
  return H - 50 - (price - 95) * 3.2;
}

function makePoints(count: number): { points: DrawingPoint[]; px: Array<{ x: number; y: number; price: number; time: number }> } {
  const n = count > 0 ? count : 4;
  const points: DrawingPoint[] = [];
  for (let k = 0; k < n; k++) {
    const idx = Math.min(39, 3 + k * Math.max(2, Math.floor(36 / Math.max(1, n - 1))));
    points.push({ time: candles[idx]!.time, price: candles[idx]!.close });
  }
  const px = points.map((p) => ({ x: xOfTime(p.time), y: yOfPrice(p.price), price: p.price, time: p.time }));
  return { points, px };
}

const baseCtx: Omit<ShapeCtx, "onShapePointerDown"> = {
  W,
  H,
  cursorMode: false,
  selected: false,
  palette: pal,
  rr: 2,
  barsBetween: (t0, t1) => Math.round(Math.abs(t1 - t0) / STEP),
  allCandles: candles,
  toX: xOfTime,
  toY: yOfPrice,
};

function markup(node: ReactNode): string {
  return renderToStaticMarkup(createElement(Fragment, null, node));
}

function renderFor(kind: DrawingKind, selected = false): string {
  const meta = DRAWING_TOOLS.find((t) => t.kind === kind)!;
  const { points, px } = makePoints(meta.points);
  const drawing: Drawing = {
    id: `d-${kind}`,
    kind,
    points,
    color: defaultDrawingColor(kind, pal),
    width: 1.6,
    lineStyle: "solid",
    text: kind === "icon" ? "◉" : undefined,
    createdAt: "",
  };
  const node = renderDrawingShape(drawing, px, {
    ...baseCtx,
    selected,
    onShapePointerDown: () => {},
  });
  return markup(node);
}

describe("drawing tool renderers", () => {
  it.each(DRAWING_TOOLS.map((t) => [t.kind, t.label] as const))("renders %s (%s) without NaN geometry", (kind) => {
    const html = renderFor(kind);
    expect(html.length).toBeGreaterThan(0);
    expect(html).not.toContain("NaN");
    expect(html).not.toContain("Infinity");
    // Every rect/polygon must declare a fill (or transparent hit area) so none falls back to SVG's default black.
    expect(html).not.toMatch(/<(?:rect|polygon)(?![^>]*\bfill=)/);
  });

  it("renders selected state for every tool without throwing", () => {
    for (const tool of DRAWING_TOOLS) {
      expect(renderFor(tool.kind, true).length).toBeGreaterThan(0);
    }
  });

  it("uses real candle data for regression, anchored VWAP and volume profile tools", () => {
    expect(renderFor("regressionTrend")).toContain("polyline");
    expect(renderFor("anchoredVwap")).toContain("VWAP");
    expect(renderFor("fixedRangeVolumeProfile")).toContain("VP");
    expect(renderFor("anchoredVolumeProfile")).toContain("VP");
  });

  it("reports unavailable VWAP honestly when the anchor has no volume", () => {
    const meta = DRAWING_TOOLS.find((t) => t.kind === "anchoredVwap")!;
    const { points, px } = makePoints(meta.points);
    const volumeLess = candles.map((c) => ({ ...c, volume: 0 }));
    const drawing: Drawing = { id: "vwap", kind: "anchoredVwap", points, color: pal.accent, width: 1.4, createdAt: "" };
    const html = markup(renderDrawingShape(drawing, px, { ...baseCtx, allCandles: volumeLess, onShapePointerDown: () => {} }));
    expect(html).toContain("no volume data");
  });

  it("renders SLK Long / Short pills, stats and price tags for positions", () => {
    const points: DrawingPoint[] = [
      { time: candles[5]!.time, price: 1.0722 },
      { time: candles[25]!.time, price: 1.06982 },
    ];
    const px = points.map((p) => ({ x: xOfTime(p.time), y: yOfPrice(p.price), price: p.price, time: p.time }));
    const long: Drawing = { id: "pos", kind: "long", points, color: pal.accent, width: 1, extra: { rr: 1 }, createdAt: "" };
    const ctx = { ...baseCtx, rr: 1, selected: true, currentPrice: 1.06988, pipSize: 0.0001, onShapePointerDown: () => {} };
    const html = markup(renderDrawingShape(long, px, ctx));
    expect(html).toContain("Target: 0.00238 (0.222%) 23.8 pips, Amount: 1250");
    expect(html).toContain("Stop: 0.00238 (0.222%) 23.8 pips, Amount: 750");
    expect(html).toContain("Open PnL: −0.00232, Qty: 1.05");
    expect(html).toContain("Risk/reward ratio: 1");
    expect(html).toContain("1.07458");

    // Unselected positions stay clean: no pills or stats box.
    const plain = markup(renderDrawingShape(long, px, { ...ctx, selected: false }));
    expect(plain).not.toContain("Open PnL");
    expect(plain).not.toContain("Target:");

    const shortPoints: DrawingPoint[] = [points[0]!, { ...points[1]!, price: 1.0745 }];
    const shortPx = shortPoints.map((p) => ({ x: xOfTime(p.time), y: yOfPrice(p.price), price: p.price, time: p.time }));
    const short: Drawing = { ...long, id: "short", kind: "short", points: shortPoints };
    const shortHtml = markup(renderDrawingShape(short, shortPx, { ...ctx, currentPrice: 1.0722 }));
    expect(shortHtml).toContain("Stop: 0.0023 (0.215%) 23.0 pips, Amount: 750");
  });

  it("renders icon markers with the chosen glyph", () => {
    const meta = DRAWING_TOOLS.find((t) => t.kind === "icon")!;
    const { points, px } = makePoints(meta.points);
    const drawing: Drawing = { id: "icon", kind: "icon", points, color: pal.accent, width: 1.4, text: "▲", createdAt: "" };
    const html = markup(renderDrawingShape(drawing, px, { ...baseCtx, onShapePointerDown: () => {} }));
    expect(html).toContain("▲");
  });
});
