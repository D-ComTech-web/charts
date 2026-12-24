import { describe, expect, it } from "vitest";
import {
  CURSOR_TOOLS,
  DEFAULT_FAVORITE_TOOLS,
  DRAWING_GROUPS,
  DRAWING_TOOLS,
  defaultLineWidth,
  drawingToolMeta,
  groupOfTool,
  isCursorTool,
  isDrawingKind,
  resolveToolStyle,
  supportsFill,
  supportsText,
  toolPointCount,
  toolsInGroup,
  type DrawingKind,
} from "./drawing-catalog";

describe("drawing catalog", () => {
  it("lists every required tool group", () => {
    expect(DRAWING_GROUPS.map((g) => g.id)).toEqual(["lines", "fibonacci", "gann", "patterns", "positions", "shapes", "text"]);
    expect(CURSOR_TOOLS.map((t) => t.id)).toEqual(["pointer", "crosshair", "selection", "eraser"]);
    for (const group of DRAWING_GROUPS) expect(toolsInGroup(group.id).length).toBeGreaterThan(0);
  });

  it("has unique kinds with consistent metadata", () => {
    const kinds = DRAWING_TOOLS.map((t) => t.kind);
    expect(new Set(kinds).size).toBe(kinds.length);
    for (const meta of DRAWING_TOOLS) {
      expect(meta.label.length).toBeGreaterThan(2);
      expect(meta.hint.length).toBeGreaterThan(10);
      expect(meta.glyph.length).toBeGreaterThan(0);
      expect(toolsInGroup(meta.group)).toContain(meta);
      expect(groupOfTool(meta.kind)).toBe(meta.group);
    }
  });

  it("covers the directive tool matrix with correct anchor counts", () => {
    const required: Array<[DrawingKind, number | "variable"]> = [
      ["trend", 2],
      ["ray", 2],
      ["extended", 2],
      ["horizontal", 1],
      ["horizontalRay", 1],
      ["vertical", 1],
      ["arrow", 2],
      ["infoLine", 2],
      ["trendAngle", 2],
      ["channel", 3],
      ["regressionChannel", 2],
      ["pitchfork", 3],
      ["schiffPitchfork", 3],
      ["modifiedSchiffPitchfork", 3],
      ["fib", 2],
      ["fibExt", 3],
      ["fibChannel", 3],
      ["fibFan", 2],
      ["fibArcs", 2],
      ["fibCircles", 2],
      ["fibTimeZones", 2],
      ["fibSpiral", 2],
      ["gannFan", 2],
      ["gannBox", 2],
      ["gannSquare", 2],
      ["gannFixedRange", 2],
      ["abcd", 4],
      ["headShoulders", 5],
      ["inverseHeadShoulders", 5],
      ["elliottImpulse", 6],
      ["elliottCorrection", 4],
      ["elliottTriangle", 6],
      ["trianglePattern", 3],
      ["long", 2],
      ["short", 2],
      ["riskReward", 2],
      ["measure", 2],
      ["priceRange", 2],
      ["dateRange", 2],
      ["datePriceRange", 2],
      ["rect", 2],
      ["rotatedRect", 3],
      ["circle", 2],
      ["ellipse", 2],
      ["triangle", 3],
      ["polyline", "variable"],
      ["brush", "variable"],
      ["arc", 3],
      ["text", 1],
      ["anchoredText", 2],
      ["note", 1],
      ["callout", 2],
      ["priceLabel", 1],
      ["arrowMarker", 1],
      ["priceMarker", 1],
    ];
    for (const [kind, points] of required) expect(toolPointCount(kind)).toBe(points);
    expect(required).toHaveLength(DRAWING_TOOLS.length);
  });

  it("distinguishes drawing kinds from cursor tools", () => {
    expect(isDrawingKind("trend")).toBe(true);
    expect(isDrawingKind("pointer")).toBe(false);
    expect(isCursorTool("eraser")).toBe(true);
    expect(isCursorTool("fib")).toBe(false);
    expect(drawingToolMeta("trend").label).toBe("Trend line");
  });

  it("flags text and fill capabilities", () => {
    expect(supportsText("note")).toBe(true);
    expect(supportsText("callout")).toBe(true);
    expect(supportsText("trend")).toBe(false);
    expect(supportsFill("rect")).toBe(true);
    expect(supportsFill("fib")).toBe(true);
    expect(supportsFill("trend")).toBe(false);
  });

  it("resolves per-tool default styles with clamping", () => {
    const base = resolveToolStyle("trend", "#2962ff");
    expect(base.color).toBe("#2962ff");
    expect(base.width).toBe(defaultLineWidth("trend"));
    expect(base.lineStyle).toBe("solid");
    expect(base.fillOpacity).toBe(0.14);
    const custom = resolveToolStyle("rect", "#2962ff", { color: "#f00", width: 3.5, lineStyle: "dashed", fillOpacity: 2, fontSize: 99, textColor: "#0f0" });
    expect(custom).toMatchObject({ color: "#f00", width: 3.5, lineStyle: "dashed", fillOpacity: 1, fontSize: 40, textColor: "#0f0" });
  });

  it("keeps the default favourites valid", () => {
    expect(DEFAULT_FAVORITE_TOOLS.length).toBeGreaterThan(0);
    for (const kind of DEFAULT_FAVORITE_TOOLS) expect(isDrawingKind(kind)).toBe(true);
  });
});
