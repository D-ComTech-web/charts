/**
 * Single source of truth for drawing tools: kinds, toolbar groups, anchor
 * counts and defaults. Persisted drawings reference these kind strings, so
 * never rename a kind without a store migration.
 */

export type DrawingGroupId = "lines" | "fibonacci" | "gann" | "patterns" | "positions" | "shapes" | "text";

export type DrawingKind =
  // Trend lines & line studies
  | "trend"
  | "ray"
  | "extended"
  | "horizontal"
  | "horizontalRay"
  | "vertical"
  | "arrow"
  | "infoLine"
  | "trendAngle"
  | "channel"
  | "regressionChannel"
  | "pitchfork"
  | "schiffPitchfork"
  | "modifiedSchiffPitchfork"
  // Fibonacci
  | "fib"
  | "fibExt"
  | "fibChannel"
  | "fibFan"
  | "fibArcs"
  | "fibCircles"
  | "fibTimeZones"
  | "fibSpiral"
  // Gann
  | "gannFan"
  | "gannBox"
  | "gannSquare"
  | "gannFixedRange"
  // Patterns
  | "abcd"
  | "headShoulders"
  | "inverseHeadShoulders"
  | "elliottImpulse"
  | "elliottCorrection"
  | "elliottTriangle"
  | "trianglePattern"
  // Positions & ranges
  | "long"
  | "short"
  | "riskReward"
  | "measure"
  | "priceRange"
  | "dateRange"
  | "datePriceRange"
  // Shapes
  | "rect"
  | "rotatedRect"
  | "circle"
  | "ellipse"
  | "triangle"
  | "polyline"
  | "brush"
  | "arc"
  // Text & annotations
  | "text"
  | "anchoredText"
  | "note"
  | "callout"
  | "priceLabel"
  | "arrowMarker"
  | "priceMarker";

/** Non-drawing tools that live in the cursor group of the toolbar. */
export type CursorTool = "crosshair" | "pointer" | "selection" | "eraser";

export type DrawingTool = CursorTool | DrawingKind;

export type DrawingLineStyle = "solid" | "dashed" | "dotted";

export const DRAWING_LINE_STYLES: Array<{ value: DrawingLineStyle; label: string }> = [
  { value: "solid", label: "Solid" },
  { value: "dashed", label: "Dashed" },
  { value: "dotted", label: "Dotted" },
];

export const DRAWING_WIDTHS: Array<{ value: number; label: string }> = [
  { value: 1, label: "Thin (1)" },
  { value: 1.4, label: "Regular (1.4)" },
  { value: 1.8, label: "Medium (1.8)" },
  { value: 2.5, label: "Bold (2.5)" },
  { value: 3.5, label: "Heavy (3.5)" },
];

export const DRAWING_FONT_SIZES: Array<{ value: number; label: string }> = [
  { value: 10, label: "Small (10)" },
  { value: 12, label: "Regular (12)" },
  { value: 14, label: "Medium (14)" },
  { value: 16, label: "Large (16)" },
  { value: 20, label: "Title (20)" },
];

export interface DrawingPoint {
  /** Unix epoch seconds on the chart's time scale. */
  time: number;
  price: number;
}

export interface DrawingExtra {
  rr?: number;
  arrowDir?: "up" | "down";
}

/** Style fields shared by drawings, per-tool defaults and saved templates. */
export interface DrawingStyle {
  color: string;
  width: number;
  lineStyle?: DrawingLineStyle;
  /** 0–1 alpha applied to filled areas (rectangles, channels, fib zones…). */
  fillOpacity?: number;
  fontSize?: number;
  textColor?: string;
}

export interface Drawing {
  id: string;
  kind: DrawingKind;
  points: DrawingPoint[];
  color: string;
  width: number;
  lineStyle?: DrawingLineStyle;
  fillOpacity?: number;
  fontSize?: number;
  textColor?: string;
  text?: string;
  locked?: boolean;
  hidden?: boolean;
  extra?: DrawingExtra;
  createdAt: string;
  updatedAt?: string;
}

export type DrawingMap = Record<string, Drawing[]>;

export interface DrawingTemplate {
  id: string;
  name: string;
  /** Optional tool restriction; templates without a kind can be applied to any drawing. */
  kind?: DrawingKind;
  style: DrawingStyle;
  createdAt: string;
}

export interface DrawingToolMeta {
  kind: DrawingKind;
  label: string;
  hint: string;
  /** Number of anchors the user places; "variable" tools collect clicks/drag until finished. */
  points: number | "variable";
  group: DrawingGroupId;
  /** Compact text glyph used in tight UI where an icon is not shown. */
  glyph: string;
  /** True when the drawing carries editable text and text style settings. */
  text?: boolean;
  /** True when the drawing renders a fill whose opacity is configurable. */
  fill?: boolean;
}

export const DRAWING_GROUPS: Array<{ id: DrawingGroupId; label: string; description: string }> = [
  { id: "lines", label: "Lines & studies", description: "Trend lines, rays, channels and pitchforks" },
  { id: "fibonacci", label: "Fibonacci", description: "Retracements, extensions, channels, fans, arcs, time zones and spirals" },
  { id: "gann", label: "Gann", description: "Gann fan, box, square and fixed range" },
  { id: "patterns", label: "Patterns", description: "Harmonic, Elliott and triangle pattern annotations" },
  { id: "positions", label: "Positions & ranges", description: "Long/short positions, risk/reward and range measures" },
  { id: "shapes", label: "Shapes", description: "Rectangles, ellipses, triangles, polylines, brush and arcs" },
  { id: "text", label: "Text & annotations", description: "Text, notes, callouts, labels and markers" },
];

export const DRAWING_TOOLS: DrawingToolMeta[] = [
  // A — Trend lines & line studies
  { kind: "trend", label: "Trend line", hint: "Click the start and end of the trend line.", points: 2, group: "lines", glyph: "／" },
  { kind: "ray", label: "Ray", hint: "Click an origin and a direction point; the line extends to the right.", points: 2, group: "lines", glyph: "↗" },
  { kind: "extended", label: "Extended line", hint: "Click two points; the line extends in both directions.", points: 2, group: "lines", glyph: "↔" },
  { kind: "horizontal", label: "Horizontal line", hint: "Click a price level.", points: 1, group: "lines", glyph: "─", text: true },
  { kind: "horizontalRay", label: "Horizontal ray", hint: "Click a start point; the ray extends to the right.", points: 1, group: "lines", glyph: "→" },
  { kind: "vertical", label: "Vertical line", hint: "Click a time.", points: 1, group: "lines", glyph: "│" },
  { kind: "arrow", label: "Arrow", hint: "Click the tail and the arrow tip.", points: 2, group: "lines", glyph: "➤" },
  { kind: "infoLine", label: "Info line", hint: "Click two points to read price, %, bars and elapsed time.", points: 2, group: "lines", glyph: "i" },
  { kind: "trendAngle", label: "Trend angle", hint: "Click the vertex and the far end to measure the angle.", points: 2, group: "lines", glyph: "∠" },
  { kind: "channel", label: "Parallel channel", hint: "Click two points on the main line, then a point for the parallel line.", points: 3, group: "lines", glyph: "▱", fill: true },
  { kind: "regressionChannel", label: "Regression channel", hint: "Click the start and end of the range; the channel fits a linear regression with ±1σ bands.", points: 2, group: "lines", glyph: "〰", fill: true },
  { kind: "pitchfork", label: "Pitchfork", hint: "Click the pivot, then two reaction points.", points: 3, group: "lines", glyph: "⑂", fill: true },
  { kind: "schiffPitchfork", label: "Schiff pitchfork", hint: "Click the pivot, then two reaction points.", points: 3, group: "lines", glyph: "⑂", fill: true },
  { kind: "modifiedSchiffPitchfork", label: "Modified Schiff pitchfork", hint: "Click the pivot, then two reaction points.", points: 3, group: "lines", glyph: "⑂", fill: true },

  // B — Fibonacci
  { kind: "fib", label: "Fib retracement", hint: "Click the swing start and swing end.", points: 2, group: "fibonacci", glyph: "ƒ", fill: true },
  { kind: "fibExt", label: "Fib extension", hint: "Click swing start, swing end, then the retracement anchor.", points: 3, group: "fibonacci", glyph: "ƒ⁺", fill: true },
  { kind: "fibChannel", label: "Fib channel", hint: "Click two points for the trend, then a third to set the channel width.", points: 3, group: "fibonacci", glyph: "ƒ▱", fill: true },
  { kind: "fibFan", label: "Fib fan", hint: "Click the origin and the direction point.", points: 2, group: "fibonacci", glyph: "ƒ∠", fill: true },
  { kind: "fibArcs", label: "Fib arcs", hint: "Click the origin and the radius anchor.", points: 2, group: "fibonacci", glyph: "ƒ◜" },
  { kind: "fibCircles", label: "Fib circles", hint: "Click the centre and the radius anchor.", points: 2, group: "fibonacci", glyph: "ƒ◎" },
  { kind: "fibTimeZones", label: "Fib time zones", hint: "Click the first and second time anchors.", points: 2, group: "fibonacci", glyph: "ƒ⏱", fill: true },
  { kind: "fibSpiral", label: "Fib spiral", hint: "Click the centre and the first spiral anchor.", points: 2, group: "fibonacci", glyph: "ƒ◉" },

  // C — Gann
  { kind: "gannFan", label: "Gann fan", hint: "Click the origin and the 1×1 anchor point.", points: 2, group: "gann", glyph: "G∠" },
  { kind: "gannBox", label: "Gann box", hint: "Click two opposite corners of the range.", points: 2, group: "gann", glyph: "G▭", fill: true },
  { kind: "gannSquare", label: "Gann square", hint: "Click the corner, then the square's edge anchor.", points: 2, group: "gann", glyph: "G⊞", fill: true },
  { kind: "gannFixedRange", label: "Gann fixed range", hint: "Click two opposite corners to project the fixed Gann range.", points: 2, group: "gann", glyph: "G▦", fill: true },

  // D — Patterns
  { kind: "abcd", label: "ABCD pattern", hint: "Click points A, B, C and D.", points: 4, group: "patterns", glyph: "ABCD", fill: true },
  { kind: "headShoulders", label: "Head & shoulders", hint: "Click left shoulder, trough, head, trough and right shoulder.", points: 5, group: "patterns", glyph: "H&S", fill: true },
  { kind: "inverseHeadShoulders", label: "Inverse head & shoulders", hint: "Click left shoulder, peak, head, peak and right shoulder.", points: 5, group: "patterns", glyph: "iH&S", fill: true },
  { kind: "elliottImpulse", label: "Elliott impulse wave", hint: "Click the start, then waves 1–5.", points: 6, group: "patterns", glyph: "E1-5" },
  { kind: "elliottCorrection", label: "Elliott correction wave", hint: "Click the start, then waves A, B and C.", points: 4, group: "patterns", glyph: "EABC" },
  { kind: "elliottTriangle", label: "Elliott triangle wave", hint: "Click the start, then waves A–E.", points: 6, group: "patterns", glyph: "E△" },
  { kind: "trianglePattern", label: "Triangle pattern", hint: "Click two anchors on the upper and lower trendlines, then the apex.", points: 3, group: "patterns", glyph: "△", fill: true },

  // E — Positions & ranges
  { kind: "long", label: "Long position", hint: "Click entry, then stop-loss. Target uses the R:R set in properties.", points: 2, group: "positions", glyph: "▲", fill: true },
  { kind: "short", label: "Short position", hint: "Click entry, then stop-loss. Target uses the R:R set in properties.", points: 2, group: "positions", glyph: "▼", fill: true },
  { kind: "riskReward", label: "Risk / reward", hint: "Click entry, then stop-loss; the target uses the R:R set in properties.", points: 2, group: "positions", glyph: "R:R", fill: true },
  { kind: "measure", label: "Measure", hint: "Click start and end to measure the move, %, and bars.", points: 2, group: "positions", glyph: "⇕" },
  { kind: "priceRange", label: "Price range", hint: "Click the start and end price levels.", points: 2, group: "positions", glyph: "↕" },
  { kind: "dateRange", label: "Date range", hint: "Click the start and end times.", points: 2, group: "positions", glyph: "↔" },
  { kind: "datePriceRange", label: "Date & price range", hint: "Click two opposite corners to measure price and time together.", points: 2, group: "positions", glyph: "⊠", fill: true },

  // F — Shapes
  { kind: "rect", label: "Rectangle", hint: "Click two opposite corners.", points: 2, group: "shapes", glyph: "▭", text: true, fill: true },
  { kind: "rotatedRect", label: "Rotated rectangle", hint: "Click two points for the base edge, then a third for the height.", points: 3, group: "shapes", glyph: "◇", fill: true },
  { kind: "circle", label: "Circle", hint: "Click the centre, then a point on the circle.", points: 2, group: "shapes", glyph: "○", fill: true },
  { kind: "ellipse", label: "Ellipse", hint: "Click the centre, then a point on the ellipse.", points: 2, group: "shapes", glyph: "⬭", fill: true },
  { kind: "triangle", label: "Triangle", hint: "Click three corners.", points: 3, group: "shapes", glyph: "△", fill: true },
  { kind: "polyline", label: "Polyline", hint: "Click each vertex; double-click or press Enter to finish, Esc cancels.", points: "variable", group: "shapes", glyph: "⌁" },
  { kind: "brush", label: "Brush", hint: "Drag to draw freehand.", points: "variable", group: "shapes", glyph: "✎" },
  { kind: "arc", label: "Arc", hint: "Click the start, a point on the arc, then the end.", points: 3, group: "shapes", glyph: "◜" },

  // G — Text & annotations
  { kind: "text", label: "Text", hint: "Click a location, then type inline on the chart.", points: 1, group: "text", glyph: "T", text: true },
  { kind: "anchoredText", label: "Anchored text", hint: "Click the text location, then the point it should point to.", points: 2, group: "text", glyph: "T↗", text: true },
  { kind: "note", label: "Note", hint: "Click a location for a sticky note.", points: 1, group: "text", glyph: "✎", text: true, fill: true },
  { kind: "callout", label: "Callout", hint: "Click the label location, then the point it points to.", points: 2, group: "text", glyph: "❝", text: true, fill: true },
  { kind: "priceLabel", label: "Price label", hint: "Click a price level to pin a price label on the scale.", points: 1, group: "text", glyph: "🏷", text: true },
  { kind: "arrowMarker", label: "Arrow marker", hint: "Click a location for an arrow marker; change direction in properties.", points: 1, group: "text", glyph: "⇧", text: true },
  { kind: "priceMarker", label: "Price marker", hint: "Click a location for a price tag marker.", points: 1, group: "text", glyph: "◎", text: true },
];

export const CURSOR_TOOLS: Array<{ id: CursorTool; label: string; hint: string }> = [
  { id: "pointer", label: "Arrow pointer", hint: "Select, move, resize and edit drawings." },
  { id: "crosshair", label: "Crosshair", hint: "Chart exploration mode — the crosshair moves freely and drawings ignore clicks." },
  { id: "selection", label: "Selection", hint: "Drag a box to select several drawings at once." },
  { id: "eraser", label: "Eraser", hint: "Click a drawing to delete it (locked drawings are protected)." },
];

/** Tools pinned to the rail until the user changes their favourites. */
export const DEFAULT_FAVORITE_TOOLS: DrawingKind[] = ["trend", "horizontal", "channel", "fib", "rect", "text"];

const TOOL_INDEX = new Map<string, DrawingToolMeta>(DRAWING_TOOLS.map((t) => [t.kind, t]));

export function drawingToolMeta(kind: DrawingKind): DrawingToolMeta {
  return TOOL_INDEX.get(kind) ?? DRAWING_TOOLS[0]!;
}

export function isDrawingKind(tool: string): tool is DrawingKind {
  return TOOL_INDEX.has(tool);
}

export function isCursorTool(tool: string): tool is CursorTool {
  return tool === "crosshair" || tool === "pointer" || tool === "selection" || tool === "eraser";
}

/** Number of anchors for a tool; "variable" tools finish with a double-click (polyline) or drag end (brush). */
export function toolPointCount(tool: DrawingKind): number | "variable" {
  return drawingToolMeta(tool).points;
}

export function toolsInGroup(group: DrawingGroupId): DrawingToolMeta[] {
  return DRAWING_TOOLS.filter((t) => t.group === group);
}

export function groupOfTool(tool: DrawingTool): DrawingGroupId | null {
  return isDrawingKind(tool) ? drawingToolMeta(tool).group : null;
}

export function supportsText(kind: DrawingKind): boolean {
  return Boolean(drawingToolMeta(kind).text);
}

export function supportsFill(kind: DrawingKind): boolean {
  return Boolean(drawingToolMeta(kind).fill);
}

export function supportsLineStyle(kind: DrawingKind): boolean {
  return kind !== "text" && kind !== "note" && kind !== "callout" && kind !== "priceLabel" && kind !== "priceMarker";
}

export function defaultLineWidth(kind: DrawingKind): number {
  switch (kind) {
    case "trend":
    case "ray":
    case "extended":
    case "arrow":
    case "measure":
    case "trendAngle":
    case "infoLine":
      return 1.8;
    default:
      return 1.4;
  }
}

/** Merge persisted per-tool defaults with a base colour and derive concrete style fields. */
export function resolveToolStyle(kind: DrawingKind, baseColor: string, defaults?: Partial<DrawingStyle>): Required<Pick<DrawingStyle, "color" | "width" | "lineStyle" | "fillOpacity" | "fontSize" | "textColor">> {
  const width = typeof defaults?.width === "number" && defaults.width > 0 ? defaults.width : defaultLineWidth(kind);
  const lineStyle: DrawingLineStyle =
    defaults?.lineStyle === "dashed" || defaults?.lineStyle === "dotted" || defaults?.lineStyle === "solid" ? defaults.lineStyle : "solid";
  const fillOpacity = typeof defaults?.fillOpacity === "number" ? Math.min(1, Math.max(0, defaults.fillOpacity)) : 0.14;
  const fontSize = typeof defaults?.fontSize === "number" ? Math.min(40, Math.max(8, defaults.fontSize)) : 12;
  const color = typeof defaults?.color === "string" && defaults.color ? defaults.color : baseColor;
  const textColor = typeof defaults?.textColor === "string" && defaults.textColor ? defaults.textColor : color;
  return { color, width, lineStyle, fillOpacity, fontSize, textColor };
}

/** Distinct colours for generated elements (e.g. multi-line Gann/fan studies) derived from the base colour. */
export function styleToTemplate(kind: DrawingKind | undefined, name: string, style: DrawingStyle): Omit<DrawingTemplate, "id" | "createdAt"> {
  return {
    name: name.trim().slice(0, 60) || "Drawing template",
    ...(kind ? { kind } : {}),
    style: { ...style },
  };
}
