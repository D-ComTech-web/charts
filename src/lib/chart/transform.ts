import type { Candle } from "@/lib/types";
import { atr } from "@/lib/indicators";
import type { ChartType } from "@/store/chart";

/**
 * Heikin Ashi transformation.
 *   close = (open + high + low + close) / 4
 *   open  = (previous HA open + previous HA close) / 2  (first bar uses the source midpoint)
 *   high  = max(high, HA open, HA close)
 *   low   = min(low, HA open, HA close)
 */
export function toHeikinAshi(candles: Candle[]): Candle[] {
  const out: Candle[] = [];
  let prevOpen = 0;
  let prevClose = 0;
  for (let i = 0; i < candles.length; i++) {
    const c = candles[i]!;
    const haClose = (c.open + c.high + c.low + c.close) / 4;
    const haOpen = i === 0 ? (c.open + c.close) / 2 : (prevOpen + prevClose) / 2;
    const haHigh = Math.max(c.high, haOpen, haClose);
    const haLow = Math.min(c.low, haOpen, haClose);
    out.push({ time: c.time, open: haOpen, high: haHigh, low: haLow, close: haClose, volume: c.volume });
    prevOpen = haOpen;
    prevClose = haClose;
  }
  return out;
}

/** Deterministic Renko brick size derived from ATR(14), snapped to a readable price step. */
export function renkoBrickSize(candles: Candle[]): number {
  if (candles.length === 0) return 0;
  const a = atr(candles, 14);
  let value = 0;
  for (let i = a.length - 1; i >= 0; i--) {
    const v = a[i];
    if (v !== null && v !== undefined && Number.isFinite(v) && v > 0) {
      value = v;
      break;
    }
  }
  if (!(value > 0)) {
    const diffs: number[] = [];
    for (let i = 1; i < candles.length; i++) diffs.push(Math.abs(candles[i]!.close - candles[i - 1]!.close));
    diffs.sort((x, y) => x - y);
    value = diffs[Math.floor(diffs.length / 2)] ?? 0;
  }
  if (!(value > 0)) return 0;
  const last = candles[candles.length - 1]!.close;
  const magnitude = Math.abs(last) > 0 ? Math.abs(last) : 1;
  const step = Math.pow(10, Math.floor(Math.log10(magnitude)) - 4);
  return Math.max(step, Math.round(value / step) * step);
}

/**
 * Close-based Renko transformation.
 *
 * A brick is emitted every time the close crosses a full brick size away from the
 * current brick anchor; reversals need the same full brick size in the opposite
 * direction. Each brick keeps true open/close prices (wick-less body) and gets a
 * strictly increasing timestamp interpolated between the previous brick time and
 * the candle that completed it, so the series is valid on a time scale.
 */
export function toRenko(candles: Candle[], brickSize?: number): Candle[] {
  if (candles.length === 0) return [];
  const size = brickSize && brickSize > 0 ? brickSize : renkoBrickSize(candles);
  if (!(size > 0)) return [];
  const bricks: Candle[] = [];
  let anchor = candles[0]!.close;
  let lastTime = candles[0]!.time - 1;

  for (let i = 1; i < candles.length; i++) {
    const c = candles[i]!;
    const pending: Array<{ open: number; close: number }> = [];
    while (c.close >= anchor + size) {
      pending.push({ open: anchor, close: anchor + size });
      anchor += size;
    }
    while (c.close <= anchor - size) {
      pending.push({ open: anchor, close: anchor - size });
      anchor -= size;
    }
    if (pending.length === 0) continue;
    const n = pending.length;
    const start = lastTime + 1;
    const end = Math.max(c.time, start + n - 1);
    for (let j = 0; j < n; j++) {
      const brick = pending[j]!;
      const t = n === 1 ? end : start + Math.round(((end - start) * j) / (n - 1));
      const time = Math.max(t, lastTime + 1);
      lastTime = time;
      bricks.push({
        time,
        open: brick.open,
        high: Math.max(brick.open, brick.close),
        low: Math.min(brick.open, brick.close),
        close: brick.close,
        volume: c.volume / n,
      });
    }
  }
  return bricks;
}

/** Source candles actually plotted for a chart type (candle-shaped types). */
export function chartSourceCandles(candles: Candle[], chartType: ChartType): Candle[] {
  if (chartType === "heikinAshi") return toHeikinAshi(candles);
  if (chartType === "renko") return toRenko(candles);
  return candles;
}

/** Chart types rendered from OHLC candle data rather than a close-only line. */
export function isOhlcChartType(chartType: ChartType): boolean {
  return chartType === "candles" || chartType === "hollow" || chartType === "heikinAshi" || chartType === "renko" || chartType === "bars";
}
