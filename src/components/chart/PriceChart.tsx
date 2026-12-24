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
  type Time,
  type UTCTimestamp,
} from "lightweight-charts";
import { Minus, Plus, RotateCcw } from "lucide-react";
import { InstrumentIcon } from "@/components/instrument-icon";
import { publishCrosshair, subscribeCrosshair } from "@/lib/client/crosshair-bus";
import { registerChartSnapshot } from "@/lib/client/chart-registry";
import { fmtPrice, fmtPct } from "@/lib/format";
import { computeIndicator, defaultIndicatorParams, indicatorDef, type IndicatorType } from "@/lib/indicators";
import { computeIndicatorReadouts } from "@/lib/indicator-readouts";
import { computeVolumeProfile, selectProfileCandles, type VolumeProfileResult } from "@/lib/volume-profile";
import { VolumeProfileOverlay } from "./volume-profile-overlay";
import { analyzeStructure, type StructureResult } from "@/lib/structure";
import { findInstrument, instrumentLabel } from "@/lib/market/instruments";
import { providerInfo, timeframeLabel, type Candle } from "@/lib/types";
import { drawingToolMeta, useChart, type ChartSlot, type ChartType, type Drawing, type DrawingKind, type DrawingPoint } from "@/store/chart";
import { usePreferences } from "@/store/preferences";
import { getChartPalette, defaultDrawingColor, indicatorColors, withAlpha, type ChartPalette } from "./palette";
import { renderDrawingShape, type PxPoint } from "./drawing-shapes";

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
}

const EMPTY_DRAWINGS: Drawing[] = [];

const TOOL_LINE_WIDTH: Partial<Record<DrawingKind, number>> = { trend: 1.8, ray: 1.8, extended: 1.8, arrow: 1.8, measure: 1.8 };
const TEXT_DEFAULT: Partial<Record<DrawingKind, string>> = { text: "Text note", callout: "Callout" };

function defaultWidthFor(kind: DrawingKind): number {
  return TOOL_LINE_WIDTH[kind] ?? 1.4;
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

function timeAxisLabel(time: number, intraday: boolean): string {
  const d = new Date(time * 1000);
  if (intraday) return d.toLocaleString("en-US", { month: "short", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false });
  return d.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "2-digit" });
}

export function PriceChart({
  slot,
  candles,
  paneIndex,
  isActive,
  onActivate,
  selectedDrawingId,
  onSelectDrawing,
  replay = false,
  loading = false,
  error = null,
  onRetry,
}: PriceChartProps) {
  const theme = usePreferences((s) => s.theme);
  const appearance = useChart((s) => s.appearance);
  const smc = useChart((s) => s.smc);
  const indicators = useChart((s) => s.indicators);
  const activeTool = useChart((s) => s.activeTool);
  const magnet = useChart((s) => s.magnet);
  const allDrawings = useChart((s) => s.drawings);
  const toolStyles = useChart((s) => s.toolStyles);
  const volumeProfile = useChart((s) => s.volumeProfile);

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
  const pendingRangeRef = useRef<{ from: number; to: number } | null>(null);
  const selectedRef = useRef(selectedDrawingId);
  selectedRef.current = selectedDrawingId;

  const [overlaySize, setOverlaySize] = useState({ w: 0, h: 0 });
  const [tick, setTick] = useState(0);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  // Creation / drag state
  const [draft, setDraft] = useState<{ tool: DrawingKind; points: DrawingPoint[] } | null>(null);
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const [hoverPoint, setHoverPoint] = useState<DrawingPoint | null>(null);
  const dragRef = useRef<{ id: string; mode: number | "body"; startPoint: DrawingPoint; origin: DrawingPoint[] } | null>(null);
  const [dragTick, setDragTick] = useState(0);
  const freehandRef = useRef<{ lastX: number; lastY: number } | null>(null);
  const [inlineEdit, setInlineEdit] = useState<{ id: string; value: string; x: number; y: number } | null>(null);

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
    const price = magnetRef.current ? nearestOhlc(candle, Number(rawPrice)) : Number(rawPrice);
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
    const pal = getChartPalette(usePreferences.getState().theme);
    const app = useChart.getState().appearance;
    const inds = useChart.getState().indicators;
    const seedCandles = candlesRef.current;

    const chart = createChart(container, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: pal.bg },
        textColor: pal.muted,
        fontSize: 11,
        fontFamily: 'Geist, "Geist Fallback", Arial, sans-serif',
        attributionLogo: false,
        panes: { separatorColor: pal.line, separatorHoverColor: pal.lineStrong, enableResize: true },
      },
      grid: {
        vertLines: { color: pal.grid, visible: app.grid },
        horzLines: { color: pal.grid, visible: app.grid },
      },
      crosshair: {
        mode: app.crosshair ? CrosshairMode.Normal : CrosshairMode.Hidden,
        vertLine: { color: withAlpha(pal.accent, 0.5), width: 1, style: LineStyle.Dashed, labelBackgroundColor: pal.surface2 },
        horzLine: { color: withAlpha(pal.accent, 0.5), width: 1, style: LineStyle.Dashed, labelBackgroundColor: pal.surface2 },
      },
      rightPriceScale: {
        borderColor: pal.line,
        scaleMargins: app.showVolume ? { top: 0.08, bottom: 0.24 } : { top: 0.08, bottom: 0.08 },
      },
      leftPriceScale: { visible: false, borderColor: pal.line },
      timeScale: {
        borderColor: pal.line,
        timeVisible: intraday,
        secondsVisible: false,
        rightOffset: 5,
        barSpacing: 7,
        minBarSpacing: 0.4,
        fixLeftEdge: false,
        lockVisibleTimeRangeOnResize: true,
      },
      handleScroll: { mouseWheel: true, pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: false },
      handleScale: { axisPressedMouseMove: true, mouseWheel: true, pinch: true },
      localization: { priceFormatter: (p: number) => fmtPrice(p) },
    });

    // Main series
    let mainSeries: AnySeries;
    const firstClose = seedCandles[0]?.close ?? 0;
    if (app.chartType === "candles") {
      mainSeries = chart.addSeries(
        CandlestickSeries,
        {
          upColor: app.upColor,
          downColor: app.downColor,
          wickUpColor: app.wickUpColor,
          wickDownColor: app.wickDownColor,
          borderVisible: false,
          priceLineVisible: false,
          lastValueVisible: true,
        },
        0,
      ) as unknown as AnySeries;
    } else if (app.chartType === "bars") {
      mainSeries = chart.addSeries(
        BarSeries,
        {
          upColor: app.upColor,
          downColor: app.downColor,
          thinBars: false,
          priceLineVisible: false,
          lastValueVisible: true,
        },
        0,
      ) as unknown as AnySeries;
    } else if (app.chartType === "line") {
      mainSeries = chart.addSeries(LineSeries, { color: app.lineColor, lineWidth: 2, priceLineVisible: false, lastValueVisible: true }, 0) as unknown as AnySeries;
    } else if (app.chartType === "area") {
      mainSeries = chart.addSeries(
        AreaSeries,
        {
          lineColor: app.lineColor,
          topColor: app.areaTopColor,
          bottomColor: app.areaBottomColor,
          lineWidth: 2,
          priceLineVisible: false,
          lastValueVisible: true,
        },
        0,
      ) as unknown as AnySeries;
    } else {
      mainSeries = chart.addSeries(
        BaselineSeries,
        {
          baseValue: { type: "price", price: firstClose },
          topLineColor: app.upColor,
          topFillColor1: withAlpha(app.upColor, 0.28),
          topFillColor2: withAlpha(app.upColor, 0.03),
          bottomLineColor: app.downColor,
          bottomFillColor1: withAlpha(app.downColor, 0.03),
          bottomFillColor2: withAlpha(app.downColor, 0.28),
          lineWidth: 2,
          priceLineVisible: false,
          lastValueVisible: true,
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

    built.chart.applyOptions({
      layout: {
        background: { type: ColorType.Solid, color: pal.bg },
        textColor: pal.muted,
        panes: { separatorColor: pal.line, separatorHoverColor: pal.lineStrong, enableResize: true },
      },
      grid: {
        vertLines: { color: pal.grid, visible: app.grid },
        horzLines: { color: pal.grid, visible: app.grid },
      },
      crosshair: {
        mode: app.crosshair ? CrosshairMode.Normal : CrosshairMode.Hidden,
        vertLine: { color: withAlpha(pal.accent, 0.5), labelBackgroundColor: pal.surface2 },
        horzLine: { color: withAlpha(pal.accent, 0.5), labelBackgroundColor: pal.surface2 },
      },
      rightPriceScale: {
        borderColor: pal.line,
        scaleMargins: app.showVolume ? { top: 0.08, bottom: 0.24 } : { top: 0.08, bottom: 0.08 },
      },
      timeScale: { borderColor: pal.line },
    });

    if (built.kind === "candles") {
      built.mainSeries.applyOptions({
        upColor: app.upColor,
        downColor: app.downColor,
        wickUpColor: app.wickUpColor,
        wickDownColor: app.wickDownColor,
      });
    } else if (built.kind === "bars") {
      built.mainSeries.applyOptions({ upColor: app.upColor, downColor: app.downColor });
    } else if (built.kind === "line") {
      built.mainSeries.applyOptions({ color: app.lineColor });
    } else if (built.kind === "area") {
      built.mainSeries.applyOptions({ lineColor: app.lineColor, topColor: app.areaTopColor, bottomColor: app.areaBottomColor });
    } else {
      built.mainSeries.applyOptions({
        topLineColor: app.upColor,
        topFillColor1: withAlpha(app.upColor, 0.28),
        topFillColor2: withAlpha(app.upColor, 0.03),
        bottomLineColor: app.downColor,
        bottomFillColor1: withAlpha(app.downColor, 0.03),
        bottomFillColor2: withAlpha(app.downColor, 0.28),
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

  // Keyboard: Escape cancels, Delete removes selected unlocked drawing
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing = target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);
      if (e.key === "Escape") {
        if (typing) return;
        setDraft(null);
        setHoverPoint(null);
        freehandRef.current = null;
        if (useChart.getState().activeTool !== "cursor") useChart.getState().setActiveTool("cursor");
        if (selectedRef.current) onSelectDrawing(null);
        return;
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
      ctx.fillStyle = getChartPalette(usePreferences.getState().theme).bg;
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
    const defaultText = TEXT_DEFAULT[kind];
    const id = store.addDrawing(slotKey, {
      kind,
      points,
      color,
      width,
      lineStyle,
      ...(defaultText !== undefined ? { text: defaultText } : {}),
      ...(kind === "long" || kind === "short" ? { extra: { rr: 2 } } : {}),
    });
    setDraft(null);
    setHoverPoint(null);
    freehandRef.current = null;
    if (defaultText !== undefined) {
      const geom = getGeom();
      const anchor = points[points.length - 1];
      const px = geom && anchor ? xOfTime(geom, anchor.time) : null;
      const py = geom && anchor ? yOfPrice(geom, anchor.price) : null;
      setInlineEdit({ id, value: defaultText, x: px ?? 24, y: py ?? 24 });
      requestAnimationFrame(() => {
        document.querySelector<HTMLInputElement>('input[aria-label="Edit drawing text"]')?.focus();
      });
    }
    if (!store.keepDrawing) store.setActiveTool("cursor");
  }

  function onOverlayPointerDown(e: ReactPointerEvent<SVGSVGElement>) {
    if (!isActive) {
      onActivate();
      return;
    }
    const tool = toolRef.current;
    if (tool === "cursor" || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const pt = pointFromClient(e.clientX, e.clientY);
    if (!pt) return;
    if (tool === "brush") {
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        /* pointer capture is best-effort */
      }
      freehandRef.current = { lastX: e.clientX, lastY: e.clientY };
      setDraft({ tool: "brush", points: [pt] });
      setHoverPoint(pt);
      return;
    }
    const needed = drawingToolMeta(tool).points;
    if (needed <= 1) {
      commitDrawing(tool, [pt]);
      return;
    }
    const current = draftRef.current;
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
    if (tool === "cursor" || !isActive) {
      if (hoverPoint) setHoverPoint(null);
      return;
    }
    const pt = pointFromClient(e.clientX, e.clientY);
    if (!pt) return;
    if (tool === "brush") {
      const fh = freehandRef.current;
      if (fh && Math.hypot(e.clientX - fh.lastX, e.clientY - fh.lastY) >= 3) {
        freehandRef.current = { lastX: e.clientX, lastY: e.clientY };
        setDraft((prev) => (prev && prev.tool === "brush" && prev.points.length < 240 ? { ...prev, points: [...prev.points, pt] } : prev));
      }
      setHoverPoint(pt);
      return;
    }
    setHoverPoint((prev) => (prev && prev.time === pt.time && Math.abs(prev.price - pt.price) < 1e-9 ? prev : pt));
  }

  function onOverlayPointerUp() {
    const current = draftRef.current;
    if (!current || current.tool !== "brush") return;
    freehandRef.current = null;
    if (current.points.length >= 2) commitDrawing("brush", current.points);
    else {
      setDraft(null);
      setHoverPoint(null);
    }
  }

  function onOverlayPointerCancel() {
    freehandRef.current = null;
    if (draftRef.current?.tool === "brush") {
      setDraft(null);
      setHoverPoint(null);
    }
  }

  // -------------------------------------------------------------------------
  // Shape selection / dragging
  // -------------------------------------------------------------------------
  function onShapePointerDown(e: ReactPointerEvent<SVGElement>, d: Drawing) {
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

  function onHandlePointerDown(e: ReactPointerEvent<SVGCircleElement>, d: Drawing, index: number) {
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
  const legendCandle = hoverIndex !== null ? candles[hoverIndex] ?? null : candles[candles.length - 1] ?? null;
  const legendPrev = hoverIndex !== null ? candles[hoverIndex - 1] ?? null : candles[candles.length - 2] ?? null;
  const legendChange = legendCandle && legendPrev && legendPrev.close !== 0 ? ((legendCandle.close - legendPrev.close) / legendPrev.close) * 100 : null;
  const readouts = useMemo(() => computeIndicatorReadouts(indicators, candles), [indicators, candles]);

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
  const activeMeta = activeTool === "cursor" ? null : drawingToolMeta(activeTool);
  const previewTool: DrawingKind | null = draft?.tool ?? (drawingToolActive ? activeTool : null);
  const previewPoints: DrawingPoint[] = draft
    ? draft.tool === "brush"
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
      text: previewTool === "text" ? "Text note" : previewTool === "callout" ? "Callout" : undefined,
      extra: previewTool === "long" || previewTool === "short" ? { rr: 2 } : undefined,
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
        rr: 2,
        barsBetween: (t0, t1) => Math.abs(nearestIndex(candles, t1) - nearestIndex(candles, t0)),
        onShapePointerDown: () => {},
        preview: true,
      });
    }
  }

  return (
    <div
      className="chart-shell h-full w-full select-none"
      style={{ background: pal.bg, cursor: drawingToolActive && isActive ? "crosshair" : undefined }}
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
            <span className="hidden text-muted sm:inline">{timeAxisLabel(legendCandle.time, intraday)}</span>
          </div>
        ) : null}
        {readouts.length > 0 ? (
          <div className="tabular flex max-w-full flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[10.5px] leading-4">
            {readouts.flatMap((r) =>
              r.series.map((s, i) => (
                <span key={`${r.id}-${i}`} className="whitespace-nowrap text-muted">
                  <span className="mr-1 inline-block h-1.5 w-1.5 rounded-full align-middle" style={{ background: s.color }} aria-hidden="true" />
                  <span className="font-medium">{s.label}</span> <span className="font-semibold text-ink">{s.value}</span>
                </span>
              )),
            )}
          </div>
        ) : null}
        {profile && profile.hasVolume ? (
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
            if (toolRef.current !== "brush") setHoverPoint(null);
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
                cursorMode: toolRef.current === "cursor" && isActive,
                selected: isSel,
                palette: pal,
                rr: d.extra?.rr ?? 2,
                barsBetween: (t0, t1) => Math.abs(nearestIndex(candles, t1) - nearestIndex(candles, t0)),
                onShapePointerDown,
              });
              if (!node) return null;
              return (
                <g key={d.id} opacity={isSel ? 1 : 0.96}>
                  {isSel ? <circle cx={px[0]!.x} cy={px[0]!.y} r={9} fill="none" stroke={withAlpha(d.color, 0.35)} strokeWidth={1} style={{ pointerEvents: "none" }} /> : null}
                  {node}
                </g>
              );
            })}

            {/* Selection handles */}
            {selected && isActive && activeTool === "cursor" && !selected.hidden
              ? (() => {
                  const px = pxByDrawing.get(selected.id);
                  if (!px || selected.kind === "brush" || px.length > 8) return null;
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
            const fallback = drawing?.kind === "callout" ? "Callout" : "Text note";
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
          <div className="absolute bottom-[30px] left-2.5 z-30 flex overflow-hidden rounded-[4px] border border-line bg-surface shadow-[0_1px_3px_rgba(0,0,0,0.12)]">
            <button
              type="button"
              title="Zoom in"
              aria-label="Zoom in"
              onClick={() => zoomChart(0.8)}
              className="focus-ring flex h-6 w-6 items-center justify-center text-muted transition hover:bg-surface-2 hover:text-ink"
            >
              <Plus size={13} />
            </button>
            <button
              type="button"
              title="Zoom out"
              aria-label="Zoom out"
              onClick={() => zoomChart(1.25)}
              className="focus-ring flex h-6 w-6 items-center justify-center border-l border-line text-muted transition hover:bg-surface-2 hover:text-ink"
            >
              <Minus size={13} />
            </button>
            <button
              type="button"
              title="Reset view (fit all candles)"
              aria-label="Reset chart view"
              onClick={resetChartView}
              className="focus-ring flex h-6 w-6 items-center justify-center border-l border-line text-muted transition hover:bg-surface-2 hover:text-ink"
            >
              <RotateCcw size={11} />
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

      {/* Cursor readout when drawing */}
      {drawingToolActive && isActive && (hoverPoint || draft) ? (
        <div className="pointer-events-none absolute bottom-2 left-3 z-10 flex max-w-[calc(100%-16px)] items-center gap-2 rounded-md border border-line bg-surface/90 px-2 py-1 text-[10px] text-muted backdrop-blur">
          <span className="font-semibold text-accent">
            {activeTool === "brush"
              ? draft
                ? "Release to finish · Esc cancels"
                : "Drag on the chart to draw · Esc cancels"
              : draft && (activeMeta?.points ?? 1) > 1
                ? `Point ${Math.min(draft.points.length + 1, activeMeta?.points ?? 1)} of ${activeMeta?.points ?? 1} · click to place${draft.points.length >= (activeMeta?.points ?? 1) - 1 ? " the last point" : " the next point"} · Esc cancels`
                : `Click to place ${activeMeta?.label.toLowerCase() ?? "drawing"}`}
          </span>
          {hoverPoint ? (
            <>
              <span className="tabular">{fmtPrice(hoverPoint.price)}</span>
              <span>{timeAxisLabel(hoverPoint.time, intraday)}</span>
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
