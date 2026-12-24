import type { AssetClass, Candle, Instrument, Quote, Timeframe } from "../../types";
import { timeframeSeconds } from "../../types";
import { aggregateCandles } from "../aggregate";
import { cached } from "../cache";
import { PROVIDER_CAPABILITIES, providerSupportsStreaming, providerSupportsTimeframe } from "../capabilities";
import { isProviderConfigured, missingEnvForProvider, notConfiguredMessage, readEnv } from "../config";
import { MarketStreamConnection } from "../connection";
import { fetchJson, toNumber as num } from "../fetch";
import { instrumentsForProvider, normalizeInstrumentSymbol } from "../instruments";
import { MarketDataError, type MarketProvider, type ProviderStreamHandlers, type ProviderSubscription } from "../provider-types";
import { ProviderRateLimitError, ProviderRateLimiter } from "../rate-limit";
import { parseTwelveDataMessage } from "../stream-parse";
import { createSocketTransport, socketFactoryOrDefault } from "../ws";

const TWELVE_BASE = "https://api.twelvedata.com";
const TWELVE_WS_BASE = "wss://ws.twelvedata.com/v1/quotes/price";

export const TWELVE_INTERVAL: Record<Timeframe, string> = {
  "1m": "1min",
  "2m": "1min",
  "3m": "1min",
  "5m": "5min",
  "10m": "5min",
  "15m": "15min",
  "30m": "30min",
  "45m": "15min",
  "1h": "1h",
  "2h": "2h",
  "3h": "1h",
  "4h": "4h",
  "6h": "1h",
  "8h": "1h",
  "12h": "1h",
  "1d": "1day",
  "2d": "1day",
  "3d": "1day",
  "1w": "1week",
  "1M": "1month",
};

/** Twelve Data has no native interval for these; aggregate the base series instead. */
const TWELVE_AGG_FACTOR: Partial<Record<Timeframe, number>> = {
  "2m": 2,
  "3m": 3,
  "10m": 2,
  "45m": 3,
  "3h": 3,
  "6h": 6,
  "8h": 8,
  "12h": 12,
  "2d": 2,
  "3d": 3,
};

function apiKey(): string | undefined {
  return readEnv(undefined, "TWELVE_DATA_API_KEY");
}

function configuredRpm(): number {
  const raw = Number(readEnv(undefined, "TWELVE_DATA_RPM") ?? "8");
  return Number.isFinite(raw) && raw >= 1 ? Math.min(1200, Math.floor(raw)) : 8;
}

let limiter: ProviderRateLimiter | null = null;
let limiterKey = "";
function limiterFor(): ProviderRateLimiter {
  const key = `${apiKey() ?? ""}:${configuredRpm()}`;
  if (!limiter || limiterKey !== key) {
    limiter = new ProviderRateLimiter({ requestsPerMinute: configuredRpm(), maxWaitMs: 10_000 });
    limiterKey = key;
  }
  return limiter;
}

function assertConfigured(): string {
  const key = apiKey();
  if (key) return key;
  const missing = missingEnvForProvider("twelvedata", { TWELVE_DATA_API_KEY: undefined });
  throw new MarketDataError("twelvedata", notConfiguredMessage("twelvedata", "Twelve Data", missing), {
    code: "not_configured",
    missingEnv: missing,
  });
}

async function twelveFetch(path: string, params: Record<string, string>): Promise<unknown> {
  const key = assertConfigured();
  const q = new URLSearchParams({ ...params, apikey: key });
  try {
    const raw = await limiterFor().run(() => fetchJson(`${TWELVE_BASE}${path}?${q.toString()}`, { timeoutMs: 9000 }));
    if (raw && typeof raw === "object" && !Array.isArray(raw)) {
      const rec = raw as Record<string, unknown>;
      if (rec.status === "error" || (typeof rec.code === "number" && rec.code >= 400)) {
        const code = typeof rec.code === "number" ? rec.code : 0;
        const message = typeof rec.message === "string" ? rec.message : "Twelve Data request failed.";
        if (code === 429 || /limit|quota/i.test(message)) {
          throw new MarketDataError("twelvedata", `Twelve Data rate limit: ${message}`, { code: "rate_limited" });
        }
        throw new MarketDataError("twelvedata", `Twelve Data error${code ? ` (${code})` : ""}: ${message}`, { code: "provider_error" });
      }
    }
    return raw;
  } catch (e) {
    if (e instanceof MarketDataError) throw e;
    if (e instanceof ProviderRateLimitError) {
      throw new MarketDataError("twelvedata", e.message, { code: "rate_limited", retryAfterSec: Math.ceil(e.retryAfterMs / 1000) });
    }
    const status = (e as { status?: number } | null)?.status;
    if (status === 429) {
      throw new MarketDataError("twelvedata", "Twelve Data HTTP 429 rate limit reached.", { code: "rate_limited", cause: e });
    }
    throw new MarketDataError("twelvedata", `Twelve Data request failed (${e instanceof Error ? e.message : "network error"}).`, {
      code: "network_error",
      cause: e,
    });
  }
}

export function parseTwelveDateTime(value: unknown): number | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const s = value.trim();
  const iso = /^\d{4}-\d{2}-\d{2}$/.test(s) ? `${s}T00:00:00Z` : `${s.replace(" ", "T")}Z`;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? Math.floor(ms / 1000) : null;
}

function parseTimeSeries(raw: unknown, symbol: string, limit: number): Candle[] {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new MarketDataError("twelvedata", "Unexpected Twelve Data time_series response.");
  }
  const values = (raw as { values?: unknown }).values;
  if (!Array.isArray(values) || values.length === 0) {
    throw new MarketDataError("twelvedata", `No candles returned for ${symbol}.`, { code: "no_data" });
  }
  const out: Candle[] = [];
  for (const row of values) {
    if (!row || typeof row !== "object") continue;
    const rec = row as Record<string, unknown>;
    const time = parseTwelveDateTime(rec.datetime);
    const open = num(rec.open);
    const high = num(rec.high);
    const low = num(rec.low);
    const close = num(rec.close);
    if (time === null || ![open, high, low, close].every(Number.isFinite)) continue;
    const rawVolume = rec.volume;
    const volumeValue = rawVolume === undefined || rawVolume === null || rawVolume === "" ? NaN : num(rawVolume);
    const volumeAvailable = Number.isFinite(volumeValue);
    out.push({
      time,
      open,
      high,
      low,
      close,
      volume: volumeAvailable ? volumeValue : 0,
      volumeAvailable,
      source: "twelvedata",
    });
  }
  out.sort((a, b) => a.time - b.time);
  if (out.length === 0) throw new MarketDataError("twelvedata", `No valid candles returned for ${symbol}.`, { code: "no_data" });
  return out.slice(-limit);
}

function parseQuoteRecord(rec: Record<string, unknown>, symbol: string): Quote | null {
  const price = num(rec.close ?? rec.price);
  if (!Number.isFinite(price) || price <= 0) return null;
  const previous = num(rec.previous_close);
  const providedChange = num(rec.change);
  const providedPercent = num(rec.percent_change);
  const changeAvailable = Number.isFinite(providedChange) || Number.isFinite(providedPercent) || (Number.isFinite(previous) && previous > 0);
  const prev = Number.isFinite(previous) && previous > 0 ? previous : undefined;
  const change = Number.isFinite(providedChange) ? providedChange : prev !== undefined ? price - prev : 0;
  const changePercent = Number.isFinite(providedPercent)
    ? providedPercent
    : Number.isFinite(providedChange) && prev !== undefined
      ? (providedChange / prev) * 100
      : prev !== undefined
        ? ((price - prev) / prev) * 100
        : 0;
  const high = num(rec.high);
  const low = num(rec.low);
  const volume = num(rec.volume);
  const timestamp = num(rec.timestamp);
  const parsedTime = Number.isFinite(timestamp) ? Math.floor(timestamp) : parseTwelveDateTime(rec.datetime);
  return {
    symbol,
    provider: "twelvedata",
    price,
    change,
    changePercent,
    changeAvailable,
    high: Number.isFinite(high) ? high : undefined,
    low: Number.isFinite(low) ? low : undefined,
    volume: Number.isFinite(volume) ? volume : undefined,
    time: parsedTime ?? Math.floor(Date.now() / 1000),
    status: "live",
  };
}

function parseQuoteResponse(raw: unknown, requestedSymbols: string[]): Quote[] {
  if (!raw || typeof raw !== "object") return [];
  if (Array.isArray(raw)) {
    const out: Quote[] = [];
    for (const item of raw) {
      if (!item || typeof item !== "object") continue;
      const rec = item as Record<string, unknown>;
      const sym = typeof rec.symbol === "string" ? rec.symbol : "";
      const q = parseQuoteRecord(rec, sym || requestedSymbols[0] || "");
      if (q) out.push(q);
    }
    return out;
  }
  const rec = raw as Record<string, unknown>;
  if (typeof rec.symbol === "string" && (rec.close !== undefined || rec.price !== undefined || rec.previous_close !== undefined)) {
    const q = parseQuoteRecord(rec, rec.symbol);
    return q ? [q] : [];
  }
  const bySymbol = new Map<string, Quote>();
  for (const [key, value] of Object.entries(rec)) {
    if (!value || typeof value !== "object" || Array.isArray(value)) continue;
    const item = value as Record<string, unknown>;
    const sym = typeof item.symbol === "string" ? item.symbol : key;
    const q = parseQuoteRecord(item, sym);
    if (q) bySymbol.set(sym, q);
  }
  const out: Quote[] = [];
  for (const sym of requestedSymbols) {
    const hit = bySymbol.get(sym) ?? bySymbol.get(sym.toUpperCase());
    if (hit) out.push(hit);
  }
  if (out.length === 0 && bySymbol.size > 0) return [...bySymbol.values()];
  return out;
}

function mapInstrumentClass(type: string): AssetClass | null {
  const t = type.toLowerCase();
  // Twelve Data reports currency pairs as "Physical Currency".
  if (t.includes("forex") || t.includes("physical currency")) return "forex";
  if (t.includes("index")) return "indices";
  if (t.includes("commodit")) return "commodities";
  if (t.includes("etf") || t.includes("stock") || t.includes("equity")) return "stocks";
  return null;
}

function clampLimit(limit: number | undefined, fallback = 500): number {
  const n = Math.round(limit ?? fallback);
  return Math.min(5000, Math.max(20, Number.isFinite(n) ? n : fallback));
}

async function twelveQuote(symbol: string): Promise<Quote[]> {
  const raw = await twelveFetch("/quote", { symbol });
  return parseQuoteResponse(raw, [symbol]);
}

async function twelveQuotes(symbols: string[]): Promise<Quote[]> {
  if (symbols.length === 0) return [];
  if (symbols.length === 1) return twelveQuote(symbols[0]!);
  const raw = await twelveFetch("/quote", { symbol: symbols.join(",") });
  const parsed = parseQuoteResponse(raw, symbols);
  if (parsed.length > 0) return parsed;
  const settled = await Promise.allSettled(symbols.map((s) => twelveQuote(s)));
  return settled.filter((r): r is PromiseFulfilledResult<Quote[]> => r.status === "fulfilled").flatMap((r) => r.value);
}

export const twelveDataProvider: MarketProvider = {
  id: "twelvedata",
  label: "Twelve Data",
  dataStatus: "live",
  capabilities: PROVIDER_CAPABILITIES.twelvedata,
  isConfigured: (env) => isProviderConfigured("twelvedata", env),
  missingEnv: (env) => missingEnvForProvider("twelvedata", env),
  normalizeSymbol: (symbol) => normalizeInstrumentSymbol("twelvedata", symbol),

  async getCandles(symbol, timeframe, limit) {
    const sym = normalizeInstrumentSymbol("twelvedata", symbol);
    if (!providerSupportsTimeframe("twelvedata", timeframe)) {
      throw new MarketDataError("twelvedata", `Twelve Data does not support ${timeframe}.`, { code: "unsupported_timeframe" });
    }
    const lim = clampLimit(limit);
    const ttl = timeframe === "1m" || timeframe === "5m" ? 15_000 : timeframe === "1d" || timeframe === "1w" || timeframe === "1M" ? 60_000 : 25_000;
    return cached(`twelvedata:candles:${sym}:${timeframe}:${lim}`, ttl, async () => {
      const factor = TWELVE_AGG_FACTOR[timeframe] ?? 1;
      const raw = await twelveFetch("/time_series", {
        symbol: sym,
        interval: TWELVE_INTERVAL[timeframe],
        outputsize: String(factor > 1 ? Math.min(5000, lim * factor) : lim),
        timezone: "UTC",
        order: "asc",
      });
      const base = parseTimeSeries(raw, sym, factor > 1 ? Math.min(5000, lim * factor) : lim);
      if (factor <= 1) return base;
      return aggregateCandles(base, timeframeSeconds(timeframe)).slice(-lim);
    });
  },

  async getQuote(symbol) {
    const sym = normalizeInstrumentSymbol("twelvedata", symbol);
    return cached(`twelvedata:quote:${sym}`, 12_000, async () => {
      const quotes = await twelveQuote(sym);
      const q = quotes[0];
      if (!q) throw new MarketDataError("twelvedata", `No quote returned for ${sym}.`, { code: "no_data" });
      return q;
    });
  },

  async getQuotes(symbols) {
    const syms = [...new Set(symbols.map((s) => normalizeInstrumentSymbol("twelvedata", s)))];
    if (syms.length === 0) return [];
    return cached(`twelvedata:quotes:${syms.slice().sort().join(",")}`, 12_000, () => twelveQuotes(syms));
  },

  async searchSymbols(query, limit = 20) {
    const q = query.trim();
    const catalog = instrumentsForProvider("twelvedata");
    if (!q) return catalog.slice(0, limit);
    if (!isProviderConfigured("twelvedata")) {
      const needle = q.toLowerCase();
      return catalog
        .filter((i) => i.symbol.toLowerCase().includes(needle) || i.name.toLowerCase().includes(needle) || i.display.toLowerCase().includes(needle))
        .slice(0, limit);
    }
    return cached(`twelvedata:search:${q.toLowerCase()}:${limit}`, 300_000, async () => {
      const raw = await twelveFetch("/symbol_search", { symbol: q, outputsize: String(Math.min(50, limit)) });
      const data = raw && typeof raw === "object" && Array.isArray((raw as { data?: unknown }).data) ? ((raw as { data: unknown[] }).data) : [];
      const out: Instrument[] = [];
      for (const row of data) {
        if (!row || typeof row !== "object") continue;
        const rec = row as Record<string, unknown>;
        const sym = typeof rec.symbol === "string" ? rec.symbol : "";
        const type = typeof rec.instrument_type === "string" ? rec.instrument_type : "";
        const assetClass = mapInstrumentClass(type);
        if (!sym || !assetClass) continue;
        out.push({
          symbol: sym,
          display: sym,
          name: typeof rec.instrument_name === "string" ? rec.instrument_name : sym,
          provider: "twelvedata",
          assetClass,
          status: "live",
          exchange: typeof rec.exchange === "string" ? rec.exchange : typeof rec.mic_code === "string" ? rec.mic_code : undefined,
        });
        if (out.length >= limit) break;
      }
      return out;
    });
  },

  subscribe(symbol, timeframe, handlers: ProviderStreamHandlers): ProviderSubscription {
    const key = assertConfigured();
    const sym = normalizeInstrumentSymbol("twelvedata", symbol);
    if (!providerSupportsStreaming("twelvedata", timeframe)) {
      throw new MarketDataError("twelvedata", `Twelve Data streaming does not support ${timeframe}.`, { code: "unsupported_timeframe" });
    }
    const factory = socketFactoryOrDefault(handlers.socketFactory);
    const url = `${TWELVE_WS_BASE}?apikey=${encodeURIComponent(key)}`;
    let transport: { send(data: string): void; close(): void } | null = null;
    const connection = new MarketStreamConnection({
      connect: (h) => {
        let created: { send(data: string): void; close(): void } | null = null;
        created = createSocketTransport(url, factory, {
          onOpen: () => {
            created?.send(JSON.stringify({ action: "subscribe", params: { symbols: sym } }));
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
        const parsed = parseTwelveDataMessage(data);
        if (parsed?.kind === "tick") handlers.onTick?.({ price: parsed.price, time: parsed.time });
        else if (parsed?.kind === "error") {
          const snap = connection.getSnapshot();
          handlers.onStateChange?.({ ...snap, state: "offline", lastError: parsed.message });
          connection.stop();
        }
      },
      onStateChange: handlers.onStateChange,
      heartbeatMs: 10_000,
      staleAfterMs: 45_000,
      baseDelayMs: 1000,
      maxDelayMs: 30_000,
      maxAttempts: 6,
      onHeartbeat: () => {
        try {
          transport?.send(JSON.stringify({ action: "heartbeat" }));
        } catch {
          /* connection state machine handles transport failure */
        }
      },
    });
    connection.start();
    return { close: () => connection.stop() };
  },
};
