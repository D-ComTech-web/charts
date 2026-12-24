import type { AssetClass, Candle, Instrument, PriceBasis, Quote, Timeframe } from "../../types";
import { timeframeSeconds } from "../../types";
import { aggregateCandles } from "../aggregate";
import { cached } from "../cache";
import { PROVIDER_CAPABILITIES } from "../capabilities";
import { missingEnvForProvider, notConfiguredMessage, oandaConfig, oandaEnvironment, readEnv, type OandaConfig } from "../config";
import { MarketStreamConnection, type ConnectionSnapshot } from "../connection";
import { fetchJson, toNumber as num } from "../fetch";
import { createHttpLineTransport } from "../http-stream";
import { instrumentsForProvider, normalizeInstrumentSymbol } from "../instruments";
import { annotateCandle, midBar, roundToPrecision, toUtcEpochSeconds, type MidBar } from "../normalize";
import { MarketDataError, type MarketProvider, type ProviderStreamHandlers, type ProviderSubscription } from "../provider-types";
import { ProviderRateLimitError, ProviderRateLimiter } from "../rate-limit";

/**
 * OANDA v20 adapter (server-only credentials).
 *
 * - History:   GET {apiHost}/v3/accounts/{accountID}/instruments/{instrument}/candles (price=BA)
 * - Snapshot:  GET {apiHost}/v3/accounts/{accountID}/pricing
 * - Discovery: GET {apiHost}/v3/accounts/{accountID}/instruments
 * - Stream:    GET {streamHost}/v3/accounts/{accountID}/pricing/stream (HTTP chunked NDJSON)
 *
 * Candles are normalized to mid OHLC built from OANDA's bid + ask bars (price=BA); the spread at
 * close is kept as metadata. Quotes and ticks keep bid, ask, mid and spread distinct.
 */

export const OANDA_GRANULARITY: Record<Timeframe, string | null> = {
  "1m": "M1",
  "2m": "M2",
  "3m": null,
  "5m": "M5",
  "10m": "M10",
  "15m": "M15",
  "30m": "M30",
  "45m": null,
  "1h": "H1",
  "2h": "H2",
  "3h": "H3",
  "4h": "H4",
  "6h": "H6",
  "8h": "H8",
  "12h": "H12",
  "1d": "D",
  "2d": null,
  "3d": null,
  "1w": "W",
  "1M": "M",
};

/** Timeframes OANDA has no native granularity for, aggregated from the finest suitable source. */
export const OANDA_AGGREGATION: Partial<Record<Timeframe, { base: Timeframe; granularity: string; factor: number }>> = {
  "3m": { base: "1m", granularity: "M1", factor: 3 },
  "45m": { base: "15m", granularity: "M15", factor: 3 },
  "2d": { base: "1d", granularity: "D", factor: 2 },
  "3d": { base: "1d", granularity: "D", factor: 3 },
};

let limiter: ProviderRateLimiter | null = null;
function limiterFor(): ProviderRateLimiter {
  if (!limiter) limiter = new ProviderRateLimiter({ requestsPerMinute: 120, maxWaitMs: 10_000 });
  return limiter;
}

function requireConfig(): OandaConfig {
  const cfg = oandaConfig();
  if (cfg) return cfg;
  const missing = missingEnvForProvider("oanda");
  const rawEnv = readEnv(undefined, "OANDA_ENVIRONMENT");
  if (missing.length === 0 && rawEnv && !oandaEnvironment()) {
    throw new MarketDataError("oanda", `OANDA_ENVIRONMENT must be "practice" or "live" (got "${rawEnv}").`, { code: "not_configured" });
  }
  throw new MarketDataError("oanda", notConfiguredMessage("oanda", "OANDA", missing), { code: "not_configured", missingEnv: missing });
}

function clampLimit(limit: number | undefined, fallback = 500): number {
  const n = Math.round(limit ?? fallback);
  return Math.min(5000, Math.max(1, Number.isFinite(n) ? n : fallback));
}

/** Decimal precision derived from the instrument name when OANDA metadata is unavailable. */
export function fallbackOandaPrecision(symbol: string): number {
  const s = symbol.toUpperCase();
  if (s.includes("XAU")) return 2;
  if (s.includes("XAG")) return 3;
  if (s.endsWith("_JPY")) return 3;
  if (s.startsWith("JPY_")) return 3;
  return 5;
}

function mapOandaAssetClass(type: unknown): AssetClass | null {
  const t = typeof type === "string" ? type.toUpperCase() : "";
  if (t === "CURRENCY") return "forex";
  if (t === "METAL") return "commodities";
  if (t === "INDEX" || t === "CFD") return "indices";
  return null;
}

export interface OandaInstrumentMeta {
  name: string;
  displayName: string;
  type: string;
  displayPrecision: number;
  pipLocation: number;
  routeKey?: string;
}

function routeKeyForOandaSymbol(symbol: string, assetClass: AssetClass | null): string | undefined {
  const seed = instrumentsForProvider("oanda").find((i) => i.symbol === symbol);
  if (seed?.routeKey) return seed.routeKey;
  if (assetClass === "forex" && /^[A-Z]{3}_[A-Z]{3}$/.test(symbol)) return `FX:${symbol.replace("_", "")}`;
  if (symbol === "XAU_USD") return "METAL:XAUUSD";
  if (symbol === "XAG_USD") return "METAL:XAGUSD";
  return undefined;
}

/** Parse /v3/accounts/{id}/instruments. */
export function parseOandaInstrumentsResponse(raw: unknown): OandaInstrumentMeta[] {
  const list = raw && typeof raw === "object" && Array.isArray((raw as { instruments?: unknown[] }).instruments) ? (raw as { instruments: unknown[] }).instruments : [];
  const out: OandaInstrumentMeta[] = [];
  for (const row of list) {
    if (!row || typeof row !== "object") continue;
    const rec = row as Record<string, unknown>;
    const name = typeof rec.name === "string" ? rec.name : "";
    if (!name) continue;
    const displayPrecision = num(rec.displayPrecision);
    const pipLocation = num(rec.pipLocation);
    const type = typeof rec.type === "string" ? rec.type : "";
    const assetClass = mapOandaAssetClass(type);
    out.push({
      name,
      displayName: typeof rec.displayName === "string" && rec.displayName ? rec.displayName : name.replace("_", "/"),
      type,
      displayPrecision: Number.isFinite(displayPrecision) ? Math.max(0, Math.round(displayPrecision)) : fallbackOandaPrecision(name),
      pipLocation: Number.isFinite(pipLocation) ? Math.round(pipLocation) : -4,
      ...(routeKeyForOandaSymbol(name, assetClass) ? { routeKey: routeKeyForOandaSymbol(name, assetClass)! } : {}),
    });
  }
  return out;
}

export interface OandaCandleParseOptions {
  symbol: string;
  timeframe: Timeframe;
  precision?: number;
  now?: number;
}

function barFrom(rec: Record<string, unknown>): MidBar | null {
  const open = num(rec.o);
  const high = num(rec.h);
  const low = num(rec.l);
  const close = num(rec.c);
  if (![open, high, low, close].every((v) => Number.isFinite(v) && v > 0)) return null;
  return { open, high, low, close };
}

/**
 * Parse a candles response. With price=BA each candle carries `bid` and `ask` OHLC groups which
 * are normalized to a mid bar; when only `mid` is present it is used with basis "mid".
 * Bars are annotated with provider, symbol, timeframe, basis, precision, spreadAtClose and closed.
 */
export function parseOandaCandlesResponse(raw: unknown, opts: OandaCandleParseOptions): Candle[] {
  const rows = raw && typeof raw === "object" && Array.isArray((raw as { candles?: unknown[] }).candles) ? (raw as { candles: unknown[] }).candles : [];
  const receivedAt = opts.now ?? Date.now();
  const precision = opts.precision;
  const out: Candle[] = [];
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const rec = row as Record<string, unknown>;
    const time = toUtcEpochSeconds(rec.time);
    if (time === null) continue;
    const bid = rec.bid && typeof rec.bid === "object" ? barFrom(rec.bid as Record<string, unknown>) : null;
    const ask = rec.ask && typeof rec.ask === "object" ? barFrom(rec.ask as Record<string, unknown>) : null;
    const mid = rec.mid && typeof rec.mid === "object" ? barFrom(rec.mid as Record<string, unknown>) : null;
    const mixed = midBar(bid ?? undefined, ask ?? undefined);
    const bar = mixed?.bar ?? mid;
    if (!bar) continue;
    const rawVolume = num(rec.volume);
    const volumeAvailable = Number.isFinite(rawVolume) && rawVolume >= 0;
    const complete = rec.complete === true;
    out.push(
      annotateCandle(
        {
          time,
          open: roundToPrecision(bar.open, precision),
          high: roundToPrecision(bar.high, precision),
          low: roundToPrecision(bar.low, precision),
          close: roundToPrecision(bar.close, precision),
          volume: volumeAvailable ? rawVolume : 0,
          volumeAvailable,
          closed: complete,
          source: "oanda",
        },
        {
          provider: "oanda",
          symbol: opts.symbol,
          timeframe: opts.timeframe,
          basis: "mid" satisfies PriceBasis,
          precision,
          ...(mixed ? { spreadAtClose: roundToPrecision(mixed.spreadAtClose, precision) } : {}),
          receivedAt,
        },
      ),
    );
  }
  out.sort((a, b) => a.time - b.time);
  return out;
}

function bookFromArrays(rec: Record<string, unknown>, precision: number | undefined) {
  const bids = Array.isArray(rec.bids) ? rec.bids : [];
  const asks = Array.isArray(rec.asks) ? rec.asks : [];
  const bid0 = bids[0] && typeof bids[0] === "object" ? num((bids[0] as Record<string, unknown>).price) : NaN;
  const ask0 = asks[0] && typeof asks[0] === "object" ? num((asks[0] as Record<string, unknown>).price) : NaN;
  return { bid: Number.isFinite(bid0) ? bid0 : undefined, ask: Number.isFinite(ask0) ? ask0 : undefined, precision };
}

/** Parse /v3/accounts/{id}/pricing into normalized quotes (bid/ask/mid/spread kept distinct). */
export function parseOandaPricingResponse(raw: unknown, precisionFor: (symbol: string) => number | undefined): Quote[] {
  const prices = raw && typeof raw === "object" && Array.isArray((raw as { prices?: unknown[] }).prices) ? (raw as { prices: unknown[] }).prices : [];
  const out: Quote[] = [];
  for (const row of prices) {
    if (!row || typeof row !== "object") continue;
    const rec = row as Record<string, unknown>;
    const symbol = typeof rec.instrument === "string" ? rec.instrument : "";
    if (!symbol) continue;
    const precision = precisionFor(symbol);
    const { bid, ask } = bookFromArrays(rec, precision);
    const book = normalizeOandaBook(bid, ask, precision);
    if (!book) continue;
    const time = toUtcEpochSeconds(rec.time) ?? Math.floor(Date.now() / 1000);
    out.push({
      symbol,
      provider: "oanda",
      price: roundToPrecision(book.mid ?? book.bid ?? book.ask ?? 0, precision),
      change: 0,
      changePercent: 0,
      changeAvailable: false,
      time,
      status: "live",
      delayed: false,
      ...(book.bid !== undefined ? { bid: book.bid } : {}),
      ...(book.ask !== undefined ? { ask: book.ask } : {}),
      ...(book.mid !== undefined ? { mid: book.mid } : {}),
      ...(book.spread !== undefined ? { spread: book.spread } : {}),
      ...(precision !== undefined ? { precision } : {}),
      basis: "mid",
    });
  }
  return out;
}

function normalizeOandaBook(bid: number | undefined, ask: number | undefined, precision: number | undefined) {
  const validBid = bid !== undefined && Number.isFinite(bid) && bid > 0 ? roundToPrecision(bid, precision) : undefined;
  const validAsk = ask !== undefined && Number.isFinite(ask) && ask > 0 ? roundToPrecision(ask, precision) : undefined;
  if (validBid === undefined && validAsk === undefined) return null;
  const hasBoth = validBid !== undefined && validAsk !== undefined;
  const mid = hasBoth ? roundToPrecision((validBid + validAsk) / 2, precision) : undefined;
  const spread = hasBoth && validAsk - validBid >= 0 ? roundToPrecision(validAsk - validBid, precision) : undefined;
  return {
    ...(validBid !== undefined ? { bid: validBid } : {}),
    ...(validAsk !== undefined ? { ask: validAsk } : {}),
    ...(mid !== undefined ? { mid } : {}),
    ...(spread !== undefined ? { spread } : {}),
  };
}

export type ParsedOandaStreamMessage =
  | {
      kind: "price";
      symbol: string;
      time: number;
      bid?: number;
      ask?: number;
      mid?: number;
      spread?: number;
      precision?: number;
      tradeable: boolean;
    }
  | { kind: "heartbeat"; time: number }
  | { kind: "error"; message: string };

/** Parse one line of the OANDA v20 pricing stream (PRICE, HEARTBEAT or error object). */
export function parseOandaStreamMessage(raw: unknown, precisionFor: (symbol: string) => number | undefined = () => undefined): ParsedOandaStreamMessage | null {
  if (!raw || typeof raw !== "object") return null;
  const rec = raw as Record<string, unknown>;
  if (typeof rec.errorMessage === "string" || typeof rec.error === "string") {
    return { kind: "error", message: String(rec.errorMessage ?? rec.error) };
  }
  const type = typeof rec.type === "string" ? rec.type.toUpperCase() : "";
  if (type === "HEARTBEAT") {
    return { kind: "heartbeat", time: toUtcEpochSeconds(rec.time) ?? Math.floor(Date.now() / 1000) };
  }
  if (type === "PRICE") {
    const symbol = typeof rec.instrument === "string" ? rec.instrument : "";
    if (!symbol) return null;
    const precision = precisionFor(symbol);
    const { bid, ask } = bookFromArrays(rec, precision);
    const book = normalizeOandaBook(bid, ask, precision);
    if (!book) return null;
    return {
      kind: "price",
      symbol,
      time: toUtcEpochSeconds(rec.time) ?? Math.floor(Date.now() / 1000),
      ...book,
      precision,
      tradeable: rec.tradeable === true,
    };
  }
  return null;
}

// ---------------------------------------------------------------------------
// HTTP
// ---------------------------------------------------------------------------

async function oandaFetch<T>(path: string, params: Record<string, string> = {}): Promise<T> {
  const cfg = requireConfig();
  const qs = new URLSearchParams(params).toString();
  const url = `${cfg.apiHost}${path}${qs ? `?${qs}` : ""}`;
  try {
    const raw = await limiterFor().run(() =>
      fetchJson(url, {
        timeoutMs: 12_000,
        headers: { Authorization: `Bearer ${cfg.token}` },
      }),
    );
    return raw as T;
  } catch (e) {
    if (e instanceof MarketDataError) throw e;
    if (e instanceof ProviderRateLimitError) {
      throw new MarketDataError("oanda", e.message, { code: "rate_limited", retryAfterSec: Math.ceil(e.retryAfterMs / 1000) });
    }
    const status = (e as { status?: number } | null)?.status;
    if (status === 401 || status === 403) {
      throw new MarketDataError(
        "oanda",
        `OANDA rejected the API token for the ${cfg.environment} environment (HTTP ${status}). Check OANDA_API_TOKEN and that OANDA_ENVIRONMENT matches the token.`,
        { code: "authentication_error", cause: e },
      );
    }
    if (status === 429) {
      throw new MarketDataError("oanda", "OANDA rate limit reached (HTTP 429).", { code: "rate_limited", cause: e });
    }
    if (status === 400 || status === 404) {
      throw new MarketDataError("oanda", `OANDA request failed (HTTP ${status})${e instanceof Error && e.message.includes(":") ? `: ${e.message.split(":").slice(1).join(":").trim().slice(0, 140)}` : ""}.`, {
        code: "provider_error",
        cause: e,
      });
    }
    throw new MarketDataError("oanda", `OANDA request failed (${e instanceof Error ? e.message : "network error"}).`, { code: "network_error", cause: e });
  }
}

async function oandaInstrumentMeta(): Promise<Map<string, OandaInstrumentMeta>> {
  const cfg = requireConfig();
  return cached(`oanda:instruments:${cfg.environment}:${cfg.accountId}`, 3_600_000, async () => {
    const raw = await oandaFetch<unknown>(`/v3/accounts/${encodeURIComponent(cfg.accountId)}/instruments`);
    const list = parseOandaInstrumentsResponse(raw);
    return new Map(list.map((m) => [m.name, m]));
  });
}

async function precisionForSymbol(symbol: string): Promise<number | undefined> {
  try {
    const meta = await oandaInstrumentMeta();
    return meta.get(symbol)?.displayPrecision ?? fallbackOandaPrecision(symbol);
  } catch {
    return fallbackOandaPrecision(symbol);
  }
}

async function oandaCandlesRaw(symbol: string, timeframe: Timeframe, limit: number, precision?: number): Promise<Candle[]> {
  const granularity = OANDA_GRANULARITY[timeframe];
  if (!granularity) throw new MarketDataError("oanda", `OANDA has no native granularity for ${timeframe}.`, { code: "unsupported_timeframe" });
  const cfg = requireConfig();
  const raw = await oandaFetch<unknown>(`/v3/accounts/${encodeURIComponent(cfg.accountId)}/instruments/${encodeURIComponent(symbol)}/candles`, {
    granularity,
    count: String(Math.min(5000, limit)),
    price: "BA",
  });
  return parseOandaCandlesResponse(raw, { symbol, timeframe, precision });
}

// ---------------------------------------------------------------------------
// Provider implementation
// ---------------------------------------------------------------------------

export const oandaProvider: MarketProvider = {
  id: "oanda",
  label: "OANDA",
  dataStatus: "live",
  capabilities: PROVIDER_CAPABILITIES.oanda,
  isConfigured: (env) => Boolean(oandaConfig(env)),
  missingEnv: (env) => missingEnvForProvider("oanda", env),
  normalizeSymbol: (symbol) => normalizeInstrumentSymbol("oanda", symbol),

  async getCandles(symbol, timeframe, limit) {
    const sym = normalizeInstrumentSymbol("oanda", symbol);
    requireConfig();
    const lim = clampLimit(limit);
    const ttl = timeframe === "1m" || timeframe === "5m" ? 8000 : 25_000;
    return cached(`oanda:candles:${sym}:${timeframe}:${lim}`, ttl, async () => {
      const precision = await precisionForSymbol(sym);
      const agg = OANDA_AGGREGATION[timeframe];
      if (agg) {
        const baseNeed = Math.min(5000, lim * agg.factor);
        const base = await oandaCandlesRaw(sym, agg.base, baseNeed, precision);
        const aggregated = aggregateCandles(base, timeframeSeconds(timeframe)).slice(-lim);
        if (aggregated.length === 0) throw new MarketDataError("oanda", `No candles returned for ${sym}.`, { code: "no_data" });
        const receivedAt = Date.now();
        return aggregated.map((c) =>
          annotateCandle(c, { provider: "oanda", symbol: sym, timeframe, basis: "mid", precision, receivedAt }),
        );
      }
      const candles = await oandaCandlesRaw(sym, timeframe, lim, precision);
      if (candles.length === 0) throw new MarketDataError("oanda", `No candles returned for ${sym}.`, { code: "no_data" });
      return candles.slice(-lim);
    });
  },

  async getQuote(symbol) {
    const sym = normalizeInstrumentSymbol("oanda", symbol);
    requireConfig();
    return cached(`oanda:quote:${sym}`, 3000, async () => {
      const cfg = requireConfig();
      const precision = await precisionForSymbol(sym);
      const raw = await oandaFetch<unknown>(`/v3/accounts/${encodeURIComponent(cfg.accountId)}/pricing`, { instruments: sym });
      const quotes = parseOandaPricingResponse(raw, () => precision);
      const q = quotes.find((x) => x.symbol === sym) ?? quotes[0];
      if (!q) throw new MarketDataError("oanda", `No pricing snapshot returned for ${sym}.`, { code: "no_data" });
      return { ...q, symbol: sym };
    });
  },

  async getQuotes(symbols) {
    const syms = [...new Set(symbols.map((s) => normalizeInstrumentSymbol("oanda", s)))];
    if (syms.length === 0) return [];
    requireConfig();
    return cached(`oanda:quotes:${syms.slice().sort().join(",")}`, 3000, async () => {
      const cfg = requireConfig();
      const precisionMap = await oandaInstrumentMeta().catch(() => new Map<string, OandaInstrumentMeta>());
      const precisionFor = (s: string) => precisionMap.get(s)?.displayPrecision ?? fallbackOandaPrecision(s);
      const out: Quote[] = [];
      for (let i = 0; i < syms.length; i += 75) {
        const chunk = syms.slice(i, i + 75);
        const raw = await oandaFetch<unknown>(`/v3/accounts/${encodeURIComponent(cfg.accountId)}/pricing`, { instruments: chunk.join(",") });
        out.push(...parseOandaPricingResponse(raw, precisionFor));
      }
      return out;
    });
  },

  async searchSymbols(query, limit = 20) {
    const q = query.trim().toLowerCase();
    const filter = (list: Instrument[]) => {
      if (!q) return list.slice(0, limit);
      return list
        .filter((i) => i.symbol.toLowerCase().includes(q) || i.display.toLowerCase().includes(q) || i.name.toLowerCase().includes(q))
        .slice(0, limit);
    };
    const catalog = instrumentsForProvider("oanda");
    if (!oandaConfig()) return filter(catalog);
    try {
      const meta = await oandaInstrumentMeta();
      const discovered: Instrument[] = [];
      for (const m of meta.values()) {
        const assetClass = mapOandaAssetClass(m.type);
        if (!assetClass) continue;
        const seed = catalog.find((i) => i.symbol === m.name);
        discovered.push({
          symbol: m.name,
          display: seed?.display ?? m.displayName.replace("_", "/"),
          name: seed?.name ?? m.displayName,
          provider: "oanda",
          assetClass: seed?.assetClass ?? assetClass,
          status: "live",
          exchange: "OANDA v20",
          ...(m.routeKey ? { routeKey: m.routeKey } : {}),
        });
      }
      if (discovered.length > 0) return filter(discovered);
    } catch (e) {
      if (e instanceof MarketDataError && (e.code === "authentication_error" || e.code === "rate_limited")) throw e;
    }
    return filter(catalog);
  },

  subscribe(symbol, timeframe, handlers: ProviderStreamHandlers): ProviderSubscription {
    const cfg = requireConfig();
    const sym = normalizeInstrumentSymbol("oanda", symbol);
    void timeframe;
    let precision = fallbackOandaPrecision(sym);
    void precisionForSymbol(sym)
      .then((p) => {
        if (p !== undefined) precision = p;
      })
      .catch(() => {});
    const url = `${cfg.streamHost}/v3/accounts/${encodeURIComponent(cfg.accountId)}/pricing/stream?instruments=${encodeURIComponent(sym)}`;
    let greeted = false;
    const connection = new MarketStreamConnection({
      connect: (h) =>
        createHttpLineTransport(url, { Authorization: `Bearer ${cfg.token}` }, { onOpen: h.onOpen, onMessage: h.onMessage, onError: h.onError, onClose: h.onClose }),
      onMessage: (data) => {
        const parsed = parseOandaStreamMessage(data, () => precision);
        if (!parsed) return;
        if (parsed.kind === "price") {
          greeted = true;
          const time = parsed.time;
          const mid = parsed.mid ?? parsed.bid ?? parsed.ask;
          if (mid === undefined) return;
          handlers.onTick?.({
            time,
            price: mid,
            provider: "oanda",
            symbol: sym,
            ...(parsed.bid !== undefined ? { bid: parsed.bid } : {}),
            ...(parsed.ask !== undefined ? { ask: parsed.ask } : {}),
            mid,
            ...(parsed.spread !== undefined ? { spread: parsed.spread } : {}),
            ...(parsed.precision !== undefined ? { precision: parsed.precision } : {}),
            providerTimestampMs: time * 1000,
            receivedAt: Date.now(),
            basis: "mid",
          });
        } else if (parsed.kind === "error") {
          const snap = connection.getSnapshot();
          handlers.onStateChange?.({ ...snap, state: "offline", lastError: `OANDA stream error: ${parsed.message}` });
          connection.stop();
        }
      },
      onStateChange: (snap: ConnectionSnapshot) => {
        if (snap.lastError && /HTTP 401|HTTP 403/.test(snap.lastError)) {
          connection.stop();
          handlers.onStateChange?.({
            ...snap,
            state: "offline",
            lastError: `OANDA rejected the API token for the ${cfg.environment} environment (HTTP 401/403). Check OANDA_API_TOKEN and OANDA_ENVIRONMENT.`,
          });
          return;
        }
        if (snap.lastError && /HTTP 404/.test(snap.lastError)) {
          connection.stop();
          handlers.onStateChange?.({ ...snap, state: "offline", lastError: `OANDA stream rejected the account or instrument (HTTP 404). Check OANDA_ACCOUNT_ID.` });
          return;
        }
        if (!greeted && snap.state === "connected") {
          handlers.onStateChange?.(snap);
          return;
        }
        handlers.onStateChange?.(snap);
      },
      heartbeatMs: 5000,
      staleAfterMs: 20_000,
      baseDelayMs: 1000,
      maxDelayMs: 30_000,
      maxAttempts: 6,
      initialPollingOk: true,
    });
    connection.start();
    return { close: () => connection.stop() };
  },
};
