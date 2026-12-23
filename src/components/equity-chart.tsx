"use client";

import { useEffect, useMemo, useRef } from "react";
import { AreaSeries, ColorType, CrosshairMode, LineStyle, createChart, type UTCTimestamp } from "lightweight-charts";
import { getChartPalette, withAlpha } from "@/components/chart/palette";
import { fmtMoney } from "@/lib/format";
import { usePreferences } from "@/store/preferences";

export interface EquityChartPoint {
  /** Unix time; seconds or milliseconds are both accepted. */
  time: number;
  equity: number;
  drawdownPct?: number;
}

/**
 * Equity curve rendered with the project's Lightweight Charts fork.
 * Used by Performance (journal P&L) and Backtesting (simulated equity).
 */
export function EquityCurveChart({
  points,
  height = 260,
  baseline,
  className,
}: {
  points: EquityChartPoint[];
  height?: number;
  /** Starting capital / zero line; also decides the area colour when provided. */
  baseline?: number;
  className?: string;
}) {
  const theme = usePreferences((s) => s.theme);
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<ReturnType<typeof createChart> | null>(null);

  // Normalise to ascending, unique UTC seconds.
  const data = useMemo(() => {
    if (points.length === 0) return [] as Array<{ time: UTCTimestamp; value: number }>;
    const ms = Math.max(...points.map((p) => p.time)) > 100_000_000_000;
    const seen = new Map<number, number>();
    for (const p of points) {
      if (!Number.isFinite(p.time) || !Number.isFinite(p.equity)) continue;
      const sec = Math.floor((ms ? p.time : p.time * 1000) / 1000);
      seen.set(sec, p.equity);
    }
    return [...seen.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([sec, value]) => ({ time: sec as UTCTimestamp, value }));
  }, [points]);

  const first = points[0]?.equity ?? 0;
  const last = points[points.length - 1]?.equity ?? first;
  const base = baseline ?? first;
  const rising = last >= base;

  useEffect(() => {
    const el = containerRef.current;
    if (!el || data.length === 0) return;
    const pal = getChartPalette(theme);
    const up = theme === "light" ? "#059669" : "#0ecb81";
    const down = theme === "light" ? "#dc2626" : "#f6465d";
    const tone = rising ? up : down;

    const chart = createChart(el, {
      autoSize: true,
      height,
      layout: {
        background: { type: ColorType.Solid, color: pal.bg },
        textColor: pal.muted,
        fontSize: 10,
        fontFamily: 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
        attributionLogo: false,
        panes: { separatorColor: pal.line, separatorHoverColor: pal.line, enableResize: false },
      },
      grid: {
        vertLines: { color: pal.grid },
        horzLines: { color: pal.grid },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: withAlpha(tone, 0.5), style: LineStyle.Dashed, labelBackgroundColor: pal.surface2 },
        horzLine: { color: withAlpha(tone, 0.5), style: LineStyle.Dashed, labelBackgroundColor: pal.surface2 },
      },
      rightPriceScale: { borderColor: pal.line, scaleMargins: { top: 0.14, bottom: 0.08 } },
      timeScale: { borderColor: pal.line, timeVisible: true, secondsVisible: false, rightOffset: 2, barSpacing: 6 },
      localization: { priceFormatter: (p: number) => fmtMoney(p, 0) },
      handleScroll: { mouseWheel: true, pressedMouseMove: true },
      handleScale: { mouseWheel: true, pinch: true, axisPressedMouseMove: true },
    });
    chartRef.current = chart;
    const series = chart.addSeries(AreaSeries, {
      lineColor: tone,
      topColor: withAlpha(tone, 0.3),
      bottomColor: withAlpha(tone, 0.02),
      lineWidth: 2,
      priceLineVisible: false,
      lastValueVisible: true,
      crosshairMarkerVisible: true,
    });
    series.setData(data);
    if (baseline !== undefined && Number.isFinite(baseline)) {
      series.createPriceLine({
        price: baseline,
        color: withAlpha(pal.muted, 0.55),
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: false,
        title: "Start",
      });
    }
    chart.timeScale().fitContent();
    return () => {
      chartRef.current = null;
      chart.remove();
    };
  }, [data, theme, height, baseline, rising]);

  if (data.length === 0) {
    return (
      <div className={className} style={{ height }}>
        <div className="flex h-full items-center justify-center rounded-xl border border-dashed border-line text-xs text-faint">
          No equity points yet — close a trade to build the curve.
        </div>
      </div>
    );
  }

  return <div ref={containerRef} className={className} style={{ height }} aria-label="Equity curve chart" />;
}
