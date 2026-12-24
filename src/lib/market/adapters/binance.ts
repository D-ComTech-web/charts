import type { Candle, Instrument, ProviderId, Quote, Timeframe } from "../../types";
import { timeframeSeconds } from "../../types";
import { cached } from "../cache";
import { aggregateCandles } from "../aggregate";
import { PROVIDER_CAPABILITIES, providerSupportsStreaming, providerSupportsTimeframe } from "../capabilities";
import { MarketStreamConnection } from "../connection";
import { fetchJson, toNumber as num } from "../fetch";
import { instrumentsForProvider, normalizeInstrumentSymbol, searchInstruments } from "../instruments";
import { MarketDataError, type MarketProvider, type ProviderStreamHandlers, type ProviderSubscription } from "../provider-types";
import { parseBinanceKlineMessage } from "../stream-parse";
import { createSocketTransport, socketFactoryOrDefault } from "../ws";

export const BINANCE_INTERVAL: Record<Timeframe, string> = {
  "1m": "1m",
  "2m": "1m",
  "3m": "3m",
  "5m": "5m",
  "10m": "5m",
  "15m": "15m",
  "30m": "30m",
  "45m": "15m",
  "1h": "1h",
  "2h": "2h",
  "3h": "1h",
  "4h": "4h",
  "6h": "6h",
  "8h": "8h",
  "12h": "12h",
  "1d": "1d",
  "2d": "1d",
  "3d": "3d",
  "1w": "1w",
  "1M": "1M",
};

/** Binance has no native interval for these; aggregate the base klines instead. */
const BINANCE_AGG_FACTOR: Partial<Record<Timeframe, number>> = {
  "2m": 2,
  "10m": 2,
  "45m": 3,
  "3h": 3,
  "2d": 2,
};

const BINANCE_REST_BASES = ["https://data-api.binance.vision", "https://api.binance.com"];
export const BINANCE_WS_HOSTS = ["wss://stream.binance.com:9443", "wss://data-stream.binance.vision"];

export function binanceKlineStreamUrl(symbol: string, timeframe: Timeframe, hostIndex = 0): string {
  const host = BINANCE_WS_HOSTS[hostIndex % BINANCE_WS_HOSTS.length];
  return `${host}/ws/${symbol.toLowerCase()}@kline_${BINANCE_INTERVAL[timeframe]}`;
}

export function binanceMiniTickerStreamUrl(symbols: string[], hostIndex = 0): string | null {
  const streams = symbols.map((s) => `${s.toLowerCase()}@miniTicker`).join("/");
  if (!streams) return null;
  const host = BINANCE_WS_HOSTS[hostIndex % BINANCE_WS_HOSTS.length];
  return `${host}/stream?streams=${streams}`;
}

async function binanceGet(path: string, signal?: AbortSignal): Promise<unknown> {
  let lastErr: unknown;
  for (const base of BINANCE_REST_BASES) {
    try {
      return await fetchJson(`${base}${path}`, { signal });
    } catch (e) {
      lastErr = e;
    }
  }
  const message = lastErr instanceof Error ? lastErr.message : "network error";
  throw new MarketDataError("binance", `Binance request failed (${message}).`, { code: "network_error", cause: lastErr });
}

function parseKlines(raw: unknown, symbol: string): Candle[] {
  if (!Array.isArray(raw)) throw new MarketDataError("binance", "Unexpected Binance klines response.");
  const out: Candle[] = [];
  for (const row of raw) {
    if (!Array.isArray(row)) continue;
    const time = Math.floor(num(row[0]) / 1000);
    const open = num(row[1]);
    const high = num(row[2]);
    const low = num(row[3]);
    const close = num(row[4]);
    const volume = num(row[5]);
    if (![time, open, high, low, close, volume].every(Number.isFinite)) continue;
    out.push({ time, open, high, low, close, volume, volumeAvailable: true, source: "binance" });
  }
  if (out.length === 0) throw new MarketDataError("binance", `No candles returned for ${symbol}.`, { code: "no_data" });
  return out;
}

function parseTicker(t: Record<string, unknown>, symbol: string): Quote | null {
  const price = num(t.lastPrice);
  if (!Number.isFinite(price)) return null;
  return {
    symbol,
    provider: "binance",
    price,
    changePercent: num(t.priceChangePercent) || 0,
    change: num(t.priceChange) || 0,
    high: num(t.highPrice),
    low: num(t.lowPrice),
    volume: num(t.quoteVolume),
    time: Math.floor((num(t.closeTime) || Date.now()) / 1000),
    status: "live",
    changeAvailable: Number.isFinite(num(t.priceChangePercent)),
  };
}

function clampLimit(limit: number | undefined, fallback = 500): number {
  const n = Math.round(limit ?? fallback);
  return Math.min(1000, Math.max(20, Number.isFinite(n) ? n : fallback));
}

const cachedBinanceQuote = (sym: string) =>
  cached(`binance:quote:${sym}`, 4000, async () => {
    const raw = (await binanceGet(`/api/v3/ticker/24hr?symbol=${encodeURIComponent(sym)}`)) as Record<string, unknown>;
    const q = raw && typeof raw === "object" ? parseTicker(raw, sym) : null;
    if (!q) throw new MarketDataError("binance", `No ticker data for ${sym}.`, { code: "no_data" });
    return q;
  });

export const binanceProvider: MarketProvider = {
  id: "binance",
  label: "Binance",
  dataStatus: "live",
  capabilities: PROVIDER_CAPABILITIES.binance,
  isConfigured: () => true,
  missingEnv: () => [],
  normalizeSymbol: (symbol) => normalizeInstrumentSymbol("binance", symbol),

  async getCandles(symbol, timeframe, limit) {
    const sym = normalizeInstrumentSymbol("binance", symbol);
    if (!providerSupportsTimeframe("binance", timeframe)) {
      throw new MarketDataError("binance", `Binance does not support the ${timeframe} timeframe.`, { code: "unsupported_timeframe" });
    }
    const lim = clampLimit(limit);
    return cached(`binance:candles:${sym}:${timeframe}:${lim}`, 5000, async () => {
      const factor = BINANCE_AGG_FACTOR[timeframe] ?? 1;
      const requestLimit = factor > 1 ? Math.min(1000, lim * factor) : lim;
      const path = `/api/v3/klines?symbol=${encodeURIComponent(sym)}&interval=${BINANCE_INTERVAL[timeframe]}&limit=${requestLimit}`;
      const raw = await binanceGet(path);
      const base = parseKlines(raw, sym);
      if (factor <= 1) return base;
      return aggregateCandles(base, timeframeSeconds(timeframe)).slice(-lim);
    });
  },

  async getQuote(symbol) {
    return cachedBinanceQuote(normalizeInstrumentSymbol("binance", symbol));
  },

  async getQuotes(symbols) {
    const syms = [...new Set(symbols.map((s) => normalizeInstrumentSymbol("binance", s)))];
    if (syms.length === 0) return [];
    return cached(`binance:quotes:${syms.slice().sort().join(",")}`, 4000, async () => {
      const encoded = encodeURIComponent(JSON.stringify(syms));
      try {
        const raw = await binanceGet(`/api/v3/ticker/24hr?symbols=${encoded}`);
        if (!Array.isArray(raw)) throw new Error("not an array");
        const bySymbol = new Map<string, Quote>();
        for (const item of raw) {
          if (!item || typeof item !== "object") continue;
          const rec = item as Record<string, unknown>;
          const sym = typeof rec.symbol === "string" ? rec.symbol : "";
          const q = parseTicker(rec, sym);
          if (sym && q) bySymbol.set(sym, q);
        }
        return syms.map((s) => bySymbol.get(s)).filter((q): q is Quote => q !== undefined);
      } catch (e) {
        if (e instanceof MarketDataError && e.code === "network_error") throw e;
        const settled = await Promise.allSettled(syms.map((s) => cachedBinanceQuote(s)));
        const quotes = settled.filter((r): r is PromiseFulfilledResult<Quote> => r.status === "fulfilled").map((r) => r.value);
        if (quotes.length === 0) throw new MarketDataError("binance", "Binance batch quote request failed.", { code: "provider_error" });
        return quotes;
      }
    });
  },

  async searchSymbols(query, limit = 20) {
    return searchInstruments("binance", query, limit);
  },

  subscribe(symbol, timeframe, handlers: ProviderStreamHandlers): ProviderSubscription {
    const sym = normalizeInstrumentSymbol("binance", symbol);
    if (!providerSupportsStreaming("binance", timeframe)) {
      throw new MarketDataError("binance", `Binance streaming does not support ${timeframe}.`, { code: "unsupported_timeframe" });
    }
    const factory = socketFactoryOrDefault(handlers.socketFactory);
    let hostIndex = 0;
    const connection = new MarketStreamConnection({
      connect: (h) =>
        createSocketTransport(binanceKlineStreamUrl(sym, timeframe, hostIndex++), factory, {
          onOpen: h.onOpen,
          onMessage: h.onMessage,
          onError: h.onError,
          onClose: h.onClose,
        }),
      onMessage: (data) => {
        const parsed = parseBinanceKlineMessage(data);
        if (parsed?.kind === "candle") handlers.onCandle?.(parsed.candle, { closed: parsed.closed });
        else if (parsed?.kind === "error") handlers.onStateChange?.({
          state: "reconnecting",
          attempts: 1,
          lastMessageAt: null,
          lastError: parsed.message,
          openedAt: null,
          pollingOk: false,
        });
      },
      onStateChange: handlers.onStateChange,
      heartbeatMs: 5000,
      staleAfterMs: Math.max(20_000, Math.min(120_000, timeframeSeconds(timeframe) * 1000)),
      baseDelayMs: 1000,
      maxDelayMs: 30_000,
      maxAttempts: 6,
    });
    connection.start();
    return { close: () => connection.stop() };
  },
};

export function binanceCatalogInstruments(): Instrument[] {
  return instrumentsForProvider("binance");
}

export const binanceProviderId: ProviderId = "binance";
