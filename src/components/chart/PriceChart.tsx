"use client";

import { useEffect, useId, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import {
  AreaSeries,
  BarSeries,
  BaselineSeries,
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  LineStyle,
  createChart,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type Logical,
  type MouseEventParams,
  type TickMarkType,
  type Time,
  type UTCTimestamp,
} from "lightweight-charts";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Copy, Eye, EyeOff, Layers, Lock, LockOpen, Minus, Plus, RotateCcw, Settings2, Trash2 } from "lucide-react";
import { SlkUiGlyph } from "@/components/chart/slk-tool-icons";
import { BrandMark } from "@/components/brand";
import { InstrumentIcon } from "@/components/instrument-icon";
import { publishCrosshair, subscribeCrosshair } from "@/lib/client/crosshair-bus";
import { registerChartSnapshot } from "@/lib/client/chart-registry";
import { toast } from "@/lib/client/toast";
import { useLiveMarket } from "@/lib/client/use-live-market";
import { mergeLiveTick } from "@/lib/live";
import { useMarketStatusEntry } from "@/store/market-status";
import { BarCloseTimer, BookQuote, UtcClock } from "./LiveStatus";
import { DrawingSelectionToolbar } from "./DrawingSelectionToolbar";
import { DrawingSettingsModal } from "./ObjectTreeDock";
import { cls, fmtPrice } from "@/lib/format";
import { computeIndicator, defaultIndicatorParams, indicatorDef, type IndicatorType } from "@/lib/indicators";
import { computeIndicatorReadouts } from "@/lib/indicator-readouts";
import { computeVolumeProfile, selectProfileCandles, type VolumeProfileResult } from "@/lib/volume-profile";
import { FREEHAND_TOOLS, VARIABLE_POINT_TOOLS } from "@/lib/drawing-tool-catalog";
import { VolumeProfileOverlay } from "./volume-profile-overlay";
import { SmcOverlay } from "./smc-overlay";
import { analyzeStructure, type StructureResult } from "@/lib/structure";
import { findInstrument, instrumentLabel } from "@/lib/market/instruments";
import { providerInfo, timeframeLabel, timeframeSeconds, type Candle } from "@/lib/types";
import { findSessionBreaks, formatCrosshairTime, formatTickMark } from "@/lib/chart-format";
import type { LineStyleKind } from "@/lib/drawing-geometry";
import {
  drawingToolMeta,
  useChart,
  type Appearance,
  type ChartSlot,
  type ChartType,
  type Drawing,
  type DrawingKind,
  type DrawingPoint,
  type DrawingTool,
} from "@/store/chart";
import { usePreferences } from "@/store/preferences";
import { getChartPalette, defaultDrawingColor, indicatorColors, withAlpha, type ChartPalette } from "./palette";
import { resolveCandleColors } from "@/lib/chart/candle-colors";
import { renderDrawingShape, type PxPoint } from "./drawing-shapes";
import { targetPriceFor } from "@/lib/chart/position-settings";

// Lightweight Charts v5 series APIs are generic over series type; this component manages
// heterogeneous series collections, so a permissive alias keeps the plumbing readable.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnySeries = ISeriesApi<any, any>;

interface BuiltIndicator {
  id: string;
  type: IndicatorType;
  params: Record<string, number>;
  colors: string[];
  series: AnySeries[];
}

interface Built {
  chart: IChartApi;
  slotKey: string;
  mainSeries: AnySeries;
  volumeSeries: AnySeries | null;
  kind: ChartType;
  indicatorSeries: BuiltIndicator[];
  priceLines: IPriceLine[];
  paneCount: number;
  dispose: () => void;
}

export interface PriceChartProps {
  slot: ChartSlot;
  candles: Candle[];
  paneIndex: number;
  isActive: boolean;
  onActivate: () => void;
  selectedDrawingId: string | null;
  onSelectDrawing: (id: string | null) => void;
  replay?: boolean;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  onOpenObjects?: () => void;
  onOpenChartSettings?: () => void;
}

const EMPTY_DRAWINGS: Drawing[] = [];

const TOOL_LINE_WIDTH: Partial<Record<DrawingKind, number>> = {
  trend: 1.8,
  ray: 1.8,
  extended: 1.8,
  arrow: 1.8,
  measure: 1.8,
  highlighter: 3.2,
  arrowMarker: 2,
  arrowUp: 2.4,
  arrowDown: 2.4,
  flagMark: 1.6,
};
const TEXT_DEFAULT: Partial<Record<DrawingKind, string>> = { text: "Text note", callout: "Callout", note: "Note" };

function defaultWidthFor(kind: DrawingKind): number {
  return TOOL_LINE_WIDTH[kind] ?? 1.4;
}

function fallbackTextFor(kind: DrawingKind): string {
  if (kind === "callout") return "Callout";
  if (kind === "note") return "Note";
  return "Text note";
}

function isFreehandTool(tool: DrawingTool | null): tool is DrawingKind {
  return tool !== null && tool !== "cursor" && tool !== "eraser" && FREEHAND_TOOLS.has(tool);
}

function isVariablePointTool(tool: DrawingTool | null): tool is DrawingKind {
  return tool !== null && tool !== "cursor" && tool !== "eraser" && VARIABLE_POINT_TOOLS.has(tool);
}

function nearestHighLow(candle: Candle, price: number): number {
  return Math.abs(candle.high - price) <= Math.abs(candle.low - price) ? candle.high : candle.low;
}

function lwLineStyle(style: LineStyleKind): LineStyle {
  return style === "solid" ? LineStyle.Solid : style === "dashed" ? LineStyle.Dashed : LineStyle.Dotted;
}

function dashForStyle(style: LineStyleKind): string | undefined {
  return style === "solid" ? undefined : style === "dashed" ? "5 4" : "2 3";
}

function styleChartOptions(pal: ChartPalette, app: Appearance, intraday: boolean, scaleMargins: { top: number; bottom: number }) {
  const textColor = app.scalesTextColor ?? pal.muted;
  const axisLine = app.scalesLines ? app.scalesLinesColor ?? pal.line : "transparent";
  const background = app.backgroundOverride ?? pal.bg;
  const crossColor = app.crosshairColor ?? withAlpha(pal.accent, 0.5);
  const display = { timeZone: app.timeZone, hourFormat: app.timeFormat };
  return {
    layout: {
      background: { type: ColorType.Solid, color: background },
      textColor,
      fontSize: app.scalesTextSize,
      panes: { separatorColor: pal.line, separatorHoverColor: pal.lineStrong, enableResize: true },
    },
    grid: {
      vertLines: { color: app.gridVertColor ?? pal.grid, visible: app.gridVert },
      horzLines: { color: app.gridHorzColor ?? pal.grid, visible: app.gridHorz },
    },
    crosshair: {
      mode: app.crosshair ? CrosshairMode.Normal : CrosshairMode.Hidden,
      vertLine: {
        color: crossColor,
        width: app.crosshairWidth,
        style: lwLineStyle(app.crosshairLineStyle),
        labelBackgroundColor: pal.surface2,
      },
      horzLine: {
        color: crossColor,
        width: app.crosshairWidth,
        style: lwLineStyle(app.crosshairLineStyle),
        labelBackgroundColor: pal.surface2,
      },
    },
    rightPriceScale: {
      borderColor: axisLine,
      invertScale: app.invertScale,
      ticksVisible: app.scalesLines,
      scaleMargins,
    },
    leftPriceScale: { visible: false, borderColor: axisLine },
    timeScale: {
      borderColor: axisLine,
      ticksVisible: app.scalesLines,
      timeVisible: intraday,
      secondsVisible: false,
      rightOffset: 5,
      barSpacing: 7,
      minBarSpacing: 0.4,
      fixLeftEdge: false,
      lockVisibleTimeRangeOnResize: true,
      tickMarkFormatter: (time: Time, tickMarkType: TickMarkType) =>
        formatTickMark(Number(time), tickMarkType, display),
    },
    localization: {
      priceFormatter: (p: number) => fmtPrice(p),
      timeFormatter: (time: Time) => formatCrosshairTime(Number(time), intraday, display),
    },
  };
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

function nearestIndex(candles: Candle[], time: number): number {
  const n = candles.length;
  if (n === 0) return -1;
  let lo = 0;
  let hi = n - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (candles[mid]!.time < time) lo = mid + 1;
    else hi = mid;
  }
  if (lo > 0 && Math.abs(candles[lo - 1]!.time - time) <= Math.abs(candles[lo]!.time - time)) return lo - 1;
  return lo;
}

function clampIndex(candles: Candle[], idx: number): number {
  return n0(idx, candles.length - 1);
}

function n0(v: number, max: number): number {
  return Math.max(0, Math.min(max, Math.round(v)));
}

function nearestOhlc(candle: Candle, price: number): number {
  const vals = [candle.open, candle.high, candle.low, candle.close];
  let best = vals[0]!;
  for (const v of vals) if (Math.abs(v - price) < Math.abs(best - price)) best = v;
  return best;
}

function timeAxisLabel(time: number, intraday: boolean, app: Appearance): string {
  return formatCrosshairTime(time, intraday, { timeZone: app.timeZone, hourFormat: app.timeFormat });
}

function CtxMenuButton({
  icon,
  label,
  shortcut,
  onClick,
  disabled,
  danger,
}: {
  icon: ReactNode;
  label: ReactNode;
  shortcut?: string;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      onClick={onClick}
      className={cls(
        "flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12.5px] transition-colors disabled:cursor-not-allowed disabled:opacity-40",
        danger ? "text-muted hover:bg-down/10 hover:text-down" : "text-muted hover:bg-surface-2 hover:text-ink",
      )}
    >
      <span className="shrink-0 text-faint">{icon}</span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {shortcut ? <span className="ml-auto shrink-0 pl-2 text-[10.5px] text-faint">{shortcut}</span> : null}
    </button>
  );
}

export function PriceChart({
  slot,
  candles: baseCandles,
  paneIndex,
  isActive,
  onActivate,
  selectedDrawingId,
  onSelectDrawing,
  replay = false,
  loading = false,
  error = null,
  onRetry,
  onOpenObjects,
  onOpenChartSettings,
}: PriceChartProps) {
  const theme = usePreferences((s) => s.theme);
  const appearance = useChart((s) => s.appearance);
  const smc = useChart((s) => s.smc);
  const indicators = useChart((s) => s.indicators);
  const activeTool = useChart((s) => s.activeTool);
  const magnet = useChart((s) => s.magnet);
  const allDrawings = useChart((s) => s.drawings);
  const drawingClipboard = useChart((s) => s.drawingClipboard);
  const toolStyles = useChart((s) => s.toolStyles);
  const router = useRouter();
  const volumeProfile = useChart((s) => s.volumeProfile);
  const smcOptions = useChart((s) => s.smcOptions);
  const live = useLiveMarket(slot.provider, slot.symbol, !replay);
  const candles = useMemo(
    () => (replay || slot.provider !== "binance" ? baseCandles : mergeLiveTick(baseCandles, { last: live.last, lastTime: live.lastTime }, slot.timeframe)),
    [baseCandles, replay, slot.provider, slot.timeframe, live.last, live.lastTime],
  );

  const pal = getChartPalette(theme);
  const slotKey = `${slot.provider}:${slot.symbol}:${slot.timeframe}`;
  const statusEntry = useMarketStatusEntry(slotKey);
  const drawings = allDrawings[slotKey] ?? EMPTY_DRAWINGS;
  const clipId = `vt-clip-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const sourceId = `chart-${paneIndex}`;

  const containerRef = useRef<HTMLDivElement>(null);
  const builtRef = useRef<Built | null>(null);
  const liveLinesRef = useRef<{ bid: IPriceLine | null; ask: IPriceLine | null; series: AnySeries | null }>({ bid: null, ask: null, series: null });
  const candlesRef = useRef<Candle[]>(candles);
  candlesRef.current = candles;
  const slotKeyRef = useRef(slotKey);
  slotKeyRef.current = slotKey;
  const drawingsRef = useRef<Drawing[]>(drawings);
  drawingsRef.current = drawings;
  const toolRef = useRef(activeTool);
  toolRef.current = activeTool;
  const magnetStrength = useChart((s) => s.magnetStrength);
  const activeIconGlyph = useChart((s) => s.activeIcon);
  const magnetRef = useRef(magnet);
  magnetRef.current = magnet;
  const magnetStrengthRef = useRef(magnetStrength);
  magnetStrengthRef.current = magnetStrength;
  const suppressCrosshairRef = useRef(false);
  const applyDataRef = useRef<(fit: boolean) => void>(() => {});
  const pendingRangeRef = useRef<{ from: number; to: number } | null>(null);
  const selectedRef = useRef(selectedDrawingId);
  selectedRef.current = selectedDrawingId;

  const [overlaySize, setOverlaySize] = useState({ w: 0, h: 0 });
  const [tick, setTick] = useState(0);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const [drawingSettingsOpen, setDrawingSettingsOpen] = useState(false);
  const [ctxMenu, setCtxMenu] = useState<
    { kind: "chart"; x: number; y: number; price: number | null } | { kind: "drawing"; x: number; y: number; id: string } | null
  >(null);
  const ctxMenuRef = useRef<HTMLDivElement | null>(null);

  // Creation / drag state
  const [draft, setDraft] = useState<{ tool: DrawingKind; points: DrawingPoint[] } | null>(null);
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const [hoverPoint, setHoverPoint] = useState<DrawingPoint | null>(null);
  const dragRef = useRef<{ id: string; mode: number | "body" | "target" | "stop" | "width"; startPoint: DrawingPoint; origin: DrawingPoint[] } | null>(null);
  const [dragTick, setDragTick] = useState(0);
  const freehandRef = useRef<{ lastX: number; lastY: number } | null>(null);
  const finishDraftRef = useRef<() => void>(() => {});
  const [inlineEdit, setInlineEdit] = useState<{ id: string; value: string; x: number; y: number } | null>(null);

  const structure = useMemo<StructureResult>(() => analyzeStructure(candles, smcOptions), [candles, smcOptions]);
  const structureRef = useRef(structure);
  structureRef.current = structure;

  const intraday = timeframeSeconds(slot.timeframe) < 86400;
  const info = findInstrument(slot.provider, slot.symbol);
  const display = info?.display ?? instrumentLabel(slot.provider, slot.symbol);
  const providerMeta = providerInfo(slot.provider);

  // -------------------------------------------------------------------------
  // Geometry helpers (read live refs; callers re-render via tick state)
  // -------------------------------------------------------------------------
  function zoomChart(factor: number) {
    const built = builtRef.current;
    if (!built) return;
    const ts = built.chart.timeScale();
    const range = ts.getVisibleLogicalRange();
    if (!range) {
      ts.fitContent();
      return;
    }
    const width = Math.max(2, range.to - range.from);
    const nextWidth = Math.min(5000, Math.max(8, width * factor));
    const to = factor < 1 ? range.to : range.from + nextWidth;
    const from = factor < 1 ? range.to - nextWidth : range.from;
    ts.setVisibleLogicalRange({ from, to });
  }

  function resetChartView() {
    const built = builtRef.current;
    if (!built) return;
    built.chart.timeScale().fitContent();
  }

  function scrollToLatestBars() {
    const built = builtRef.current;
    if (!built) return;
    const n = candlesRef.current.length;
    if (n === 0) return;
    const ts = built.chart.timeScale();
    try {
      ts.setVisibleLogicalRange({ from: Math.max(0, n - 150), to: n + 5 });
    } catch {
      ts.fitContent();
    }
  }

  function getGeom(): { W: number; H: number; chart: IChartApi; built: Built } | null {
    const built = builtRef.current;
    const container = containerRef.current;
    if (!built || !container) return null;
    const pane = built.chart.panes()[0];
    const paneH = pane?.getHeight() ?? 0;
    const scaleW = built.chart.priceScale("right").width();
    const W = Math.max(20, container.clientWidth - scaleW);
    const H = Math.max(20, paneH > 0 ? paneH : container.clientHeight);
    return { W, H, chart: built.chart, built };
  }

  function xOfTime(geom: NonNullable<ReturnType<typeof getGeom>>, time: number): number | null {
    const list = candlesRef.current;
    const idx = nearestIndex(list, time);
    if (idx < 0) return null;
    const x = geom.chart.timeScale().logicalToCoordinate(idx as unknown as Logical);
    return x === null ? null : Number(x);
  }

  function yOfPrice(geom: NonNullable<ReturnType<typeof getGeom>>, price: number): number | null {
    const y = geom.built.mainSeries.priceToCoordinate(price);
    return y === null ? null : Number(y);
  }

  function pointFromClient(clientX: number, clientY: number): DrawingPoint | null {
    const container = containerRef.current;
    const geom = getGeom();
    const list = candlesRef.current;
    if (!container || !geom || list.length === 0) return null;
    const rect = container.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clamp(clientY - rect.top, 0, geom.H);
    if (x < 0 || x > geom.W + 4) return null;
    const logical = geom.chart.timeScale().coordinateToLogical(x);
    if (logical === null) return null;
    const idx = clampIndex(list, Number(logical));
    const candle = list[idx]!;
    const rawPrice = geom.built.mainSeries.coordinateToPrice(y);
    if (rawPrice === null) return null;
    const target = Number(rawPrice);
    const price = magnetRef.current ? (magnetStrengthRef.current === "strong" ? nearestHighLow(candle, target) : nearestOhlc(candle, target)) : target;
    if (!Number.isFinite(price)) return null;
    return { time: candle.time, price };
  }

  // -------------------------------------------------------------------------
  // Structural build: create chart + series for current appearance / indicators
  // -------------------------------------------------------------------------
  const indicatorSig = indicators
    .map((i) => `${i.id}:${i.type}:${i.visible ? 1 : 0}:${JSON.stringify(i.params)}:${i.color ?? ""}:${i.lineWidth ?? ""}`)
    .join("|");
  // Only structural changes rebuild the chart. Visual appearance (colours, grid,
  // crosshair, volume, theme) is applied in place below, so those changes keep
  // the current viewport and never recreate indicator series.
  const buildKey = JSON.stringify({ slotKey, chartType: appearance.chartType, indicatorSig, paneIndex });

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const themeMode = usePreferences.getState().theme;
    const pal = getChartPalette(themeMode);
    const app = useChart.getState().appearance;
    const candle = resolveCandleColors(app, themeMode);
    const inds = useChart.getState().indicators;
    const seedCandles = candlesRef.current;

    const baseStyle = styleChartOptions(pal, app, intraday, app.showVolume ? { top: 0.08, bottom: 0.24 } : { top: 0.08, bottom: 0.08 });
    const chart = createChart(container, {
      autoSize: true,
      ...baseStyle,
      layout: {
        ...baseStyle.layout,
        fontFamily: 'Geist, "Geist Fallback", Arial, sans-serif',
        attributionLogo: false,
      },
      handleScroll: { mouseWheel: true, pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: false },
      handleScale: { axisPressedMouseMove: true, mouseWheel: true, pinch: true },
    });

    // Main series
    let mainSeries: AnySeries;
    const firstClose = seedCandles[0]?.close ?? 0;
    if (app.chartType === "candles") {
      mainSeries = chart.addSeries(
        CandlestickSeries,
        {
          upColor: candle.up,
          downColor: candle.down,
          wickUpColor: candle.wickUp,
          wickDownColor: candle.wickDown,
          borderVisible: app.borderVisible,
          borderUpColor: candle.borderUp,
          borderDownColor: candle.borderDown,
          priceLineVisible: app.showPriceLine,
          priceLineColor: app.priceLineColor ?? pal.accent,
          priceLineWidth: app.priceLineWidth,
          lastValueVisible: app.showPriceLabel,
        },
        0,
      ) as unknown as AnySeries;
    } else if (app.chartType === "bars") {
      mainSeries = chart.addSeries(
        BarSeries,
        {
          upColor: candle.up,
          downColor: candle.down,
          thinBars: false,
          priceLineVisible: app.showPriceLine,
          priceLineColor: app.priceLineColor ?? pal.accent,
          priceLineWidth: app.priceLineWidth,
          lastValueVisible: app.showPriceLabel,
        },
        0,
      ) as unknown as AnySeries;
    } else if (app.chartType === "line") {
      mainSeries = chart.addSeries(
        LineSeries,
        {
          color: app.lineColor,
          lineWidth: 2,
          priceLineVisible: app.showPriceLine,
          priceLineColor: app.priceLineColor ?? pal.accent,
          priceLineWidth: app.priceLineWidth,
          lastValueVisible: app.showPriceLabel,
        },
        0,
      ) as unknown as AnySeries;
    } else if (app.chartType === "area") {
      mainSeries = chart.addSeries(
        AreaSeries,
        {
          lineColor: app.lineColor,
          topColor: app.areaTopColor,
          bottomColor: app.areaBottomColor,
          lineWidth: 2,
          priceLineVisible: app.showPriceLine,
          priceLineColor: app.priceLineColor ?? pal.accent,
          priceLineWidth: app.priceLineWidth,
          lastValueVisible: app.showPriceLabel,
        },
        0,
      ) as unknown as AnySeries;
    } else {
      mainSeries = chart.addSeries(
        BaselineSeries,
        {
          baseValue: { type: "price", price: firstClose },
          topLineColor: candle.up,
          topFillColor1: withAlpha(candle.up, 0.28),
          topFillColor2: withAlpha(candle.up, 0.03),
          bottomLineColor: candle.down,
          bottomFillColor1: withAlpha(candle.down, 0.03),
          bottomFillColor2: withAlpha(candle.down, 0.28),
          lineWidth: 2,
          priceLineVisible: app.showPriceLine,
          priceLineColor: app.priceLineColor ?? pal.accent,
          priceLineWidth: app.priceLineWidth,
          lastValueVisible: app.showPriceLabel,
        },
        0,
      ) as unknown as AnySeries;
    }

    // Volume overlay on the main pane
    let volumeSeries: AnySeries | null = null;
    if (app.showVolume) {
      volumeSeries = chart.addSeries(
        HistogramSeries,
        {
          priceScaleId: "volume",
          priceFormat: { type: "volume" },
          lastValueVisible: false,
          priceLineVisible: false,
        },
        0,
      ) as unknown as AnySeries;
      try {
        volumeSeries.priceScale().applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
      } catch {
        /* older API guard */
      }
    }

    // Indicator series + panes
    const builtIndicators: BuiltIndicator[] = [];
    const priceLines: IPriceLine[] = [];
    const typeCounts = new Map<IndicatorType, number>();
    let nextPane = 1;

    for (const ind of inds) {
      if (!ind.visible) continue;
      const def = indicatorDef(ind.type);
      const params = { ...defaultIndicatorParams(ind.type), ...ind.params };
      const instanceIdx = typeCounts.get(ind.type) ?? 0;
      typeCounts.set(ind.type, instanceIdx + 1);
      const defaults = def.colors;
      const colors = defaults.length > 1 ? defaults.map((_, i) => indicatorColors(ind.type, i, instanceIdx)) : [indicatorColors(ind.type, 0, instanceIdx)];
      if (ind.color) colors[0] = ind.color;
      const res = computeIndicator(ind.type, seedCandles, params, colors);
      if (res.series.length === 0 && res.pane === "overlay") {
        // Overlay-only indicators such as Fibonacci price levels
        for (const pl of res.priceLines ?? []) {
          priceLines.push(
            mainSeries.createPriceLine({
              price: pl.price,
              color: pl.color,
              lineWidth: 1,
              lineStyle: LineStyle.Dashed,
              axisLabelVisible: true,
              title: pl.label,
            }),
          );
        }
        continue;
      }
      let targetPane = 0;
      if (res.pane === "oscillator") {
        targetPane = nextPane;
        nextPane += 1;
      }
      const created: AnySeries[] = [];
      for (const s of res.series) {
        const opts: Record<string, unknown> = {
          color: s.color,
          priceLineVisible: false,
          lastValueVisible: false,
          crosshairMarkerVisible: false,
        };
        if (s.type === "histogram") {
          opts.base = 0;
        } else {
          opts.lineWidth = ind.lineWidth ?? s.lineWidth ?? 2;
        }
        if (s.priceFormat) opts.priceFormat = s.priceFormat;
        const series =
          s.type === "histogram"
            ? (chart.addSeries(HistogramSeries, opts, targetPane) as unknown as AnySeries)
            : (chart.addSeries(LineSeries, opts, targetPane) as unknown as AnySeries);
        created.push(series);
      }
      if (res.pane === "oscillator" && created[0]) {
        for (const level of res.levels ?? []) {
          created[0].createPriceLine({
            price: level,
            color: withAlpha(pal.muted, 0.45),
            lineWidth: 1,
            lineStyle: LineStyle.Dotted,
            axisLabelVisible: true,
            title: "",
          });
        }
        // Top border / label for the oscillator pane
        created[0].createPriceLine({
          price: res.levels?.[res.levels.length - 1] ?? 100,
          color: "transparent",
          lineWidth: 1,
          lineStyle: LineStyle.Solid,
          axisLabelVisible: true,
          title: "",
        });
      }
      builtIndicators.push({ id: ind.id, type: ind.type, params, colors: res.series.map((s) => s.color), series: created });
    }

    // Distribute panes: main pane keeps the majority of the height.
    if (nextPane > 1) {
      try {
        const panes = chart.panes();
        panes[0]?.setStretchFactor(1);
        for (let p = 1; p < panes.length; p++) panes[p]?.setStretchFactor(0.26);
      } catch {
        /* pane stretching is best-effort */
      }
    }

    // Crosshair publishing to other layout slots
    const onCrosshair = (param: MouseEventParams<Time>) => {
      if (suppressCrosshairRef.current) return;
      const t = param.time as number | undefined;
      if (t === undefined || t === null || !param.point || param.point.x < 0 || param.point.y < 0) {
        setHoverIndex((prev) => (prev === null ? prev : null));
        publishCrosshair(sourceId, null);
        return;
      }
      const list = candlesRef.current;
      const idx = nearestIndex(list, Number(t));
      setHoverIndex((prev) => (prev === idx ? prev : idx >= 0 && Math.abs(list[idx]!.time - Number(t)) < 1 ? idx : null));
      publishCrosshair(sourceId, Number(t));
    };
    chart.subscribeCrosshairMove(onCrosshair);

    const onRange = () => setTick((v) => (v + 1) % 1_000_000);
    chart.timeScale().subscribeVisibleLogicalRangeChange(onRange);

    const built: Built = {
      chart,
      slotKey,
      mainSeries,
      volumeSeries,
      kind: app.chartType,
      indicatorSeries: builtIndicators,
      priceLines,
      paneCount: nextPane,
      dispose: () => {
        try {
          chart.timeScale().unsubscribeVisibleLogicalRangeChange(onRange);
          chart.unsubscribeCrosshairMove(onCrosshair);
        } catch {
          /* ignore */
        }
        chart.remove();
      },
    };
    const previous = builtRef.current;
    if (previous) {
      if (previous.slotKey === slotKey) {
        try {
          const range = previous.chart.timeScale().getVisibleLogicalRange();
          pendingRangeRef.current = range ? { from: range.from, to: range.to } : null;
        } catch {
          pendingRangeRef.current = null;
        }
      } else {
        pendingRangeRef.current = null;
      }
      previous.dispose();
    }
    builtRef.current = built;
    setHoverIndex(null);
    setOverlaySize({ w: container.clientWidth, h: container.clientHeight });
    applyDataRef.current(true);
    setTick((v) => v + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [buildKey]);

  // -------------------------------------------------------------------------
  // Visual appearance: palette, grid, crosshair, series colours and volume.
  // Applied to the live chart so toggling volume or changing colours keeps the
  // viewport, indicators and drawings intact.
  // -------------------------------------------------------------------------
  useEffect(() => {
    const built = builtRef.current;
    if (!built) return;
    const app = appearance;
    const pal = getChartPalette(theme);
    const candle = resolveCandleColors(app, theme);
    const styled = styleChartOptions(pal, app, intraday, app.showVolume ? { top: 0.08, bottom: 0.24 } : { top: 0.08, bottom: 0.08 });
    built.chart.applyOptions({
      ...styled,
      layout: {
        ...styled.layout,
        fontFamily: 'Geist, "Geist Fallback", Arial, sans-serif',
        attributionLogo: false,
      },
    });

    const commonSeriesStyle = {
      priceLineVisible: app.showPriceLine,
      priceLineColor: app.priceLineColor ?? pal.accent,
      priceLineWidth: app.priceLineWidth,
      lastValueVisible: app.showPriceLabel,
    };

    if (built.kind === "candles") {
      built.mainSeries.applyOptions({
        ...commonSeriesStyle,
        upColor: candle.up,
        downColor: candle.down,
        wickUpColor: candle.wickUp,
        wickDownColor: candle.wickDown,
        borderVisible: app.borderVisible,
        borderUpColor: candle.borderUp,
        borderDownColor: candle.borderDown,
      });
    } else if (built.kind === "bars") {
      built.mainSeries.applyOptions({ ...commonSeriesStyle, upColor: candle.up, downColor: candle.down });
    } else if (built.kind === "line") {
      built.mainSeries.applyOptions({ ...commonSeriesStyle, color: app.lineColor });
    } else if (built.kind === "area") {
      built.mainSeries.applyOptions({ ...commonSeriesStyle, lineColor: app.lineColor, topColor: app.areaTopColor, bottomColor: app.areaBottomColor });
    } else {
      built.mainSeries.applyOptions({
        ...commonSeriesStyle,
        topLineColor: candle.up,
        topFillColor1: withAlpha(candle.up, 0.28),
        topFillColor2: withAlpha(candle.up, 0.03),
        bottomLineColor: candle.down,
        bottomFillColor1: withAlpha(candle.down, 0.03),
        bottomFillColor2: withAlpha(candle.down, 0.28),
      });
    }

    if (app.showVolume && !built.volumeSeries) {
      const volumeSeries = built.chart.addSeries(
        HistogramSeries,
        {
          priceScaleId: "volume",
          priceFormat: { type: "volume" },
          lastValueVisible: false,
          priceLineVisible: false,
        },
        0,
      ) as unknown as AnySeries;
      try {
        volumeSeries.priceScale().applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
      } catch {
        /* older API guard */
      }
      built.volumeSeries = volumeSeries;
      applyDataRef.current(false);
    } else if (!app.showVolume && built.volumeSeries) {
      try {
        built.chart.removeSeries(built.volumeSeries);
      } catch {
        /* series may already be gone after a rebuild */
      }
      built.volumeSeries = null;
    } else if (app.showVolume && built.volumeSeries) {
      applyDataRef.current(false);
    }
    setTick((v) => v + 1);
  }, [theme, appearance]);

  // Dispose on unmount
  useEffect(() => {
    return () => {
      builtRef.current?.dispose();
      builtRef.current = null;
    };
  }, []);

  // Container resize → redraw overlays
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      setOverlaySize({ w: el.clientWidth, h: el.clientHeight });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // -------------------------------------------------------------------------
  // Data application (called after build and whenever candles change)
  // -------------------------------------------------------------------------
  function applyData(fit: boolean) {
    const built = builtRef.current;
    if (!built) return;
    const list = candlesRef.current;
    if (list.length === 0) return;
    const t = (c: Candle) => c.time as UTCTimestamp;
    const kind = built.kind;
    if (kind === "candles" || kind === "bars") {
      built.mainSeries.setData(list.map((c) => ({ time: t(c), open: c.open, high: c.high, low: c.low, close: c.close })));
    } else {
      built.mainSeries.setData(list.map((c) => ({ time: t(c), value: c.close })));
    }
    if (built.volumeSeries) {
      const app = useChart.getState().appearance;
      built.volumeSeries.setData(
        list.map((c) => ({
          time: t(c),
          value: c.volume,
          color: withAlpha(c.close >= c.open ? app.upColor : app.downColor, 0.3),
        })),
      );
    }
    for (const ind of built.indicatorSeries) {
      const res = computeIndicator(ind.type, list, ind.params, ind.colors);
      for (let i = 0; i < ind.series.length; i++) {
        const src = res.series[i];
        const target = ind.series[i];
        if (!src || !target) continue;
        const data =
          src.type === "histogram"
            ? src.data.map((p) => ({ time: p.time as UTCTimestamp, value: p.value, color: p.color ?? src.color }))
            : src.data.map((p) => ({ time: p.time as UTCTimestamp, value: p.value }));
        target.setData(data);
      }
    }
    setTick((v) => v + 1);
    if (fit) {
      const chart = built.chart;
      const n = list.length;
      requestAnimationFrame(() => {
        if (builtRef.current?.chart !== chart) return;
        const pending = pendingRangeRef.current;
        pendingRangeRef.current = null;
        const from = Math.max(0, n - 150);
        try {
          if (pending) chart.timeScale().setVisibleLogicalRange(pending);
          else chart.timeScale().setVisibleLogicalRange({ from, to: n + 5 });
        } catch {
          chart.timeScale().fitContent();
        }
        const c = containerRef.current;
        if (c) setOverlaySize({ w: c.clientWidth, h: c.clientHeight });
        setTick((v) => v + 1);
      });
    }
  }
  applyDataRef.current = applyData;

  useEffect(() => {
    applyDataRef.current(false);
  }, [candles, slotKey]);

  // Live bid/ask reference lines on the main price scale (Binance book ticker only, hidden during replay).
  useEffect(() => {
    const built = builtRef.current;
    if (!built || built.slotKey !== slotKey) return;
    const series = built.mainSeries;
    if (liveLinesRef.current.series !== series) {
      liveLinesRef.current = { bid: null, ask: null, series };
    }
    const unavailable = replay || slot.provider !== "binance" || !appearance.bidAskLines;
    const lineStyle = lwLineStyle(appearance.bidAskLineStyle);
    const applyLine = (key: "bid" | "ask", price: number | null, color: string, title: string) => {
      const existing = liveLinesRef.current[key];
      if (unavailable || price === null || !Number.isFinite(price)) {
        if (existing) {
          try {
            series.removePriceLine(existing);
          } catch {
            /* series may already be detached after a rebuild */
          }
          liveLinesRef.current[key] = null;
        }
        return;
      }
      const opts = {
        price,
        color,
        lineWidth: appearance.bidAskLineWidth,
        lineStyle,
        axisLabelVisible: appearance.bidAskLineLabels,
        title,
      };
      if (!existing) {
        try {
          liveLinesRef.current[key] = series.createPriceLine(opts);
        } catch {
          /* ignore */
        }
      } else {
        try {
          existing.applyOptions(opts);
        } catch {
          /* ignore */
        }
      }
    };
    applyLine("bid", live.bid, appearance.bidColor, "Bid");
    applyLine("ask", live.ask, appearance.askColor, "Ask");
  }, [
    live.bid,
    live.ask,
    slotKey,
    slot.provider,
    replay,
    theme,
    buildKey,
    appearance.bidAskLines,
    appearance.bidAskLineLabels,
    appearance.bidColor,
    appearance.askColor,
    appearance.bidAskLineWidth,
    appearance.bidAskLineStyle,
  ]);

  // -------------------------------------------------------------------------
  // Crosshair mirroring between layout slots
  // -------------------------------------------------------------------------
  useEffect(() => {
    return subscribeCrosshair((from, time) => {
      const built = builtRef.current;
      if (!built || from === sourceId) return;
      suppressCrosshairRef.current = true;
      try {
        if (time === null) {
          built.chart.clearCrosshairPosition();
        } else {
          const list = candlesRef.current;
          const idx = nearestIndex(list, time);
          const c = idx >= 0 ? list[idx] : undefined;
          if (c && Math.abs(c.time - time) < 1) {
            built.chart.setCrosshairPosition(c.close, c.time as UTCTimestamp, built.mainSeries);
          }
        }
      } catch {
        /* ignore */
      }
      requestAnimationFrame(() => {
        suppressCrosshairRef.current = false;
      });
    });
  }, [sourceId]);

  // -------------------------------------------------------------------------
  // Draft reset when tool / active state changes
  // -------------------------------------------------------------------------
  useEffect(() => {
    setDraft(null);
    setHoverPoint(null);
    freehandRef.current = null;
    dragRef.current = null;
  }, [activeTool, isActive, slotKey]);

  useEffect(() => {
    setInlineEdit(null);
  }, [slotKey]);

  useEffect(() => {
    if (!selectedDrawingId) setDrawingSettingsOpen(false);
  }, [selectedDrawingId, slotKey]);

  useEffect(() => {
    if (!ctxMenu) return;
    const onDown = (e: MouseEvent) => {
      if (ctxMenuRef.current && !ctxMenuRef.current.contains(e.target as Node)) setCtxMenu(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setCtxMenu(null);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [ctxMenu]);

  // Keyboard: Escape cancels, Delete removes selected unlocked drawing
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing = target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);
      if (e.altKey && e.key.toLowerCase() === "r" && !typing && isActive) {
        e.preventDefault();
        resetChartView();
        return;
      }
      if (e.key === "Escape") {
        if (typing) return;
        setCtxMenu(null);
        setDraft(null);
        setHoverPoint(null);
        freehandRef.current = null;
        if (useChart.getState().activeTool !== "cursor") useChart.getState().setActiveTool("cursor");
        if (selectedRef.current) onSelectDrawing(null);
        return;
      }
      if (e.key === "Enter" && !typing && isVariablePointTool(draftRef.current?.tool ?? null)) {
        e.preventDefault();
        finishDraftRef.current();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !typing && isActive && toolRef.current === "cursor") {
        const k = e.key.toLowerCase();
        if (k === "c" && selectedRef.current) {
          e.preventDefault();
          if (useChart.getState().copyDrawing(slotKeyRef.current, selectedRef.current)) toast("Drawing copied", { kind: "success", message: "Press Ctrl/Cmd+V to paste it on this chart." });
          return;
        }
        if (k === "v" && useChart.getState().drawingClipboard) {
          e.preventDefault();
          const id = useChart.getState().pasteDrawing(slotKeyRef.current);
          if (id) onSelectDrawing(id);
          return;
        }
        if (k === "d" && selectedRef.current) {
          const d = drawingsRef.current.find((x) => x.id === selectedRef.current);
          if (d && !d.locked) {
            e.preventDefault();
            const id = useChart.getState().duplicateDrawing(slotKeyRef.current, d.id);
            if (id) onSelectDrawing(id);
            return;
          }
        }
      }
      if ((e.key === "Delete" || e.key === "Backspace") && !typing && isActive && selectedRef.current) {
        const d = drawingsRef.current.find((x) => x.id === selectedRef.current);
        if (!d) return;
        if (d.locked) return;
        e.preventDefault();
        useChart.getState().removeDrawing(slotKeyRef.current, d.id);
        onSelectDrawing(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isActive, onSelectDrawing]);

  // -------------------------------------------------------------------------
  // Snapshot export (Lightweight Charts canvas + SVG overlay composite)
  // -------------------------------------------------------------------------
  useEffect(() => {
    return registerChartSnapshot(paneIndex, async () => {
      const built = builtRef.current;
      const container = containerRef.current;
      if (!built || !container) return null;
      let lwcCanvas: HTMLCanvasElement;
      try {
        lwcCanvas = built.chart.takeScreenshot();
      } catch {
        return null;
      }
      const out = document.createElement("canvas");
      out.width = lwcCanvas.width || Math.max(1, container.clientWidth);
      out.height = lwcCanvas.height || Math.max(1, container.clientHeight);
      const ctx = out.getContext("2d");
      if (!ctx) return null;
      ctx.fillStyle = useChart.getState().appearance.backgroundOverride ?? getChartPalette(usePreferences.getState().theme).bg;
      ctx.fillRect(0, 0, out.width, out.height);
      ctx.drawImage(lwcCanvas, 0, 0, out.width, out.height);

      const svg = container.querySelector<SVGSVGElement>('svg[data-overlay="true"]');
      if (svg) {
        try {
          const clone = svg.cloneNode(true) as SVGSVGElement;
          clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
          clone.setAttribute("width", String(out.width));
          clone.setAttribute("height", String(out.height));
          clone.removeAttribute("style");
          const xml = new XMLSerializer().serializeToString(clone);
          const url = URL.createObjectURL(new Blob([xml], { type: "image/svg+xml;charset=utf-8" }));
          const img = await new Promise<HTMLImageElement | null>((resolve) => {
            const im = new Image();
            im.onload = () => resolve(im);
            im.onerror = () => resolve(null);
            im.src = url;
          });
          URL.revokeObjectURL(url);
          if (img) ctx.drawImage(img, 0, 0, out.width, out.height);
        } catch {
          /* keep chart-only snapshot */
        }
      }
      return await new Promise<Blob | null>((resolve) => out.toBlob((b) => resolve(b), "image/png"));
    });
  }, [paneIndex]);

  // -------------------------------------------------------------------------
  // Creation pointer handlers
  // -------------------------------------------------------------------------
  function commitDrawing(kind: DrawingKind, points: DrawingPoint[]) {
    const store = useChart.getState();
    const style = store.toolStyles[kind];
    const color = style?.color ?? defaultDrawingColor(kind, pal);
    const width = style?.width ?? defaultWidthFor(kind);
    const lineStyle = style?.lineStyle ?? "solid";
    const inlineDefault = TEXT_DEFAULT[kind];
    const defaultText = kind === "icon" ? store.activeIcon : inlineDefault;
    const id = store.addDrawing(slotKey, {
      kind,
      points,
      color,
      width,
      lineStyle,
      ...(defaultText !== undefined ? { text: defaultText } : {}),
      ...(kind === "long" || kind === "short" ? { extra: { rr: 1 } } : {}),
    });
    setDraft(null);
    setHoverPoint(null);
    freehandRef.current = null;
    if (inlineDefault !== undefined) {
      const geom = getGeom();
      const anchor = points[points.length - 1];
      const px = geom && anchor ? xOfTime(geom, anchor.time) : null;
      const py = geom && anchor ? yOfPrice(geom, anchor.price) : null;
      setInlineEdit({ id, value: inlineDefault, x: px ?? 24, y: py ?? 24 });
      requestAnimationFrame(() => {
        document.querySelector<HTMLInputElement>('input[aria-label="Edit drawing text"]')?.focus();
      });
    }
    if (!store.keepDrawing) store.setActiveTool("cursor");
  }

  function finishVariableDraft() {
    const current = draftRef.current;
    if (!current || !VARIABLE_POINT_TOOLS.has(current.tool)) return;
    if (current.points.length >= 2) {
      commitDrawing(current.tool, current.points);
    } else {
      setDraft(null);
      setHoverPoint(null);
    }
  }
  finishDraftRef.current = finishVariableDraft;

  function onOverlayPointerDown(e: ReactPointerEvent<SVGSVGElement>) {
    if (!isActive) {
      onActivate();
      return;
    }
    const tool = toolRef.current;
    if (tool === "cursor" || tool === "eraser" || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const pt = pointFromClient(e.clientX, e.clientY);
    if (!pt) return;
    if (isFreehandTool(tool)) {
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        /* pointer capture is best-effort */
      }
      freehandRef.current = { lastX: e.clientX, lastY: e.clientY };
      setDraft({ tool, points: [pt] });
      setHoverPoint(pt);
      return;
    }
    const current = draftRef.current;
    if (isVariablePointTool(tool)) {
      if (!current || current.tool !== tool) {
        setDraft({ tool, points: [pt] });
        setHoverPoint(pt);
        return;
      }
      const last = current.points[current.points.length - 1]!;
      // Ignore the duplicate click that precedes a double-click finish.
      if (last.time === pt.time && Math.abs(last.price - pt.price) <= Math.max(1e-9, Math.abs(pt.price) * 1e-9)) return;
      setDraft({ tool, points: [...current.points, pt] });
      setHoverPoint(pt);
      return;
    }
    const needed = drawingToolMeta(tool).points;
    if (needed <= 1) {
      commitDrawing(tool, [pt]);
      return;
    }
    if (!current || current.tool !== tool) {
      setDraft({ tool, points: [pt] });
      setHoverPoint(pt);
      return;
    }
    const next = [...current.points, pt];
    if (next.length >= needed) commitDrawing(tool, next);
    else {
      setDraft({ tool, points: next });
      setHoverPoint(pt);
    }
  }

  function onOverlayPointerMove(e: ReactPointerEvent<SVGSVGElement>) {
    const tool = toolRef.current;
    if (tool === "cursor" || tool === "eraser" || !isActive) {
      if (hoverPoint) setHoverPoint(null);
      return;
    }
    const pt = pointFromClient(e.clientX, e.clientY);
    if (!pt) return;
    if (isFreehandTool(tool)) {
      const fh = freehandRef.current;
      if (fh && Math.hypot(e.clientX - fh.lastX, e.clientY - fh.lastY) >= 3) {
        freehandRef.current = { lastX: e.clientX, lastY: e.clientY };
        setDraft((prev) => (prev && prev.tool === tool && prev.points.length < 240 ? { ...prev, points: [...prev.points, pt] } : prev));
      }
      setHoverPoint(pt);
      return;
    }
    setHoverPoint((prev) => (prev && prev.time === pt.time && Math.abs(prev.price - pt.price) < 1e-9 ? prev : pt));
  }

  function onOverlayPointerUp() {
    const current = draftRef.current;
    if (!current || !isFreehandTool(current.tool)) return;
    freehandRef.current = null;
    if (current.points.length >= 2) commitDrawing(current.tool, current.points);
    else {
      setDraft(null);
      setHoverPoint(null);
    }
  }

  function onOverlayPointerCancel() {
    freehandRef.current = null;
    if (isFreehandTool(draftRef.current?.tool ?? null)) {
      setDraft(null);
      setHoverPoint(null);
    }
  }

  // -------------------------------------------------------------------------
  // Shape selection / dragging / erasing
  // -------------------------------------------------------------------------
  function onShapePointerDown(e: ReactPointerEvent<SVGElement>, d: Drawing) {
    if (toolRef.current === "eraser") {
      e.stopPropagation();
      if (d.locked) return;
      useChart.getState().removeDrawing(slotKeyRef.current, d.id);
      if (selectedRef.current === d.id) onSelectDrawing(null);
      return;
    }
    if (toolRef.current !== "cursor") return;
    e.stopPropagation();
    onActivate();
    onSelectDrawing(d.id);
    if (e.button !== 0 || d.locked || !d.points || d.points.length === 0) return;
    const pt = pointFromClient(e.clientX, e.clientY);
    if (!pt) return;
    useChart.getState().snapshotDrawings();
    dragRef.current = { id: d.id, mode: "body", startPoint: pt, origin: d.points.map((p) => ({ ...p })) };
    dragRef.current.origin = d.points.map((p) => ({ ...p }));
    setDragTick((v) => v + 1);
  }

  function onHandlePointerDown(e: ReactPointerEvent<SVGElement>, d: Drawing, index: number | "target" | "stop" | "width") {
    if (toolRef.current !== "cursor") return;
    e.stopPropagation();
    onSelectDrawing(d.id);
    if (e.button !== 0 || d.locked) return;
    const pt = pointFromClient(e.clientX, e.clientY);
    if (!pt) return;
    useChart.getState().snapshotDrawings();
    dragRef.current = { id: d.id, mode: index, startPoint: pt, origin: d.points.map((p) => ({ ...p })) };
    setDragTick((v) => v + 1);
  }

  useEffect(() => {
    if (!dragRef.current) return;
    const onMove = (e: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag) return;
      const current = pointFromClient(e.clientX, e.clientY);
      if (!current) return;
      const d = drawingsRef.current.find((x) => x.id === drag.id);
      if (!d || d.locked) return;
      const list = candlesRef.current;
      if (drag.mode === "body") {
        const startIdx = nearestIndex(list, drag.startPoint.time);
        const curIdx = nearestIndex(list, current.time);
        const di = curIdx - startIdx;
        const dp = current.price - drag.startPoint.price;
        const points = d.points.map((p, i) => {
          const orig = drag.origin[i] ?? p;
          let time = orig.time;
          let price = orig.price;
          if (d.kind === "horizontal") {
            price = orig.price + dp;
          } else if (d.kind === "vertical") {
            const idx = clampIndex(list, nearestIndex(list, orig.time) + di);
            time = list[idx]!.time;
          } else {
            const idx = clampIndex(list, nearestIndex(list, orig.time) + di);
            time = list[idx]!.time;
            price = orig.price + dp;
          }
          return { time, price };
        });
        useChart.getState().updateDrawing(slotKeyRef.current, d.id, { points }, false);
      } else if (drag.mode === "target") {
        const entry = d.points[0]?.price;
        const stop = d.points[1]?.price;
        if (entry !== undefined && stop !== undefined) {
          const risk = Math.abs(entry - stop);
          const dir = d.kind === "short" ? -1 : 1;
          const reward = Math.abs((current.price - entry) * dir);
          if (risk > 1e-12) {
            const rr = Math.min(50, Math.max(0.1, reward / risk));
            useChart.getState().updateDrawing(slotKeyRef.current, d.id, { extra: { ...d.extra, rr: Number(rr.toFixed(3)) } }, false);
          }
        }
      } else if (drag.mode === "stop") {
        // SLK's stop handle sits on the left edge: it moves the stop level only, not the box width.
        const points = d.points.map((p, i) => (i === 1 ? { time: p.time, price: current.price } : p));
        useChart.getState().updateDrawing(slotKeyRef.current, d.id, { points }, false);
      } else if (drag.mode === "width") {
        const points = d.points.map((p, i) => (i === 1 ? { time: current.time, price: p.price } : p));
        useChart.getState().updateDrawing(slotKeyRef.current, d.id, { points }, false);
      } else {
        const idx = drag.mode;
        const points = d.points.map((p, i) => (i === idx ? { time: current.time, price: current.price } : p));
        useChart.getState().updateDrawing(slotKeyRef.current, d.id, { points }, false);
      }
    };
    const onUp = () => {
      dragRef.current = null;
      setDragTick((v) => v + 1);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dragTick]);

  // Clicking blank overlay in cursor mode clears the selection
  function onOverlayBlankPointerDown(e: ReactPointerEvent<SVGSVGElement>) {
    if (toolRef.current === "cursor" && e.target === e.currentTarget) onSelectDrawing(null);
  }

  // -------------------------------------------------------------------------
  // Render
  // -------------------------------------------------------------------------
  const geom = getGeom();
  const drawingToolActive = activeTool !== "cursor";
  const overlayCursor = !isActive ? "pointer" : drawingToolActive ? "crosshair" : "default";

  const pxByDrawing = new Map<string, PxPoint[]>();
  if (geom) {
    for (const d of drawings) {
      const px: PxPoint[] = [];
      let ok = true;
      for (const p of d.points) {
        const x = xOfTime(geom, p.time);
        const y = yOfPrice(geom, p.price);
        if (x === null || y === null) {
          ok = false;
          break;
        }
        px.push({ x, y, price: p.price, time: p.time });
      }
      if (ok && px.length > 0) pxByDrawing.set(d.id, px);
    }
  }

  const selected = selectedDrawingId ? drawings.find((d) => d.id === selectedDrawingId) ?? null : null;
  const ctxDrawing = ctxMenu?.kind === "drawing" ? drawings.find((d) => d.id === ctxMenu.id) ?? null : null;
  const everyDrawing = Object.values(allDrawings).flat();
  const allDrawingsHidden = everyDrawing.length > 0 && everyDrawing.every((d) => d.hidden);
  const legendCandle = hoverIndex !== null ? candles[hoverIndex] ?? null : candles[candles.length - 1] ?? null;
  const lastBar = candles[candles.length - 1] ?? null;
  const readouts = useMemo(() => computeIndicatorReadouts(indicators, candles), [indicators, candles]);
  const indicatorById = useMemo(() => new Map(indicators.map((ind) => [ind.id, ind])), [indicators]);
  const sessionBreaks = useMemo(
    () => (appearance.sessionBreaks ? findSessionBreaks(candles, slot.timeframe) : []),
    [appearance.sessionBreaks, candles, slot.timeframe],
  );

  let profile: VolumeProfileResult | null = null;
  if (geom && volumeProfile.enabled && candles.length > 0) {
    let range: { from: number; to: number } | null = null;
    try {
      const r = builtRef.current?.chart.timeScale().getVisibleLogicalRange();
      if (r) range = { from: r.from, to: r.to };
    } catch {
      /* chart may be mid-rebuild */
    }
    const slice = selectProfileCandles(candles, volumeProfile, range);
    profile = computeVolumeProfile(slice, { rows: volumeProfile.rows, valueAreaPct: volumeProfile.valueAreaPct });
  }

  // Draft preview
  const activeMeta = activeTool === "cursor" || activeTool === "eraser" ? null : drawingToolMeta(activeTool);
  const previewTool: DrawingKind | null = draft?.tool ?? (activeTool !== "cursor" && activeTool !== "eraser" ? activeTool : null);
  const previewPoints: DrawingPoint[] = draft
    ? isFreehandTool(draft.tool)
      ? draft.points
      : hoverPoint
        ? [...draft.points, hoverPoint]
        : draft.points
    : hoverPoint
      ? [hoverPoint]
      : [];
  let previewNode: ReactNode = null;
  if (geom && previewTool && previewPoints.length > 0) {
    const style = toolStyles[previewTool];
    const previewDrawing: Drawing = {
      id: "preview",
      kind: previewTool,
      points: previewPoints,
      color: style?.color ?? defaultDrawingColor(previewTool, pal),
      width: style?.width ?? defaultWidthFor(previewTool),
      lineStyle: style?.lineStyle ?? "solid",
      text:
        previewTool === "text"
          ? "Text note"
          : previewTool === "callout"
            ? "Callout"
            : previewTool === "note"
              ? "Note"
              : previewTool === "icon"
                ? activeIconGlyph
                : undefined,
      extra: previewTool === "long" || previewTool === "short" ? { rr: 1 } : undefined,
      createdAt: "",
    };
    const px: PxPoint[] = [];
    let ok = true;
    for (const p of previewPoints) {
      const x = xOfTime(geom, p.time);
      const y = yOfPrice(geom, p.price);
      if (x === null || y === null) {
        ok = false;
        break;
      }
      px.push({ x, y, price: p.price, time: p.time });
    }
    if (ok && px.length > 0) {
      previewNode = renderDrawingShape(previewDrawing, px, {
        W: geom.W,
        H: geom.H,
        cursorMode: false,
        selected: false,
        palette: pal,
        rr: 1,
        barsBetween: (t0, t1) => Math.abs(nearestIndex(candles, t1) - nearestIndex(candles, t0)),
        onShapePointerDown: () => {},
        preview: true,
        allCandles: candles,
        currentPrice: candles[candles.length - 1]?.close ?? null,
        toX: (t) => xOfTime(geom, t),
        toY: (p) => yOfPrice(geom, p),
      });
    }
  }

  return (
    <div
      className="chart-shell h-full w-full select-none"
      style={{ background: appearance.backgroundOverride ?? pal.bg, cursor: drawingToolActive && isActive ? "crosshair" : undefined }}
      onPointerDownCapture={() => {
        if (!isActive) onActivate();
      }}
      onContextMenu={(e) => {
        if ((e.target as HTMLElement).closest("input, textarea, [role='dialog']")) return;
        e.preventDefault();
        e.stopPropagation();
        const g = getGeom();
        const rect = containerRef.current?.getBoundingClientRect();
        let price: number | null = null;
        if (g && rect) {
          const p = g.built.mainSeries.coordinateToPrice(e.clientY - rect.top);
          if (p !== null && Number.isFinite(Number(p))) price = Number(p);
        }
        setCtxMenu({ kind: "chart", x: e.clientX, y: e.clientY, price });
      }}
    >
      <div ref={containerRef} className="absolute inset-0" data-chart-canvas={paneIndex} />

      {/* Brand watermark — matches the reference's bottom-left lockup and links back to the workspace */}
      {appearance.watermark ? (
        <Link
          href="/dashboard"
          aria-label="Vantick dashboard"
          title="Back to Vantick workspace"
          className="absolute bottom-[26px] left-3 z-10 flex select-none items-center gap-1.5 opacity-60 transition-opacity hover:opacity-95"
          style={{ color: appearance.watermarkColor ?? undefined }}
        >
          <BrandMark size={17} />
          <span
            className={cls("text-[11px] font-semibold uppercase tracking-[0.16em]", appearance.watermarkColor ? "" : "text-muted")}
            style={appearance.watermarkColor ? { color: appearance.watermarkColor } : undefined}
          >
            Vantick
          </span>
        </Link>
      ) : null}

      {/* Legend — SLK-style compact overlay: SYMBOL · TF · SOURCE  Live  O H L C */}
      <div
        className={cls(
          "pointer-events-none absolute left-2.5 top-2 z-10 flex max-w-[calc(100%-84px)] flex-col gap-0.5",
          appearance.statusLineBackground && "rounded-[8px] backdrop-blur-sm",
        )}
        style={
          appearance.statusLineBackground
            ? {
                background: withAlpha(pal.surface, Math.min(100, Math.max(0, appearance.statusLineOpacity)) / 100),
                padding: "4px 6px",
                marginLeft: -4,
                marginTop: -4,
              }
            : undefined
        }
      >
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] leading-4">
          {appearance.showLogo ? <InstrumentIcon provider={slot.provider} symbol={slot.symbol} display={display} size={18} /> : null}
          <span className="font-semibold text-ink">{display}</span>
          <span className="text-faint">·</span>
          <span className="font-medium text-muted">{timeframeLabel(slot.timeframe)}</span>
          <span className="text-faint">·</span>
          <span className="text-muted">{providerMeta.label}</span>
          {appearance.showMarketStatus ? (
            <span
              className="ml-0.5 inline-flex items-center gap-1 text-[11px] font-medium"
              style={{ color: providerMeta.status === "live" ? pal.up : providerMeta.status === "delayed" ? pal.warn : pal.purple }}
            >
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{ background: providerMeta.status === "live" ? pal.up : providerMeta.status === "delayed" ? pal.warn : pal.purple }}
              />
              {providerMeta.status === "live" ? "Live" : providerMeta.status === "delayed" ? "Delayed" : "Sample"}
            </span>
          ) : null}
          {replay ? (
            <span
              className="ml-0.5 inline-flex items-center rounded-[4px] border px-1 py-px text-[9px] font-bold uppercase tracking-wide"
              style={{ color: pal.warn, borderColor: withAlpha(pal.warn, 0.45), background: withAlpha(pal.warn, 0.12) }}
            >
              Replay
            </span>
          ) : null}
        </div>
        {(appearance.showChartValues && legendCandle) || (!replay && (appearance.showBidAsk || (appearance.showBarTimer && lastBar))) ? (
          <div className="tabular flex max-w-full flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] leading-4">
            {appearance.showChartValues && legendCandle ? (
              <span className="inline-flex flex-wrap items-center gap-x-1.5">
                {(
                  [
                    ["O", legendCandle.open],
                    ["H", legendCandle.high],
                    ["L", legendCandle.low],
                    ["C", legendCandle.close],
                  ] as const
                ).map(([label, value]) => (
                  <span key={label} className="text-muted">
                    {label}{" "}
                    <span className="font-medium" style={{ color: legendCandle.close >= legendCandle.open ? pal.up : pal.down }}>
                      {fmtPrice(value)}
                    </span>
                  </span>
                ))}
              </span>
            ) : null}
            {!replay && appearance.showBidAsk ? (
              <BookQuote
                provider={slot.provider}
                live={live}
                pal={pal}
                showSpread={appearance.showSpread}
                book={
                  slot.provider === "binance"
                    ? undefined
                    : {
                        bid: statusEntry?.bid ?? null,
                        ask: statusEntry?.ask ?? null,
                        precision: statusEntry?.precision ?? null,
                        basis: statusEntry?.priceBasis ?? null,
                      }
                }
              />
            ) : null}
            {!replay && appearance.showBarTimer && lastBar ? <BarCloseTimer timeframe={slot.timeframe} barOpenTime={lastBar.time} pal={pal} onExpire={onRetry} /> : null}
          </div>
        ) : null}
        {readouts.length > 0 && (appearance.showIndicatorValues || appearance.showIndicatorTitles || appearance.showIndicatorInputs) ? (
          <div className="tabular flex max-w-full flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[10.5px] leading-4">
            {readouts.map((r) => {
              const indicator = indicatorById.get(r.id);
              const inputText = indicator && Object.keys(indicator.params).length > 0 ? Object.values(indicator.params).join(", ") : "";
              const showHead = appearance.showIndicatorTitles || (appearance.showIndicatorInputs && inputText.length > 0);
              return (
                <span key={r.id} className="inline-flex max-w-full flex-wrap items-center gap-x-1.5">
                  {showHead ? (
                    <span className="whitespace-nowrap text-muted">
                      {appearance.showIndicatorTitles ? <span className="font-semibold text-ink">{r.label}</span> : null}
                      {appearance.showIndicatorInputs && inputText ? (
                        <span className="text-faint">
                          {appearance.showIndicatorTitles ? " " : ""}({inputText})
                        </span>
                      ) : null}
                    </span>
                  ) : null}
                  {appearance.showIndicatorValues
                    ? r.series.map((s, i) => (
                        <span key={`${r.id}-${i}`} className="whitespace-nowrap text-muted">
                          <span className="mr-1 inline-block h-1.5 w-1.5 rounded-full align-middle" style={{ background: s.color }} aria-hidden="true" />
                          <span className="font-medium">{s.label}</span> <span className="font-semibold text-ink">{s.value}</span>
                        </span>
                      ))
                    : null}
                </span>
              );
            })}
          </div>
        ) : null}
        {appearance.showIndicatorValues && profile && profile.hasVolume ? (
          <div className="tabular flex max-w-full flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[10.5px] leading-4 text-muted">
            <span className="whitespace-nowrap">
              <span className="mr-1 inline-block h-1.5 w-1.5 rounded-full align-middle" style={{ background: pal.accent }} aria-hidden="true" />
              <span className="font-medium">VP POC</span> <span className="font-semibold text-ink">{fmtPrice(profile.poc)}</span>
            </span>
            <span className="whitespace-nowrap">
              <span className="font-medium">VAH</span> <span className="font-semibold text-ink">{fmtPrice(profile.vah)}</span>
            </span>
            <span className="whitespace-nowrap">
              <span className="font-medium">VAL</span> <span className="font-semibold text-ink">{fmtPrice(profile.val)}</span>
            </span>
          </div>
        ) : null}
      </div>

      {/* Overlay: SMC structure + user drawings + active draft */}
      {geom ? (
        <svg
          data-overlay="true"
          viewBox={`0 0 ${geom.W} ${geom.H}`}
          width={geom.W}
          height={geom.H}
          className="absolute left-0 top-0 z-20"
          style={{
            pointerEvents: drawingToolActive ? (isActive ? "auto" : "none") : "none",
            cursor: overlayCursor,
            overflow: "visible",
          }}
          onPointerDown={(e) => {
            onOverlayBlankPointerDown(e);
            if (drawingToolActive) onOverlayPointerDown(e);
          }}
          onPointerMove={onOverlayPointerMove}
          onPointerUp={onOverlayPointerUp}
          onPointerCancel={onOverlayPointerCancel}
          onPointerLeave={() => {
            if (!isFreehandTool(toolRef.current)) setHoverPoint(null);
          }}
          onDoubleClick={(e) => {
            if (isVariablePointTool(draftRef.current?.tool ?? null)) {
              e.preventDefault();
              e.stopPropagation();
              finishDraftRef.current();
            }
          }}
          onContextMenu={(e) => {
            if (draft) {
              e.preventDefault();
              freehandRef.current = null;
              setDraft(null);
              setHoverPoint(null);
            }
          }}
        >
          <defs>
            <clipPath id={clipId}>
              <rect x={0} y={0} width={geom.W} height={geom.H} />
            </clipPath>
          </defs>
          <g clipPath={`url(#${clipId})`}>
            {sessionBreaks.map((b, i) => {
              const x = xOfTime(geom, b.time);
              if (x === null || x < -1 || x > geom.W + 1) return null;
              return (
                <line
                  key={`session-break-${i}`}
                  x1={x}
                  y1={0}
                  x2={x}
                  y2={geom.H}
                  stroke={appearance.sessionBreakColor ?? withAlpha(pal.muted, 0.45)}
                  strokeWidth={appearance.sessionBreakWidth}
                  strokeDasharray={dashForStyle(appearance.sessionBreakLineStyle)}
                  style={{ pointerEvents: "none" }}
                />
              );
            })}
            <SmcOverlay
              structure={structure}
              candles={candles}
              geom={{ W: geom.W, H: geom.H }}
              palette={pal}
              settings={smc}
              xOfTime={(t) => xOfTime(geom, t)}
              yOfPrice={(p) => yOfPrice(geom, p)}
            />

            {profile ? (
              <VolumeProfileOverlay
                profile={profile}
                geom={{ W: geom.W, H: geom.H }}
                palette={pal}
                yOfPrice={(p) => yOfPrice(geom, p)}
                mode={volumeProfile.mode}
                fixedBars={volumeProfile.fixedBars}
              />
            ) : null}

            {drawings.map((d) => {
              if (d.hidden) return null;
              const px = pxByDrawing.get(d.id);
              if (!px) return null;
              const isSel = d.id === selectedDrawingId;
              const node = renderDrawingShape(d, px, {
                W: geom.W,
                H: geom.H,
                cursorMode: (toolRef.current === "cursor" || toolRef.current === "eraser") && isActive,
                selected: isSel,
                palette: pal,
                rr: d.extra?.rr ?? 1,
                barsBetween: (t0, t1) => Math.abs(nearestIndex(candles, t1) - nearestIndex(candles, t0)),
                onShapePointerDown,
                allCandles: candles,
                currentPrice: candles[candles.length - 1]?.close ?? null,
                toX: (t) => xOfTime(geom, t),
                toY: (p) => yOfPrice(geom, p),
              });
              if (!node) return null;
              return (
                <g
                  key={d.id}
                  opacity={isSel ? 1 : 0.96}
                  onContextMenu={(e) => {
                    if (!isActive || toolRef.current !== "cursor" || draftRef.current) return;
                    e.preventDefault();
                    e.stopPropagation();
                    onSelectDrawing(d.id);
                    setCtxMenu({ kind: "drawing", x: e.clientX, y: e.clientY, id: d.id });
                  }}
                >
                  {isSel && d.kind !== "long" && d.kind !== "short" ? <circle cx={px[0]!.x} cy={px[0]!.y} r={9} fill="none" stroke={withAlpha(d.color, 0.35)} strokeWidth={1} style={{ pointerEvents: "none" }} /> : null}
                  {node}
                </g>
              );
            })}

            {/* Selection handles */}
            {selected && isActive && activeTool === "cursor" && !selected.hidden
              ? (() => {
                  const px = pxByDrawing.get(selected.id);
                  if (!px || selected.kind === "brush" || selected.kind === "highlighter" || px.length > 8) return null;
                  if (selected.kind === "long" || selected.kind === "short") {
                    if (px.length < 2 || !geom) return null;
                    // SLK Long / Short handles: target square and entry/stop circles on the left edge,
                    // plus a square on the right edge that resizes the position box.
                    const p0 = px[0]!;
                    const p1 = px[1]!;
                    const isLong = selected.kind === "long";
                    const rr = Math.max(0.1, selected.extra?.rr ?? 1);
                    const targetPrice = targetPriceFor(isLong, p0.price, p1.price, rr);
                    const yT = yOfPrice(geom, targetPrice);
                    const handleStroke = "#2962ff";
                    const style = { pointerEvents: selected.locked ? ("none" as const) : ("all" as const), cursor: selected.locked ? "default" : "grab" };
                    return (
                      <g>
                        {yT !== null ? (
                          <rect
                            x={p0.x - 4.5}
                            y={yT - 4.5}
                            width={9}
                            height={9}
                            rx={1.5}
                            fill={pal.bg}
                            stroke={handleStroke}
                            strokeWidth={2}
                            style={style}
                            onPointerDown={(e) => onHandlePointerDown(e, selected, "target")}
                          />
                        ) : null}
                        <circle cx={p0.x} cy={p0.y} r={4.5} fill={pal.bg} stroke={handleStroke} strokeWidth={2} style={style} onPointerDown={(e) => onHandlePointerDown(e, selected, 0)} />
                        <circle cx={p0.x} cy={p1.y} r={4.5} fill={pal.bg} stroke={handleStroke} strokeWidth={2} style={style} onPointerDown={(e) => onHandlePointerDown(e, selected, "stop")} />
                        <rect
                          x={p1.x - 4.5}
                          y={p0.y - 4.5}
                          width={9}
                          height={9}
                          rx={1.5}
                          fill={pal.bg}
                          stroke={handleStroke}
                          strokeWidth={2}
                          style={style}
                          onPointerDown={(e) => onHandlePointerDown(e, selected, "width")}
                        />
                      </g>
                    );
                  }
                  return px.map((p, i) => (
                    <circle
                      key={i}
                      cx={p.x}
                      cy={p.y}
                      r={5}
                      fill={pal.bg}
                      stroke={selected.color}
                      strokeWidth={2}
                      style={{ pointerEvents: selected.locked ? "none" : "all", cursor: selected.locked ? "default" : "grab" }}
                      onPointerDown={(e) => onHandlePointerDown(e, selected, i)}
                    />
                  ));
                })()
              : null}

            {previewNode}
          </g>
        </svg>
      ) : null}

      {/* Inline text editor for Text and Callout drawings */}
      {inlineEdit ? (
        <input
          autoFocus
          value={inlineEdit.value}
          maxLength={120}
          aria-label="Edit drawing text"
          onChange={(e) => {
            const value = e.target.value;
            setInlineEdit((prev) => (prev ? { ...prev, value } : prev));
            useChart.getState().updateDrawing(slotKey, inlineEdit.id, { text: value }, false);
          }}
          onFocus={(e) => e.currentTarget.select()}
          onBlur={() => {
            const drawing = drawingsRef.current.find((x) => x.id === inlineEdit.id);
            const fallback = fallbackTextFor(drawing?.kind ?? "text");
            useChart.getState().updateDrawing(slotKey, inlineEdit.id, { text: inlineEdit.value.trim() || fallback }, false);
            setInlineEdit(null);
          }}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Enter") {
              e.preventDefault();
              e.currentTarget.blur();
            } else if (e.key === "Escape") {
              e.preventDefault();
              setInlineEdit(null);
            }
          }}
          className="absolute z-40 h-7 w-[min(180px,calc(100%-16px))] rounded-md border border-accent/70 bg-surface px-2 text-[11.5px] font-semibold text-ink shadow-[var(--c-shadow)] outline-none"
          style={{ left: clamp(inlineEdit.x, 4, Math.max(4, overlaySize.w - 184)), top: clamp(inlineEdit.y - 12, 4, Math.max(4, overlaySize.h - 32)) }}
        />
      ) : null}

      {/* Navigation controls — zoom in / out / reset bottom-left, Auto bottom-right (SLK placement) */}
      {candles.length > 0 && !loading && !error ? (
        <>
          <div
            className="absolute bottom-[30px] z-30 flex overflow-hidden rounded-[4px] border border-line bg-surface shadow-[0_1px_3px_rgba(0,0,0,0.12)]"
            style={{ right: `${Math.max(8, geom ? overlaySize.w - geom.W + 8 : 56)}px` }}
          >
            <button
              type="button"
              title="Zoom in"
              aria-label="Zoom in"
              onClick={() => zoomChart(0.8)}
              className="focus-ring flex h-6 w-6 items-center justify-center text-muted transition hover:bg-surface-2 hover:text-ink"
            >
              <SlkUiGlyph name="zoomIn" size={13} />
            </button>
            <button
              type="button"
              title="Zoom out"
              aria-label="Zoom out"
              onClick={() => zoomChart(1.25)}
              className="focus-ring flex h-6 w-6 items-center justify-center border-l border-line text-muted transition hover:bg-surface-2 hover:text-ink"
            >
              <SlkUiGlyph name="zoomOut" size={13} />
            </button>
            <button
              type="button"
              title="Reset view (fit all candles)"
              aria-label="Reset chart view"
              onClick={resetChartView}
              className="focus-ring flex h-6 w-6 items-center justify-center border-l border-line text-muted transition hover:bg-surface-2 hover:text-ink"
            >
              <SlkUiGlyph name="resetView" size={13} />
            </button>
          </div>
          <button
            type="button"
            title="Auto-fit latest bars (scroll to real time)"
            onClick={scrollToLatestBars}
            className="focus-ring absolute bottom-[30px] right-2 z-30 h-5 rounded-[4px] border border-accent/45 bg-surface px-1.5 text-[11px] font-medium leading-none text-accent transition hover:bg-accent/10"
          >
            Auto
          </button>
        </>
      ) : null}

      {appearance.showClock ? <UtcClock timeZone={appearance.timeZone} hourFormat={appearance.timeFormat} /> : null}

      {/* Selected drawing floating toolbar — SLK placement above the chart */}
      {selected && selectedDrawingId && !selected.hidden && isActive && activeTool === "cursor" && !replay ? (
        <DrawingSelectionToolbar
          drawing={selected}
          slotKey={slotKey}
          pal={pal}
          onSelectDrawing={onSelectDrawing}
          onOpenSettings={() => setDrawingSettingsOpen(true)}
        />
      ) : null}
      {drawingSettingsOpen && selected ? (
        <DrawingSettingsModal slotKey={slotKey} drawingId={selected.id} onClose={() => setDrawingSettingsOpen(false)} />
      ) : null}

      {ctxMenu ? (
        <div
          ref={ctxMenuRef}
          role="menu"
          aria-label={ctxMenu.kind === "drawing" ? "Drawing context menu" : "Chart context menu"}
          className="fixed z-[85] w-[238px] rounded-[10px] border border-line bg-surface p-1.5 shadow-[var(--c-shadow)] animate-fade-up"
          style={{
            left: Math.max(8, Math.min(ctxMenu.x, (typeof window !== "undefined" ? window.innerWidth : 1200) - 246)),
            top: Math.max(8, Math.min(ctxMenu.y, (typeof window !== "undefined" ? window.innerHeight : 800) - (ctxMenu.kind === "drawing" ? 410 : 380))),
          }}
        >
          {ctxMenu.kind === "drawing" && ctxDrawing ? (
            (() => {
              const d = ctxDrawing;
              const label = drawingToolMeta(d.kind).label;
              const alertPrice = d.points[0]?.price ?? d.points[d.points.length - 1]?.price ?? null;
              return (
                <>
                  <CtxMenuButton
                    icon={<Copy size={13} />}
                    label="Clone"
                    onClick={() => {
                      const id = useChart.getState().duplicateDrawing(slotKey, d.id);
                      if (id) onSelectDrawing(id);
                      setCtxMenu(null);
                    }}
                  />
                  <CtxMenuButton
                    icon={<Copy size={13} />}
                    label="Copy"
                    shortcut="Ctrl + C"
                    onClick={() => {
                      if (useChart.getState().copyDrawing(slotKey, d.id)) toast("Drawing copied", { kind: "success", message: "Press Ctrl/Cmd+V to paste it on this chart." });
                      setCtxMenu(null);
                    }}
                  />
                  <CtxMenuButton
                    icon={d.locked ? <Lock size={13} /> : <LockOpen size={13} />}
                    label={d.locked ? "Unlock" : "Lock"}
                    onClick={() => {
                      useChart.getState().updateDrawing(slotKey, d.id, { locked: !d.locked }, true);
                      setCtxMenu(null);
                    }}
                  />
                  <CtxMenuButton
                    icon={d.hidden ? <Eye size={13} /> : <EyeOff size={13} />}
                    label={d.hidden ? "Show" : "Hide"}
                    onClick={() => {
                      useChart.getState().updateDrawing(slotKey, d.id, { hidden: !d.hidden }, true);
                      if (!d.hidden) onSelectDrawing(null);
                      setCtxMenu(null);
                    }}
                  />
                  <div className="my-1 h-px bg-line" aria-hidden="true" />
                  <CtxMenuButton
                    icon={<Layers size={13} />}
                    label="Bring to front"
                    onClick={() => {
                      useChart.getState().reorderDrawing(slotKey, d.id, "front");
                      setCtxMenu(null);
                    }}
                  />
                  <CtxMenuButton
                    icon={<Layers size={13} />}
                    label="Send to back"
                    onClick={() => {
                      useChart.getState().reorderDrawing(slotKey, d.id, "back");
                      setCtxMenu(null);
                    }}
                  />
                  <div className="my-1 h-px bg-line" aria-hidden="true" />
                  <CtxMenuButton
                    icon={<Plus size={13} />}
                    label={`Add alert on ${label.toLowerCase()}…`}
                    disabled={alertPrice === null}
                    onClick={() => {
                      setCtxMenu(null);
                      if (alertPrice === null) return;
                      router.push(
                        `/alerts?new=1&provider=${slot.provider}&symbol=${encodeURIComponent(slot.symbol)}&timeframe=${slot.timeframe}&conditionType=price_above&threshold=${alertPrice}`,
                      );
                    }}
                  />
                  <CtxMenuButton
                    icon={<Layers size={13} />}
                    label="Object tree"
                    onClick={() => {
                      setCtxMenu(null);
                      onOpenObjects?.();
                    }}
                  />
                  <CtxMenuButton
                    icon={<Trash2 size={13} />}
                    label="Remove"
                    shortcut="Del"
                    danger
                    onClick={() => {
                      useChart.getState().removeDrawing(slotKey, d.id);
                      if (selectedRef.current === d.id) onSelectDrawing(null);
                      setCtxMenu(null);
                    }}
                  />
                  <CtxMenuButton
                    icon={<Settings2 size={13} />}
                    label="Settings…"
                    onClick={() => {
                      setCtxMenu(null);
                      onSelectDrawing(d.id);
                      setDrawingSettingsOpen(true);
                    }}
                  />
                </>
              );
            })()
          ) : ctxMenu.kind === "chart" ? (
            <>
              <CtxMenuButton
                icon={<RotateCcw size={13} />}
                label="Reset chart view"
                shortcut="Alt + R"
                onClick={() => {
                  resetChartView();
                  setCtxMenu(null);
                }}
              />
              <CtxMenuButton
                icon={<Copy size={13} />}
                label={`Copy price ${ctxMenu.price !== null ? fmtPrice(ctxMenu.price) : ""}`}
                disabled={ctxMenu.price === null}
                onClick={() => {
                  const p = ctxMenu.price;
                  if (p === null) return;
                  const raw = p >= 100 ? p.toFixed(2) : p >= 1 ? p.toFixed(4) : p.toFixed(5);
                  void navigator.clipboard?.writeText(raw).then(
                    () => toast("Price copied", { kind: "success", message: `${fmtPrice(p)} copied to clipboard.` }),
                    () => toast("Copy failed", { kind: "error", message: "Clipboard access was blocked by the browser." }),
                  );
                  setCtxMenu(null);
                }}
              />
              <CtxMenuButton
                icon={<Copy size={13} />}
                label="Paste"
                shortcut="Ctrl + V"
                disabled={!drawingClipboard}
                onClick={() => {
                  const id = useChart.getState().pasteDrawing(slotKey);
                  if (id) onSelectDrawing(id);
                  setCtxMenu(null);
                }}
              />
              <CtxMenuButton
                icon={<Plus size={13} />}
                label={`Add alert on ${display} at ${ctxMenu.price !== null ? fmtPrice(ctxMenu.price) : "price"}…`}
                disabled={ctxMenu.price === null}
                onClick={() => {
                  const p = ctxMenu.price;
                  setCtxMenu(null);
                  if (p === null) return;
                  router.push(
                    `/alerts?new=1&provider=${slot.provider}&symbol=${encodeURIComponent(slot.symbol)}&timeframe=${slot.timeframe}&conditionType=price_above&threshold=${p}`,
                  );
                }}
              />
              <div className="my-1 h-px bg-line" aria-hidden="true" />
              <CtxMenuButton
                icon={<Layers size={13} />}
                label="Object tree"
                onClick={() => {
                  setCtxMenu(null);
                  onOpenObjects?.();
                }}
              />
              <CtxMenuButton
                icon={allDrawingsHidden ? <Eye size={13} /> : <EyeOff size={13} />}
                label={allDrawingsHidden ? "Show all drawings" : "Hide all drawings"}
                disabled={everyDrawing.length === 0}
                onClick={() => {
                  useChart.getState().patchAllDrawings({ hidden: !allDrawingsHidden });
                  setCtxMenu(null);
                }}
              />
              <CtxMenuButton
                icon={<Trash2 size={13} />}
                label={`Remove ${drawings.length} drawing${drawings.length === 1 ? "" : "s"}`}
                disabled={drawings.length === 0}
                danger
                onClick={() => {
                  useChart.getState().clearContextDrawings(slotKey);
                  onSelectDrawing(null);
                  setCtxMenu(null);
                }}
              />
              <div className="my-1 h-px bg-line" aria-hidden="true" />
              <CtxMenuButton
                icon={<Settings2 size={13} />}
                label="Settings…"
                onClick={() => {
                  setCtxMenu(null);
                  onOpenChartSettings?.();
                }}
              />
            </>
          ) : null}
        </div>
      ) : null}

      {/* Cursor readout when drawing */}
      {activeTool !== "cursor" && activeTool !== "eraser" && isActive && (hoverPoint || draft) ? (
        <div className="pointer-events-none absolute bottom-2 left-3 z-10 flex max-w-[calc(100%-16px)] items-center gap-2 rounded-md border border-line bg-surface/90 px-2 py-1 text-[10px] text-muted backdrop-blur">
          <span className="font-semibold text-accent">
            {isFreehandTool(activeTool)
              ? draft
                ? "Release to finish · Esc cancels"
                : "Drag on the chart to draw · Esc cancels"
              : isVariablePointTool(activeTool)
                ? draft
                  ? `${draft.points.length} point${draft.points.length === 1 ? "" : "s"} · click to add · double-click or Enter to finish · Esc cancels`
                  : `Click to place the first point of the ${activeMeta?.label.toLowerCase() ?? "drawing"} · Esc cancels`
                : draft && (activeMeta?.points ?? 1) > 1
                  ? `Point ${Math.min(draft.points.length + 1, activeMeta?.points ?? 1)} of ${activeMeta?.points ?? 1} · click to place${draft.points.length >= (activeMeta?.points ?? 1) - 1 ? " the last point" : " the next point"} · Esc cancels`
                  : `Click to place ${activeMeta?.label.toLowerCase() ?? "drawing"}`}
          </span>
          {hoverPoint ? (
            <>
              <span className="tabular">{fmtPrice(hoverPoint.price)}</span>
              <span>{timeAxisLabel(hoverPoint.time, intraday, appearance)}</span>
            </>
          ) : null}
          {magnet ? <span className="text-warn">Magnet</span> : null}
        </div>
      ) : null}

      {/* Loading / error / empty states */}
      {loading && candles.length === 0 ? (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-surface/85">
          <div className="flex flex-col items-center gap-2 text-xs text-muted">
            <span className="h-5 w-5 animate-spin rounded-full border-2 border-line-strong border-t-accent" />
            Loading {display} {timeframeLabel(slot.timeframe)}…
          </div>
        </div>
      ) : null}
      {error && candles.length === 0 ? (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-surface/92 p-4">
          <div className="max-w-sm rounded-xl border border-down/30 bg-surface p-4 text-center">
            <p className="text-sm font-semibold text-ink">Could not load {display}</p>
            <p className="mt-1 text-xs leading-relaxed text-muted">{error}</p>
            {onRetry ? (
              <button onClick={onRetry} className="focus-ring mt-3 inline-flex h-8 items-center rounded-lg border border-line-strong bg-surface-2 px-3 text-xs font-medium text-ink hover:bg-surface-3">
                Try again
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
      {!loading && !error && candles.length === 0 ? (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center text-xs text-faint">No candles returned for this market.</div>
      ) : null}
    </div>
  );
}
