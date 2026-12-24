import type { Candle, ProviderId, Timeframe } from "./types";
import { timeframeSeconds } from "./types";

export type LiveStatus = "idle" | "connecting" | "live" | "reconnecting" | "unavailable";

export interface LiveMarketState {
  provider: ProviderId;
  bid: number | null;
  ask: number | null;
  bidQty: number | null;
  askQty: number | null;
  /** Last traded price from the live trade stream (Binance only). */
  last: number | null;
  /** Unix epoch seconds of the last trade. */
  lastTime: number | null;
  /** Unix epoch seconds of the latest book update. */
  bookTime: number | null;
  updatedAt: number | null;
  status: LiveStatus;
}

export function initialLiveState(provider: ProviderId): LiveMarketState {
  return {
    provider,
    bid: null,
    ask: null,
    bidQty: null,
    askQty: null,
    last: null,
    lastTime: null,
    bookTime: null,
    updatedAt: null,
    status: provider === "binance" ? "idle" : "unavailable",
  };
}

export interface BinanceStreamUpdate {
  bid?: number;
  ask?: number;
  bidQty?: number;
  askQty?: number;
  last?: number;
  lastTime?: number;
}

function finite(v: unknown): number | undefined {
  const n = typeof v === "string" ? Number(v) : typeof v === "number" ? v : NaN;
  return Number.isFinite(n) ? n : undefined;
}

/**
 * Parse one combined-stream message from Binance (`<symbol>@bookTicker` and `<symbol>@trade`).
 * Accepts both wrapped `{ stream, data }` payloads and raw payloads.
 */
export function parseBinanceStreamMessage(raw: unknown): BinanceStreamUpdate | null {
  if (!raw || typeof raw !== "object") return null;
  const envelope = raw as Record<string, unknown>;
  const stream = typeof envelope.stream === "string" ? envelope.stream : "";
  const data = (envelope.data && typeof envelope.data === "object" ? envelope.data : envelope) as Record<string, unknown>;
  const eventType = typeof data.e === "string" ? data.e : "";
  const isBook = stream.endsWith("@bookTicker") || (data.b !== undefined && data.a !== undefined && eventType === "");
  const isTrade = stream.endsWith("@trade") || stream.endsWith("@aggTrade") || eventType === "trade" || eventType === "aggTrade";
  if (isBook) {
    const bid = finite(data.b);
    const ask = finite(data.a);
    if (bid === undefined || ask === undefined) return null;
    const bidQty = finite(data.B);
    const askQty = finite(data.A);
    return { bid, ask, bidQty, askQty };
  }
  if (isTrade) {
    const last = finite(data.p);
    if (last === undefined) return null;
    const t = finite(data.T);
    return { last, lastTime: t !== undefined ? Math.floor(t / 1000) : undefined };
  }
  return null;
}

/** Unix epoch seconds when the candle that opened at `barOpenTime` closes. Handles calendar months. */
export function nextBarClose(timeframe: Timeframe, barOpenTime: number): number {
  if (!Number.isFinite(barOpenTime)) return 0;
  if (timeframe === "1M") {
    const d = new Date(barOpenTime * 1000);
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) / 1000;
  }
  return barOpenTime + timeframeSeconds(timeframe);
}

/** Compact countdown: MM:SS, HH:MM:SS, or "Nd HH:MM:SS". */
export function formatCountdown(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(Number.isFinite(totalSeconds) ? totalSeconds : 0));
  const days = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  if (days > 0) return `${days}d ${pad(h)}:${pad(m)}:${pad(sec)}`;
  if (h > 0) return `${pad(h)}:${pad(m)}:${pad(sec)}`;
  return `${pad(m)}:${pad(sec)}`;
}

export function formatUtcClock(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}`;
}

/**
 * Apply a live trade to the REST candle list without inventing history:
 * updates the current candle's close/high/low, or rolls one new bar at the next boundary.
 * Gaps of more than one bar are left for the REST refresh instead of fabricating bars.
 */
export function mergeLiveTick(candles: Candle[], tick: { last: number | null; lastTime: number | null }, timeframe: Timeframe): Candle[] {
  if (candles.length === 0) return candles;
  if (tick.last === null || tick.lastTime === null) return candles;
  if (!Number.isFinite(tick.last) || !Number.isFinite(tick.lastTime)) return candles;
  const last = candles[candles.length - 1]!;
  if (tick.lastTime < last.time) return candles;
  const closeAt = nextBarClose(timeframe, last.time);
  if (tick.lastTime >= closeAt) {
    if (tick.lastTime >= nextBarClose(timeframe, closeAt)) return candles;
    const open = last.close;
    return [...candles, { time: closeAt, open, high: Math.max(open, tick.last), low: Math.min(open, tick.last), close: tick.last, volume: 0 }];
  }
  if (last.close === tick.last && last.high >= tick.last && last.low <= tick.last) return candles;
  return [
    ...candles.slice(0, -1),
    { ...last, close: tick.last, high: Math.max(last.high, tick.last), low: Math.min(last.low, tick.last) },
  ];
}

export interface SpreadInfo {
  abs: number;
  bps: number;
  mid: number;
}

export function spreadInfo(bid: number | null, ask: number | null): SpreadInfo | null {
  if (bid === null || ask === null) return null;
  if (!Number.isFinite(bid) || !Number.isFinite(ask) || bid <= 0 || ask <= 0 || ask < bid) return null;
  const abs = ask - bid;
  const mid = (ask + bid) / 2;
  return { abs, bps: mid > 0 ? (abs / mid) * 10_000 : 0, mid };
}

/** Three significant digits without trailing zeros, so tick-sized spreads read naturally (0.01, 0.00012). */
export function formatSpreadPrice(abs: number): string {
  if (!Number.isFinite(abs)) return "—";
  if (abs === 0) return "0";
  const s = Math.abs(abs).toPrecision(3);
  if (s.includes("e")) return Math.abs(abs).toLocaleString("en-US", { maximumFractionDigits: 10 });
  return s.includes(".") ? s.replace(/\.?0+$/, "") : s;
}

export function formatSpreadBps(bps: number): string {
  if (!Number.isFinite(bps) || bps <= 0) return "0 bp";
  if (bps < 0.01) return "<0.01 bp";
  return `${bps.toFixed(bps >= 10 ? 1 : 2)} bp`;
}
