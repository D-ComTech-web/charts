"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { defaultIndicatorParams, type IndicatorType } from "@/lib/indicators";
import type { LineStyleKind } from "@/lib/drawing-geometry";
import { DEFAULT_VOLUME_PROFILE, type VolumeProfileSettings } from "@/lib/volume-profile";
import { DEFAULT_STRUCTURE_OPTIONS, type StructureOptions } from "@/lib/structure";
import { uid } from "@/lib/format";
import { SLK_CANDLE_DOWN, SLK_CANDLE_UP } from "@/lib/chart/candle-colors";
import {
  applyDrawingTemplate,
  captureDrawingStyle,
  templateMatchesKind,
  type DrawingTemplate,
  type FibSettings,
} from "@/lib/chart/drawing-settings";
import type { PositionSettings } from "@/lib/chart/position-settings";
import { mergeRemoteDrawings } from "@/lib/chart/drawing-sync";
import { SLK_DEFAULT_ICON_GLYPH, parseIconGlyph } from "@/lib/slk-glyphs";
import type { ProviderId, Timeframe } from "@/lib/types";

export type ChartType = "candles" | "hollow" | "heikinAshi" | "bars" | "line" | "area" | "baseline" | "renko";
export type LayoutCount = 1 | 2 | 3 | 4;
export type CrosshairStyle = "solid" | "dashed" | "dotted";
export type PricePrecision = "auto" | number;

export const PRICE_PRECISION_OPTIONS: Array<{ value: PricePrecision; label: string }> = [
  { value: "auto", label: "Auto" },
  { value: 0, label: "0" },
  { value: 1, label: "1" },
  { value: 2, label: "2" },
  { value: 3, label: "3" },
  { value: 4, label: "4" },
  { value: 5, label: "5" },
  { value: 6, label: "6" },
  { value: 7, label: "7" },
  { value: 8, label: "8" },
];

export interface ChartSlot {
  provider: ProviderId;
  symbol: string;
  timeframe: Timeframe;
}

export interface ChartIndicator {
  id: string;
  type: IndicatorType;
  params: Record<string, number>;
  visible: boolean;
  /** Optional override for the primary series colour. */
  color?: string;
  /** Optional override for line width (1–3). */
  lineWidth?: number;
}

export interface IndicatorPreset {
  id: string;
  name: string;
  createdAt: string;
  indicators: ChartIndicator[];
}

export type TimeZoneMode = "utc" | "local";
export type HourFormat = "12" | "24";
export type LineWidthSetting = 1 | 2 | 3 | 4;

export interface Appearance {
  chartType: ChartType;
  showVolume: boolean;
  // Symbol / candles — null wick/border colours follow the theme (SLK outlines)
  upColor: string;
  downColor: string;
  wickUpColor: string | null;
  wickDownColor: string | null;
  borderVisible: boolean;
  borderUpColor: string | null;
  borderDownColor: string | null;
  lineColor: string;
  areaTopColor: string;
  areaBottomColor: string;
  timeZone: TimeZoneMode;
  timeFormat: HourFormat;
  // Status line
  showLogo: boolean;
  showMarketStatus: boolean;
  showChartValues: boolean;
  showBarTimer: boolean;
  showClock: boolean;
  statusLineBackground: boolean;
  statusLineOpacity: number;
  showIndicatorTitles: boolean;
  showIndicatorInputs: boolean;
  showIndicatorValues: boolean;
  // Canvas
  backgroundOverride: string | null;
  gridVert: boolean;
  gridHorz: boolean;
  gridVertColor: string | null;
  gridHorzColor: string | null;
  crosshair: boolean;
  crosshairColor: string | null;
  crosshairWidth: LineWidthSetting;
  crosshairLineStyle: LineStyleKind;
  watermark: boolean;
  watermarkColor: string | null;
  scalesTextColor: string | null;
  scalesTextSize: number;
  scalesLines: boolean;
  scalesLinesColor: string | null;
  invertScale: boolean;
  showPriceLabel: boolean;
  showPriceLine: boolean;
  priceLineColor: string | null;
  priceLineWidth: LineWidthSetting;
  // Events
  sessionBreaks: boolean;
  sessionBreakColor: string | null;
  sessionBreakWidth: LineWidthSetting;
  sessionBreakLineStyle: LineStyleKind;
}

export interface SmcSettings {
  swings: boolean;
  labels: boolean;
  events: boolean;
  fvg: boolean;
  orderBlocks: boolean;
  liquidity: boolean;
  dealingRange: boolean;
}

export interface ChartConfig {
  layout: LayoutCount;
  slots: ChartSlot[];
  activeSlot: number;
  indicators: ChartIndicator[];
  appearance: Appearance;
  smc: SmcSettings;
}

export interface SavedLayout {
  id: string;
  name: string;
  savedAt: string;
  config: ChartConfig;
}

/**
 * One chart tab (SLK Radar model): every tab keeps its own workspace snapshot —
 * split layout, slots, indicators, appearance and SMC toggles — and only the active
 * tab is loaded into the live store fields.
 */
export interface ChartTab {
  id: string;
  /** Custom label set by the inline rename; falls back to the active slot's instrument. */
  name?: string;
  config: ChartConfig;
}

export type DrawingKind =
  // Trend tools
  | "trend"
  | "ray"
  | "infoLine"
  | "extended"
  | "trendAngle"
  | "horizontal"
  | "horizontalRay"
  | "vertical"
  | "crossLine"
  | "channel"
  | "regressionTrend"
  | "flatTopBottom"
  | "disjointChannel"
  | "pitchfork"
  | "schiffPitchfork"
  // Gann and Fibonacci tools
  | "fib"
  | "fibExt"
  | "fibChannel"
  | "fibTimeZone"
  | "gannBox"
  | "gannFan"
  // Patterns
  | "xabcd"
  | "headShoulders"
  | "abcd"
  | "trianglePattern"
  | "threeDrives"
  | "elliottImpulse"
  | "elliottCorrection"
  // Forecasting and measurement tools
  | "long"
  | "short"
  | "anchoredVwap"
  | "fixedRangeVolumeProfile"
  | "anchoredVolumeProfile"
  | "priceRange"
  | "dateRange"
  | "datePriceRange"
  | "measure"
  // Geometric shapes
  | "brush"
  | "highlighter"
  | "arrowMarker"
  | "arrow"
  | "arrowUp"
  | "arrowDown"
  | "rect"
  | "rotatedRect"
  | "path"
  | "circle"
  | "ellipse"
  | "polyline"
  | "triangle"
  | "arc"
  | "curve"
  // Annotation tools
  | "text"
  | "note"
  | "priceNote"
  | "callout"
  | "priceLabel"
  | "flagMark"
  // Icons
  | "icon";

export type DrawingTool = "cursor" | "eraser" | DrawingKind;

export type MagnetStrength = "weak" | "strong";

/** Floating favourites bar beside the drawing rail (SLK Radar behaviour). */
export type FavouritesBarOrientation = "horizontal" | "vertical";
export type FavouritesBarSize = "regular" | "compact";

/** Bar anchor as percentages of the chart area, so it keeps its place when the window resizes. */
export interface FavouritesBarPosition {
  x: number;
  y: number;
}

export interface DrawingPoint {
  /** Unix epoch seconds on the chart's time scale. */
  time: number;
  price: number;
}

export interface DrawingExtra {
  rr?: number;
  /** Fib retracement / extension settings (levels, extend, reverse, labels). */
  fib?: Partial<FibSettings>;
  /** Long / short position inputs + style overrides (see position-settings.ts). */
  position?: Partial<PositionSettings>;
}

export interface Drawing {
  id: string;
  kind: DrawingKind;
  points: DrawingPoint[];
  color: string;
  width: number;
  lineStyle?: LineStyleKind;
  text?: string;
  locked?: boolean;
  hidden?: boolean;
  extra?: DrawingExtra;
  createdAt: string;
  updatedAt?: string;
}

/** Style-only drawing copy used for clipboard paste; never persisted. */
export type DrawingClipboard = Omit<Drawing, "id" | "createdAt" | "updatedAt">;

export interface ToolStyle {
  color: string;
  width: number;
  lineStyle: LineStyleKind;
}

export type DrawingMap = Record<string, Drawing[]>;

export type DrawingGroup =
  | "Cursors"
  | "Trend tools"
  | "Gann and Fibonacci tools"
  | "Patterns"
  | "Forecasting and measurement tools"
  | "Geometric shapes"
  | "Annotation tools"
  | "Emojis and icons";

export interface DrawingToolMeta {
  kind: DrawingKind;
  label: string;
  hint: string;
  /** Number of anchor points; 0 = freehand drag or variable click tool. */
  points: number;
  group: DrawingGroup;
}

export const DRAWING_TOOLS: DrawingToolMeta[] = [
  // Trend tools — matches the SLK "Trend tools" flyout order and names
  { kind: "trend", label: "Trend line", hint: "Click start and end points.", points: 2, group: "Trend tools" },
  { kind: "ray", label: "Ray", hint: "Click an origin and a direction point.", points: 2, group: "Trend tools" },
  { kind: "infoLine", label: "Info line", hint: "Click two points to measure price, bars and duration.", points: 2, group: "Trend tools" },
  { kind: "extended", label: "Extended line", hint: "Click two points; the line extends both ways.", points: 2, group: "Trend tools" },
  { kind: "trendAngle", label: "Trend angle", hint: "Click an origin and a direction point to read the angle.", points: 2, group: "Trend tools" },
  { kind: "horizontal", label: "Horizontal line", hint: "Click a price level.", points: 1, group: "Trend tools" },
  { kind: "horizontalRay", label: "Horizontal ray", hint: "Click a price level; the ray extends to the right.", points: 1, group: "Trend tools" },
  { kind: "vertical", label: "Vertical line", hint: "Click a time.", points: 1, group: "Trend tools" },
  { kind: "crossLine", label: "Cross line", hint: "Click a point to draw horizontal and vertical lines.", points: 1, group: "Trend tools" },
  { kind: "channel", label: "Parallel channel", hint: "Click two points along the channel, then a third to set its offset.", points: 3, group: "Trend tools" },
  { kind: "regressionTrend", label: "Regression trend", hint: "Click start and end to fit a regression channel ±2σ over the candles.", points: 2, group: "Trend tools" },
  { kind: "flatTopBottom", label: "Flat top/bottom", hint: "Click two points for the sloped side, then a third for the flat price level.", points: 3, group: "Trend tools" },
  { kind: "disjointChannel", label: "Disjoint channel", hint: "Click two points for the first line, then a third to place the parallel line.", points: 3, group: "Trend tools" },
  { kind: "pitchfork", label: "Pitchfork", hint: "Click the pivot, then two swing points for the tines.", points: 3, group: "Trend tools" },
  { kind: "schiffPitchfork", label: "Schiff pitchfork", hint: "Click the pivot, then two swing points; the median starts half-way to the first swing.", points: 3, group: "Trend tools" },

  // Gann and Fibonacci tools
  { kind: "fib", label: "Fib retracement", hint: "Click swing start and swing end.", points: 2, group: "Gann and Fibonacci tools" },
  { kind: "fibExt", label: "Trend-based fib extension", hint: "Click the trend start, trend end, then the projection point (level 0).", points: 3, group: "Gann and Fibonacci tools" },
  { kind: "fibChannel", label: "Fib channel", hint: "Click trend start, trend end, then the channel width point.", points: 3, group: "Gann and Fibonacci tools" },
  { kind: "fibTimeZone", label: "Fib time zone", hint: "Click the start and end of the time unit.", points: 2, group: "Gann and Fibonacci tools" },
  { kind: "gannBox", label: "Gann box", hint: "Click two opposite corners for the Gann ratio box.", points: 2, group: "Gann and Fibonacci tools" },
  { kind: "gannFan", label: "Gann fan", hint: "Click the origin, then a point on the 1×1 angle.", points: 2, group: "Gann and Fibonacci tools" },

  // Patterns
  { kind: "xabcd", label: "XABCD pattern", hint: "Click X, A, B, C then D to complete the harmonic pattern.", points: 5, group: "Patterns" },
  { kind: "headShoulders", label: "Head and shoulders", hint: "Click the seven swing points: left shoulder, neckline, head, neckline, right shoulder.", points: 7, group: "Patterns" },
  { kind: "abcd", label: "ABCD pattern", hint: "Click A, B, C then D to complete the pattern.", points: 4, group: "Patterns" },
  { kind: "trianglePattern", label: "Triangle pattern", hint: "Click the four corners of the triangle.", points: 4, group: "Patterns" },
  { kind: "threeDrives", label: "Three drives pattern", hint: "Click the seven drive and retracement points.", points: 7, group: "Patterns" },
  { kind: "elliottImpulse", label: "Elliott impulse wave (1·2·3·4·5)", hint: "Click six points: start, then waves 1 to 5.", points: 6, group: "Patterns" },
  { kind: "elliottCorrection", label: "Elliott correction wave (A·B·C)", hint: "Click start, A, B then C.", points: 4, group: "Patterns" },

  // Forecasting and measurement tools
  { kind: "long", label: "Long position", hint: "Click the entry; drag the box, stop and target handles to size the trade.", points: 1, group: "Forecasting and measurement tools" },
  { kind: "short", label: "Short position", hint: "Click the entry; drag the box, stop and target handles to size the trade.", points: 1, group: "Forecasting and measurement tools" },
  { kind: "anchoredVwap", label: "Anchored VWAP", hint: "Click a bar to anchor a VWAP line from that bar forward.", points: 1, group: "Forecasting and measurement tools" },
  { kind: "fixedRangeVolumeProfile", label: "Fixed range volume profile", hint: "Click two corners to bound a fixed-range volume profile.", points: 2, group: "Forecasting and measurement tools" },
  { kind: "anchoredVolumeProfile", label: "Anchored volume profile", hint: "Click a bar to anchor a volume profile from that bar to the latest candle.", points: 1, group: "Forecasting and measurement tools" },
  { kind: "priceRange", label: "Price range", hint: "Click two prices to measure the range and percentage.", points: 2, group: "Forecasting and measurement tools" },
  { kind: "dateRange", label: "Date range", hint: "Click the start and end dates to measure duration and bars.", points: 2, group: "Forecasting and measurement tools" },
  { kind: "datePriceRange", label: "Date and price range", hint: "Click two opposite corners to measure both time and price.", points: 2, group: "Forecasting and measurement tools" },
  { kind: "measure", label: "Measure", hint: "Click start and end to measure move, %, and bars.", points: 2, group: "Forecasting and measurement tools" },

  // Geometric shapes
  { kind: "brush", label: "Brush", hint: "Click and drag to draw a freehand line.", points: 0, group: "Geometric shapes" },
  { kind: "highlighter", label: "Highlighter", hint: "Click and drag to draw a translucent highlighter stroke.", points: 0, group: "Geometric shapes" },
  { kind: "arrowMarker", label: "Arrow marker", hint: "Click the tail, then the arrow head.", points: 2, group: "Geometric shapes" },
  { kind: "arrow", label: "Arrow", hint: "Click start and arrow tip.", points: 2, group: "Geometric shapes" },
  { kind: "arrowUp", label: "Arrow mark up", hint: "Click to place an up arrow marker.", points: 1, group: "Geometric shapes" },
  { kind: "arrowDown", label: "Arrow mark down", hint: "Click to place a down arrow marker.", points: 1, group: "Geometric shapes" },
  { kind: "rect", label: "Rectangle", hint: "Click two opposite corners.", points: 2, group: "Geometric shapes" },
  { kind: "rotatedRect", label: "Rotated rectangle", hint: "Click two points for one side, then a third for the width.", points: 3, group: "Geometric shapes" },
  { kind: "path", label: "Path", hint: "Click points along the path; double-click or Enter to finish.", points: 0, group: "Geometric shapes" },
  { kind: "circle", label: "Circle", hint: "Click the centre, then a point on the radius.", points: 2, group: "Geometric shapes" },
  { kind: "ellipse", label: "Ellipse", hint: "Click two ends of one axis, then a point on the other axis.", points: 3, group: "Geometric shapes" },
  { kind: "polyline", label: "Polyline", hint: "Click points to connect; double-click or Enter to finish.", points: 0, group: "Geometric shapes" },
  { kind: "triangle", label: "Triangle", hint: "Click three corners of the triangle.", points: 3, group: "Geometric shapes" },
  { kind: "arc", label: "Arc", hint: "Click three points on the arc.", points: 3, group: "Geometric shapes" },
  { kind: "curve", label: "Curve", hint: "Click start, control, then end to draw a curve.", points: 3, group: "Geometric shapes" },

  // Annotation tools
  { kind: "text", label: "Text", hint: "Click a location, then type inline or edit in properties.", points: 1, group: "Annotation tools" },
  { kind: "note", label: "Note", hint: "Click the anchor, then the label position; type inline.", points: 2, group: "Annotation tools" },
  { kind: "priceNote", label: "Price note", hint: "Click the price point, then the line end; type inline.", points: 2, group: "Annotation tools" },
  { kind: "callout", label: "Callout", hint: "Click the chart point, then the label position.", points: 2, group: "Annotation tools" },
  { kind: "priceLabel", label: "Price label", hint: "Click a point to tag its price.", points: 1, group: "Annotation tools" },
  { kind: "flagMark", label: "Flag mark", hint: "Click to place a flag marker; add text in properties.", points: 1, group: "Annotation tools" },

  // Emojis and icons (Vantick ships built-in symbol markers; see docs)
  { kind: "icon", label: "Icons", hint: "Pick a marker glyph in the rail flyout, then click to place it.", points: 1, group: "Emojis and icons" },
];

export function drawingToolMeta(kind: DrawingKind): DrawingToolMeta {
  return DRAWING_TOOLS.find((t) => t.kind === kind) ?? DRAWING_TOOLS[0]!;
}

export function drawingContextKey(slot: Pick<ChartSlot, "provider" | "symbol" | "timeframe">): string {
  return `${slot.provider}:${slot.symbol}:${slot.timeframe}`;
}

const DEFAULT_SLOTS: ChartSlot[] = [
  { provider: "binance", symbol: "BTCUSDT", timeframe: "1h" },
  { provider: "binance", symbol: "ETHUSDT", timeframe: "15m" },
  { provider: "binance", symbol: "SOLUSDT", timeframe: "4h" },
  { provider: "yahoo", symbol: "EURUSD=X", timeframe: "1d" },
];

export const DEFAULT_APPEARANCE: Appearance = {
  chartType: "candles",
  showVolume: false,
  upColor: SLK_CANDLE_UP,
  downColor: SLK_CANDLE_DOWN,
  wickUpColor: null,
  wickDownColor: null,
  borderVisible: true,
  borderUpColor: null,
  borderDownColor: null,
  lineColor: "#0072f5",
  areaTopColor: "rgba(0, 114, 245, 0.28)",
  areaBottomColor: "rgba(0, 114, 245, 0.02)",
  timeZone: "utc",
  timeFormat: "24",
  showLogo: true,
  showMarketStatus: true,
  showChartValues: true,
  showBarTimer: true,
  showClock: true,
  statusLineBackground: true,
  statusLineOpacity: 72,
  showIndicatorTitles: true,
  showIndicatorInputs: false,
  showIndicatorValues: true,
  backgroundOverride: null,
  gridVert: false,
  gridHorz: false,
  gridVertColor: null,
  gridHorzColor: null,
  crosshair: true,
  crosshairColor: null,
  crosshairWidth: 1,
  crosshairLineStyle: "dashed",
  watermark: true,
  watermarkColor: null,
  scalesTextColor: null,
  scalesTextSize: 11,
  scalesLines: true,
  scalesLinesColor: null,
  invertScale: false,
  showPriceLabel: true,
  showPriceLine: true,
  priceLineColor: null,
  priceLineWidth: 1,
  sessionBreaks: false,
  sessionBreakColor: null,
  sessionBreakWidth: 1,
  sessionBreakLineStyle: "dashed",
};

const LEGACY_CANDLE_UP = "#45a557";
const LEGACY_CANDLE_DOWN = "#e5484d";

/** Promote untouched legacy candle/grid defaults to the SLK style without overwriting custom choices. */
function upgradeToSlkCandles(app: Appearance): Appearance {
  const up = app.upColor.toLowerCase();
  const down = app.downColor.toLowerCase();
  const untouchedUp = up === LEGACY_CANDLE_UP || up === SLK_CANDLE_UP;
  const untouchedDown = down === LEGACY_CANDLE_DOWN || down === SLK_CANDLE_DOWN;
  const followUp = (value: string | null) => value !== null && (value.toLowerCase() === LEGACY_CANDLE_UP || value.toLowerCase() === SLK_CANDLE_UP);
  const followDown = (value: string | null) => value !== null && (value.toLowerCase() === LEGACY_CANDLE_DOWN || value.toLowerCase() === SLK_CANDLE_DOWN);
  const gridUntouched = app.gridVert && app.gridHorz && app.gridVertColor === null && app.gridHorzColor === null;
  return {
    ...app,
    upColor: up === LEGACY_CANDLE_UP ? SLK_CANDLE_UP : app.upColor,
    downColor: down === LEGACY_CANDLE_DOWN ? SLK_CANDLE_DOWN : app.downColor,
    wickUpColor: untouchedUp && followUp(app.wickUpColor) ? null : app.wickUpColor,
    wickDownColor: untouchedDown && followDown(app.wickDownColor) ? null : app.wickDownColor,
    borderUpColor: untouchedUp && followUp(app.borderUpColor) ? null : app.borderUpColor,
    borderDownColor: untouchedDown && followDown(app.borderDownColor) ? null : app.borderDownColor,
    gridVert: gridUntouched ? false : app.gridVert,
    gridHorz: gridUntouched ? false : app.gridHorz,
  };
}

export const DEFAULT_SMC: SmcSettings = {
  swings: false,
  labels: false,
  events: false,
  fvg: false,
  orderBlocks: false,
  liquidity: false,
  dealingRange: false,
};

/** Charts start clean like the SLK reference: no indicators, no volume pane. */
export const DEFAULT_INDICATORS: ChartIndicator[] = [];

const MAX_HISTORY = 40;
const MAX_RECENT_GLYPHS = 18;
const MAX_FAVOURITE_TOOLS = 24;
/** Just right of the 48px rail, below the pane legend. */
export const DEFAULT_FAVOURITES_BAR_POSITION: FavouritesBarPosition = { x: 1, y: 11 };

export interface ChartState {
  layout: LayoutCount;
  slots: ChartSlot[];
  activeSlot: number;
  /** Open chart tabs; the active tab's workspace lives in the fields above. */
  tabs: ChartTab[];
  activeTabId: string;
  indicators: ChartIndicator[];
  indicatorPresets: IndicatorPreset[];
  volumeProfile: VolumeProfileSettings;
  appearance: Appearance;
  smc: SmcSettings;
  smcOptions: Required<StructureOptions>;
  activeTool: DrawingTool;
  magnet: boolean;
  magnetStrength: MagnetStrength;
  keepDrawing: boolean;
  favouriteTools: DrawingKind[];
  favouritesBarVisible: boolean;
  favouritesBarOrientation: FavouritesBarOrientation;
  favouritesBarSize: FavouritesBarSize;
  favouritesBarPosition: FavouritesBarPosition;
  activeIcon: string;
  /** Recently picked emoji/icon glyphs, most recent first (SLK picker's "Recently used"). */
  recentGlyphs: string[];
  drawings: DrawingMap;
  /** Last local mutation timestamp (epoch ms) per chart context, used for last-write-wins cloud merge. */
  drawingUpdatedAt: Record<string, number>;
  /** Saved drawing templates (style + tool-specific settings, never geometry). */
  drawingTemplates: DrawingTemplate[];
  defaultDrawingTemplateId: string | null;
  /** Last copied drawing, kept in memory only (Ctrl+C / Ctrl+V and context-menu Paste). */
  drawingClipboard: DrawingClipboard | null;
  /** Last used style per tool, so new drawings of the same kind reuse it. */
  toolStyles: Partial<Record<DrawingKind, ToolStyle>>;
  past: DrawingMap[];
  future: DrawingMap[];
  savedLayouts: SavedLayout[];

  addTab: () => string;
  duplicateTab: (id: string) => void;
  setActiveTab: (id: string) => void;
  cycleTab: (step: 1 | -1) => void;
  closeTab: (id: string) => void;
  closeOtherTabs: (id: string) => void;
  renameTab: (id: string, name: string) => void;

  setLayout: (layout: LayoutCount) => void;
  setActiveSlot: (index: number) => void;
  updateSlot: (index: number, patch: Partial<ChartSlot>) => void;
  setSlotInstrument: (index: number, provider: ProviderId, symbol: string) => void;
  setSlotTimeframe: (index: number, timeframe: Timeframe) => void;
  setSlotToActive: (index: number) => void;

  addIndicator: (type: IndicatorType) => void;
  removeIndicator: (id: string) => void;
  toggleIndicator: (id: string) => void;
  setIndicatorParams: (id: string, params: Record<string, number>) => void;
  setIndicatorStyle: (id: string, patch: Pick<Partial<ChartIndicator>, "color" | "lineWidth">) => void;
  saveIndicatorPreset: (name: string) => string;
  applyIndicatorPreset: (id: string) => void;
  deleteIndicatorPreset: (id: string) => void;
  updateVolumeProfile: (patch: Partial<VolumeProfileSettings>) => void;
  updateAppearance: (patch: Partial<Appearance>) => void;
  resetAppearance: () => void;
  updateSmc: (patch: Partial<SmcSettings>) => void;
  updateSmcOptions: (patch: Partial<StructureOptions>) => void;

  setActiveTool: (tool: DrawingTool) => void;
  setMagnet: (on: boolean) => void;
  setMagnetStrength: (strength: MagnetStrength) => void;
  setKeepDrawing: (on: boolean) => void;
  toggleFavouriteTool: (kind: DrawingKind) => void;
  setFavouritesBarVisible: (visible: boolean) => void;
  setFavouritesBarOrientation: (orientation: FavouritesBarOrientation) => void;
  setFavouritesBarSize: (size: FavouritesBarSize) => void;
  setFavouritesBarPosition: (position: FavouritesBarPosition) => void;
  setActiveIcon: (glyph: string) => void;
  pushRecentGlyph: (glyph: string) => void;
  setToolStyle: (kind: DrawingKind, patch: Partial<ToolStyle>) => void;

  snapshotDrawings: () => void;
  addDrawing: (key: string, drawing: Omit<Drawing, "id" | "createdAt">, id?: string) => string;
  updateDrawing: (key: string, id: string, patch: Partial<Drawing>, history?: boolean) => void;
  removeDrawing: (key: string, id: string) => void;
  reorderDrawing: (key: string, id: string, direction: "front" | "back") => void;
  duplicateDrawing: (key: string, id: string) => string | null;
  copyDrawing: (key: string, id: string) => boolean;
  pasteDrawing: (key: string, shift?: { dt: number; dp: number }) => string | null;
  clearContextDrawings: (key: string) => void;
  patchAllDrawings: (patch: Partial<Pick<Drawing, "locked" | "hidden">>) => void;
  clearAllDrawings: () => void;
  undoDrawings: () => void;
  redoDrawings: () => void;
  mergeCloudDrawings: (remote: DrawingMap, remoteUpdatedAt: Record<string, number>) => void;

  saveDrawingTemplate: (source: Drawing, name: string) => string;
  applyTemplateToDrawing: (key: string, id: string, templateId: string) => void;
  deleteDrawingTemplate: (id: string) => void;
  setDefaultDrawingTemplate: (id: string | null) => void;

  saveLayout: (name: string) => string;
  restoreLayout: (id: string) => void;
  deleteLayout: (id: string) => void;
  replaceCloud: (layouts: SavedLayout[], drawings: DrawingMap) => void;
}

export function snapshotConfig(state: Pick<ChartState, "layout" | "slots" | "activeSlot" | "indicators" | "appearance" | "smc">): ChartConfig {
  return {
    layout: state.layout,
    slots: state.slots.map((s) => ({ ...s })),
    activeSlot: state.activeSlot,
    indicators: state.indicators.map((i) => ({ ...i, params: { ...i.params } })),
    appearance: { ...state.appearance },
    smc: { ...state.smc },
  };
}

function clampActive(layout: LayoutCount, activeSlot: number): number {
  return Math.min(activeSlot, layout - 1);
}

function cloneConfig(config: ChartConfig): ChartConfig {
  return {
    layout: config.layout,
    slots: config.slots.map((s) => ({ ...s })),
    activeSlot: config.activeSlot,
    indicators: config.indicators.map((i) => ({ ...i, params: { ...i.params } })),
    appearance: { ...config.appearance },
    smc: { ...config.smc },
  };
}

/** Store fields restored when a tab becomes active. */
type TabWorkspace = Pick<ChartState, "layout" | "slots" | "activeSlot" | "indicators" | "appearance" | "smc">;

function workspaceFromConfig(config: ChartConfig): TabWorkspace {
  const next = cloneConfig(config);
  return {
    layout: next.layout,
    slots: next.slots,
    activeSlot: clampActive(next.layout, next.activeSlot),
    indicators: next.indicators,
    appearance: { ...DEFAULT_APPEARANCE, ...next.appearance },
    smc: { ...DEFAULT_SMC, ...next.smc },
  };
}

/** Replace the active tab's snapshot with the live workspace fields. */
function withLiveActive(tabs: ChartTab[], live: ChartConfig, activeTabId: string): ChartTab[] {
  return tabs.map((t) => (t.id === activeTabId ? { ...t, config: cloneConfig(live) } : t));
}

const INITIAL_TAB: ChartTab = {
  id: "main",
  config: snapshotConfig({
    layout: 1,
    slots: DEFAULT_SLOTS,
    activeSlot: 0,
    indicators: DEFAULT_INDICATORS,
    appearance: DEFAULT_APPEARANCE,
    smc: DEFAULT_SMC,
  }),
};

export const useChart = create<ChartState>()(
  persist(
    (set, get) => ({
      layout: 1,
      slots: DEFAULT_SLOTS.map((s) => ({ ...s })),
      activeSlot: 0,
      tabs: [{ ...INITIAL_TAB, config: cloneConfig(INITIAL_TAB.config) }],
      activeTabId: INITIAL_TAB.id,
      indicators: [],
      indicatorPresets: [],
      volumeProfile: { ...DEFAULT_VOLUME_PROFILE },
      appearance: { ...DEFAULT_APPEARANCE },
      smc: { ...DEFAULT_SMC },
      smcOptions: { ...DEFAULT_STRUCTURE_OPTIONS },
      activeTool: "cursor",
      magnet: false,
      magnetStrength: "weak",
      keepDrawing: false,
      favouriteTools: [],
      favouritesBarVisible: true,
      favouritesBarOrientation: "horizontal",
      favouritesBarSize: "regular",
      favouritesBarPosition: { ...DEFAULT_FAVOURITES_BAR_POSITION },
      activeIcon: SLK_DEFAULT_ICON_GLYPH,
      recentGlyphs: [],
      drawings: {},
      drawingUpdatedAt: {},
      drawingTemplates: [],
      defaultDrawingTemplateId: null,
      drawingClipboard: null,
      toolStyles: {},
      past: [],
      future: [],
      savedLayouts: [],

      addTab: () => {
        const state = get();
        const live = snapshotConfig(state);
        const id = uid("tab");
        const tabs = withLiveActive(state.tabs, live, state.activeTabId);
        const index = tabs.findIndex((t) => t.id === state.activeTabId);
        // SLK opens the new tab right after the active one and clones its chart.
        tabs.splice(index + 1, 0, { id, config: cloneConfig(live) });
        set({ tabs, activeTabId: id });
        return id;
      },
      duplicateTab: (id) => {
        const state = get();
        const index = state.tabs.findIndex((t) => t.id === id);
        const found = state.tabs[index];
        if (index === -1 || !found) return;
        const live = snapshotConfig(state);
        const isActive = id === state.activeTabId;
        const source = isActive ? live : cloneConfig(found.config);
        const tabs = withLiveActive(state.tabs, live, state.activeTabId);
        const newId = uid("tab");
        tabs.splice(index + 1, 0, { id: newId, config: cloneConfig(source) });
        if (isActive) set({ tabs, activeTabId: newId });
        else set({ ...workspaceFromConfig(source), tabs, activeTabId: newId });
      },
      setActiveTab: (id) => {
        const state = get();
        if (id === state.activeTabId) return;
        const target = state.tabs.find((t) => t.id === id);
        if (!target) return;
        const live = snapshotConfig(state);
        const tabs = withLiveActive(state.tabs, live, state.activeTabId);
        set({ ...workspaceFromConfig(target.config), tabs, activeTabId: id });
      },
      cycleTab: (step) => {
        const state = get();
        if (state.tabs.length < 2) return;
        const index = state.tabs.findIndex((t) => t.id === state.activeTabId);
        const next = state.tabs[(index + step + state.tabs.length) % state.tabs.length];
        if (next) get().setActiveTab(next.id);
      },
      closeTab: (id) => {
        const state = get();
        if (state.tabs.length <= 1) return;
        const index = state.tabs.findIndex((t) => t.id === id);
        if (index === -1) return;
        const live = snapshotConfig(state);
        if (id !== state.activeTabId) {
          set({ tabs: withLiveActive(state.tabs.filter((t) => t.id !== id), live, state.activeTabId) });
          return;
        }
        const remaining = state.tabs.filter((t) => t.id !== id);
        // SLK parks the selection on the tab that slides into the closed slot (else the previous one).
        const next = remaining[Math.min(index, remaining.length - 1)];
        if (!next) return;
        set({ ...workspaceFromConfig(next.config), tabs: remaining, activeTabId: next.id });
      },
      closeOtherTabs: (id) => {
        const state = get();
        if (state.tabs.length <= 1) return;
        const target = state.tabs.find((t) => t.id === id);
        if (!target) return;
        if (id === state.activeTabId) {
          const live = snapshotConfig(state);
          set({ tabs: [{ ...target, config: cloneConfig(live) }] });
          return;
        }
        set({ ...workspaceFromConfig(target.config), tabs: [{ ...target, config: cloneConfig(target.config) }], activeTabId: id });
      },
      renameTab: (id, name) => {
        const clean = name.trim().slice(0, 40);
        set({
          tabs: get().tabs.map((t) => {
            if (t.id !== id) return t;
            const next = { ...t };
            if (clean) next.name = clean;
            else delete next.name;
            return next;
          }),
        });
      },

      setLayout: (layout) => set({ layout, activeSlot: clampActive(layout, get().activeSlot) }),
      setActiveSlot: (index) => {
        if (index >= 0 && index < get().layout) set({ activeSlot: index });
      },
      updateSlot: (index, patch) =>
        set({
          slots: get().slots.map((s, i) => {
            if (i !== index) return s;
            const next = { ...s, ...patch };
            if (patch.provider && patch.provider !== s.provider && !patch.symbol) {
              next.symbol =
                patch.provider === "binance"
                  ? "BTCUSDT"
                  : patch.provider === "yahoo"
                    ? "AAPL"
                    : patch.provider === "deriv"
                      ? "R_100"
                      : "EURUSD";
            }
            return next;
          }),
        }),
      setSlotInstrument: (index, provider, symbol) =>
        set({ slots: get().slots.map((s, i) => (i === index ? { ...s, provider, symbol } : s)) }),
      setSlotTimeframe: (index, timeframe) =>
        set({ slots: get().slots.map((s, i) => (i === index ? { ...s, timeframe } : s)) }),
      setSlotToActive: (index) => {
        const active = get().slots[get().activeSlot];
        if (!active) return;
        set({ slots: get().slots.map((s, i) => (i === index ? { ...active } : s)) });
      },

      addIndicator: (type) => {
        const exists = get().indicators.some((i) => i.type === type && type !== "sma" && type !== "ema");
        if (exists) return;
        const ind: ChartIndicator = {
          id: uid("ind"),
          type,
          params: defaultIndicatorParams(type),
          visible: true,
        };
        set({ indicators: [...get().indicators, ind] });
      },
      removeIndicator: (id) => set({ indicators: get().indicators.filter((i) => i.id !== id) }),
      toggleIndicator: (id) => set({ indicators: get().indicators.map((i) => (i.id === id ? { ...i, visible: !i.visible } : i)) }),
      setIndicatorParams: (id, params) =>
        set({ indicators: get().indicators.map((i) => (i.id === id ? { ...i, params: { ...i.params, ...params } } : i)) }),
      setIndicatorStyle: (id, patch) =>
        set({ indicators: get().indicators.map((i) => (i.id === id ? { ...i, ...patch } : i)) }),
      saveIndicatorPreset: (name) => {
        const id = uid("ip");
        const preset: IndicatorPreset = {
          id,
          name: name.trim().slice(0, 60) || `Preset ${get().indicatorPresets.length + 1}`,
          createdAt: new Date().toISOString(),
          indicators: get().indicators.map((i) => ({ ...i, params: { ...i.params } })),
        };
        set({ indicatorPresets: [preset, ...get().indicatorPresets].slice(0, 30) });
        return id;
      },
      applyIndicatorPreset: (id) => {
        const preset = get().indicatorPresets.find((p) => p.id === id);
        if (!preset) return;
        set({ indicators: preset.indicators.map((i) => ({ ...i, params: { ...i.params } })) });
      },
      deleteIndicatorPreset: (id) => set({ indicatorPresets: get().indicatorPresets.filter((p) => p.id !== id) }),
      updateVolumeProfile: (patch) => {
        const next = { ...get().volumeProfile, ...patch };
        next.rows = Math.min(80, Math.max(6, Math.round(next.rows)));
        next.valueAreaPct = Math.min(95, Math.max(50, Math.round(next.valueAreaPct)));
        next.fixedBars = Math.min(500, Math.max(20, Math.round(next.fixedBars)));
        set({ volumeProfile: next });
      },
      updateAppearance: (patch) => set({ appearance: { ...get().appearance, ...patch } }),
      resetAppearance: () => set({ appearance: { ...DEFAULT_APPEARANCE } }),
      updateSmc: (patch) => set({ smc: { ...get().smc, ...patch } }),
      updateSmcOptions: (patch) => {
        const next = { ...get().smcOptions, ...patch };
        next.swingLength = Math.min(20, Math.max(1, Math.round(next.swingLength)));
        next.equalTolerancePct = Math.min(2, Math.max(0, Math.round(next.equalTolerancePct * 100) / 100));
        next.rangeLookback = Math.min(500, Math.max(10, Math.round(next.rangeLookback)));
        set({ smcOptions: next });
      },

      setActiveTool: (tool) => set({ activeTool: tool }),
      setMagnet: (on) => set({ magnet: on }),
      setMagnetStrength: (strength) => set({ magnetStrength: strength }),
      setKeepDrawing: (on) => set({ keepDrawing: on }),
      toggleFavouriteTool: (kind) =>
        set((state) => {
          if (state.favouriteTools.includes(kind)) {
            return { favouriteTools: state.favouriteTools.filter((k) => k !== kind) };
          }
          // Starring appends to the bar and reveals it again, even when the bar was hidden.
          return {
            favouriteTools: [...state.favouriteTools, kind].slice(-MAX_FAVOURITE_TOOLS),
            favouritesBarVisible: true,
          };
        }),
      setFavouritesBarVisible: (visible) => set({ favouritesBarVisible: visible }),
      setFavouritesBarOrientation: (orientation) => set({ favouritesBarOrientation: orientation }),
      setFavouritesBarSize: (size) => set({ favouritesBarSize: size }),
      setFavouritesBarPosition: (position) =>
        set({
          favouritesBarPosition: {
            x: Math.min(100, Math.max(0, Math.round(position.x * 100) / 100)),
            y: Math.min(100, Math.max(0, Math.round(position.y * 100) / 100)),
          },
        }),
      setActiveIcon: (glyph) => set({ activeIcon: glyph.trim().slice(0, 48) || SLK_DEFAULT_ICON_GLYPH }),
      pushRecentGlyph: (glyph) => {
        const next = glyph.trim();
        if (parseIconGlyph(next).kind === "text") return;
        set({ recentGlyphs: [next, ...get().recentGlyphs.filter((g) => g !== next)].slice(0, MAX_RECENT_GLYPHS) });
      },
      setToolStyle: (kind, patch) => {
        const prev = get().toolStyles[kind] ?? { color: "#0072f5", width: 1.4, lineStyle: "solid" as LineStyleKind };
        set({ toolStyles: { ...get().toolStyles, [kind]: { ...prev, ...patch } } });
      },

      snapshotDrawings: () => {
        const { drawings, past } = get();
        set({ past: [...past, drawings].slice(-MAX_HISTORY), future: [] });
      },
      addDrawing: (key, drawing, givenId) => {
        const existing = get().drawings[key] ?? [];
        const id = givenId && !existing.some((d) => d.id === givenId) ? givenId : uid("dr");
        const now = new Date().toISOString();
        const full: Drawing = { ...drawing, id, createdAt: now, updatedAt: now };
        const { drawings, past, drawingUpdatedAt } = get();
        set({
          past: [...past, drawings].slice(-MAX_HISTORY),
          future: [],
          drawings: { ...drawings, [key]: [...(drawings[key] ?? []), full] },
          drawingUpdatedAt: { ...drawingUpdatedAt, [key]: Date.now() },
        });
        return id;
      },
      updateDrawing: (key, id, patch, history = true) => {
        const { drawings, past, drawingUpdatedAt } = get();
        const list = drawings[key] ?? [];
        if (!list.some((d) => d.id === id)) return;
        const stamped: Partial<Drawing> = { ...patch, updatedAt: new Date().toISOString() };
        const next = { ...drawings, [key]: list.map((d) => (d.id === id ? { ...d, ...stamped } : d)) };
        const stamps = { ...drawingUpdatedAt, [key]: Date.now() };
        set(history ? { past: [...past, drawings].slice(-MAX_HISTORY), future: [], drawings: next, drawingUpdatedAt: stamps } : { drawings: next, drawingUpdatedAt: stamps });
      },
      removeDrawing: (key, id) => {
        const { drawings, past, drawingUpdatedAt } = get();
        const list = drawings[key] ?? [];
        if (!list.some((d) => d.id === id)) return;
        set({
          past: [...past, drawings].slice(-MAX_HISTORY),
          future: [],
          drawings: { ...drawings, [key]: list.filter((d) => d.id !== id) },
          drawingUpdatedAt: { ...drawingUpdatedAt, [key]: Date.now() },
        });
      },
      reorderDrawing: (key, id, direction) => {
        const { drawings, past, drawingUpdatedAt } = get();
        const list = drawings[key] ?? [];
        const target = list.find((d) => d.id === id);
        if (!target) return;
        const rest = list.filter((d) => d.id !== id);
        const next = direction === "front" ? [...rest, target] : [target, ...rest];
        set({
          past: [...past, drawings].slice(-MAX_HISTORY),
          future: [],
          drawings: { ...drawings, [key]: next },
          drawingUpdatedAt: { ...drawingUpdatedAt, [key]: Date.now() },
        });
      },
      duplicateDrawing: (key, id) => {
        const drawing = (get().drawings[key] ?? []).find((d) => d.id === id);
        if (!drawing) return null;
        const copy: Omit<Drawing, "id" | "createdAt"> = {
          kind: drawing.kind,
          points: drawing.points.map((p) => ({ ...p })),
          color: drawing.color,
          width: drawing.width,
          lineStyle: drawing.lineStyle,
          text: drawing.text,
          extra: drawing.extra ? JSON.parse(JSON.stringify(drawing.extra)) : undefined,
        };
        return get().addDrawing(key, copy);
      },
      copyDrawing: (key, id) => {
        const drawing = (get().drawings[key] ?? []).find((d) => d.id === id);
        if (!drawing) return false;
        const { id: _id, createdAt: _createdAt, updatedAt: _updatedAt, locked: _locked, hidden: _hidden, ...clipboard } = drawing;
        set({ drawingClipboard: JSON.parse(JSON.stringify(clipboard)) as DrawingClipboard });
        return true;
      },
      pasteDrawing: (key, shift) => {
        const clip = get().drawingClipboard;
        if (!clip) return null;
        const dt = shift?.dt ?? 0;
        const dp = shift?.dp ?? 0;
        const copy: Omit<Drawing, "id" | "createdAt"> = {
          ...JSON.parse(JSON.stringify(clip)),
          points: clip.points.map((p) => ({ time: p.time + dt, price: p.price + dp })),
        };
        return get().addDrawing(key, copy);
      },
      clearContextDrawings: (key) => {
        const { drawings, past, drawingUpdatedAt } = get();
        if ((drawings[key] ?? []).length === 0) return;
        set({
          past: [...past, drawings].slice(-MAX_HISTORY),
          future: [],
          drawings: { ...drawings, [key]: [] },
          drawingUpdatedAt: { ...drawingUpdatedAt, [key]: Date.now() },
        });
      },
      patchAllDrawings: (patch) => {
        const { drawings, past, drawingUpdatedAt } = get();
        const keys = Object.keys(drawings);
        if (keys.length === 0) return;
        const now = Date.now();
        const next: DrawingMap = {};
        for (const key of keys) next[key] = (drawings[key] ?? []).map((d) => ({ ...d, ...patch }));
        const stamps = { ...drawingUpdatedAt };
        for (const key of keys) stamps[key] = now;
        set({ past: [...past, drawings].slice(-MAX_HISTORY), future: [], drawings: next, drawingUpdatedAt: stamps });
      },
      clearAllDrawings: () => {
        const { drawings, past, drawingUpdatedAt } = get();
        const keys = Object.keys(drawings);
        if (keys.every((k) => (drawings[k] ?? []).length === 0)) return;
        // Keep emptied context keys so the clear propagates to cloud sync as an empty list.
        const now = Date.now();
        const next: DrawingMap = { ...drawings };
        const stamps = { ...drawingUpdatedAt };
        for (const key of keys) {
          next[key] = [];
          stamps[key] = now;
        }
        set({ past: [...past, drawings].slice(-MAX_HISTORY), future: [], drawings: next, drawingUpdatedAt: stamps });
      },
      undoDrawings: () => {
        const { past, future, drawings, drawingUpdatedAt } = get();
        const prev = past[past.length - 1];
        if (!prev) return;
        const now = Date.now();
        const stamps = { ...drawingUpdatedAt };
        for (const key of new Set([...Object.keys(drawings), ...Object.keys(prev)])) stamps[key] = now;
        set({ drawings: prev, past: past.slice(0, -1), future: [drawings, ...future].slice(0, MAX_HISTORY), drawingUpdatedAt: stamps });
      },
      redoDrawings: () => {
        const { past, future, drawings, drawingUpdatedAt } = get();
        const next = future[0];
        if (!next) return;
        const now = Date.now();
        const stamps = { ...drawingUpdatedAt };
        for (const key of new Set([...Object.keys(drawings), ...Object.keys(next)])) stamps[key] = now;
        set({ drawings: next, past: [...past, drawings].slice(-MAX_HISTORY), future: future.slice(1), drawingUpdatedAt: stamps });
      },
      mergeCloudDrawings: (remote, remoteUpdatedAt) => {
        const { drawings, drawingUpdatedAt } = get();
        const remoteContexts: Record<string, { drawings: Drawing[]; updatedAt: number }> = {};
        for (const key of new Set([...Object.keys(remote), ...Object.keys(remoteUpdatedAt)])) {
          remoteContexts[key] = { drawings: remote[key] ?? [], updatedAt: remoteUpdatedAt[key] ?? 0 };
        }
        const result = mergeRemoteDrawings(drawings, drawingUpdatedAt, remoteContexts);
        if (result.changed) set({ drawings: result.drawings, drawingUpdatedAt: result.updatedAt });
      },

      saveDrawingTemplate: (source, name) => {
        const id = uid("dt");
        const style = captureDrawingStyle(source);
        const template: DrawingTemplate = {
          id,
          name: name.trim().slice(0, 60) || `Template ${get().drawingTemplates.length + 1}`,
          createdAt: new Date().toISOString(),
          ...style,
        };
        set({ drawingTemplates: [template, ...get().drawingTemplates].slice(0, 30) });
        return id;
      },
      applyTemplateToDrawing: (key, id, templateId) => {
        const template = get().drawingTemplates.find((t) => t.id === templateId);
        const drawing = (get().drawings[key] ?? []).find((d) => d.id === id);
        if (!template || !drawing || !templateMatchesKind(template, drawing.kind)) return;
        const next = applyDrawingTemplate(drawing, template);
        get().updateDrawing(key, id, { color: next.color, width: next.width, lineStyle: next.lineStyle, text: next.text, extra: next.extra }, true);
      },
      deleteDrawingTemplate: (id) =>
        set({
          drawingTemplates: get().drawingTemplates.filter((t) => t.id !== id),
          defaultDrawingTemplateId: get().defaultDrawingTemplateId === id ? null : get().defaultDrawingTemplateId,
        }),
      setDefaultDrawingTemplate: (id) => set({ defaultDrawingTemplateId: id }),

      saveLayout: (name) => {
        const id = uid("lay");
        const saved: SavedLayout = {
          id,
          name: name.trim() || `Layout ${get().savedLayouts.length + 1}`,
          savedAt: new Date().toISOString(),
          config: snapshotConfig(get()),
        };
        set({ savedLayouts: [saved, ...get().savedLayouts].slice(0, 30) });
        return id;
      },
      restoreLayout: (id) => {
        const saved = get().savedLayouts.find((l) => l.id === id);
        if (!saved) return;
        const cfg = saved.config;
        set({
          layout: cfg.layout,
          slots: cfg.slots.map((s) => ({ ...s })),
          activeSlot: clampActive(cfg.layout, cfg.activeSlot),
          indicators: cfg.indicators.map((i) => ({ ...i, params: { ...i.params } })),
          appearance: { ...DEFAULT_APPEARANCE, ...cfg.appearance },
          smc: { ...DEFAULT_SMC, ...cfg.smc },
        });
      },
      deleteLayout: (id) => set({ savedLayouts: get().savedLayouts.filter((l) => l.id !== id) }),
      replaceCloud: (layouts, drawings) =>
        set({
          savedLayouts: layouts ?? [],
          drawings: { ...get().drawings, ...(drawings ?? {}) },
        }),
    }),
    {
      name: "vantick.chart.v1",
      version: 6,
      migrate: (persisted, version) => {
        const state = (persisted ?? {}) as Partial<ChartState>;
        let appearance = { ...DEFAULT_APPEARANCE, ...(state.appearance ?? {}) } as Appearance;
        if (version < 5) {
          // v5: SLK Radar candle palette and gridless canvas; promote only untouched legacy defaults.
          appearance = upgradeToSlkCandles(appearance);
        }
        // v2: charts start clean (SLK reference) — drop the legacy default
        // indicators, volume histogram and structure overlays from saved state.
        const base: Partial<ChartState> =
          version < 2
            ? { ...state, indicators: [], appearance: { ...appearance, showVolume: false }, smc: { ...DEFAULT_SMC } }
            : { ...state, appearance };
        // v6: the tab strip became a set of independent chart tabs (SLK Radar model);
        // seed the first tab from whatever workspace the previous version persisted.
        const storedTabs = Array.isArray(base.tabs)
          ? base.tabs.filter((t) => t && typeof t.id === "string" && t.config && Array.isArray(t.config.slots))
          : [];
        const [firstStored] = storedTabs;
        if (firstStored) {
          const tabs = storedTabs.map((t) => ({ ...t, config: cloneConfig(t.config) }));
          const activeTabId = tabs.some((t) => t.id === base.activeTabId) ? (base.activeTabId as string) : firstStored.id;
          return { ...base, tabs, activeTabId } as ChartState;
        }
        const layout: LayoutCount = base.layout === 2 || base.layout === 3 || base.layout === 4 ? base.layout : 1;
        const slots = Array.isArray(base.slots) && base.slots.length > 0 ? base.slots.map((s) => ({ ...s })) : DEFAULT_SLOTS.map((s) => ({ ...s }));
        const config = snapshotConfig({
          layout,
          slots,
          activeSlot: clampActive(layout, Math.max(0, Number(base.activeSlot) || 0)),
          indicators: Array.isArray(base.indicators) ? base.indicators : [],
          appearance: (base.appearance ?? appearance) as Appearance,
          smc: (base.smc ?? DEFAULT_SMC) as SmcSettings,
        });
        return { ...base, tabs: [{ id: "main", config }], activeTabId: "main" } as ChartState;
      },
      partialize: (s) => ({
        layout: s.layout,
        slots: s.slots,
        activeSlot: s.activeSlot,
        tabs: s.tabs,
        activeTabId: s.activeTabId,
        indicators: s.indicators,
        indicatorPresets: s.indicatorPresets,
        volumeProfile: s.volumeProfile,
        appearance: s.appearance,
        smc: s.smc,
        smcOptions: s.smcOptions,
        activeTool: s.activeTool,
        magnet: s.magnet,
        magnetStrength: s.magnetStrength,
        keepDrawing: s.keepDrawing,
        favouriteTools: s.favouriteTools,
        favouritesBarVisible: s.favouritesBarVisible,
        favouritesBarOrientation: s.favouritesBarOrientation,
        favouritesBarSize: s.favouritesBarSize,
        favouritesBarPosition: s.favouritesBarPosition,
        activeIcon: s.activeIcon,
        recentGlyphs: s.recentGlyphs,
        drawings: s.drawings,
        drawingUpdatedAt: s.drawingUpdatedAt,
        drawingTemplates: s.drawingTemplates,
        defaultDrawingTemplateId: s.defaultDrawingTemplateId,
        toolStyles: s.toolStyles,
        savedLayouts: s.savedLayouts,
      }),
    },
  ),
);
