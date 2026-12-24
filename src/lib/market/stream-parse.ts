import type { Candle, Tick } from "../types";

export interface ParsedCandleEvent {
  kind: "candle";
  candle: Candle;
  closed: boolean;
}

export interface ParsedTickEvent {
  kind: "tick";
  price: number;
  time: number;
  symbol?: string;
  bid?: number;
  ask?: number;
  spread?: number;
  precision?: number;
  basis?: "bid" | "ask" | "mid";
}

export interface ParsedTickerEvent {
  kind: "ticker";
  symbol: string;
  price: number;
  open: number;
  high: number;
  low: number;
  volume: number;
  time: number;
}

export interface ParsedStreamError {
  kind: "error";
  message: string;
  code?: string;
}

export type ParsedStreamMessage = ParsedCandleEvent | ParsedTickEvent | ParsedTickerEvent | ParsedStreamError;

type Rec = Record<string, unknown>;

const num = (v: unknown): number => {
  const n = typeof v === "string" ? Number(v) : typeof v === "number" ? v : NaN;
  return Number.isFinite(n) ? n : NaN;
};

const str = (v: unknown): string => (typeof v === "string" ? v : "");

function isRecord(v: unknown): v is Rec {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function normalizeEpochSeconds(ts: number, fallbackMs = Date.now()): number {
  if (!Number.isFinite(ts) || ts <= 0) return Math.floor(fallbackMs / 1000);
  return ts > 1e12 ? Math.floor(ts / 1000) : Math.floor(ts);
}

// ---------------------------------------------------------------------------
// Binance
// ---------------------------------------------------------------------------

/** Parse a Binance kline WebSocket frame (`{ e: "kline", k: {...} }`). */
export function parseBinanceKlineMessage(raw: unknown): ParsedStreamMessage | null {
  if (!isRecord(raw)) return null;
  const data = isRecord(raw.data) ? raw.data : raw;
  if (str(data.e) !== "kline") return null;
  const k = data.k;
  if (!isRecord(k)) return null;
  const open = num(k.o);
  const high = num(k.h);
  const low = num(k.l);
  const close = num(k.c);
  const volume = num(k.v);
  const t = num(k.t);
  if (![open, high, low, close, volume, t].every(Number.isFinite)) return null;
  const closed = Boolean(k.x);
  return {
    kind: "candle",
    closed,
    candle: {
      time: Math.floor(t / 1000),
      open,
      high,
      low,
      close,
      volume,
      volumeAvailable: true,
      closed,
      source: "binance",
    },
  };
}

/** Parse a Binance miniTicker frame (raw or combined stream `{ stream, data }`). */
export function parseBinanceMiniTickerMessage(raw: unknown): ParsedTickerEvent | null {
  if (!isRecord(raw)) return null;
  const data = isRecord(raw.data) ? raw.data : raw;
  const event = str(data.e);
  if (event !== "24hrMiniTicker" && event !== "24hrTicker") return null;
  const symbol = str(data.s).toUpperCase();
  const price = num(data.c);
  const open = num(data.o);
  const high = num(data.h);
  const low = num(data.l);
  const volume = num(data.q ?? data.v);
  const E = num(data.E);
  if (!symbol || ![price, open, high, low, volume].every(Number.isFinite)) return null;
  return {
    kind: "ticker",
    symbol,
    price,
    open,
    high,
    low,
    volume,
    time: Number.isFinite(E) ? Math.floor(E / 1000) : Math.floor(Date.now() / 1000),
  };
}

// ---------------------------------------------------------------------------
// Twelve Data
// ---------------------------------------------------------------------------

/** Parse a Twelve Data price-stream frame. */
export function parseTwelveDataMessage(raw: unknown): ParsedStreamMessage | null {
  if (!isRecord(raw)) return null;
  const status = str(raw.status);
  if (status === "error" || typeof raw.code === "number") {
    return {
      kind: "error",
      message: str(raw.message) || `Twelve Data stream error${raw.code ? ` (${raw.code})` : ""}`,
      code: raw.code !== undefined ? String(raw.code) : undefined,
    };
  }
  const event = str(raw.event);
  if (event === "price") {
    const price = num(raw.price);
    if (!Number.isFinite(price) || price <= 0) return null;
    const symbol = str(raw.symbol) || undefined;
    return {
      kind: "tick",
      price,
      time: normalizeEpochSeconds(num(raw.timestamp)),
      ...(symbol ? { symbol } : {}),
    };
  }
  return null;
}

// ---------------------------------------------------------------------------
// Deriv
// ---------------------------------------------------------------------------

/**
 * Parse a Deriv WebSocket frame for streaming candles/ticks or errors.
 * Works with both the public market-data endpoint (`wss://api.derivws.com/trading/v1/options/ws/public`,
 * where OHLC numbers may be sent as strings and ticks include bid/ask/quote/pip_size) and the legacy
 * app_id endpoint. Bid, ask and mid are kept distinct; nothing is synthesized when absent.
 */
export function parseDerivMessage(raw: unknown): ParsedStreamMessage | null {
  if (!isRecord(raw)) return null;
  if (isRecord(raw.error)) {
    const err = raw.error;
    return {
      kind: "error",
      message: str(err.message) || "Deriv API error",
      code: err.code !== undefined ? String(err.code) : undefined,
    };
  }
  if (isRecord(raw.ohlc)) {
    const o = raw.ohlc;
    const open = num(o.open);
    const high = num(o.high);
    const low = num(o.low);
    const close = num(o.close);
    const start = num(o.open_time ?? o.epoch);
    if (![open, high, low, close, start].every(Number.isFinite)) return null;
    const isClosed = o.closed === 1 || o.closed === true;
    const pipSize = num(o.pip_size);
    return {
      kind: "candle",
      closed: isClosed,
      candle: {
        time: Math.floor(start),
        open,
        high,
        low,
        close,
        volume: 0,
        volumeAvailable: false,
        closed: isClosed,
        source: "deriv",
        basis: "mid",
        ...(Number.isFinite(pipSize) ? { precision: Math.max(0, Math.round(pipSize)) } : {}),
      },
    };
  }
  if (isRecord(raw.tick)) {
    const tick = raw.tick;
    const epoch = num(tick.epoch);
    const quote = num(tick.quote);
    const bid = num(tick.bid);
    const ask = num(tick.ask);
    const pipSize = num(tick.pip_size);
    const validQuote = Number.isFinite(quote) && quote > 0;
    const twoSided = Number.isFinite(bid) && bid > 0 && Number.isFinite(ask) && ask > 0;
    const price = validQuote ? quote : twoSided ? (bid + ask) / 2 : NaN;
    if (!Number.isFinite(price) || price <= 0) return null;
    const symbol = str(tick.symbol) || undefined;
    const precision = Number.isFinite(pipSize) ? Math.max(0, Math.round(pipSize)) : undefined;
    const rawSpread = twoSided ? ask - bid : NaN;
    const spread = Number.isFinite(rawSpread) && rawSpread >= 0 ? (precision !== undefined ? Number(rawSpread.toFixed(precision)) : rawSpread) : NaN;
    return {
      kind: "tick",
      price,
      time: normalizeEpochSeconds(epoch),
      ...(symbol ? { symbol } : {}),
      ...(twoSided ? { bid, ask } : {}),
      ...(Number.isFinite(spread) && spread >= 0 ? { spread } : {}),
      ...(precision !== undefined ? { precision } : {}),
      basis: "mid",
    };
  }
  return null;
}

export interface DerivCandleRow {
  epoch: number;
  open: number;
  high: number;
  low: number;
  close: number;
}

/** Parse a `ticks_history` response with `style: "candles"`. */
export function parseDerivCandlesResponse(raw: unknown): Candle[] {
  if (!isRecord(raw)) return [];
  const rows = Array.isArray(raw.candles) ? raw.candles : [];
  const out: Candle[] = [];
  for (const row of rows) {
    if (!isRecord(row)) continue;
    const time = num(row.epoch);
    const open = num(row.open);
    const high = num(row.high);
    const low = num(row.low);
    const close = num(row.close);
    if (![time, open, high, low, close].every(Number.isFinite)) continue;
    out.push({
      time: Math.floor(time),
      open,
      high,
      low,
      close,
      volume: 0,
      volumeAvailable: false,
      source: "deriv",
    });
  }
  out.sort((a, b) => a.time - b.time);
  return out;
}

/** Parse a `ticks_history` response with `style: "ticks"`. */
export function parseDerivTickHistoryResponse(raw: unknown): Tick[] {
  if (!isRecord(raw) || !isRecord(raw.history)) return [];
  const prices = Array.isArray(raw.history.prices) ? raw.history.prices : [];
  const times = Array.isArray(raw.history.times) ? raw.history.times : [];
  const out: Tick[] = [];
  const n = Math.min(prices.length, times.length);
  for (let i = 0; i < n; i++) {
    const price = num(prices[i]);
    const time = num(times[i]);
    if (!Number.isFinite(price) || !Number.isFinite(time)) continue;
    out.push({ time: Math.floor(time), price });
  }
  out.sort((a, b) => a.time - b.time);
  return out;
}

// ---------------------------------------------------------------------------
// Server-Sent Events parsing (client stream transport)
// ---------------------------------------------------------------------------

export interface SseEvent {
  event: string;
  data: string;
}

/** Parse complete SSE blocks out of a text buffer; returns parsed events and the trailing partial block. */
export function parseSseChunk(buffer: string): { events: SseEvent[]; rest: string } {
  const normalized = buffer.replace(/\r\n/g, "\n");
  const parts = normalized.split("\n\n");
  const rest = parts.pop() ?? "";
  const events: SseEvent[] = [];
  for (const block of parts) {
    if (!block.trim()) continue;
    let event = "message";
    const dataLines: string[] = [];
    for (const line of block.split("\n")) {
      if (line.startsWith(":")) continue;
      if (line.startsWith("event:")) event = line.slice(6).trim();
      else if (line.startsWith("data:")) dataLines.push(line.slice(5).trimStart());
    }
    if (dataLines.length > 0) events.push({ event, data: dataLines.join("\n") });
  }
  return { events, rest };
}
