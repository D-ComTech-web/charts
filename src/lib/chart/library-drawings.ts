import {
  defaultStyleFor,
  type DataPoint as LibPoint,
  type Drawing as LibDrawing,
  type DrawingKind as LibKind,
  type DrawingStyle as LibStyle,
  type NewDrawing as LibNewDrawing,
} from "lightweight-charts-drawing";
import type { UTCTimestamp } from "lightweight-charts";
import type { Drawing, DrawingExtra, DrawingKind, DrawingPoint } from "@/store/chart";
import { isFibDrawingKind, resolveFibSettings } from "@/lib/chart/drawing-settings";
import { isPositionKind, resolvePositionSettings, type PositionStatId } from "@/lib/chart/position-settings";

/** Our tool id -> the library's drawing kind. */
export const LIB_KIND_BY_TOOL: Record<DrawingKind, LibKind> = {
  trend: "trend-line",
  ray: "ray",
  infoLine: "info-line",
  extended: "extended-line",
  trendAngle: "trend-angle",
  horizontal: "horizontal-line",
  horizontalRay: "horizontal-ray",
  vertical: "vertical-line",
  crossLine: "cross-line",
  channel: "parallel-channel",
  regressionTrend: "regression-trend",
  flatTopBottom: "flat-top-bottom",
  disjointChannel: "disjoint-channel",
  pitchfork: "pitchfork",
  schiffPitchfork: "schiff-pitchfork",
  fib: "fib-retracement",
  fibExt: "trend-based-fib-extension",
  fibChannel: "fib-channel",
  fibTimeZone: "fib-time-zone",
  gannBox: "gann-box",
  gannFan: "gann-fan",
  xabcd: "xabcd-pattern",
  headShoulders: "head-and-shoulders",
  abcd: "abcd-pattern",
  trianglePattern: "triangle-pattern",
  threeDrives: "three-drives-pattern",
  elliottImpulse: "elliott-impulse",
  elliottCorrection: "elliott-correction",
  long: "long-position",
  short: "short-position",
  anchoredVwap: "anchored-vwap",
  fixedRangeVolumeProfile: "fixed-range-volume-profile",
  anchoredVolumeProfile: "anchored-volume-profile",
  priceRange: "price-range",
  dateRange: "date-range",
  datePriceRange: "date-and-price-range",
  measure: "info-line",
  brush: "brush",
  highlighter: "highlighter",
  arrowMarker: "arrow-marker",
  arrow: "arrow",
  arrowUp: "arrow-mark-up",
  arrowDown: "arrow-mark-down",
  rect: "rectangle",
  rotatedRect: "rotated-rectangle",
  path: "path",
  circle: "circle",
  ellipse: "ellipse",
  polyline: "polyline",
  triangle: "triangle",
  arc: "arc",
  curve: "curve",
  text: "text",
  note: "note",
  priceNote: "price-note",
  callout: "callout",
  priceLabel: "price-label",
  flagMark: "flag-mark",
  icon: "font-icon",
};

const TOOL_BY_LIB_KIND: Partial<Record<LibKind, DrawingKind>> = {
  "trend-line": "trend",
  ray: "ray",
  "info-line": "infoLine",
  "extended-line": "extended",
  "trend-angle": "trendAngle",
  "horizontal-line": "horizontal",
  "horizontal-ray": "horizontalRay",
  "vertical-line": "vertical",
  "cross-line": "crossLine",
  "parallel-channel": "channel",
  "regression-trend": "regressionTrend",
  "flat-top-bottom": "flatTopBottom",
  "disjoint-channel": "disjointChannel",
  pitchfork: "pitchfork",
  "schiff-pitchfork": "schiffPitchfork",
  "fib-retracement": "fib",
  "trend-based-fib-extension": "fibExt",
  "fib-channel": "fibChannel",
  "fib-time-zone": "fibTimeZone",
  "gann-box": "gannBox",
  "gann-fan": "gannFan",
  "xabcd-pattern": "xabcd",
  "head-and-shoulders": "headShoulders",
  "abcd-pattern": "abcd",
  "triangle-pattern": "trianglePattern",
  "three-drives-pattern": "threeDrives",
  "elliott-impulse": "elliottImpulse",
  "elliott-correction": "elliottCorrection",
  "long-position": "long",
  "short-position": "short",
  "anchored-vwap": "anchoredVwap",
  "fixed-range-volume-profile": "fixedRangeVolumeProfile",
  "anchored-volume-profile": "anchoredVolumeProfile",
  "price-range": "priceRange",
  "date-range": "dateRange",
  "date-and-price-range": "datePriceRange",
  brush: "brush",
  highlighter: "highlighter",
  "arrow-marker": "arrowMarker",
  arrow: "arrow",
  "arrow-mark-up": "arrowUp",
  "arrow-mark-down": "arrowDown",
  rectangle: "rect",
  "rotated-rectangle": "rotatedRect",
  path: "path",
  circle: "circle",
  ellipse: "ellipse",
  polyline: "polyline",
  triangle: "triangle",
  arc: "arc",
  curve: "curve",
  text: "text",
  note: "note",
  "price-note": "priceNote",
  callout: "callout",
  "price-label": "priceLabel",
  "flag-mark": "flagMark",
  "font-icon": "icon",
};

/** Stored point count of each fixed-size library tool. Variable-length tools are absent. */
const LIB_POINT_COUNT: Partial<Record<LibKind, number>> = {
  "horizontal-line": 1,
  "horizontal-ray": 1,
  "vertical-line": 1,
  "cross-line": 1,
  "arrow-mark-up": 1,
  "arrow-mark-down": 1,
  "flag-mark": 1,
  "price-label": 1,
  "font-icon": 1,
  text: 1,
  "anchored-vwap": 1,
  "anchored-volume-profile": 1,
  "trend-line": 2,
  ray: 2,
  "extended-line": 2,
  "info-line": 2,
  "trend-angle": 2,
  arrow: 2,
  "arrow-marker": 2,
  rectangle: 2,
  "gann-box": 2,
  "gann-fan": 2,
  "fib-retracement": 2,
  "fib-time-zone": 2,
  "price-range": 2,
  "date-range": 2,
  "date-and-price-range": 2,
  "fixed-range-volume-profile": 2,
  "long-position": 2,
  "short-position": 2,
  "trend-based-fib-extension": 3,
  "parallel-channel": 3,
  pitchfork: 3,
  "schiff-pitchfork": 3,
  "flat-top-bottom": 3,
  "disjoint-channel": 3,
  "fib-channel": 3,
  curve: 3,
  "rotated-rectangle": 3,
  ellipse: 3,
  arc: 3,
  triangle: 3,
  "abcd-pattern": 4,
  "triangle-pattern": 4,
  "elliott-correction": 4,
  "xabcd-pattern": 5,
  "elliott-impulse": 6,
  "head-and-shoulders": 7,
  "three-drives-pattern": 7,
  note: 2,
  "price-note": 2,
  callout: 2,
};

/** Tools whose stored point model differs enough from a pre-library drawing that it is kept as a polyline. */
const LEGACY_POLYLINE_KINDS = new Set<LibKind>(["head-and-shoulders", "triangle-pattern", "three-drives-pattern"]);

const POSITION_STAT_MAP: Record<PositionStatId, string> = {
  tpPriceOffset: "tpPriceOffset",
  tpPercentOffset: "tpPercentOffset",
  tpPips: "tpTickOffset",
  tpAmount: "tpAmount",
  tpPnl: "tpPL",
  openPnl: "openClosePL",
  qty: "qty",
  rr: "riskRewardRatio",
  slPriceOffset: "slPriceOffset",
  slPercentOffset: "slPercentOffset",
  slPips: "slTickOffset",
  slAmount: "slAmount",
  slPnl: "slPL",
};

const TEXT_TOOLS = new Set<DrawingKind>(["text", "note", "priceNote", "callout"]);

export interface LibConvertOptions {
  /** Length of one chart bar in seconds; used to offset legacy one-point tools. */
  barSeconds?: number;
  priceToY?: (price: number) => number | null;
  yToPrice?: (y: number) => number | null;
}

export function toolKindForLib(libKind: LibKind, fallback?: DrawingKind | null): DrawingKind {
  return fallback ?? TOOL_BY_LIB_KIND[libKind] ?? "polyline";
}

export function libKindForTool(tool: DrawingKind): LibKind {
  return LIB_KIND_BY_TOOL[tool];
}

function toLibPoint(p: DrawingPoint): LibPoint {
  return { time: p.time as UTCTimestamp, price: p.price };
}

function toOurPoint(p: { time: unknown; price: number }): DrawingPoint {
  return { time: Number(p.time), price: p.price };
}

function clampNumber(value: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, value));
}

function offsetPointPx(p: DrawingPoint, dx: number, dy: number, opts: LibConvertOptions): DrawingPoint {
  const out = { ...p };
  if (dx !== 0 && opts.barSeconds) out.time = p.time + dx * opts.barSeconds;
  if (dy !== 0 && opts.priceToY && opts.yToPrice) {
    const y = opts.priceToY(p.price);
    if (y !== null) {
      const next = opts.yToPrice(y + dy);
      if (next !== null && Number.isFinite(next)) out.price = next;
    }
  }
  return out;
}

/** Turns a stored drawing's points into the point tuple the library expects for its kind. */
function normalizePoints(
  libKind: LibKind,
  kind: DrawingKind,
  rawPts: DrawingPoint[],
  opts: LibConvertOptions,
): { libKind: LibKind; points: LibPoint[] } | null {
  if (rawPts.length === 0) return null;
  let pts = rawPts;
  let target = libKind;

  if ((libKind === "long-position" || libKind === "short-position") && pts.length >= 1) {
    const entry = pts[0]!;
    const stopPt = pts[1] ?? entry;
    const close = { time: stopPt.time || entry.time, price: entry.price };
    return { libKind, points: [toLibPoint(entry), toLibPoint(close)] };
  }

  const want = LIB_POINT_COUNT[libKind];
  const fixed = LEGACY_POLYLINE_KINDS.has(libKind) && want !== undefined && pts.length !== want;
  if (fixed) {
    target = "polyline";
    pts = rawPts;
  } else if (want !== undefined && pts.length !== want) {
    const first = pts[0]!;
    const last = pts[pts.length - 1]!;
    switch (libKind) {
      case "note":
      case "price-note":
        // Legacy one-click notes: place the label box above the anchor.
        pts = [first, offsetPointPx(first, 0, -34, opts)];
        break;
      case "arrow-marker": {
        // Legacy one-click marker: tail one bar to the left of the head.
        const tail = opts.barSeconds ? { time: first.time - opts.barSeconds, price: first.price } : first;
        pts = [tail, last];
        break;
      }
      case "trend-based-fib-extension": {
        const dt = last.time - first.time;
        const dp = last.price - first.price;
        pts = [first, last, { time: last.time + dt * 0.618, price: last.price + dp * 0.618 }];
        break;
      }
      case "ellipse": {
        const corner = pts[pushIndex(pts.length, 2)] ?? last;
        pts = [
          first,
          { time: corner.time, price: first.price },
          { time: (first.time + corner.time) / 2, price: corner.price },
        ];
        break;
      }
      case "parallel-channel":
        pts = [first, last, { time: first.time, price: last.price }];
        break;
      case "arc":
        if (pts.length === 2) pts = [pts[0]!, offsetPointPx(pts[1]!, 0, -24, opts)];
        break;
      default:
        if (pts.length > want) pts = pts.slice(0, want);
        break;
    }
    if (pts.length !== (LIB_POINT_COUNT[target] ?? pts.length) && LIB_POINT_COUNT[target] !== undefined) {
      return null;
    }
  }

  if ((target === "polyline" || target === "path" || target === "brush" || target === "highlighter") && pts.length < 2) {
    return null;
  }
  return { libKind: target, points: pts.map(toLibPoint) };
}

function pushIndex(len: number, fallback: number): number {
  return len > 1 ? len - 1 : fallback;
}

function buildStyle(d: Drawing, libKind: LibKind): LibStyle {
  const style: LibStyle = {
    ...defaultStyleFor(libKind),
    color: d.color,
    width: Number.isFinite(d.width) ? d.width : 2,
    lineStyle: d.lineStyle ?? "solid",
  };

  if (d.kind === "fib" && isFibDrawingKind(d.kind)) {
    const fib = resolveFibSettings(d);
    style.color = fib.singleColor ?? d.color;
    style.width = fib.trendLineWidth;
    style.lineStyle = fib.trendLineStyle;
    style.levels = fib.levels.map((l) => ({
      coeff: l.value,
      color: fib.singleColor ?? l.color,
      visible: l.enabled,
      width: fib.levelsLineWidth,
      style: fib.levelsLineStyle,
    }));
    style.reverse = fib.reverse;
    style.extendLeft = fib.extendLeft;
    style.extendRight = fib.extendRight;
    style.fillBackground = fib.background;
    style.transparency = clampNumber(100 - fib.backgroundOpacity, 0, 100);
    style.showPrices = fib.prices;
    style.showCoeffs = fib.levelLabels;
    style.labelFontSize = fib.fontSize;
    style.horzLabelsAlign = fib.labelsAcross;
    style.vertLabelsAlign = fib.labelsVertical;
    style.fibLevelsAsPercents = fib.levelsMode === "percent";
  }

  if (isPositionKind(d.kind)) {
    const pos = resolvePositionSettings(d);
    style.color = pos.linesColor;
    style.width = pos.lineWidth;
    style.lineStyle = pos.lineStyle;
    style.stopColor = pos.stopColor;
    style.targetColor = pos.targetColor;
    style.textColor = pos.textColor;
    style.fontSize = pos.fontSize;
    style.showPriceLabels = pos.showPriceLabels;
    style.showStats = pos.showStats;
    style.compactStats = pos.compactStats;
    style.accountSize = pos.accountSize;
    style.lotSize = pos.lotSize;
    style.leverage = pos.leverage;
    style.qtyPrecision = String(pos.qtyPrecision);
    style.riskDisplayMode = pos.riskUnit === "percent" ? "percents" : "money";
    if (pos.riskUnit === "percent") style.riskPercent = pos.risk;
    else style.riskAmount = pos.risk;
    const stats: Record<string, boolean> = {};
    for (const id of Object.keys(POSITION_STAT_MAP) as PositionStatId[]) {
      stats[POSITION_STAT_MAP[id]] = pos.stats.includes(id);
    }
    style.positionStats = stats;
  }

  return style;
}

export function toLibDrawing(d: Drawing, opts: LibConvertOptions = {}): LibDrawing | null {
  const baseKind = LIB_KIND_BY_TOOL[d.kind];
  if (!baseKind) return null;
  const normalized = normalizePoints(baseKind, d.kind, d.points, opts);
  if (!normalized) return null;
  const libKind = normalized.libKind;
  const style = buildStyle(d, libKind);

  if (isPositionKind(d.kind) && normalized.points.length >= 2) {
    const entry = normalized.points[0]!;
    const close = normalized.points[1]!;
    const stopPt = d.points[1];
    const stopDistance = stopPt ? Math.abs(stopPt.price - entry.price) : Math.abs(close.price - entry.price);
    const distance = stopDistance > 1e-12 ? stopDistance : Math.max(Math.abs(entry.price) * 0.005, 1e-6);
    const rr = clampNumber(d.extra?.rr ?? 1, 0.1, 50);
    style.stopLevel = distance;
    style.profitLevel = distance * rr;
  }

  const drawing: Record<string, unknown> = {
    id: d.id,
    kind: libKind,
    points: normalized.points,
    style,
  };
  if (TEXT_TOOLS.has(d.kind)) drawing.text = d.text ?? "";
  if (d.kind === "icon") drawing.glyph = d.text || "●";
  if (d.locked) drawing.locked = true;
  if (d.hidden) drawing.hidden = true;
  if (libKind === "circle" || libKind === "arc" || libKind === "rotated-rectangle") drawing.fmt = 2;
  return drawing as unknown as LibNewDrawing as unknown as LibDrawing;
}

export type DrawingPatch = Pick<Drawing, "points" | "color" | "width" | "lineStyle" | "text" | "locked" | "hidden" | "extra">;

export function fromLibDrawing(lib: LibDrawing, kind: DrawingKind, existing?: Drawing): DrawingPatch {
  const style = lib.style;
  const libPoints = lib.points as readonly { time: unknown; price: number }[];
  const points: DrawingPoint[] = libPoints.map(toOurPoint);

  let extra: DrawingExtra | undefined = existing?.extra;
  if (isPositionKind(kind) && points.length >= 2) {
    const entry = points[0]!;
    const close = points[1]!;
    const stopDistance = style.stopLevel ?? Math.abs(close.price - entry.price);
    const profitDistance = style.profitLevel ?? stopDistance;
    const stopPrice = kind === "short" ? entry.price + stopDistance : entry.price - stopDistance;
    points[1] = { time: close.time, price: stopPrice };
    const rr = stopDistance > 1e-12 ? clampNumber(profitDistance / stopDistance, 0.1, 50) : (existing?.extra?.rr ?? 1);
    extra = { ...existing?.extra, rr: Number(rr.toFixed(3)) };
  }

  const text =
    kind === "icon"
      ? (typeof lib.glyph === "string" ? lib.glyph : existing?.text)
      : typeof lib.text === "string"
        ? lib.text
        : existing?.text;

  return {
    points,
    color: style.color ?? existing?.color ?? "#2962ff",
    width: style.width ?? existing?.width ?? 2,
    lineStyle: style.lineStyle ?? existing?.lineStyle ?? "solid",
    text,
    locked: Boolean(lib.locked),
    hidden: Boolean(lib.hidden),
    extra,
  };
}
