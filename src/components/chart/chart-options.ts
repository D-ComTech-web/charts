import {
  ColorType,
  CrosshairMode,
  LineStyle,
  TickMarkType,
  type ChartOptions,
  type DeepPartial,
  type IChartApi,
  type ISeriesApi,
  type Time,
} from "lightweight-charts";
import { formatCrosshairTime, formatTickLabel, type TickKind } from "@/lib/chart/time";
import { resolvePriceDigits, resolvePriceFormat } from "@/lib/chart/precision";
import { fmtPrice } from "@/lib/format";
import type { Appearance, ChartType, CrosshairStyle } from "@/store/chart";
import { withAlpha, type ChartPalette } from "./palette";

export interface ChartOptionContext {
  intraday: boolean;
  autoScale: boolean;
  priceScaleLocked: boolean;
}

const CROSSHAIR_LINE_STYLE: Record<CrosshairStyle, LineStyle> = {
  solid: LineStyle.Solid,
  dashed: LineStyle.Dashed,
  dotted: LineStyle.Dotted,
};

function timeToEpoch(time: Time): number | null {
  if (typeof time === "number") return time;
  if (typeof time === "string") return null;
  if (time && typeof time === "object" && "year" in time) {
    return Math.floor(Date.UTC(time.year, time.month - 1, time.day) / 1000);
  }
  return null;
}

function tickKind(type: TickMarkType): TickKind {
  switch (type) {
    case TickMarkType.Year:
      return "year";
    case TickMarkType.Month:
      return "month";
    case TickMarkType.DayOfMonth:
      return "day";
    case TickMarkType.Time:
      return "time";
    default:
      return "seconds";
  }
}

export function chartScaleMargins(app: Appearance): { top: number; bottom: number } {
  return {
    top: app.scaleTop,
    bottom: app.showVolume ? Math.max(app.scaleBottom, 0.24) : app.scaleBottom,
  };
}

/** Chart-level options derived from appearance + theme + view settings. */
export function buildChartOptions(app: Appearance, pal: ChartPalette, ctx: ChartOptionContext): DeepPartial<ChartOptions> {
  const digits = resolvePriceDigits(app.pricePrecision);
  const crosshairColor = app.crosshairColor || withAlpha(pal.accent, 0.5);
  const lineStyle = CROSSHAIR_LINE_STYLE[app.crosshairStyle];
  const timeZone = app.timezone;

  return {
    autoSize: true,
    layout: {
      background: { type: ColorType.Solid, color: app.backgroundColor || pal.bg },
      textColor: pal.muted,
      fontSize: 11,
      fontFamily: 'Geist, "Geist Fallback", Arial, sans-serif',
      attributionLogo: false,
      panes: { separatorColor: pal.line, separatorHoverColor: pal.lineStrong, enableResize: true },
    },
    grid: {
      vertLines: { color: app.gridVerticalColor || pal.grid, visible: app.grid && app.gridVertical },
      horzLines: { color: app.gridHorizontalColor || pal.grid, visible: app.grid && app.gridHorizontal },
    },
    crosshair: {
      mode: app.crosshair ? CrosshairMode.Normal : CrosshairMode.Hidden,
      vertLine: { color: crosshairColor, width: 1, style: lineStyle, labelBackgroundColor: pal.surface2 },
      horzLine: { color: crosshairColor, width: 1, style: lineStyle, labelBackgroundColor: pal.surface2 },
    },
    rightPriceScale: {
      borderColor: pal.line,
      autoScale: ctx.autoScale,
      scaleMargins: chartScaleMargins(app),
    },
    leftPriceScale: { visible: false, borderColor: pal.line },
    timeScale: {
      borderColor: pal.line,
      timeVisible: ctx.intraday,
      secondsVisible: false,
      rightOffset: 5,
      barSpacing: 7,
      minBarSpacing: 0.4,
      fixLeftEdge: false,
      lockVisibleTimeRangeOnResize: true,
      tickMarkFormatter: (time: Time, mark: TickMarkType) => {
        const epoch = timeToEpoch(time);
        return epoch === null ? String(time) : formatTickLabel(epoch, timeZone, ctx.intraday, tickKind(mark));
      },
    },
    handleScroll: { mouseWheel: true, pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: false },
    handleScale: { axisPressedMouseMove: !ctx.priceScaleLocked, mouseWheel: true, pinch: true },
    localization: {
      priceFormatter: (price: number) => fmtPrice(price, digits),
      timeFormatter: (time: Time) => {
        const epoch = timeToEpoch(time);
        return epoch === null ? String(time) : formatCrosshairTime(epoch, timeZone, ctx.intraday);
      },
    },
  };
}

/** Apply appearance/view option changes to an existing chart without rebuilding it. */
export function applyChartOptions(chart: IChartApi, app: Appearance, pal: ChartPalette, ctx: ChartOptionContext): void {
  const full = buildChartOptions(app, pal, ctx);
  chart.applyOptions({
    layout: full.layout,
    grid: full.grid,
    crosshair: full.crosshair,
    rightPriceScale: { borderColor: pal.line, scaleMargins: chartScaleMargins(app) },
    timeScale: full.timeScale,
    handleScale: full.handleScale,
    localization: full.localization,
  });
  chart.priceScale("right").applyOptions({ autoScale: ctx.autoScale });
}

/** Main-series options for each chart type (also re-applied on settings changes). */
export function mainSeriesOptions(kind: ChartType, app: Appearance, baselinePrice = 0): Record<string, unknown> {
  const common = {
    priceLineVisible: app.lastPriceLine,
    lastValueVisible: app.lastPriceLabel,
    priceFormat: resolvePriceFormat(app.pricePrecision),
  };
  const candleStyle = {
    upColor: app.upColor,
    downColor: app.downColor,
    wickUpColor: app.wickUpColor,
    wickDownColor: app.wickDownColor,
    wickVisible: app.wickVisible,
    borderVisible: app.candleBorder,
    borderUpColor: app.borderUpColor,
    borderDownColor: app.borderDownColor,
    borderColor: app.borderDownColor,
  };

  switch (kind) {
    case "candles":
    case "heikinAshi":
      return { ...common, ...candleStyle };
    case "hollow":
      // Hollow candles keep the up body transparent and draw it with the border colour.
      return { ...common, ...candleStyle, upColor: "rgba(0, 0, 0, 0)", borderVisible: true };
    case "renko":
      return { ...common, ...candleStyle, wickVisible: false };
    case "bars":
      return { ...common, upColor: app.upColor, downColor: app.downColor, thinBars: false };
    case "line":
      return { ...common, color: app.lineColor, lineWidth: 2 };
    case "area":
      return { ...common, lineColor: app.lineColor, topColor: app.areaTopColor, bottomColor: app.areaBottomColor, lineWidth: 2 };
    case "baseline":
      return {
        ...common,
        baseValue: { type: "price", price: baselinePrice },
        topLineColor: app.upColor,
        topFillColor1: withAlpha(app.upColor, 0.28),
        topFillColor2: withAlpha(app.upColor, 0.03),
        bottomLineColor: app.downColor,
        bottomFillColor1: withAlpha(app.downColor, 0.03),
        bottomFillColor2: withAlpha(app.downColor, 0.28),
        lineWidth: 2,
      };
  }
}

export function applyMainSeriesOptions(
  // Series APIs are generic over series type; the chart manages heterogeneous series.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  series: ISeriesApi<any, any>,
  kind: ChartType,
  app: Appearance,
  baselinePrice: number,
): void {
  series.applyOptions(mainSeriesOptions(kind, app, baselinePrice));
}
