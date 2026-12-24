"use client";

import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import {
  AreaSeries,
  BarSeries,
  BaselineSeries,
  CandlestickSeries,
  HistogramSeries,
  LineSeries,
  LineStyle,
  createChart,
  type AreaStyleOptions,
  type BarStyleOptions,
  type BaselineStyleOptions,
  type CandlestickStyleOptions,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type LineStyleOptions,
  type Logical,
  type MouseEventParams,
  type Time,
  type UTCTimestamp,
} from "lightweight-charts";
import { ChevronsRight, Crosshair, Lock, LockOpen, Minus, Plus, RotateCcw } from "lucide-react";
import { InstrumentIcon } from "@/components/instrument-icon";
import { publishCrosshair, subscribeCrosshair } from "@/lib/client/crosshair-bus";
import { registerChartControls, registerChartSnapshot } from "@/lib/client/chart-registry";
import { fmtPrice, fmtPct, cls } from "@/lib/format";
import { buildIndicatorReadouts, readoutAt } from "@/lib/chart/readouts";
import { formatCrosshairTime, sessionMarkers } from "@/lib/chart/time";
import { chartSourceCandles, isOhlcChartType } from "@/lib/chart/transform";
import {
  computeIndicator,
  defaultIndicatorParams,
  indicatorDef,
  type IndicatorContext,
  type IndicatorResult,
  type IndicatorSeries,
  type IndicatorType,
} from "@/lib/indicators";
import { colorWithOpacity, isPlotVisible, normalizeIndicatorStyle, plotColor, type IndicatorLineStyle } from "@/lib/indicator-style";
import { computeCustomIndicator, parseCustomIndicator, type CustomIndicatorScript } from "@/lib/indicator-dsl";
import { computeVolumeProfile, resolveVolumeProfileIndices, volumeProfileRangeMode } from "@/lib/chart/volume-profile";
import { analyzeStructure, type StructureResult } from "@/lib/structure";
import { findInstrument, instrumentLabel } from "@/lib/market/instruments";
import { providerInfo, timeframeLabel, type Candle } from "@/lib/types";
import {
  useChart,
  type ChartSlot,
  type ChartType,
  type Drawing,
  type DrawingKind,
  type DrawingPoint,
} from "@/store/chart";
import { usePreferences } from "@/store/preferences";
import { drawingToolMeta, isCursorTool, resolveToolStyle, toolPointCount, type DrawingStyle } from "@/lib/chart/drawing-catalog";
import {
  boundsFromPoints,
  clampCandleIndex,
  drawingPixelBounds,
  moveAnchor,
  nearestCandleIndex,
  rectsIntersect,
  snapPriceToCandle,
  translateBodyPoints,
} from "@/lib/chart/drawing-geometry";
import { getChartPalette, defaultDrawingColor, withAlpha, type ChartPalette } from "./palette";
import { renderDrawingShape, type PxPoint } from "./drawing-shapes";
import { VolumeProfileOverlay } from "./volume-profile-overlay";
import { applyChartOptions, applyMainSeriesOptions, buildChartOptions, mainSeriesOptions } from "./chart-options";

// Lightweight Charts v5 series APIs are generic over series type; this component manages
// heterogeneous series collections, so a permissive alias keeps the plumbing readable.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnySeries = ISeriesApi<any, any>;

interface BuiltPlot {
  key: string;
  type: "line" | "histogram";
  series: AnySeries;
}

interface BuiltIndicator {
  id: string;
  type: IndicatorType;
  params: Record<string, number>;
  colors: string[];
  plots: BuiltPlot[];
}

function lwcLineStyle(style: IndicatorLineStyle): LineStyle {
  if (style === "dashed") return LineStyle.Dashed;
  if (style === "dotted") return LineStyle.Dotted;
  return LineStyle.Solid;
}

function lwcLineWidth(width: number): 1 | 2 | 3 | 4 {
  return Math.min(4, Math.max(1, Math.round(width))) as 1 | 2 | 3 | 4;
}

function applySeriesData(plot: BuiltPlot, src: IndicatorSeries): void {
  const data =
    src.type === "histogram"
      ? src.data.map((p) => ({ time: p.time as UTCTimestamp, value: p.value, color: p.color ?? src.color }))
      : src.data.map((p) => ({ time: p.time as UTCTimestamp, value: p.value }));
  plot.series.setData(data);
}

interface Built {
  chart: IChartApi;
  mainSeries: AnySeries;
  volumeSeries: AnySeries | null;
  kind: ChartType;
  indicatorSeries: BuiltIndicator[];
  priceLines: IPriceLine[];
  paneCount: number;
  slotKey: string;
  paneKey: string;
  intraday: boolean;
  dispose: () => void;
}

export interface PriceChartProps {
  slot: ChartSlot;
  candles: Candle[];
  paneIndex: number;
  isActive: boolean;
  onActivate: () => void;
  selectedDrawingIds: string[];
  onSelectDrawings: (ids: string[]) => void;
  replay?: boolean;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
}

const EMPTY_DRAWINGS: Drawing[] = [];
const EMPTY_SELECTION: string[] = [];
const INLINE_TEXT_KINDS: DrawingKind[] = ["text", "anchoredText", "note", "callout", "priceLabel", "arrowMarker", "priceMarker", "horizontal", "rect"];
const PROMPT_ON_CREATE: DrawingKind[] = ["text", "note", "callout", "anchoredText"];
const MAX_HANDLES = 48;

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

function nearestIndex(candles: Candle[], time: number): number {
  return nearestCandleIndex(candles, time);
}

function clampIndex(candles: Candle[], idx: number): number {
  return clampCandleIndex(candles, idx);
}

type DragState =
  | { type: "body"; ids: string[]; leaders: Array<{ id: string; kind: DrawingKind; origin: DrawingPoint[] }>; startPoint: DrawingPoint }
  | { type: "anchor"; id: string; index: number; origin: DrawingPoint[] };

interface TextEditorState {
  id: string;
  value: string;
  original: string;
  isNew: boolean;
}

export function PriceChart({
  slot,
  candles,
  paneIndex,
  isActive,
  onActivate,
  selectedDrawingIds,
  onSelectDrawings,
  replay = false,
  loading = false,
  error = null,
  onRetry,
}: PriceChartProps) {
  const theme = usePreferences((s) => s.theme);
  const appearance = useChart((s) => s.appearance);
  const smc = useChart((s) => s.smc);
  const indicators = useChart((s) => s.indicators);
  const customScripts = useChart((s) => s.customScripts);
  const activeTool = useChart((s) => s.activeTool);
  const magnet = useChart((s) => s.magnet);
  const allDrawings = useChart((s) => s.drawings);
  const autoScale = useChart((s) => s.autoScale);
  const priceScaleLocked = useChart((s) => s.priceScaleLocked);

  const pal = getChartPalette(theme);
  const slotKey = `${slot.provider}:${slot.symbol}:${slot.timeframe}`;
  const drawings = allDrawings[slotKey] ?? EMPTY_DRAWINGS;
  const clipId = `vt-clip-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const sourceId = `chart-${paneIndex}`;

  const containerRef = useRef<HTMLDivElement>(null);
  const builtRef = useRef<Built | null>(null);
  const candlesRef = useRef<Candle[]>(candles);
  candlesRef.current = candles;
  const slotKeyRef = useRef(slotKey);
  slotKeyRef.current = slotKey;
  const drawingsRef = useRef<Drawing[]>(drawings);
  drawingsRef.current = drawings;
  const toolRef = useRef(activeTool);
  toolRef.current = activeTool;
  const magnetRef = useRef(magnet);
  magnetRef.current = magnet;
  const suppressCrosshairRef = useRef(false);
  const applyDataRef = useRef<(fit: boolean) => void>(() => {});
  const selectedIds = selectedDrawingIds ?? EMPTY_SELECTION;
  const selectedRef = useRef<string[]>(selectedIds);
  selectedRef.current = selectedIds;

  const [overlaySize, setOverlaySize] = useState({ w: 0, h: 0 });
  const [tick, setTick] = useState(0);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  // Creation / drag state
  const [draft, setDraft] = useState<{ tool: DrawingKind; points: DrawingPoint[] } | null>(null);
  const draftRef = useRef<{ tool: DrawingKind; points: DrawingPoint[] } | null>(null);
  draftRef.current = draft;
  const [hoverPoint, setHoverPoint] = useState<DrawingPoint | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const createDrawingRef = useRef<(kind: DrawingKind, points: DrawingPoint[]) => void>(() => {});
  const [dragTick, setDragTick] = useState(0);
  const [marquee, setMarquee] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const [editor, setEditor] = useState<TextEditorState | null>(null);
  const editorRef = useRef<TextEditorState | null>(null);
  editorRef.current = editor;
  const editorInputRef = useRef<HTMLInputElement>(null);
  const brushRef = useRef<{ points: DrawingPoint[]; lastX: number; lastY: number } | null>(null);
  const editorOpenId = editor?.id ?? null;
  useEffect(() => {
    if (!editorOpenId) return;
    editorInputRef.current?.focus();
    editorInputRef.current?.select();
  }, [editorOpenId]);

  const structure = useMemo<StructureResult>(() => analyzeStructure(candles, { swingLength: 3 }), [candles]);
  const structureRef = useRef(structure);
  structureRef.current = structure;

  const intraday = slot.timeframe !== "1d" && slot.timeframe !== "1w" && slot.timeframe !== "1M";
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

  function xOfIndex(geom: NonNullable<ReturnType<typeof getGeom>>, idx: number): number | null {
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
    const price = snapPriceToCandle(candle, Number(rawPrice), magnetRef.current);
    if (!Number.isFinite(price)) return null;
    return { time: candle.time, price };
  }

  // -------------------------------------------------------------------------
  // Structural build: create chart + series for the slot, chart type and
  // indicator pane layout. Appearance/indicator-parameter changes are applied
  // in place (options effect below) and never dispose the chart.
  // -------------------------------------------------------------------------
  const chartType = appearance.chartType;
  const indicatorStructureSig = indicators
    .map((i) => {
      const def = indicatorDef(i.type);
      const style = normalizeIndicatorStyle(i.style, def.colors);
      const script = i.type === "custom" ? customScripts.find((s) => s.id === i.scriptId) : undefined;
      const plotKeys = i.type === "custom" ? (script ? parseCustomIndicator(script.source)?.plots.map((p) => p.key) ?? [] : []) : def.plots.map((p) => p.key);
      const hidden = plotKeys.filter((key) => !isPlotVisible(style, key)).join(",");
      const scriptSig = i.type === "custom" ? `${script?.id ?? i.scriptId ?? ""}:${script?.updatedAt ?? ""}` : "";
      // Fibonacci levels are drawn as price lines created at build time, so their
      // parameter/style edits must rebuild to refresh those lines in place.
      const priceLineSig = i.type === "fibonacci" ? `${JSON.stringify(i.params)}:${JSON.stringify(style)}` : "";
      return `${i.id}:${i.type}:${i.visible ? 1 : 0}:${style.pane}:${hidden}:${scriptSig}:${priceLineSig}`;
    })
    .join("|");
  const paneKey = `${slotKey}|${indicatorStructureSig}`;
  const buildKey = JSON.stringify({ slotKey, chartType, indicatorStructureSig, showVolume: appearance.showVolume, paneIndex });

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const pal = getChartPalette(usePreferences.getState().theme);
    const app = useChart.getState().appearance;
    const inds = useChart.getState().indicators;
    const scripts = useChart.getState().customScripts;
    const indicatorContext: IndicatorContext | undefined = info?.assetClass ? { assetClass: info.assetClass } : undefined;
    const view = useChart.getState();
    const seedCandles = candlesRef.current;
    const previous = builtRef.current;
    // Rebuilds caused by chart-type / indicator-layout changes keep the current
    // zoom + pan position instead of re-fitting the viewport.
    const preservedRange = previous && previous.slotKey === slotKey ? previous.chart.timeScale().getVisibleLogicalRange() : null;

    const chart = createChart(
      container,
      buildChartOptions(app, pal, { intraday, autoScale: view.autoScale, priceScaleLocked: view.priceScaleLocked }),
    );

    // Main series
    const firstClose = seedCandles[0]?.close ?? 0;
    let mainSeries: AnySeries;
    if (app.chartType === "line") {
      mainSeries = chart.addSeries(
        LineSeries,
        mainSeriesOptions("line", app) as Partial<LineStyleOptions>,
        0,
      ) as unknown as AnySeries;
    } else if (app.chartType === "area") {
      mainSeries = chart.addSeries(
        AreaSeries,
        mainSeriesOptions("area", app) as Partial<AreaStyleOptions>,
        0,
      ) as unknown as AnySeries;
    } else if (app.chartType === "baseline") {
      mainSeries = chart.addSeries(
        BaselineSeries,
        mainSeriesOptions("baseline", app, firstClose) as Partial<BaselineStyleOptions>,
        0,
      ) as unknown as AnySeries;
    } else if (app.chartType === "bars") {
      mainSeries = chart.addSeries(
        BarSeries,
        mainSeriesOptions("bars", app) as Partial<BarStyleOptions>,
        0,
      ) as unknown as AnySeries;
    } else {
      mainSeries = chart.addSeries(
        CandlestickSeries,
        mainSeriesOptions(app.chartType, app, firstClose) as Partial<CandlestickStyleOptions>,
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
    let nextPane = 1;

    for (const ind of inds) {
      if (!ind.visible) continue;
      // Volume Profile is a price-by-price overlay drawn on the SVG layer (not a line series).
      if (ind.type === "volumeProfile") continue;
      const def = indicatorDef(ind.type);
      const params = { ...defaultIndicatorParams(ind.type), ...ind.params };
      const style = normalizeIndicatorStyle(ind.style, def.colors);
      const colors = def.colors.map((fallback, i) => colorWithOpacity(plotColor(style, i, def.colors), style.opacity));
      let res: IndicatorResult;
      if (ind.type === "custom") {
        const script = scripts.find((s) => s.id === ind.scriptId);
        if (!script) continue;
        const computation = computeCustomIndicator(script.source, ind.params, seedCandles, colors);
        if (!computation.ok) continue;
        res = { pane: computation.parsed.pane, series: computation.series };
      } else {
        res = computeIndicator(ind.type, seedCandles, params, colors, indicatorContext);
      }
      const visibleSeries = res.series.filter((s) => isPlotVisible(style, s.key));
      if (visibleSeries.length === 0 && res.pane === "overlay") {
        // Overlay-only indicators such as Fibonacci price levels
        for (const pl of res.priceLines ?? []) {
          priceLines.push(
            mainSeries.createPriceLine({
              price: pl.price,
              color: colorWithOpacity(pl.color, style.opacity),
              lineWidth: lwcLineWidth(style.lineWidth),
              lineStyle: lwcLineStyle(style.lineStyle),
              axisLabelVisible: true,
              title: pl.label,
            }),
          );
        }
        continue;
      }
      if (visibleSeries.length === 0) continue;
      const useOwnPane = style.pane === "own" || (style.pane === "auto" && res.pane === "oscillator");
      let targetPane = 0;
      if (useOwnPane) {
        targetPane = nextPane;
        nextPane += 1;
      }
      const plots: BuiltPlot[] = [];
      for (const s of visibleSeries) {
        const opts: Record<string, unknown> = {
          color: s.color,
          priceLineVisible: false,
          lastValueVisible: false,
          crosshairMarkerVisible: false,
        };
        if (s.type === "histogram") {
          opts.base = 0;
        } else {
          opts.lineWidth = style.lineWidth;
          opts.lineStyle = lwcLineStyle(style.lineStyle);
        }
        if (s.priceFormat) opts.priceFormat = s.priceFormat;
        const series =
          s.type === "histogram"
            ? (chart.addSeries(HistogramSeries, opts, targetPane) as unknown as AnySeries)
            : (chart.addSeries(LineSeries, opts, targetPane) as unknown as AnySeries);
        plots.push({ key: s.key, type: s.type, series });
      }
      const firstPlot = plots[0];
      if (res.pane === "oscillator" && targetPane > 0 && firstPlot) {
        for (const level of res.levels ?? []) {
          firstPlot.series.createPriceLine({
            price: level,
            color: withAlpha(pal.muted, 0.45),
            lineWidth: 1,
            lineStyle: LineStyle.Dotted,
            axisLabelVisible: true,
            title: "",
          });
        }
        // Top border / label for the oscillator pane
        firstPlot.series.createPriceLine({
          price: res.levels?.[res.levels.length - 1] ?? 100,
          color: "transparent",
          lineWidth: 1,
          lineStyle: LineStyle.Solid,
          axisLabelVisible: true,
          title: "",
        });
      }
      builtIndicators.push({ id: ind.id, type: ind.type, params, colors, plots });
    }

    // Distribute panes: restore the user's saved heights for this layout, else
    // keep the main pane dominant and shrink oscillator panes.
    const buildPaneKey = paneKey;
    if (nextPane > 1) {
      try {
        const panes = chart.panes();
        const saved = view.paneStretch[buildPaneKey];
        if (saved && saved.length === panes.length) {
          panes.forEach((pane, i) => pane.setStretchFactor(saved[i] ?? 1));
        } else {
          panes[0]?.setStretchFactor(1);
          for (let p = 1; p < panes.length; p++) panes[p]?.setStretchFactor(0.26);
        }
      } catch {
        /* pane stretching is best-effort */
      }
    }

    // Crosshair publishing to other layout slots
    const onCrosshair = (param: MouseEventParams<Time>) => {
      if (suppressCrosshairRef.current) return;
      // Pointer interaction on the price scale (manual scaling) does not emit a
      // logical-range event, so redraw drawings whenever the pointer is over the
      // scale or outside the plot area to keep the SVG overlay pixel-aligned.
      const plotWidth = container.clientWidth - chart.priceScale("right").width();
      if (!param.point || param.point.x >= plotWidth || param.point.y < 0) setTick((v) => (v + 1) % 1_000_000);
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
    // Plot / price-scale size changes shift the overlay; redraw to match.
    chart.timeScale().subscribeSizeChange(onRange);

    const built: Built = {
      chart,
      mainSeries,
      volumeSeries,
      kind: app.chartType,
      indicatorSeries: builtIndicators,
      priceLines,
      paneCount: nextPane,
      slotKey,
      paneKey: buildPaneKey,
      intraday,
      dispose: () => {
        try {
          chart.timeScale().unsubscribeVisibleLogicalRangeChange(onRange);
          chart.timeScale().unsubscribeSizeChange(onRange);
          chart.unsubscribeCrosshairMove(onCrosshair);
        } catch {
          /* ignore */
        }
        chart.remove();
      },
    };
    builtRef.current?.dispose();
    builtRef.current = built;
    setHoverIndex(null);
    setOverlaySize({ w: container.clientWidth, h: container.clientHeight });
    applyDataRef.current(!preservedRange);
    if (preservedRange) {
      try {
        chart.timeScale().setVisibleLogicalRange(preservedRange);
      } catch {
        chart.timeScale().fitContent();
      }
    }
    setTick((v) => v + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [buildKey]);

  // -------------------------------------------------------------------------
  // In-place option updates: appearance, theme and view controls never rebuild
  // the chart, so zoom/pan position is preserved.
  // -------------------------------------------------------------------------
  const appearanceSig = JSON.stringify(appearance);
  useEffect(() => {
    const built = builtRef.current;
    if (!built) return;
    const app = useChart.getState().appearance;
    const palNow = getChartPalette(usePreferences.getState().theme);
    const view = useChart.getState();
    applyChartOptions(built.chart, app, palNow, {
      intraday: built.intraday,
      autoScale: view.autoScale,
      priceScaleLocked: view.priceScaleLocked,
    });
    applyMainSeriesOptions(built.mainSeries, built.kind, app, candlesRef.current[0]?.close ?? 0);
    if (built.volumeSeries) applyDataRef.current(false);
    setTick((v) => v + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appearanceSig, theme, autoScale, priceScaleLocked]);

  // Persist pane heights after the user drags a pane separator.
  useEffect(() => {
    const onUp = () => {
      const built = builtRef.current;
      if (!built) return;
      const panes = built.chart.panes();
      if (panes.length < 2) return;
      const factors = panes.map((p) => Number(p.getStretchFactor().toFixed(4)));
      const stored = useChart.getState().paneStretch[built.paneKey];
      if (stored && stored.length === factors.length && stored.every((v, i) => Math.abs(v - (factors[i] ?? 0)) < 1e-3)) return;
      useChart.getState().setPaneStretch(built.paneKey, factors);
    };
    window.addEventListener("pointerup", onUp);
    return () => window.removeEventListener("pointerup", onUp);
  }, []);

  // Expose viewport controls to the workspace toolbar and keyboard shortcuts.
  useEffect(() => {
    return registerChartControls(paneIndex, {
      zoomIn: () => zoomChart(0.8),
      zoomOut: () => zoomChart(1.25),
      fitContent: () => resetChartView(),
      goToLatest: () => scrollToLatestBars(),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paneIndex]);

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
    if (isOhlcChartType(kind)) {
      const source = chartSourceCandles(list, kind);
      built.mainSeries.setData(source.map((c) => ({ time: t(c), open: c.open, high: c.high, low: c.low, close: c.close })));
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
    const indicatorContext: IndicatorContext | undefined = info?.assetClass ? { assetClass: info.assetClass } : undefined;
    const scripts = useChart.getState().customScripts;
    for (const ind of built.indicatorSeries) {
      let res: IndicatorResult;
      if (ind.type === "custom") {
        const stored = useChart.getState().indicators.find((i) => i.id === ind.id);
        const script = scripts.find((s) => s.id === stored?.scriptId);
        if (!stored || !script) continue;
        const def = indicatorDef(ind.type);
        const style = normalizeIndicatorStyle(stored.style, def.colors);
        const colors = def.colors.map((fallback, i) => colorWithOpacity(plotColor(style, i, def.colors), style.opacity));
        const computation = computeCustomIndicator(script.source, stored.params, list, colors);
        if (!computation.ok) continue;
        res = { pane: computation.parsed.pane, series: computation.series };
        ind.colors = colors;
      } else {
        res = computeIndicator(ind.type, list, ind.params, ind.colors, indicatorContext);
      }
      for (const plot of ind.plots) {
        const src = res.series.find((s) => s.key === plot.key);
        if (!src) continue;
        applySeriesData(plot, src);
      }
    }
    setTick((v) => v + 1);
    if (fit) {
      const chart = built.chart;
      const n = list.length;
      requestAnimationFrame(() => {
        if (builtRef.current?.chart !== chart) return;
        const from = Math.max(0, n - 150);
        try {
          chart.timeScale().setVisibleLogicalRange({ from, to: n + 5 });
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

  // Indicator parameter/physics edits recompute series in place — the chart and panes stay intact.
  // Structural style changes (pane assignment, plot visibility) rebuild via indicatorStructureSig.
  const indicatorDataSig = indicators
    .map((i) => {
      const def = indicatorDef(i.type);
      const style = normalizeIndicatorStyle(i.style, def.colors);
      const script = i.type === "custom" ? customScripts.find((s) => s.id === i.scriptId) : undefined;
      return `${i.id}:${i.visible ? 1 : 0}:${JSON.stringify(i.params)}:${JSON.stringify(style.colors)}:${style.lineWidth}:${style.lineStyle}:${style.opacity}:${script?.updatedAt ?? ""}`;
    })
    .join("|");
  useEffect(() => {
    const built = builtRef.current;
    if (!built || built.indicatorSeries.length === 0) return;
    const list = candlesRef.current;
    if (list.length === 0) return;
    const current = useChart.getState().indicators;
    const scripts = useChart.getState().customScripts;
    const indicatorContext: IndicatorContext | undefined = info?.assetClass ? { assetClass: info.assetClass } : undefined;
    let changed = false;
    for (const ind of built.indicatorSeries) {
      const stored = current.find((i) => i.id === ind.id);
      if (!stored || !stored.visible) continue;
      const def = indicatorDef(ind.type);
      const style = normalizeIndicatorStyle(stored.style, def.colors);
      const colors = def.colors.map((fallback, i) => colorWithOpacity(plotColor(style, i, def.colors), style.opacity));
      let res: IndicatorResult;
      if (stored.type === "custom") {
        const script = scripts.find((s) => s.id === stored.scriptId);
        if (!script) continue;
        const computation = computeCustomIndicator(script.source, stored.params, list, colors);
        if (!computation.ok) continue;
        res = { pane: computation.parsed.pane, series: computation.series };
      } else {
        const params = { ...defaultIndicatorParams(stored.type), ...stored.params };
        ind.params = params;
        res = computeIndicator(stored.type, list, params, colors, indicatorContext);
      }
      for (const plot of ind.plots) {
        const src = res.series.find((s) => s.key === plot.key);
        if (!src) continue;
        applySeriesData(plot, src);
        if (plot.type === "line") {
          plot.series.applyOptions({ color: src.color, lineWidth: lwcLineWidth(style.lineWidth), lineStyle: lwcLineStyle(style.lineStyle) });
        }
      }
      ind.colors = colors;
      changed = true;
    }
    if (changed) setTick((v) => v + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [indicatorDataSig]);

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
    setMarquee(null);
    dragRef.current = null;
    brushRef.current = null;
  }, [activeTool, isActive, slotKey]);

  // Keyboard: Escape cancels, Enter finishes a polyline, Delete removes selected
  // unlocked drawings and Ctrl/⌘+D duplicates them.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing = Boolean(target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable || target.tagName === "SELECT"));
      if (e.key === "Escape") {
        if (typing) return;
        if (brushRef.current) {
          brushRef.current = null;
          setDraft(null);
          setHoverPoint(null);
          return;
        }
        setDraft(null);
        setHoverPoint(null);
        setMarquee(null);
        if (useChart.getState().activeTool !== "pointer") useChart.getState().setActiveTool("pointer");
        if (selectedRef.current.length > 0) onSelectDrawings([]);
        return;
      }
      if (typing || !isActive) return;
      const currentDraft = draftRef.current;
      if (e.key === "Enter" && currentDraft && currentDraft.tool === "polyline" && currentDraft.points.length >= 2) {
        e.preventDefault();
        createDrawingRef.current("polyline", currentDraft.points);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "d" && selectedRef.current.length > 0) {
        e.preventDefault();
        const unlocked = selectedRef.current.filter((id) => {
          const d = drawingsRef.current.find((x) => x.id === id);
          return Boolean(d) && !d!.locked;
        });
        if (unlocked.length === 0) return;
        const copies = useChart.getState().duplicateDrawings(slotKeyRef.current, unlocked);
        if (copies.length > 0) onSelectDrawings(copies);
        return;
      }
      if ((e.key === "Delete" || e.key === "Backspace") && selectedRef.current.length > 0) {
        const unlocked = selectedRef.current.filter((id) => {
          const d = drawingsRef.current.find((x) => x.id === id);
          return Boolean(d) && !d!.locked;
        });
        if (unlocked.length === 0) return;
        e.preventDefault();
        useChart.getState().removeDrawings(slotKeyRef.current, unlocked);
        onSelectDrawings(selectedRef.current.filter((id) => !unlocked.includes(id)));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isActive, onSelectDrawings]);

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
      const snapAppearance = useChart.getState().appearance;
      ctx.fillStyle = snapAppearance.backgroundColor || getChartPalette(usePreferences.getState().theme).bg;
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
  function createDrawing(kind: DrawingKind, points: DrawingPoint[]) {
    const store = useChart.getState();
    const baseColor = defaultDrawingColor(kind, pal);
    const style: DrawingStyle = resolveToolStyle(kind, baseColor, store.toolDefaults[kind]);
    const id = store.addDrawing(slotKey, {
      kind,
      points,
      ...style,
      ...(kind === "long" || kind === "short" || kind === "riskReward" ? { extra: { rr: 2 } } : {}),
      ...(kind === "arrowMarker" ? { extra: { arrowDir: "down" as const } } : {}),
    });
    setDraft(null);
    setHoverPoint(null);
    if (PROMPT_ON_CREATE.includes(kind)) {
      setEditor({ id, value: "", original: "", isNew: true });
    }
    if (!store.keepDrawing) store.setActiveTool("pointer");
  }
  createDrawingRef.current = createDrawing;

  function finishPolyline() {
    const current = draftRef.current;
    if (!current || current.tool !== "polyline" || current.points.length < 2) {
      setDraft(null);
      return;
    }
    createDrawing("polyline", current.points);
  }

  function openTextEditor(d: Drawing) {
    onActivate();
    onSelectDrawings([d.id]);
    setEditor({ id: d.id, value: d.text ?? "", original: d.text ?? "", isNew: false });
  }

  function commitEditor() {
    const ed = editorRef.current;
    if (!ed) return;
    const value = ed.value.trim().slice(0, 160);
    const store = useChart.getState();
    if (ed.isNew) {
      store.updateDrawing(slotKeyRef.current, ed.id, { text: value }, false);
    } else if (value !== ed.original) {
      store.updateDrawing(slotKeyRef.current, ed.id, { text: value }, true);
    }
    setEditor(null);
  }

  function cancelEditor() {
    const ed = editorRef.current;
    if (!ed) return;
    if (ed.isNew) {
      useChart.getState().removeDrawing(slotKeyRef.current, ed.id);
      onSelectDrawings(selectedRef.current.filter((id) => id !== ed.id));
    }
    setEditor(null);
  }

  function placePoint(kind: DrawingKind, pt: DrawingPoint) {
    const meta = drawingToolMeta(kind);
    if (meta.points === "variable") {
      if (kind === "polyline") {
        setDraft((prev) => (prev && prev.tool === kind ? { tool: kind, points: [...prev.points, pt] } : { tool: kind, points: [pt] }));
        setHoverPoint(pt);
      }
      return;
    }
    if (meta.points === 1) {
      createDrawing(kind, [pt]);
      return;
    }
    const current = draftRef.current;
    if (!current || current.tool !== kind) {
      setDraft({ tool: kind, points: [pt] });
      setHoverPoint(pt);
      return;
    }
    const next = [...current.points, pt];
    if (next.length >= meta.points) {
      createDrawing(kind, next);
    } else {
      setDraft({ tool: kind, points: next });
      setHoverPoint(pt);
    }
  }

  function startBrush(pt: DrawingPoint, clientX: number, clientY: number) {
    brushRef.current = { points: [pt], lastX: clientX, lastY: clientY };
    setDraft({ tool: "brush", points: [pt] });
    const onMove = (ev: PointerEvent) => {
      const brush = brushRef.current;
      if (!brush) return;
      if (Math.hypot(ev.clientX - brush.lastX, ev.clientY - brush.lastY) < 3) return;
      const next = pointFromClient(ev.clientX, ev.clientY);
      if (!next) return;
      brush.points = [...brush.points, next];
      brush.lastX = ev.clientX;
      brush.lastY = ev.clientY;
      setDraft({ tool: "brush", points: brush.points });
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      const brush = brushRef.current;
      brushRef.current = null;
      if (brush && brush.points.length >= 2) {
        createDrawing("brush", brush.points);
      } else {
        setDraft(null);
        setHoverPoint(null);
      }
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  }

  function toPxPoints(geomNow: NonNullable<ReturnType<typeof getGeom>>, d: Drawing): PxPoint[] | null {
    const px: PxPoint[] = [];
    for (const p of d.points) {
      const x = xOfTime(geomNow, p.time);
      const y = yOfPrice(geomNow, p.price);
      if (x === null || y === null) return null;
      px.push({ x, y, price: p.price, time: p.time });
    }
    return px.length > 0 ? px : null;
  }

  function startMarquee(e: ReactPointerEvent<SVGSVGElement>) {
    const container = containerRef.current;
    const geomNow = getGeom();
    if (!container || !geomNow) return;
    const rect = container.getBoundingClientRect();
    const startX = clamp(e.clientX - rect.left, 0, geomNow.W);
    const startY = clamp(e.clientY - rect.top, 0, geomNow.H);
    setMarquee({ x0: startX, y0: startY, x1: startX, y1: startY });
    const onMove = (ev: PointerEvent) => {
      const x = clamp(ev.clientX - rect.left, 0, geomNow.W);
      const y = clamp(ev.clientY - rect.top, 0, geomNow.H);
      setMarquee({ x0: startX, y0: startY, x1: x, y1: y });
    };
    const onUp = (ev: PointerEvent) => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      const x = clamp(ev.clientX - rect.left, 0, geomNow.W);
      const y = clamp(ev.clientY - rect.top, 0, geomNow.H);
      const box = boundsFromPoints({ x: startX, y: startY }, { x, y });
      setMarquee(null);
      const g = getGeom();
      if (!g) return;
      const ids: string[] = [];
      for (const d of drawingsRef.current) {
        if (d.hidden) continue;
        const px = toPxPoints(g, d);
        if (!px) continue;
        const bounds = drawingPixelBounds(d.kind, px, g.W, g.H, d.extra?.rr ?? 2);
        if (bounds && rectsIntersect(box, bounds)) ids.push(d.id);
      }
      onSelectDrawings(ids);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  }

  function onOverlayPointerDown(e: ReactPointerEvent<SVGSVGElement>) {
    if (!isActive) {
      onActivate();
      return;
    }
    const tool = toolRef.current;
    if (e.button !== 0) return;
    if (tool === "selection") {
      e.preventDefault();
      e.stopPropagation();
      startMarquee(e);
      return;
    }
    if (isCursorTool(tool)) return;
    e.preventDefault();
    e.stopPropagation();
    const pt = pointFromClient(e.clientX, e.clientY);
    if (!pt) return;
    if (tool === "polyline" && e.detail >= 2) {
      finishPolyline();
      return;
    }
    if (tool === "brush") {
      startBrush(pt, e.clientX, e.clientY);
      return;
    }
    placePoint(tool, pt);
  }

  function onOverlayPointerMove(e: ReactPointerEvent<SVGSVGElement>) {
    const tool = toolRef.current;
    if (isCursorTool(tool) || !isActive) {
      if (hoverPoint) setHoverPoint(null);
      return;
    }
    if (tool === "brush" && brushRef.current) return;
    const pt = pointFromClient(e.clientX, e.clientY);
    if (!pt) return;
    setHoverPoint((prev) => (prev && prev.time === pt.time && Math.abs(prev.price - pt.price) < 1e-9 ? prev : pt));
  }

  // -------------------------------------------------------------------------
  // Shape selection / dragging
  // -------------------------------------------------------------------------
  function onShapePointerDown(e: ReactPointerEvent<SVGElement>, d: Drawing) {
    const tool = toolRef.current;
    if (tool === "eraser") {
      e.stopPropagation();
      onActivate();
      if (d.locked) return;
      useChart.getState().removeDrawing(slotKeyRef.current, d.id);
      if (selectedRef.current.includes(d.id)) onSelectDrawings(selectedRef.current.filter((id) => id !== d.id));
      return;
    }
    if (tool !== "pointer") return;
    e.stopPropagation();
    onActivate();
    const already = selectedRef.current.includes(d.id);
    if (e.shiftKey) {
      onSelectDrawings(already ? selectedRef.current.filter((id) => id !== d.id) : [...selectedRef.current, d.id]);
    } else if (!already) {
      onSelectDrawings([d.id]);
    }
    if (e.button !== 0 || d.locked || !d.points || d.points.length === 0) return;
    const pt = pointFromClient(e.clientX, e.clientY);
    if (!pt) return;
    const ids = already ? selectedRef.current : [d.id];
    const leaders = ids
      .map((id) => drawingsRef.current.find((x) => x.id === id))
      .filter((x): x is Drawing => Boolean(x) && !x!.locked)
      .map((x) => ({ id: x.id, kind: x.kind, origin: x.points.map((p) => ({ ...p })) }));
    if (leaders.length === 0) return;
    useChart.getState().snapshotDrawings();
    dragRef.current = { type: "body", ids, leaders, startPoint: pt };
    setDragTick((v) => v + 1);
  }

  function onShapeDoubleClick(e: ReactMouseEvent<SVGElement>, d: Drawing) {
    if (toolRef.current !== "pointer") return;
    if (!INLINE_TEXT_KINDS.includes(d.kind) || d.locked) return;
    e.stopPropagation();
    e.preventDefault();
    openTextEditor(d);
  }

  function onHandlePointerDown(e: ReactPointerEvent<SVGCircleElement>, d: Drawing, index: number) {
    if (toolRef.current !== "pointer") return;
    e.stopPropagation();
    onSelectDrawings([d.id]);
    if (e.button !== 0 || d.locked) return;
    const pt = pointFromClient(e.clientX, e.clientY);
    if (!pt) return;
    useChart.getState().snapshotDrawings();
    dragRef.current = { type: "anchor", id: d.id, index, origin: d.points.map((p) => ({ ...p })) };
    setDragTick((v) => v + 1);
  }

  useEffect(() => {
    if (!dragRef.current) return;
    const onMove = (e: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag) return;
      const current = pointFromClient(e.clientX, e.clientY);
      if (!current) return;
      const store = useChart.getState();
      if (drag.type === "anchor") {
        const d = drawingsRef.current.find((x) => x.id === drag.id);
        if (!d || d.locked) return;
        store.updateDrawing(slotKeyRef.current, d.id, { points: moveAnchor(d.points, drag.index, current) }, false);
        return;
      }
      for (const leader of drag.leaders) {
        const d = drawingsRef.current.find((x) => x.id === leader.id);
        if (!d || d.locked) continue;
        const points = translateBodyPoints(d.kind, leader.origin, drag.startPoint, current, candlesRef.current);
        store.updateDrawing(slotKeyRef.current, d.id, { points }, false);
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

  // Clicking blank overlay in pointer mode clears the selection
  function onOverlayBlankPointerDown(e: ReactPointerEvent<SVGSVGElement>) {
    if (toolRef.current === "pointer" && e.target === e.currentTarget) onSelectDrawings([]);
  }

  // -------------------------------------------------------------------------
  // Render
  // -------------------------------------------------------------------------
  const geom = getGeom();
  const pointerMode = activeTool === "pointer";
  const eraserMode = activeTool === "eraser";
  const selectionMode = activeTool === "selection";
  const crosshairMode = activeTool === "crosshair";
  const drawingToolActive = !isCursorTool(activeTool);
  const overlayInteractive = drawingToolActive || selectionMode;
  const overlayCursor = !isActive ? "pointer" : eraserMode ? "cell" : selectionMode ? "crosshair" : drawingToolActive ? "crosshair" : "default";

  const pxByDrawing = new Map<string, PxPoint[]>();
  if (geom) {
    for (const d of drawings) {
      const px = toPxPoints(geom, d);
      if (px) pxByDrawing.set(d.id, px);
    }
  }

  const selectedSet = new Set(selectedIds);
  const selectedList = drawings.filter((d) => selectedSet.has(d.id));
  const singleSelected = selectedList.length === 1 ? selectedList[0]! : null;
  const legendCandle = hoverIndex !== null ? candles[hoverIndex] ?? null : candles[candles.length - 1] ?? null;
  const legendPrev = hoverIndex !== null ? candles[hoverIndex - 1] ?? null : candles[candles.length - 2] ?? null;
  const legendChange = legendCandle && legendPrev && legendPrev.close !== 0 ? ((legendCandle.close - legendPrev.close) / legendPrev.close) * 100 : null;

  // Current logical viewport slice — drives visible-range volume profiles. Range
  // changes bump `tick`, which re-renders and refreshes these values.
  const visibleLogical = (() => {
    const built = builtRef.current;
    if (!built) return null;
    try {
      return built.chart.timeScale().getVisibleLogicalRange();
    } catch {
      return null;
    }
  })();
  const visibleFrom =
    candles.length === 0 ? 0 : visibleLogical ? Math.max(0, Math.min(candles.length - 1, Math.floor(visibleLogical.from))) : 0;
  const visibleTo =
    candles.length === 0 ? -1 : visibleLogical ? Math.max(0, Math.min(candles.length - 1, Math.ceil(visibleLogical.to))) : candles.length - 1;
  const assetClass = info?.assetClass;

  // Indicator values in the legend follow the hovered bar (or the latest bar).
  const readoutSeries = useMemo(
    () =>
      buildIndicatorReadouts(indicators, candles, {
        customScripts,
        ...(assetClass ? { context: { assetClass } } : {}),
        visibleRange: { from: visibleFrom, to: visibleTo },
      }),
    [indicators, candles, customScripts, assetClass, visibleFrom, visibleTo],
  );
  const legendReadouts = useMemo(
    () => readoutAt(readoutSeries, hoverIndex ?? candles.length - 1, candles.length),
    [readoutSeries, hoverIndex, candles.length],
  );

  // Session markers are rendered for intraday timeframes when enabled in settings.
  const sessions = useMemo(
    () => (appearance.sessions && intraday ? sessionMarkers(candles, appearance.timezone) : []),
    [appearance.sessions, appearance.timezone, intraday, candles],
  );

  // Draft preview
  const activeDrawingKind = drawingToolActive ? (activeTool as DrawingKind) : null;
  const previewTool: DrawingKind | null =
    activeDrawingKind && (draft || hoverPoint) && (draft || toolPointCount(activeDrawingKind) === 1) ? (draft?.tool ?? activeDrawingKind) : null;
  let previewNode: ReactNode = null;
  if (geom && previewTool) {
    let points: DrawingPoint[] | null = null;
    if (draft) points = draft.tool === "brush" ? draft.points : [...draft.points, ...(hoverPoint ? [hoverPoint] : [])];
    else if (hoverPoint) points = [hoverPoint];
    if (points && points.length > 0) {
      const previewStyle = resolveToolStyle(previewTool, defaultDrawingColor(previewTool, pal), useChart.getState().toolDefaults[previewTool]);
      const previewDrawing: Drawing = {
        id: "preview",
        kind: previewTool,
        points,
        ...previewStyle,
        text: previewTool === "text" ? "Text" : previewTool === "note" ? "Note" : previewTool === "callout" ? "Callout" : previewTool === "anchoredText" ? "Anchored text" : undefined,
        extra: previewTool === "long" || previewTool === "short" || previewTool === "riskReward" ? { rr: 2 } : previewTool === "arrowMarker" ? { arrowDir: "down" } : undefined,
        createdAt: "",
      };
      const px: PxPoint[] = [];
      let ok = true;
      for (const p of points) {
        const x = xOfTime(geom, p.time);
        const y = yOfPrice(geom, p.price);
        if (x === null || y === null) {
          ok = false;
          break;
        }
        px.push({ x, y, price: p.price, time: p.time });
      }
      if (ok) {
        previewNode = renderDrawingShape(previewDrawing, px, {
          W: geom.W,
          H: geom.H,
          cursorMode: false,
          selected: false,
          palette: pal,
          rr: 2,
          barsBetween: (t0, t1) => Math.abs(nearestIndex(candles, t1) - nearestIndex(candles, t0)),
          onShapePointerDown: () => {},
          preview: true,
          candles,
          priceToY: (price) => yOfPrice(geom, price),
        });
      }
    }
  }

  const shapeCtxBase = geom
    ? {
        W: geom.W,
        H: geom.H,
        palette: pal,
        barsBetween: (t0: number, t1: number) => Math.abs(nearestIndex(candles, t1) - nearestIndex(candles, t0)),
        onShapePointerDown,
        onShapeDoubleClick,
        candles,
        priceToY: (price: number) => yOfPrice(geom, price),
      }
    : null;

  const editorDrawing = editor ? drawings.find((d) => d.id === editor.id) ?? null : null;
  const editorAnchor = editor ? pxByDrawing.get(editor.id)?.[0] ?? null : null;

  const volumeProfileOverlays: ReactNode[] = [];
  if (geom && candles.length > 0) {
    for (const ind of indicators) {
      if (!ind.visible || ind.type !== "volumeProfile") continue;
      const def = indicatorDef(ind.type);
      const params = { ...defaultIndicatorParams(ind.type), ...ind.params };
      const style = normalizeIndicatorStyle(ind.style, def.colors);
      const mode = volumeProfileRangeMode(params.rangeMode);
      const range = resolveVolumeProfileIndices({
        mode,
        startPercent: mode === "anchored" ? (params.anchor ?? 70) : (params.fixedStart ?? 60),
        endPercent: params.fixedEnd ?? 100,
        length: candles.length,
        visibleFrom,
        visibleTo,
      });
      const profile = computeVolumeProfile(candles, {
        startIndex: range.startIndex,
        endIndex: range.endIndex,
        rows: params.rows,
        valueAreaPercent: params.valueArea,
      });
      if (!profile.supported) continue;
      volumeProfileOverlays.push(
        <VolumeProfileOverlay
          key={ind.id}
          profile={profile}
          xOfIndex={(idx) => xOfIndex(geom, idx)}
          yOfPrice={(p) => yOfPrice(geom, p)}
          colors={{
            histogram: plotColor(style, 0, def.colors),
            poc: plotColor(style, 1, def.colors),
            valueArea: plotColor(style, 2, def.colors),
          }}
          opacity={style.opacity}
          lineWidth={style.lineWidth}
          lineStyle={style.lineStyle}
          palette={pal}
          H={geom.H}
        />,
      );
    }
  }

  return (
    <div
      className="chart-shell h-full w-full select-none"
      style={{ background: pal.bg, cursor: isActive && (drawingToolActive || crosshairMode) ? "crosshair" : undefined }}
      onPointerDown={() => {
        if (isActive && pointerMode && selectedRef.current.length > 0) onSelectDrawings([]);
      }}
      onPointerDownCapture={() => {
        if (!isActive) onActivate();
      }}
    >
      <div ref={containerRef} className="absolute inset-0" data-chart-canvas={paneIndex} />

      {/* Watermark */}
      {appearance.watermark ? (
        <div className="pointer-events-none absolute inset-0 z-[4] flex flex-col items-center justify-center gap-1">
          <span className="text-3xl font-bold tracking-tight sm:text-4xl" style={{ color: pal.watermark }}>
            {display}
          </span>
          <span className="text-xs font-semibold uppercase tracking-[0.25em]" style={{ color: pal.watermark }}>
            {timeframeLabel(slot.timeframe)} · {providerMeta.label}
          </span>
        </div>
      ) : null}

      {/* Legend — SLK-style compact overlay: SYMBOL · TF · SOURCE  Live  O H L C */}
      {appearance.legend ? (
      <div className="pointer-events-none absolute left-2.5 top-2 z-10 flex max-w-[calc(100%-84px)] flex-col gap-0.5">
        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[12px] leading-4">
          <InstrumentIcon provider={slot.provider} symbol={slot.symbol} display={display} size={18} />
          <span className="font-semibold text-ink">{display}</span>
          <span className="text-faint">·</span>
          <span className="font-medium text-muted">{timeframeLabel(slot.timeframe)}</span>
          <span className="text-faint">·</span>
          <span className="text-muted">{providerMeta.label}</span>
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
          {replay ? (
            <span
              className="ml-0.5 inline-flex items-center rounded-[4px] border px-1 py-px text-[9px] font-bold uppercase tracking-wide"
              style={{ color: pal.warn, borderColor: withAlpha(pal.warn, 0.45), background: withAlpha(pal.warn, 0.12) }}
            >
              Replay
            </span>
          ) : null}
        </div>
        {legendCandle ? (
          <div className="tabular flex flex-wrap items-center gap-x-2 gap-y-0 text-[11px] leading-4">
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
            {legendChange !== null ? <span style={{ color: legendChange >= 0 ? pal.up : pal.down }}>{fmtPct(legendChange)}</span> : null}
            <span className="hidden text-muted sm:inline">{formatCrosshairTime(legendCandle.time, appearance.timezone, intraday)}</span>
          </div>
        ) : null}
        {legendReadouts.map((r) => (
          <div key={r.id} data-indicator-readout={r.type} className="tabular flex flex-wrap items-center gap-x-2 gap-y-0 text-[10.5px] leading-4">
            <span className="font-semibold" style={{ color: r.values[0]?.color ?? (r.error ? pal.warn : pal.accent) }}>
              {r.title}
            </span>
            {r.values.map((v) => (
              <span key={v.key} className="text-muted">
                {r.values.length > 1 ? `${v.label} ` : ""}
                <span className="font-medium" style={{ color: v.color }}>
                  {v.value === null ? "—" : fmtPrice(v.value, Math.abs(v.value) >= 1000 ? undefined : 2)}
                </span>
              </span>
            ))}
            {r.error ? (
              <span style={{ color: pal.warn }}>{r.error}</span>
            ) : r.note ? (
              <span className="text-muted">{r.note}</span>
            ) : null}
          </div>
        ))}
      </div>
      ) : null}

      {/* Overlay: SMC structure + user drawings + active draft */}
      {geom ? (
        <svg
          data-overlay="true"
          viewBox={`0 0 ${geom.W} ${geom.H}`}
          width={geom.W}
          height={geom.H}
          className="absolute left-0 top-0 z-20"
          style={{
            pointerEvents: overlayInteractive ? (isActive ? "auto" : "none") : "none",
            cursor: overlayCursor,
            overflow: "visible",
          }}
          onPointerDown={(e) => {
            onOverlayBlankPointerDown(e);
            if (selectionMode || drawingToolActive) onOverlayPointerDown(e);
          }}
          onDoubleClick={(e) => {
            if (draftRef.current?.tool === "polyline" && toolRef.current === "polyline") {
              e.preventDefault();
              finishPolyline();
            }
          }}
          onPointerMove={onOverlayPointerMove}
          onPointerLeave={() => setHoverPoint(null)}
          onContextMenu={(e) => {
            if (draft) {
              e.preventDefault();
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
            {sessions.map((marker, i) => {
              const x = xOfTime(geom, marker.time);
              if (x === null || x < -1 || x > geom.W + 1) return null;
              return (
                <g key={`session-${marker.time}-${i}`} style={{ pointerEvents: "none" }}>
                  <line x1={x} y1={0} x2={x} y2={geom.H} stroke={withAlpha(pal.muted, 0.28)} strokeWidth={1} strokeDasharray="3 4" />
                  {i > 0 && x > 240 && geom.W > 480 ? (
                    <text x={x + 4} y={12} fontSize={9} fontWeight={600} fill={withAlpha(pal.muted, 0.85)}>
                      {marker.label}
                    </text>
                  ) : null}
                </g>
              );
            })}
            <SmcOverlay
              structure={structure}
              candles={candles}
              geom={geom}
              palette={pal}
              settings={smc}
              xOfTime={(t) => xOfTime(geom, t)}
              yOfPrice={(p) => yOfPrice(geom, p)}
              nearest={(t) => nearestIndex(candles, t)}
            />

            {volumeProfileOverlays}

            {drawings.map((d) => {
              if (d.hidden) return null;
              const px = pxByDrawing.get(d.id);
              if (!px || !shapeCtxBase) return null;
              const isSel = selectedSet.has(d.id);
              const node = renderDrawingShape(d, px, {
                ...shapeCtxBase,
                cursorMode: isActive && (pointerMode || eraserMode),
                eraserMode: isActive && eraserMode,
                selected: isSel,
                rr: d.extra?.rr ?? 2,
              });
              if (!node) return null;
              return (
                <g key={d.id} opacity={isSel ? 1 : 0.96}>
                  {node}
                </g>
              );
            })}

            {draft && draft.tool !== "brush"
              ? draft.points.map((p, i) => {
                  const x = xOfTime(geom, p.time);
                  const y = yOfPrice(geom, p.price);
                  if (x === null || y === null) return null;
                  return <circle key={`draft-${i}`} cx={x} cy={y} r={4} fill={pal.bg} stroke={pal.accent} strokeWidth={2} style={{ pointerEvents: "none" }} />;
                })
              : null}

            {marquee ? (
              <rect
                x={Math.min(marquee.x0, marquee.x1)}
                y={Math.min(marquee.y0, marquee.y1)}
                width={Math.abs(marquee.x1 - marquee.x0)}
                height={Math.abs(marquee.y1 - marquee.y0)}
                fill={withAlpha(pal.accent, 0.1)}
                stroke={pal.accent}
                strokeWidth={1}
                strokeDasharray="4 3"
                style={{ pointerEvents: "none" }}
              />
            ) : null}

            {/* Selection handles */}
            {singleSelected && isActive && pointerMode && !singleSelected.hidden
              ? (() => {
                  const px = pxByDrawing.get(singleSelected.id);
                  if (!px) return null;
                  const indices = singleSelected.kind === "brush" ? [0, px.length - 1] : px.map((_, i) => i).slice(0, MAX_HANDLES);
                  return indices.map((i) => {
                    const p = px[i];
                    if (!p) return null;
                    return (
                      <circle
                        key={i}
                        cx={p.x}
                        cy={p.y}
                        r={5}
                        fill={pal.bg}
                        stroke={singleSelected.color}
                        strokeWidth={2}
                        style={{ pointerEvents: singleSelected.locked ? "none" : "all", cursor: singleSelected.locked ? "default" : "grab" }}
                        onPointerDown={(e) => onHandlePointerDown(e, singleSelected, i)}
                      />
                    );
                  });
                })()
              : null}

            {previewNode}
          </g>
        </svg>
      ) : null}

      {/* Inline text editor anchored to the drawing */}
      {editor && editorDrawing && geom && editorAnchor ? (
        <input
          ref={editorInputRef}
          type="text"
          value={editor.value}
          maxLength={160}
          aria-label="Drawing text"
          placeholder="Type text and press Enter…"
          onChange={(e) => setEditor((prev) => (prev ? { ...prev, value: e.target.value } : prev))}
          onBlur={() => commitEditor()}
          onPointerDown={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.preventDefault();
              e.stopPropagation();
              cancelEditor();
              return;
            }
            if (e.key === "Enter" && !e.shiftKey) {
              if (e.nativeEvent.isComposing || e.keyCode === 229) return;
              e.preventDefault();
              commitEditor();
            }
          }}
          className="absolute z-40 h-8 w-56 rounded-md border border-accent/60 bg-surface px-2 text-xs text-ink shadow-[var(--c-shadow)] outline-none"
          style={{
            left: clamp(editorAnchor.x - 4, 6, Math.max(6, geom.W - 232)),
            top: clamp(editorAnchor.y - 36, 6, Math.max(6, geom.H - 44)),
          }}
        />
      ) : null}

      {/* Navigation controls — zoom in/out/fit bottom-left; crosshair, price-scale lock, auto scale, go-to-latest bottom-right */}
      {candles.length > 0 && !loading && !error ? (
        <>
          <div className="absolute bottom-[30px] left-2.5 z-30 flex overflow-hidden rounded-[4px] border border-line bg-surface shadow-[0_1px_3px_rgba(0,0,0,0.12)]">
            <button
              type="button"
              title="Zoom in (+)"
              aria-label="Zoom in"
              onClick={() => zoomChart(0.8)}
              className="focus-ring flex h-6 w-6 items-center justify-center text-muted transition hover:bg-surface-2 hover:text-ink"
            >
              <Plus size={13} />
            </button>
            <button
              type="button"
              title="Zoom out (-)"
              aria-label="Zoom out"
              onClick={() => zoomChart(1.25)}
              className="focus-ring flex h-6 w-6 items-center justify-center border-l border-line text-muted transition hover:bg-surface-2 hover:text-ink"
            >
              <Minus size={13} />
            </button>
            <button
              type="button"
              title="Fit content / reset view (0)"
              aria-label="Reset chart view"
              onClick={resetChartView}
              className="focus-ring flex h-6 w-6 items-center justify-center border-l border-line text-muted transition hover:bg-surface-2 hover:text-ink"
            >
              <RotateCcw size={11} />
            </button>
          </div>
          <div className="absolute bottom-[30px] right-2 z-30 flex overflow-hidden rounded-[4px] border border-line bg-surface shadow-[0_1px_3px_rgba(0,0,0,0.12)]">
            <button
              type="button"
              title={`Crosshair ${appearance.crosshair ? "on" : "off"} (C)`}
              aria-label="Toggle crosshair"
              aria-pressed={appearance.crosshair}
              onClick={() => useChart.getState().updateAppearance({ crosshair: !appearance.crosshair })}
              className={cls(
                "focus-ring flex h-6 w-6 items-center justify-center transition hover:bg-surface-2",
                appearance.crosshair ? "text-accent" : "text-muted hover:text-ink",
              )}
            >
              <Crosshair size={13} />
            </button>
            <button
              type="button"
              title={priceScaleLocked ? "Unlock price scale (L)" : "Lock price scale (L)"}
              aria-label="Toggle price scale lock"
              aria-pressed={priceScaleLocked}
              onClick={() => useChart.getState().setPriceScaleLocked(!priceScaleLocked)}
              className={cls(
                "focus-ring flex h-6 w-6 items-center justify-center border-l border-line transition hover:bg-surface-2",
                priceScaleLocked ? "text-accent" : "text-muted hover:text-ink",
              )}
            >
              {priceScaleLocked ? <Lock size={12} /> : <LockOpen size={12} />}
            </button>
            <button
              type="button"
              title={`Auto scale ${autoScale ? "on" : "off"} (A)`}
              aria-label="Toggle auto scale"
              aria-pressed={autoScale}
              onClick={() => useChart.getState().setAutoScale(!autoScale)}
              className={cls(
                "focus-ring h-6 border-l border-line px-1.5 text-[11px] font-medium leading-none transition hover:bg-surface-2",
                autoScale ? "text-accent" : "text-muted hover:text-ink",
              )}
            >
              Auto
            </button>
            <button
              type="button"
              title="Go to latest bars (End)"
              aria-label="Go to latest bars"
              onClick={scrollToLatestBars}
              className="focus-ring flex h-6 w-6 items-center justify-center border-l border-line text-muted transition hover:bg-surface-2 hover:text-ink"
            >
              <ChevronsRight size={13} />
            </button>
          </div>
        </>
      ) : null}

      {/* Tool readout when drawing or selecting */}
      {isActive && (drawingToolActive ? hoverPoint || draft : selectionMode || eraserMode) ? (
        <div className="pointer-events-none absolute bottom-2 left-3 z-10 flex items-center gap-2 rounded-md border border-line bg-surface/90 px-2 py-1 text-[10px] text-muted backdrop-blur">
          {drawingToolActive ? (
            <>
              <span className="font-semibold text-accent">
                {draft
                  ? draft.tool === "polyline"
                    ? `Click to add points (${draft.points.length}) · double-click or Enter to finish · Esc cancels`
                    : draft.tool === "brush"
                      ? "Release to finish · Esc cancels"
                      : `Click next anchor (${draft.points.length}/${toolPointCount(draft.tool)}) · Esc cancels`
                  : `Click to place ${drawingToolMeta(activeDrawingKind!).label}`}
              </span>
              {hoverPoint ? <span className="tabular">{fmtPrice(hoverPoint.price)}</span> : null}
              {hoverPoint ? <span>{formatCrosshairTime(hoverPoint.time, appearance.timezone, intraday)}</span> : null}
              {magnet ? <span className="text-warn">Magnet</span> : null}
            </>
          ) : selectionMode ? (
            <span className="font-semibold text-accent">Drag a box to select drawings · Shift-click to add</span>
          ) : (
            <span className="font-semibold text-accent">Click a drawing to delete it · Esc returns to pointer</span>
          )}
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

// ---------------------------------------------------------------------------
// Deterministic SMC overlay
// ---------------------------------------------------------------------------

function SmcOverlay({
  structure,
  candles,
  geom,
  palette: pal,
  settings,
  xOfTime,
  yOfPrice,
  nearest,
}: {
  structure: StructureResult;
  candles: Candle[];
  geom: { W: number; H: number };
  palette: ChartPalette;
  settings: { swings: boolean; labels: boolean; events: boolean; fvg: boolean; orderBlocks: boolean; liquidity: boolean; dealingRange: boolean };
  xOfTime: (time: number) => number | null;
  yOfPrice: (price: number) => number | null;
  nearest: (time: number) => number;
}) {
  const { W, H } = geom;
  const nodes: ReactNode[] = [];

  // Dealing range (premium / equilibrium / discount)
  if (settings.dealingRange && Number.isFinite(structure.dealingRange.high) && Number.isFinite(structure.dealingRange.low)) {
    const yH = yOfPrice(structure.dealingRange.high);
    const yL = yOfPrice(structure.dealingRange.low);
    const yE = yOfPrice(structure.dealingRange.equilibrium);
    if (yH !== null && yL !== null && Math.abs(yL - yH) > 4) {
      const top = Math.min(yH, yL);
      const bot = Math.max(yH, yL);
      const eq = yE ?? (top + bot) / 2;
      nodes.push(
        <g key="dr" style={{ pointerEvents: "none" }}>
          <rect x={0} y={top} width={W} height={Math.max(0, eq - top)} fill={withAlpha(pal.down, 0.045)} />
          <rect x={0} y={eq} width={W} height={Math.max(0, bot - eq)} fill={withAlpha(pal.up, 0.045)} />
          <line x1={0} y1={top} x2={W} y2={top} stroke={withAlpha(pal.down, 0.5)} strokeWidth={1} strokeDasharray="6 4" />
          <line x1={0} y1={bot} x2={W} y2={bot} stroke={withAlpha(pal.up, 0.5)} strokeWidth={1} strokeDasharray="6 4" />
          <line x1={0} y1={eq} x2={W} y2={eq} stroke={withAlpha(pal.muted, 0.45)} strokeWidth={1} strokeDasharray="2 4" />
          <text x={W - 6} y={top + 11} textAnchor="end" fontSize={9} fontWeight={700} fill={withAlpha(pal.down, 0.9)} style={{ pointerEvents: "none" }}>PREMIUM</text>
          <text x={W - 6} y={bot - 4} textAnchor="end" fontSize={9} fontWeight={700} fill={withAlpha(pal.up, 0.9)} style={{ pointerEvents: "none" }}>DISCOUNT</text>
          <text x={W - 6} y={eq - 3} textAnchor="end" fontSize={8.5} fontWeight={600} fill={withAlpha(pal.muted, 0.9)} style={{ pointerEvents: "none" }}>EQ {fmtPrice(structure.dealingRange.equilibrium)}</text>
        </g>,
      );
    }
  }

  // Fair value gaps (active only, most recent last)
  if (settings.fvg) {
    const active = structure.fvgs.filter((z) => !z.mitigated).slice(-6);
    active.forEach((z, i) => {
      const x0 = xOfTime(candles[z.index]?.time ?? z.time);
      const yT = yOfPrice(z.top);
      const yB = yOfPrice(z.bottom);
      if (x0 === null || yT === null || yB === null) return;
      const x = Math.max(-2, x0);
      const w = W - x;
      if (w < 6) return;
      const bull = z.direction === "bullish";
      const col = bull ? pal.up : pal.down;
      const top = Math.min(yT, yB);
      const h = Math.abs(yB - yT);
      if (Math.max(top, top + h) < 0 || Math.min(top, top + h) > H) return;
      nodes.push(
        <g key={`fvg-${i}`} style={{ pointerEvents: "none" }}>
          <rect x={x} y={top} width={w} height={h} fill={withAlpha(col, 0.085)} stroke={withAlpha(col, 0.34)} strokeWidth={0.8} strokeDasharray={z.kind === "iFVG" ? "3 3" : undefined} />
          {w > 74 ? (
            <text x={x + 4} y={top + 10} fontSize={8.5} fontWeight={700} fill={withAlpha(col, 0.95)} style={{ pointerEvents: "none" }}>
              {z.kind === "iFVG" ? "iFVG" : "FVG"} {bull ? "▲" : "▼"}
            </text>
          ) : null}
        </g>,
      );
    });
  }

  // Order blocks / breakers (active)
  if (settings.orderBlocks) {
    const active = structure.orderBlocks.filter((o) => !o.mitigated).slice(-5);
    active.forEach((o, i) => {
      const x0 = xOfTime(candles[o.index]?.time ?? o.time);
      const yT = yOfPrice(o.top);
      const yB = yOfPrice(o.bottom);
      if (x0 === null || yT === null || yB === null) return;
      const x = Math.max(-2, x0);
      const w = W - x;
      if (w < 6) return;
      const bull = o.direction === "bullish";
      const col = o.kind === "Breaker" ? pal.warn : bull ? pal.up : pal.down;
      const top = Math.min(yT, yB);
      const h = Math.abs(yB - yT);
      if (Math.max(top, top + h) < 0 || Math.min(top, top + h) > H) return;
      nodes.push(
        <g key={`ob-${i}`} style={{ pointerEvents: "none" }}>
          <rect x={x} y={top} width={w} height={h} fill={withAlpha(col, 0.06)} stroke={withAlpha(col, 0.42)} strokeWidth={0.9} />
          {w > 86 ? (
            <text x={x + 4} y={top + h - 4} fontSize={8.5} fontWeight={700} fill={withAlpha(col, 0.95)} style={{ pointerEvents: "none" }}>
              {o.kind === "Breaker" ? "BREAKER" : "OB"} {bull ? "▲" : "▼"}
            </text>
          ) : null}
        </g>,
      );
    });
  }

  // Liquidity pools (unswept) + recent wick sweeps
  if (settings.liquidity) {
    const pools = structure.liquidity.slice(-10);
    pools.forEach((p, i) => {
      const y = yOfPrice(p.price);
      const x0 = xOfTime(candles[p.time]?.time ?? p.time);
      if (y === null || x0 === null || y < -4 || y > H + 4) return;
      const isHigh = p.kind === "equal_highs" || p.kind === "swing_high";
      const col = p.kind === "equal_highs" || p.kind === "equal_lows" ? pal.warn : isHigh ? pal.muted : pal.muted;
      if (!p.swept) {
        const x = Math.max(-2, x0);
        const short = p.kind === "equal_highs" ? "EQH" : p.kind === "equal_lows" ? "EQL" : isHigh ? "Liq H" : "Liq L";
        nodes.push(
          <g key={`liq-${i}`} style={{ pointerEvents: "none" }}>
            <line x1={x} y1={y} x2={W} y2={y} stroke={withAlpha(col, 0.55)} strokeWidth={0.9} strokeDasharray="2 3" />
            {W - x > 50 ? (
              <text x={x + 4} y={isHigh ? y - 3 : y + 10} fontSize={8.5} fontWeight={600} fill={withAlpha(col, 0.95)} style={{ pointerEvents: "none" }}>
                {short} {fmtPrice(p.price)}
              </text>
            ) : null}
          </g>,
        );
      } else if (p.sweptTime !== null && p.sweptIndex !== null && p.sweptBy === "wick" && p.sweptIndex >= Math.max(0, candles.length - 12)) {
        const xs = xOfTime(candles[p.sweptIndex]?.time ?? p.sweptTime);
        if (xs === null) return;
        nodes.push(
          <g key={`sweep-${i}`} style={{ pointerEvents: "none" }}>
            <circle cx={xs} cy={y} r={4} fill="none" stroke={withAlpha(pal.warn, 0.9)} strokeWidth={1.2} />
            <line x1={xs - 3} y1={y - 3} x2={xs + 3} y2={y + 3} stroke={withAlpha(pal.warn, 0.9)} strokeWidth={1.1} />
            <line x1={xs + 3} y1={y - 3} x2={xs - 3} y2={y + 3} stroke={withAlpha(pal.warn, 0.9)} strokeWidth={1.1} />
          </g>,
        );
      }
    });
  }

  // Structure events (BOS / CHoCH)
  if (settings.events) {
    const events = structure.events.slice(-6);
    events.forEach((e, i) => {
      const y = yOfPrice(e.level);
      const x1 = xOfTime(candles[Math.max(0, e.index - 14)]?.time ?? e.time);
      const x2 = xOfTime(e.time);
      if (y === null || x1 === null || x2 === null || y < -2 || y > H + 2) return;
      const bull = e.direction === "bullish";
      const col = e.kind === "CHoCH" ? (bull ? pal.purple : pal.warn) : bull ? pal.up : pal.down;
      const xa = Math.max(0, Math.min(x1, x2));
      const xb = Math.min(W, Math.max(x1, x2));
      nodes.push(
        <g key={`ev-${i}`} style={{ pointerEvents: "none" }}>
          <line x1={xa} y1={y} x2={xb} y2={y} stroke={withAlpha(col, 0.9)} strokeWidth={1.2} strokeDasharray={e.kind === "CHoCH" ? "4 3" : undefined} />
          <circle cx={xb} cy={y} r={2.6} fill={col} />
          {xb - xa > 18 ? (
            <text x={Math.min(xb - 6, W - 8)} y={y - 4} textAnchor="end" fontSize={8.8} fontWeight={700} fill={col} style={{ pointerEvents: "none" }}>
              {e.kind === "CHoCH" ? "CHoCH" : "BOS"} {bull ? "▲" : "▼"}
            </text>
          ) : null}
        </g>,
      );
    });
  }

  // Swing markers + labels (HH / HL / LH / LL / EQH / EQL)
  if (settings.swings) {
    const swings = structure.swings.slice(-20);
    swings.forEach((s, i) => {
      const x = xOfTime(s.time);
      const y = yOfPrice(s.price);
      if (x === null || y === null || x < -8 || x > W + 8 || y < -8 || y > H + 8) return;
      const isLow = s.kind === "low";
      const isEq = s.label === "EQH" || s.label === "EQL";
      const bullLabel = s.label === "HH" || s.label === "HL";
      const col = isEq ? pal.warn : bullLabel ? pal.up : pal.down;
      nodes.push(
        <g key={`sw-${i}`} style={{ pointerEvents: "none" }}>
          <circle cx={x} cy={y} r={2.6} fill={withAlpha(col, 0.95)} />
          {settings.labels ? (
            <text
              x={x}
              y={isLow ? y + 13 : y - 7}
              textAnchor="middle"
              fontSize={8.8}
              fontWeight={700}
              fill={col}
              stroke={pal.bg}
              strokeWidth={2.6}
              paintOrder="stroke"
              style={{ pointerEvents: "none" }}
            >
              {s.label}
            </text>
          ) : null}
        </g>,
      );
    });
  }

  return <g data-smc-layer="true">{nodes}</g>;
}
