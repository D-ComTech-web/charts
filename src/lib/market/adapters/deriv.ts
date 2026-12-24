import type { Candle, Instrument, Quote, Tick, Timeframe } from "../../types";
import { aggregateCalendar } from "../aggregate";
import { cached } from "../cache";
import { PROVIDER_CAPABILITIES, providerSupportsTimeframe } from "../capabilities";
import { isProviderConfigured, missingEnvForProvider, notConfiguredMessage, readEnv } from "../config";
import { MarketStreamConnection } from "../connection";
import { toNumber as num } from "../fetch";
import { instrumentsForProvider, normalizeInstrumentSymbol } from "../instruments";
import { MarketDataError, type MarketProvider, type ProviderStreamHandlers, type ProviderSubscription, type WebSocketFactory } from "../provider-types";
import { ProviderRateLimitError, ProviderRateLimiter } from "../rate-limit";
import { parseDerivCandlesResponse, parseDerivMessage, parseDerivTickHistoryResponse } from "../stream-parse";
import { createSocketTransport, socketFactoryOrDefault } from "../ws";

const DEFAULT_DERIV_WS = "wss://ws.derivws.com/websockets/v3";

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

function appId(): string | undefined {
  return readEnv(undefined, "DERIV_APP_ID");
}

export function derivWsUrl(id: string): string {
  const base = readEnv(undefined, "DERIV_WS_URL") ?? DEFAULT_DERIV_WS;
  return `${base}${base.includes("?") ? "&" : "?"}app_id=${encodeURIComponent(id)}`;
}

function assertAppId(): string {
  const id = appId();
  if (id) return id;
  const missing = missingEnvForProvider("deriv", { DERIV_APP_ID: undefined });
  throw new MarketDataError("deriv", notConfiguredMessage("deriv", "Deriv", missing), { code: "not_configured", missingEnv: missing });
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
  const id = assertAppId();
  const url = derivWsUrl(id);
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
          if (rec.tick || rec.candles || rec.history || rec.active_symbols) finish(null, rec as T);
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

function parseTickMessage(raw: unknown): { price: number; time: number } | null {
  if (!raw || typeof raw !== "object") return null;
  const tick = (raw as { tick?: Record<string, unknown> }).tick;
  if (!tick || typeof tick !== "object") return null;
  const quote = num(tick.quote);
  const bid = num(tick.bid);
  const ask = num(tick.ask);
  const price = Number.isFinite(quote) ? quote : Number.isFinite(bid) && Number.isFinite(ask) ? (bid + ask) / 2 : NaN;
  const epoch = num(tick.epoch);
  if (!Number.isFinite(price) || price <= 0) return null;
  return { price, time: Number.isFinite(epoch) ? Math.floor(epoch) : Math.floor(Date.now() / 1000) };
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
  return candles;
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
  };
}

function mapDerivSymbol(rec: Record<string, unknown>): Instrument | null {
  const symbol = typeof rec.symbol === "string" ? rec.symbol : "";
  if (!symbol) return null;
  const display = typeof rec.display_name === "string" && rec.display_name ? rec.display_name : symbol;
  return {
    symbol,
    display,
    name: typeof rec.display_name === "string" && rec.display_name ? rec.display_name : symbol,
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
  isConfigured: (env) => isProviderConfigured("deriv", env),
  missingEnv: (env) => missingEnvForProvider("deriv", env),
  normalizeSymbol: (symbol) => normalizeInstrumentSymbol("deriv", symbol),

  async getCandles(symbol, timeframe, limit) {
    const sym = normalizeInstrumentSymbol("deriv", symbol);
    assertAppId();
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
        return aggregated;
      }
      const granularity = DERIV_GRANULARITY[timeframe]!;
      return derivCandlesRaw(sym, timeframe, lim, granularity);
    });
  },

  async getQuote(symbol) {
    const sym = normalizeInstrumentSymbol("deriv", symbol);
    assertAppId();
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
    assertAppId();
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
    if (!isProviderConfigured("deriv")) {
      const catalog = instrumentsForProvider("deriv");
      if (!q) return catalog.slice(0, limit);
      return catalog.filter((i) => i.symbol.toLowerCase().includes(q) || i.name.toLowerCase().includes(q) || i.display.toLowerCase().includes(q)).slice(0, limit);
    }
    return cached(`deriv:active_symbols:${limit}:${q}`, 600_000, async () => {
      const raw = await derivRequest<{ active_symbols?: unknown[] }>({ active_symbols: "brief", product_type: "basic" });
      const rows = Array.isArray(raw.active_symbols) ? raw.active_symbols : [];
      const out: Instrument[] = [];
      for (const row of rows) {
        if (!row || typeof row !== "object") continue;
        const rec = row as Record<string, unknown>;
        const market = typeof rec.market === "string" ? rec.market.toLowerCase() : "";
        const submarket = typeof rec.submarket === "string" ? rec.submarket.toLowerCase() : "";
        if (market !== "synthetic_index" && !submarket.includes("synthetic") && !submarket.includes("random")) continue;
        const inst = mapDerivSymbol(rec);
        if (!inst) continue;
        if (q && !inst.symbol.toLowerCase().includes(q) && !inst.name.toLowerCase().includes(q)) continue;
        out.push(inst);
        if (out.length >= limit) break;
      }
      return out;
    });
  },

  subscribe(symbol, timeframe, handlers: ProviderStreamHandlers): ProviderSubscription {
    const id = assertAppId();
    const sym = normalizeInstrumentSymbol("deriv", symbol);
    const granularity = DERIV_GRANULARITY[timeframe];
    if (!granularity) {
      throw new MarketDataError("deriv", `Deriv live streaming does not support ${timeframe}.`, { code: "unsupported_timeframe" });
    }
    const factory = socketFactoryOrDefault(handlers.socketFactory);
    const url = derivWsUrl(id);
    let transport: { send(data: string): void; close(): void } | null = null;
    const connection = new MarketStreamConnection({
      connect: (h) => {
        let created: { send(data: string): void; close(): void } | null = null;
        created = createSocketTransport(url, factory, {
          onOpen: () => {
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
        else if (parsed?.kind === "tick") handlers.onTick?.({ price: parsed.price, time: parsed.time });
        else if (parsed?.kind === "error") {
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
