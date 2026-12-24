import { describe, expect, it } from "vitest";
import { DIRECT_TOOLS, FREEHAND_TOOLS, ICON_TOOL_GLYPHS, TOOL_CATEGORIES, VARIABLE_POINT_TOOLS, categoryOfTool, toolDisplayLabel } from "./drawing-tool-catalog";

describe("SLK tool catalog", () => {
  it("uses the SLK category names in order", () => {
    expect(TOOL_CATEGORIES.map((c) => c.label)).toEqual([
      "Cursors",
      "Trend tools",
      "Gann and Fibonacci tools",
      "Patterns",
      "Forecasting and measurement tools",
      "Geometric shapes",
      "Annotation tools",
      "Emojis and icons",
    ]);
  });

  it("keeps every category primary inside its own tool list and has no duplicate tools", () => {
    const seen = new Set<string>();
    for (const category of TOOL_CATEGORIES) {
      expect(category.tools, `${category.label} primary`).toContain(category.primary);
      expect(category.tools.length).toBeGreaterThan(0);
      for (const tool of category.tools) {
        expect(seen.has(tool), `duplicate tool ${tool}`).toBe(false);
        seen.add(tool);
      }
    }
    for (const tool of DIRECT_TOOLS) {
      expect(seen.has(tool), `direct tool ${tool} duplicated in categories`).toBe(false);
      seen.add(tool);
    }
  });

  it("covers every tool listed in the SLK Radar drawings menus", () => {
    const expected = [
      // Trend tools
      "trend",
      "ray",
      "infoLine",
      "extended",
      "trendAngle",
      "horizontal",
      "horizontalRay",
      "vertical",
      "crossLine",
      "channel",
      "regressionTrend",
      "flatTopBottom",
      "disjointChannel",
      "pitchfork",
      "schiffPitchfork",
      // Gann and Fibonacci tools
      "fib",
      "fibExt",
      "fibChannel",
      "fibTimeZone",
      "gannBox",
      "gannFan",
      // Patterns
      "xabcd",
      "headShoulders",
      "abcd",
      "trianglePattern",
      "threeDrives",
      "elliottImpulse",
      "elliottCorrection",
      // Forecasting and measurement tools
      "long",
      "short",
      "anchoredVwap",
      "fixedRangeVolumeProfile",
      "anchoredVolumeProfile",
      "priceRange",
      "dateRange",
      "datePriceRange",
      // Geometric shapes
      "brush",
      "highlighter",
      "arrowMarker",
      "arrow",
      "arrowUp",
      "arrowDown",
      "rect",
      "rotatedRect",
      "path",
      "circle",
      "ellipse",
      "polyline",
      "triangle",
      "arc",
      "curve",
      // Annotation tools
      "text",
      "note",
      "priceNote",
      "callout",
      "priceLabel",
      "flagMark",
      // Cursors + icons + direct measure
      "cursor",
      "eraser",
      "icon",
      "measure",
    ];
    const all = new Set<string>([...TOOL_CATEGORIES.flatMap((c) => c.tools), ...DIRECT_TOOLS]);
    for (const tool of expected) expect(all.has(tool), `missing ${tool}`).toBe(true);
    expect(expected).toHaveLength(61);
  });

  it("classifies freehand and variable-point tools", () => {
    expect([...FREEHAND_TOOLS].sort()).toEqual(["brush", "highlighter"]);
    expect([...VARIABLE_POINT_TOOLS].sort()).toEqual(["path", "polyline"]);
    expect(categoryOfTool("brush")?.id).toBe("shapes");
    expect(categoryOfTool("measure")).toBeUndefined();
  });

  it("provides labels and a non-empty icon marker palette", () => {
    expect(toolDisplayLabel("cursor")).toBe("Cursor");
    expect(toolDisplayLabel("eraser")).toBe("Eraser");
    expect(toolDisplayLabel("elliottImpulse")).toBe("Elliott impulse wave (1·2·3·4·5)");
    expect(toolDisplayLabel("fixedRangeVolumeProfile")).toBe("Fixed range volume profile");
    expect(ICON_TOOL_GLYPHS.length).toBeGreaterThan(8);
    for (const glyph of ICON_TOOL_GLYPHS) {
      expect(glyph.glyph.length).toBeGreaterThan(0);
      expect(glyph.label.length).toBeGreaterThan(0);
    }
  });
});
