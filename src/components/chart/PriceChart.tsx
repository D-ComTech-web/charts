"use client";

import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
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
import {
  DrawingManager,
  hitTestKind,
  makeCoords,
  type Coords,
  type Drawing as LibDrawing,
  type OHLC,
  type Pt as LibPt,
} from "lightweight-charts-drawing";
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
import { BarCloseTimer, UtcClock } from "./LiveStatus";
import { DrawingSelectionToolbar } from "./DrawingSelectionToolbar";
import { DrawingSettingsModal } from "./ObjectTreeDock";
import { cls, fmtPrice } from "@/lib/format";
import { computeIndicator, defaultIndicatorParams, indicatorDef, type IndicatorType } from "@/lib/indicators";
import { computeIndicatorReadouts } from "@/lib/indicator-readouts";
import { computeVolumeProfile, selectProfileCandles, type VolumeProfileResult } from "@/lib/volume-profile";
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
} from "@/store/chart";
import { usePreferences } from "@/store/preferences";
import { getChartPalette, indicatorColors, withAlpha, type ChartPalette } from "./palette";
import { resolveCandleColors } from "@/lib/chart/candle-colors";
import {
  fromLibDrawing,
  libKindForTool,
  toLibDrawing,
  toolKindForLib,
} from "@/lib/chart/library-drawings";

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
  drawings: DrawingManager | null;
  coords: Coords | null;
  getBars: () => OHLC[];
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
  const keepDrawing = useChart((s) => s.keepDrawing);
  const allDrawings = useChart((s) => s.drawings);
  const drawingClipboard = useChart((s) => s.drawingClipboard);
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
  const [builtVersion, setBuiltVersion] = useState(0);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const [drawingSettingsOpen, setDrawingSettingsOpen] = useState(false);
  const [ctxMenu, setCtxMenu] = useState<
    { kind: "chart"; x: number; y: number; price: number | null } | { kind: "drawing"; x: number; y: number; id: string } | null
  >(null);
  const ctxMenuRef = useRef<HTMLDivElement | null>(null);

  // Drawing manager wiring: the library owns placement, hit-testing and drag; the store owns persistence.
  const onSelectRef = useRef(onSelectDrawing);
  onSelectRef.current = onSelectDrawing;
  const syncDrawingsRef = useRef<() => void>(() => {});
  const suppressManagerRef = useRef(false);
  const gestureRef = useRef(false);
  const armedKindRef = useRef<DrawingKind | null>(null);
  const mirrorRef = useRef(new Map<string, string>());
  const barSecondsRef = useRef(timeframeSeconds(slot.timeframe));
  barSecondsRef.current = timeframeSeconds(slot.timeframe);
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

  /** Topmost drawing under a pane point (px from the pane's top-left), or null. */
  function findDrawingAtPane(x: number, y: number): string | null {
    const built = builtRef.current;
    const container = containerRef.current;
    const dm = built?.drawings;
    const coords = built?.coords;
    if (!built || !container || !dm || !coords) return null;
    const W = Math.max(20, container.clientWidth - built.chart.priceScale("right").width());
    const H = Math.max(20, built.chart.panes()[0]?.getHeight() ?? container.clientHeight);
    if (x < 0 || y < 0 || x > W || y > H) return null;
    const cursor: LibPt = { x, y };
    const list = dm.drawings();
    for (let i = list.length - 1; i >= 0; i--) {
      const d = list[i]!;
      if (d.hidden) continue;
      const pts: LibPt[] = [];
      let ok = true;
      for (const p of d.points) {
        const px = coords.timeToX(p.time);
        const py = coords.priceToY(p.price);
        if (px === null || py === null) {
          ok = false;
          break;
        }
        pts.push({ x: px, y: py });
      }
      if (!ok || pts.length === 0) continue;
      if (hitTestKind(d, pts, cursor, W, H, coords, false, 10)) return d.id;
    }
    return null;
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

    // Drawing tools, hit-testing and edit gestures come from lightweight-charts-drawing;
    // the manager renders on the chart's own pane canvas so drawings pan/zoom in lockstep.
    const getBars = (): OHLC[] =>
      candlesRef.current.map((c) => ({
        time: c.time as UTCTimestamp,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
        volume: c.volume,
      }));
    const coords = makeCoords(chart, mainSeries, getBars);
    const dm = new DrawingManager(chart, mainSeries, {
      bars: getBars,
      interval: slotKey.split(":").pop(),
      magnet: !magnetRef.current ? "off" : magnetStrengthRef.current,
      stayInDrawingMode: useChart.getState().keepDrawing,
      keyboard: false,
      fontFamily: 'Geist, "Geist Fallback", Arial, sans-serif',
    });
    const convertOpts = () => ({ barSeconds: barSecondsRef.current, priceToY: coords.priceToY, yToPrice: coords.yToPrice });
    const mirror = (id: string, conv: LibDrawing | null) => {
      mirrorRef.current.set(id, conv ? JSON.stringify(conv) : "");
    };
    const offs: Array<() => void> = [
      dm.on("add", (lib) => {
        if (suppressManagerRef.current) return;
        const kind = toolKindForLib(lib.kind, armedKindRef.current);
        const patch = fromLibDrawing(lib, kind);
        mirror(lib.id, toLibDrawing({ id: lib.id, kind, createdAt: "", ...patch }, convertOpts()));
        useChart.getState().addDrawing(slotKeyRef.current, { ...patch, kind }, lib.id);
        onSelectRef.current(lib.id);
        if (!useChart.getState().keepDrawing) useChart.getState().setActiveTool("cursor");
      }),
      dm.on("update", (lib) => {
        if (suppressManagerRef.current) return;
        const list = useChart.getState().drawings[slotKeyRef.current] ?? [];
        const existing = list.find((d) => d.id === lib.id);
        if (!existing) return;
        if (!gestureRef.current) {
          useChart.getState().snapshotDrawings();
          gestureRef.current = true;
        }
        const patch = fromLibDrawing(lib, existing.kind, existing);
        mirror(lib.id, toLibDrawing({ ...existing, ...patch }, convertOpts()));
        useChart.getState().updateDrawing(slotKeyRef.current, lib.id, patch, false);
      }),
      dm.on("remove", (lib) => {
        if (suppressManagerRef.current) return;
        mirrorRef.current.delete(lib.id);
        useChart.getState().removeDrawing(slotKeyRef.current, lib.id);
        if (selectedRef.current === lib.id) onSelectRef.current(null);
      }),
      dm.on("selection", (ids) => {
        if (suppressManagerRef.current) return;
        const next = ids[0] ?? null;
        if (next !== selectedRef.current) onSelectRef.current(next);
      }),
      dm.on("textEdit", (lib, screen) => {
        if (suppressManagerRef.current) return;
        const list = useChart.getState().drawings[slotKeyRef.current] ?? [];
        const existing = list.find((d) => d.id === lib.id);
        setInlineEdit({ id: lib.id, value: lib.text ?? existing?.text ?? "", x: screen.x + 6, y: screen.y });
        requestAnimationFrame(() => {
          document.querySelector<HTMLInputElement>('input[aria-label="Edit drawing text"]')?.focus();
        });
      }),
      dm.on("gestureEnd", () => {
        gestureRef.current = false;
      }),
    ];

    const built: Built = {
      chart,
      slotKey,
      mainSeries,
      volumeSeries,
      kind: app.chartType,
      indicatorSeries: builtIndicators,
      priceLines,
      paneCount: nextPane,
      drawings: dm,
      coords,
      getBars,
      dispose: () => {
        for (const off of offs) {
          try {
            off();
          } catch {
            /* ignore */
          }
        }
        try {
          dm.destroy();
        } catch {
          /* ignore */
        }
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
    setBuiltVersion((v) => v + 1);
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
  // Drawing manager sync: store <-> lightweight-charts-drawing
  // -------------------------------------------------------------------------
  function syncDrawings() {
    const built = builtRef.current;
    const dm = built?.drawings;
    if (!built || !dm) return;
    const list = drawingsRef.current;
    const opts = { barSeconds: barSecondsRef.current, priceToY: built.coords?.priceToY, yToPrice: built.coords?.yToPrice };
    suppressManagerRef.current = true;
    try {
      const current = new Map(dm.drawings().map((d) => [d.id, d] as const));
      const keep = new Set<string>();
      for (const d of list) {
        const conv = toLibDrawing(d, opts);
        if (!conv) continue;
        keep.add(d.id);
        const json = JSON.stringify(conv);
        const existing = current.get(d.id);
        if (!existing) {
          dm.add(conv);
          mirrorRef.current.set(d.id, json);
        } else if (mirrorRef.current.get(d.id) !== json && JSON.stringify(existing) !== json) {
          dm.update(conv);
          mirrorRef.current.set(d.id, json);
        } else {
          mirrorRef.current.set(d.id, json);
        }
      }
      for (const id of current.keys()) {
        if (!keep.has(id)) {
          dm.remove(id);
          mirrorRef.current.delete(id);
        }
      }
      const wantOrder = list.filter((d) => keep.has(d.id)).map((d) => d.id);
      const haveOrder = dm.drawings().map((d) => d.id);
      if (wantOrder.length === haveOrder.length && wantOrder.some((id, i) => id !== haveOrder[i])) {
        for (const id of wantOrder) dm.bringToFront(id);
      }
    } finally {
      suppressManagerRef.current = false;
    }
  }
  syncDrawingsRef.current = syncDrawings;

  useEffect(() => {
    syncDrawingsRef.current();
  }, [drawings, builtVersion]);

  useEffect(() => {
    const dm = builtRef.current?.drawings;
    if (!dm) return;
    const isDrawTool = activeTool !== "cursor" && activeTool !== "eraser";
    armedKindRef.current = isDrawTool ? activeTool : null;
    suppressManagerRef.current = true;
    try {
      dm.setInteractive(isActive && activeTool !== "eraser");
      if (isActive && isDrawTool) {
        dm.setTool(libKindForTool(activeTool), activeTool === "icon" ? { glyph: activeIconGlyph } : undefined);
      } else {
        dm.cancelPending();
        dm.setTool(null);
      }
    } finally {
      suppressManagerRef.current = false;
    }
  }, [activeTool, activeIconGlyph, isActive, builtVersion]);

  useEffect(() => {
    const dm = builtRef.current?.drawings;
    if (!dm) return;
    dm.setMagnet(!magnet ? "off" : magnetStrength);
  }, [magnet, magnetStrength, builtVersion]);

  useEffect(() => {
    const dm = builtRef.current?.drawings;
    if (!dm) return;
    dm.setStayInDrawingMode(keepDrawing);
  }, [keepDrawing, builtVersion]);

  useEffect(() => {
    const dm = builtRef.current?.drawings;
    if (!dm) return;
    const wantId = selectedDrawingId && drawings.some((d) => d.id === selectedDrawingId) ? selectedDrawingId : null;
    const haveId = dm.selection()[0] ?? null;
    if (wantId === haveId) return;
    suppressManagerRef.current = true;
    try {
      dm.select(wantId ? [wantId] : []);
    } finally {
      suppressManagerRef.current = false;
    }
  }, [selectedDrawingId, drawings, builtVersion]);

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
        if (typing || document.querySelector('[role="dialog"]')) return;
        setCtxMenu(null);
        setInlineEdit(null);
        builtRef.current?.drawings?.cancelPending();
        if (useChart.getState().activeTool !== "cursor") useChart.getState().setActiveTool("cursor");
        if (selectedRef.current) onSelectDrawing(null);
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
  // Render
  // -------------------------------------------------------------------------
  const geom = getGeom();
  const drawingToolActive = activeTool !== "cursor";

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

  const activeMeta = activeTool === "cursor" || activeTool === "eraser" ? null : drawingToolMeta(activeTool);

  return (
    <div
      className="chart-shell h-full w-full select-none"
      style={{ background: appearance.backgroundOverride ?? pal.bg, cursor: drawingToolActive && isActive ? "crosshair" : undefined }}
      onPointerDownCapture={(e) => {
        if (!isActive) {
          onActivate();
          return;
        }
        if (toolRef.current !== "eraser") return;
        if ((e.target as HTMLElement).closest("button, input, textarea, [role='dialog'], [role='menu']")) return;
        const rect = containerRef.current?.getBoundingClientRect();
        const id = rect ? findDrawingAtPane(e.clientX - rect.left, e.clientY - rect.top) : null;
        if (!id) return;
        const d = drawingsRef.current.find((x) => x.id === id);
        if (!d || d.locked) return;
        useChart.getState().removeDrawing(slotKeyRef.current, id);
        if (selectedRef.current === id) onSelectDrawing(null);
      }}
      onContextMenu={(e) => {
        if ((e.target as HTMLElement).closest("input, textarea, [role='dialog']")) return;
        e.preventDefault();
        e.stopPropagation();
        const rect = containerRef.current?.getBoundingClientRect();
        const hitId = rect ? findDrawingAtPane(e.clientX - rect.left, e.clientY - rect.top) : null;
        if (hitId) {
          onSelectDrawing(hitId);
          setCtxMenu({ kind: "drawing", x: e.clientX, y: e.clientY, id: hitId });
          return;
        }
        const g = getGeom();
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
        {(appearance.showChartValues && legendCandle) || (!replay && appearance.showBarTimer && lastBar) ? (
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
          className="pointer-events-none absolute left-0 top-0 z-20"
          style={{ overflow: "visible" }}
          aria-hidden="true"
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
          onBlur={(e) => {
            useChart.getState().updateDrawing(slotKey, inlineEdit.id, { text: e.currentTarget.value.trim() }, true);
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

      {/* Tool instruction readout */}
      {activeMeta && isActive ? (
        <div className="pointer-events-none absolute bottom-2 left-3 z-10 flex max-w-[calc(100%-16px)] items-center gap-2 rounded-md border border-line bg-surface/90 px-2 py-1 text-[10px] text-muted backdrop-blur">
          <span className="font-semibold text-accent">{activeMeta.label}</span>
          <span className="hidden sm:inline">{activeMeta.hint}</span>
          <span className="whitespace-nowrap">Esc cancels</span>
          {magnet ? <span className="text-warn">Magnet</span> : null}
        </div>
      ) : null}

      {/* Loading / error / empty states */}
      {loading && candles.length === 0 ? (
        <div className="absolute inset-0 z-30 flex flex-col gap-4 bg-surface p-4 sm:p-6" role="status" aria-live="polite">
          <span className="sr-only">Loading {display} {timeframeLabel(slot.timeframe)}…</span>
          <div className="flex items-center gap-2.5" aria-hidden="true">
            <span className="skeleton h-7 w-7 rounded-full" />
            <span className="skeleton h-3.5 w-28 rounded-full" />
            <span className="skeleton h-3.5 w-16 rounded-full" />
          </div>
          <div className="flex flex-1 items-end gap-1.5 sm:gap-2.5" aria-hidden="true">
            {Array.from({ length: 34 }).map((_, i) => (
              <span
                key={i}
                className="skeleton flex-1"
                style={{ height: `${26 + Math.round(48 * (0.5 + 0.5 * Math.sin(i * 0.62 + 0.8)) * (0.72 + 0.28 * Math.cos(i * 0.27)))}%` }}
              />
            ))}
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
