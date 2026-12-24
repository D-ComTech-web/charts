import type { DrawingKind, DrawingTool } from "@/store/chart";

export type ToolCategoryId = "cursors" | "trend" | "gannFib" | "patterns" | "forecast" | "shapes" | "annotation" | "icons";

export interface ToolCategory {
  id: ToolCategoryId;
  /** Category name shown in the flyout header and on the menu button. */
  label: string;
  /** Tool activated by clicking the main rail button when no other tool in this group was used yet. */
  primary: DrawingTool;
  /** All tools in the flyout, in the same order as the SLK Radar drawings menu. */
  tools: DrawingTool[];
}

/**
 * SLK Radar "Drawing tools" category structure. Each rail slot is a primary tool plus a flyout containing
 * the rest of its category; `measure` stays a direct rail button as in the reference.
 */
export const TOOL_CATEGORIES: ToolCategory[] = [
  {
    id: "cursors",
    label: "Cursors",
    primary: "cursor",
    tools: ["cursor", "eraser"],
  },
  {
    id: "trend",
    label: "Trend tools",
    primary: "trend",
    tools: [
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
    ],
  },
  {
    id: "gannFib",
    label: "Gann and Fibonacci tools",
    primary: "fib",
    tools: ["fib", "fibExt", "fibChannel", "fibTimeZone", "gannBox", "gannFan"],
  },
  {
    id: "patterns",
    label: "Patterns",
    primary: "xabcd",
    tools: ["xabcd", "headShoulders", "abcd", "trianglePattern", "threeDrives", "elliottImpulse", "elliottCorrection"],
  },
  {
    id: "forecast",
    label: "Forecasting and measurement tools",
    primary: "long",
    tools: [
      "long",
      "short",
      "anchoredVwap",
      "fixedRangeVolumeProfile",
      "anchoredVolumeProfile",
      "priceRange",
      "dateRange",
      "datePriceRange",
    ],
  },
  {
    id: "shapes",
    label: "Geometric shapes",
    primary: "brush",
    tools: [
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
    ],
  },
  {
    id: "annotation",
    label: "Annotation tools",
    primary: "text",
    tools: ["text", "note", "priceNote", "callout", "priceLabel", "flagMark"],
  },
  {
    id: "icons",
    label: "Emojis and icons",
    primary: "icon",
    tools: ["icon"],
  },
];

/** Direct tools shown below the categories (as in SLK's Measure button). */
export const DIRECT_TOOLS: DrawingTool[] = ["measure"];

export const ICON_TOOL_GLYPHS: Array<{ glyph: string; label: string }> = [
  { glyph: "◉", label: "Target" },
  { glyph: "■", label: "Square" },
  { glyph: "✓", label: "Check" },
  { glyph: "×", label: "Cross" },
  { glyph: "▲", label: "Up triangle" },
  { glyph: "▼", label: "Down triangle" },
  { glyph: "●", label: "Circle" },
  { glyph: "◆", label: "Diamond" },
  { glyph: "!", label: "Exclamation" },
  { glyph: "?", label: "Question" },
  { glyph: "↑", label: "Up arrow" },
  { glyph: "↓", label: "Down arrow" },
  { glyph: "↗", label: "Up-right arrow" },
  { glyph: "↘", label: "Down-right arrow" },
];

export const FREEHAND_TOOLS: ReadonlySet<DrawingKind> = new Set(["brush", "highlighter"]);
export const VARIABLE_POINT_TOOLS: ReadonlySet<DrawingKind> = new Set(["path", "polyline"]);

export function categoryOfTool(tool: DrawingTool): ToolCategory | undefined {
  return TOOL_CATEGORIES.find((c) => c.tools.includes(tool));
}

export function toolDisplayLabel(tool: DrawingTool): string {
  if (tool === "cursor") return "Cursor";
  if (tool === "eraser") return "Eraser";
  switch (tool) {
    case "trend":
      return "Trend line";
    case "ray":
      return "Ray";
    case "infoLine":
      return "Info line";
    case "extended":
      return "Extended line";
    case "trendAngle":
      return "Trend angle";
    case "horizontal":
      return "Horizontal line";
    case "horizontalRay":
      return "Horizontal ray";
    case "vertical":
      return "Vertical line";
    case "crossLine":
      return "Cross line";
    case "channel":
      return "Parallel channel";
    case "regressionTrend":
      return "Regression trend";
    case "flatTopBottom":
      return "Flat top/bottom";
    case "disjointChannel":
      return "Disjoint channel";
    case "pitchfork":
      return "Pitchfork";
    case "schiffPitchfork":
      return "Schiff pitchfork";
    case "fib":
      return "Fib retracement";
    case "fibExt":
      return "Trend-based fib extension";
    case "fibChannel":
      return "Fib channel";
    case "fibTimeZone":
      return "Fib time zone";
    case "gannBox":
      return "Gann box";
    case "gannFan":
      return "Gann fan";
    case "xabcd":
      return "XABCD pattern";
    case "headShoulders":
      return "Head and shoulders";
    case "abcd":
      return "ABCD pattern";
    case "trianglePattern":
      return "Triangle pattern";
    case "threeDrives":
      return "Three drives pattern";
    case "elliottImpulse":
      return "Elliott impulse wave (1·2·3·4·5)";
    case "elliottCorrection":
      return "Elliott correction wave (A·B·C)";
    case "long":
      return "Long position";
    case "short":
      return "Short position";
    case "anchoredVwap":
      return "Anchored VWAP";
    case "fixedRangeVolumeProfile":
      return "Fixed range volume profile";
    case "anchoredVolumeProfile":
      return "Anchored volume profile";
    case "priceRange":
      return "Price range";
    case "dateRange":
      return "Date range";
    case "datePriceRange":
      return "Date and price range";
    case "measure":
      return "Measure";
    case "brush":
      return "Brush";
    case "highlighter":
      return "Highlighter";
    case "arrowMarker":
      return "Arrow marker";
    case "arrow":
      return "Arrow";
    case "arrowUp":
      return "Arrow mark up";
    case "arrowDown":
      return "Arrow mark down";
    case "rect":
      return "Rectangle";
    case "rotatedRect":
      return "Rotated rectangle";
    case "path":
      return "Path";
    case "circle":
      return "Circle";
    case "ellipse":
      return "Ellipse";
    case "polyline":
      return "Polyline";
    case "triangle":
      return "Triangle";
    case "arc":
      return "Arc";
    case "curve":
      return "Curve";
    case "text":
      return "Text";
    case "note":
      return "Note";
    case "priceNote":
      return "Price note";
    case "callout":
      return "Callout";
    case "priceLabel":
      return "Price label";
    case "flagMark":
      return "Flag mark";
    case "icon":
      return "Icons";
    default:
      return String(tool);
  }
}
