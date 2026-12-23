import type { Candle } from "../types";

/** Aggregate lower-timeframe candles into a larger bucket size (seconds, epoch-aligned UTC). */
export function aggregateCandles(candles: Candle[], bucketSeconds: number): Candle[] {
  if (bucketSeconds <= 0 || candles.length === 0) return [];
  const out: Candle[] = [];
  let cur: Candle | null = null;
  let bucket = -1;
  for (const c of candles) {
    const b = Math.floor(c.time / bucketSeconds) * bucketSeconds;
    if (!cur || b !== bucket) {
      if (cur) out.push(cur);
      bucket = b;
      cur = { time: b, open: c.open, high: c.high, low: c.low, close: c.close, volume: c.volume };
    } else {
      cur.high = Math.max(cur.high, c.high);
      cur.low = Math.min(cur.low, c.low);
      cur.close = c.close;
      cur.volume += c.volume;
    }
  }
  if (cur) out.push(cur);
  return out;
}
