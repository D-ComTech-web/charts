import type { Candle, Instrument, Quote, Tick, Timeframe } from "../../types";
import { aggregateCalendar } from "../aggregate";
import { cached } from "../cache";
import { PROVIDER_CAPABILITIES, providerSupportsTimeframe } from "../capabilities";
import { readEnv } from "../config";
import { MarketStreamConnection } from "../connection";
import { toNumber as num } from "../fetch";
import { instrumentsForProvider, normalizeInstrumentSymbol } from "../instruments";
import { MarketDataError, type MarketProvider, type ProviderStreamHandlers, type ProviderSubscription, type WebSocketFactory } from "../provider-types";
import { ProviderRateLimitError, ProviderRateLimiter } from "../rate-limit";
import { annotateCandle } from "../normalize";
import { parseDerivCandlesResponse, parseDerivMessage, parseDerivTickHistoryResponse, type ParsedStreamMessage } from "../stream-parse";
import { createSocketTransport, socketFactoryOrDefault } from "../ws";

/** Official unauthenticated public market-data WebSocket (no app_id, OTP or query parameters). */
const DEFAULT_DERIV_WS = "wss://api.derivws.com/trading/v1/options/ws/public";

export const DERIV_GRANULARITY: Partial<Record<Timeframe, number>> = {
  "1m": 60,
  "5m": 300,
  "15m": 900,
  "30m": 1800,
  "1h": 3600,
  "2h": 7200,
  "4h": 14400,
  "1d": 86400,
};

/** DERIV_APP_ID is optional: only appended when DERIV_WS_URL overrides the base with a legacy endpoint. */
function appId(): string | undefined {
  return readEnv(undefined, "DERIV_APP_ID");
}

export function derivWsUrl(id?: string): string {
  const base = readEnv(undefined, "DERIV_WS_URL") ?? DEFAULT_DERIV_WS;
  if (!id) return base;
  return `${base}${base.includes("?") ? "&" : "?"}app_id=${encodeURIComponent(id)}`;
}

let limiter: ProviderRateLimiter | null = null;
function limiterFor(): ProviderRateLimiter {
  if (!limiter) limiter = new ProviderRateLimiter({ requestsPerMinute: 60, maxWaitMs: 10_000 });
  return limiter;
}

export interface DerivRequestOptions {
  socketFactory?: WebSocketFactory;
  timeoutMs?: number;
}

/** One request/response exchange over the Deriv WebSocket API (connection closed after the reply). */
export function derivRequest<T = Record<string, unknown>>(payload: Record<string, unknown>, options: DerivRequestOptions = {}): Promise<T> {
  const url = derivWsUrl(appId());
  const factory = socketFactoryOrDefault(options.socketFactory);
  const timeoutMs = options.timeoutMs ?? 10_000;
  return limiterFor().run(
    () =>
      new Promise<T>((resolve, reject) => {
        let settled = false;
        let socket: ReturnType<WebSocketFactory>;
        const timer = setTimeout(() => {
          finish(new MarketDataError("deriv", "Deriv request timed out.", { code: "network_error" }));
        }, timeoutMs);
        function finish(err: Error | null, value?: T): void {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          try {
            socket?.close();
          } catch {
            /* ignore */
          }
          if (err) reject(err);
          else resolve(value as T);
        }
        try {
          socket = factory(url);
        } catch (e) {
          const message = e instanceof Error ? e.message : "WebSocket unavailable";
          finish(new MarketDataError("deriv", `Deriv connection failed (${message}).`, { code: "network_error", cause: e }));
          return;
        }
        socket.onopen = () => {
          try {
            socket.send(JSON.stringify(payload));
          } catch (e) {
            finish(new MarketDataError("deriv", "Deriv request could not be sent.", { code: "network_error", cause: e }));
          }
        };
        socket.onerror = () => finish(new MarketDataError("deriv", "Deriv WebSocket connection failed.", { code: "network_error" }));
        socket.onclose = (event) => {
          if (!settled) {
            finish(
              new MarketDataError("deriv", `Deriv connection closed before a response${event?.code ? ` (${event.code})` : ""}.`, {
                code: "network_error",
              }),
            );
          }
        };
        socket.onmessage = (event) => {
          let data: unknown = event.data;
          if (typeof data === "string") {
            try {
              data = JSON.parse(data);
            } catch {
              return;
            }
          }
          if (!data || typeof data !== "object") return;
          const rec = data as Record<string, unknown>;
          if (rec.error && typeof rec.error === "object") {
            const err = rec.error as Record<string, unknown>;
            const message = typeof err.message === "string" ? err.message : "Deriv API error";
            const code = typeof err.code === "string" ? err.code : "";
            finish(
              new MarketDataError("deriv", `Deriv API: ${message}`, {
                code: code === "RateLimit" ? "rate_limited" : "provider_error",
              }),
            );
            return;
          }
          if (rec.tick || rec.candles || rec.history || rec.active_symbols || rec.ohlc) finish(null, rec as T);
        };
      }),
  ).catch((e) => {
    if (e instanceof MarketDataError) throw e;
    if (e instanceof ProviderRateLimitError) {
      throw new MarketDataError("deriv", e.message, { code: "rate_limited", retryAfterSec: Math.ceil(e.retryAfterMs / 1000) });
    }
    throw new MarketDataError("deriv", `Deriv request failed (${e instanceof Error ? e.message : "unknown error"}).`, { cause: e });
  });
}

function clampLimit(limit: number | undefined, fallback = 500): number {
  const n = Math.round(limit ?? fallback);
  return Math.min(5000, Math.max(20, Number.isFinite(n) ? n : fallback));
}

function parseTickMessage(raw: unknown): Extract<ParsedStreamMessage, { kind: "tick" }> | null {
  const parsed = parseDerivMessage(raw);
  return parsed?.kind === "tick" ? parsed : null;
}

async function derivCandlesRaw(symbol: string, timeframe: Timeframe, limit: number, granularity: number): Promise<Candle[]> {
  const raw = await derivRequest({
    ticks_history: symbol,
    adjust_start_time: 1,
    count: granularity === 86400 && (timeframe === "1w" || timeframe === "1M") ? Math.min(5000, limit * (timeframe === "1w" ? 8 : 31)) : limit,
    end: "latest",
    start: 1,
    style: "candles",
    granularity,
  });
  const candles = parseDerivCandlesResponse(raw);
  if (candles.length === 0) throw new MarketDataError("deriv", `No candles returned for ${symbol}.`, { code: "no_data" });
  const receivedAt = Date.now();
  return candles.map((c) => annotateCandle(c, { provider: "deriv", symbol, timeframe, basis: "mid", receivedAt }));
}

async function derivQuoteRaw(symbol: string): Promise<Quote> {
  const [tickRaw, dailyRaw] = await Promise.all([
    derivRequest<{ tick?: Record<string, unknown> }>({ ticks: symbol }),
    derivRequest({ ticks_history: symbol, style: "candles", granularity: 86400, count: 3, end: "latest" }).catch(() => null),
  ]);
  const tick = parseTickMessage(tickRaw);
  if (!tick) throw new MarketDataError("deriv", `No tick data for ${symbol}.`, { code: "no_data" });
  const daily = dailyRaw ? parseDerivCandlesResponse(dailyRaw) : [];
  const lastDaily = daily[daily.length - 1];
  const prevDaily = daily.length >= 2 ? daily[daily.length - 2] : undefined;
  const prev = prevDaily?.close;
  const changeAvailable = prev !== undefined && Number.isFinite(prev) && prev > 0;
  const change = changeAvailable ? tick.price - prev : 0;
  return {
    symbol,
    provider: "deriv",
    price: tick.price,
    change,
    changePercent: changeAvailable && prev ? (change / prev) * 100 : 0,
    changeAvailable,
    high: lastDaily ? Math.max(lastDaily.high, tick.price) : undefined,
    low: lastDaily ? Math.min(lastDaily.low, tick.price) : undefined,
    time: tick.time,
    status: "live",
    mid: tick.price,
    ...(tick.bid !== undefined ? { bid: tick.bid } : {}),
    ...(tick.ask !== undefined ? { ask: tick.ask } : {}),
    ...(tick.spread !== undefined ? { spread: tick.spread } : {}),
    ...(tick.precision !== undefined ? { precision: tick.precision } : {}),
    basis: "mid",
  };
}

/**
 * The public market-data endpoint returns brief symbols as `underlying_symbol` /
 * `underlying_symbol_name`; the legacy endpoint used `symbol` / `display_name`. Support both.
 */
function mapDerivSymbol(rec: Record<string, unknown>): Instrument | null {
  const symbol =
    (typeof rec.underlying_symbol === "string" && rec.underlying_symbol) ||
    (typeof rec.symbol === "string" && rec.symbol) ||
    "";
  if (!symbol) return null;
  const name =
    (typeof rec.underlying_symbol_name === "string" && rec.underlying_symbol_name) ||
    (typeof rec.display_name === "string" && rec.display_name) ||
    symbol;
  return {
    symbol,
    display: name,
    name,
    provider: "deriv",
    assetClass: "synthetic",
    status: "live",
    exchange: "Deriv Synthetic",
  };
}

export const derivProvider: MarketProvider = {
  id: "deriv",
  label: "Deriv",
  dataStatus: "live",
  capabilities: PROVIDER_CAPABILITIES.deriv,
  isConfigured: () => true,
  missingEnv: () => [],
  normalizeSymbol: (symbol) => normalizeInstrumentSymbol("deriv", symbol),

  async getCandles(symbol, timeframe, limit) {
    const sym = normalizeInstrumentSymbol("deriv", symbol);
    if (!providerSupportsTimeframe("deriv", timeframe)) {
      throw new MarketDataError("deriv", `Deriv does not support ${timeframe}.`, { code: "unsupported_timeframe" });
    }
    const lim = clampLimit(limit);
    const ttl = timeframe === "1m" || timeframe === "5m" ? 8000 : 20_000;
    return cached(`deriv:candles:${sym}:${timeframe}:${lim}`, ttl, async () => {
      if (timeframe === "1w" || timeframe === "1M") {
        const daily = await derivCandlesRaw(sym, timeframe, lim, 86400);
        const aggregated = aggregateCalendar(daily, timeframe === "1w" ? "week" : "month", "UTC").slice(-lim);
        if (aggregated.length === 0) throw new MarketDataError("deriv", `No candles returned for ${sym}.`, { code: "no_data" });
        const receivedAt = Date.now();
        return aggregated.map((c) => annotateCandle(c, { provider: "deriv", symbol: sym, timeframe, basis: "mid", receivedAt }));
      }
      const granularity = DERIV_GRANULARITY[timeframe]!;
      return derivCandlesRaw(sym, timeframe, lim, granularity);
    });
  },

  async getQuote(symbol) {
    const sym = normalizeInstrumentSymbol("deriv", symbol);
    return cached(`deriv:quote:${sym}`, 5000, () => derivQuoteRaw(sym));
  },

  async getQuotes(symbols) {
    const syms = [...new Set(symbols.map((s) => normalizeInstrumentSymbol("deriv", s)))];
    if (syms.length === 0) return [];
    const settled = await Promise.allSettled(syms.map((s) => cached(`deriv:quote:${s}`, 5000, () => derivQuoteRaw(s))));
    const quotes = settled.filter((r): r is PromiseFulfilledResult<Quote> => r.status === "fulfilled").map((r) => r.value);
    if (quotes.length === 0 && syms.length > 0) {
      const firstError = settled.find((r): r is PromiseRejectedResult => r.status === "rejected")?.reason;
      throw firstError instanceof MarketDataError ? firstError : new MarketDataError("deriv", "Deriv quote request failed.");
    }
    return quotes;
  },

  async getTickHistory(symbol, count) {
    const sym = normalizeInstrumentSymbol("deriv", symbol);
    const lim = Math.min(5000, Math.max(1, Math.round(count || 100)));
    return cached(`deriv:ticks:${sym}:${lim}`, 10_000, async (): Promise<Tick[]> => {
      const raw = await derivRequest({ ticks_history: sym, style: "ticks", count: lim, end: "latest" });
      const ticks = parseDerivTickHistoryResponse(raw);
      if (ticks.length === 0) throw new MarketDataError("deriv", `No tick history returned for ${sym}.`, { code: "no_data" });
      return ticks;
    });
  },

  async searchSymbols(query, limit = 20) {
    const q = query.trim().toLowerCase();
    const catalog = instrumentsForProvider("deriv");
    const fromCatalog = () => {
      if (!q) return catalog.slice(0, limit);
      return catalog.filter((i) => i.symbol.toLowerCase().includes(q) || i.name.toLowerCase().includes(q) || i.display.toLowerCase().includes(q)).slice(0, limit);
    };
    try {
      return await cached(`deriv:active_symbols:v2:${limit}:${q}`, 600_000, async () => {
        // The public market-data endpoint rejects product_type; only active_symbols is sent.
        const raw = await derivRequest<{ active_symbols?: unknown[] }>({ active_symbols: "brief" });
        const rows = Array.isArray(raw.active_symbols) ? raw.active_symbols : [];
        const out: Instrument[] = [];
        for (const row of rows) {
          if (!row || typeof row !== "object") continue;
          const rec = row as Record<string, unknown>;
          const market = typeof rec.market === "string" ? rec.market.toLowerCase() : "";
          const submarket = typeof rec.submarket === "string" ? rec.submarket.toLowerCase() : "";
          if (market !== "synthetic_index" && !submarket.includes("synthetic") && !submarket.includes("random") && !submarket.includes("crash") && !submarket.includes("jump") && !submarket.includes("step")) continue;
          const inst = mapDerivSymbol(rec);
          if (!inst) continue;
          if (q && !inst.symbol.toLowerCase().includes(q) && !inst.name.toLowerCase().includes(q)) continue;
          out.push(inst);
          if (out.length >= limit) break;
        }
        return out.length > 0 ? out : fromCatalog();
      });
    } catch (e) {
      if (e instanceof MarketDataError && e.code === "rate_limited") throw e;
      return fromCatalog();
    }
  },

  subscribe(symbol, timeframe, handlers: ProviderStreamHandlers): ProviderSubscription {
    const sym = normalizeInstrumentSymbol("deriv", symbol);
    const granularity = DERIV_GRANULARITY[timeframe];
    if (!granularity) {
      throw new MarketDataError("deriv", `Deriv live streaming does not support ${timeframe}.`, { code: "unsupported_timeframe" });
    }
    const factory = socketFactoryOrDefault(handlers.socketFactory);
    const url = derivWsUrl(appId());
    let transport: { send(data: string): void; close(): void } | null = null;
    const connection = new MarketStreamConnection({
      connect: (h) => {
        let created: { send(data: string): void; close(): void } | null = null;
        created = createSocketTransport(url, factory, {
          onOpen: () => {
            // Candle subscription drives the chart bar; the tick subscription adds live bid/ask.
            created?.send(
              JSON.stringify({
                ticks_history: sym,
                style: "candles",
                granularity,
                end: "latest",
                count: 2,
                subscribe: 1,
              }),
            );
            created?.send(JSON.stringify({ ticks: sym, subscribe: 1 }));
            h.onOpen();
          },
          onMessage: h.onMessage,
          onError: h.onError,
          onClose: h.onClose,
        });
        transport = created;
        return created;
      },
      onMessage: (data) => {
        const parsed = parseDerivMessage(data);
        if (parsed?.kind === "candle") handlers.onCandle?.(parsed.candle, { closed: parsed.closed });
        else if (parsed?.kind === "tick") {
          handlers.onTick?.({
            time: parsed.time,
            price: parsed.price,
            provider: "deriv",
            symbol: sym,
            ...(parsed.bid !== undefined ? { bid: parsed.bid } : {}),
            ...(parsed.ask !== undefined ? { ask: parsed.ask } : {}),
            mid: parsed.price,
            ...(parsed.spread !== undefined ? { spread: parsed.spread } : {}),
            ...(parsed.precision !== undefined ? { precision: parsed.precision } : {}),
            basis: "mid",
            providerTimestampMs: parsed.time * 1000,
            receivedAt: Date.now(),
          });
        } else if (parsed?.kind === "error") {
          const snap = connection.getSnapshot();
          handlers.onStateChange?.({ ...snap, state: "offline", lastError: parsed.message });
          connection.stop();
        }
      },
      onStateChange: handlers.onStateChange,
      heartbeatMs: 5000,
      staleAfterMs: Math.min(120_000, Math.max(30_000, granularity * 1000 * 2)),
      baseDelayMs: 1000,
      maxDelayMs: 30_000,
      maxAttempts: 6,
      onHeartbeat: () => {
        try {
          transport?.send(JSON.stringify({ ping: 1 }));
        } catch {
          /* state machine handles failures */
        }
      },
    });
    connection.start();
    return { close: () => connection.stop() };
  },
};
