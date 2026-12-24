import { aggregateCandles } from "./aggregate";
import { cached } from "./cache";
import { findInstrument } from "./instruments";
import type { BookQuote, Candle, ProviderId, Quote, Timeframe } from "../types";
import { isTimeframe, providerInfo, timeframeSeconds } from "../types";

export class MarketDataError extends Error {
  provider: ProviderId;
  constructor(provider: ProviderId, message: string) {
    super(message);
    this.name = "MarketDataError";
    this.provider = provider;
  }
}

async function fetchJson(url: string, timeoutMs = 9000, headers?: Record<string, string>): Promise<unknown> {
  const res = await fetch(url, {
    headers: { Accept: "application/json", ...headers },
    signal: AbortSignal.timeout(timeoutMs),
    cache: "no-store",
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`HTTP ${res.status}${text ? `: ${text.slice(0, 120)}` : ""}`);
  }
  return res.json();
}

const num = (v: unknown): number => {
  const n = typeof v === "string" ? Number(v) : typeof v === "number" ? v : NaN;
  return Number.isFinite(n) ? n : NaN;
};

// ---------------------------------------------------------------------------
// Binance (public market data; no API key)
// ---------------------------------------------------------------------------

const BINANCE_BASES = ["https://data-api.binance.vision", "https://api.binance.com"];
const BINANCE_INTERVAL: Record<Timeframe, string> = {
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

async function binanceGet(path: string): Promise<unknown> {
  let lastErr: unknown;
  for (const base of BINANCE_BASES) {
    try {
      return await fetchJson(`${base}${path}`);
    } catch (e) {
      lastErr = e;
    }
  }
  throw new MarketDataError("binance", `Binance request failed (${lastErr instanceof Error ? lastErr.message : "network error"}).`);
}

async function binanceCandles(symbol: string, timeframe: Timeframe, limit: number): Promise<Candle[]> {
  const factor = BINANCE_AGG_FACTOR[timeframe] ?? 1;
  const requestLimit = factor > 1 ? Math.min(1000, Math.ceil(limit * factor) + factor) : limit;
  const path = `/api/v3/klines?symbol=${encodeURIComponent(symbol)}&interval=${BINANCE_INTERVAL[timeframe]}&limit=${requestLimit}`;
  const raw = await binanceGet(path);
  if (!Array.isArray(raw)) throw new MarketDataError("binance", "Unexpected Binance klines response.");
  const base = raw
    .map((row): Candle | null => {
      if (!Array.isArray(row)) return null;
      const time = Math.floor(num(row[0]) / 1000);
      const open = num(row[1]);
      const high = num(row[2]);
      const low = num(row[3]);
      const close = num(row[4]);
      const volume = num(row[5]);
      if (![time, open, high, low, close, volume].every(Number.isFinite)) return null;
      return { time, open, high, low, close, volume };
    })
    .filter((c): c is Candle => c !== null);
  if (factor <= 1) return base;
  return aggregateCandles(base, timeframeSeconds(timeframe)).slice(-limit);
}

function parseBinanceTicker(t: Record<string, unknown>, symbol: string): Quote | null {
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
  };
}

async function binanceQuote(symbol: string): Promise<Quote> {
  const raw = (await binanceGet(`/api/v3/ticker/24hr?symbol=${encodeURIComponent(symbol)}`)) as Record<string, unknown>;
  const q = parseBinanceTicker(raw, symbol);
  if (!q) throw new MarketDataError("binance", `No ticker data for ${symbol}.`);
  return q;
}

async function binanceBook(symbol: string): Promise<BookQuote> {
  const raw = (await binanceGet(`/api/v3/ticker/bookTicker?symbol=${encodeURIComponent(symbol)}`)) as Record<string, unknown>;
  const bid = num(raw.bidPrice);
  const ask = num(raw.askPrice);
  if (!Number.isFinite(bid) || !Number.isFinite(ask)) throw new MarketDataError("binance", `No book ticker for ${symbol}.`);
  const bidQty = num(raw.bidQty);
  const askQty = num(raw.askQty);
  return {
    symbol,
    provider: "binance",
    bid,
    ask,
    bidQty: Number.isFinite(bidQty) ? bidQty : null,
    askQty: Number.isFinite(askQty) ? askQty : null,
    time: Math.floor(Date.now() / 1000),
    status: "live",
  };
}

async function binanceQuotes(symbols: string[]): Promise<Quote[]> {
  const unique = [...new Set(symbols)];
  if (unique.length === 0) return [];
  const encoded = encodeURIComponent(JSON.stringify(unique));
  try {
    const raw = await binanceGet(`/api/v3/ticker/24hr?symbols=${encoded}`);
    if (!Array.isArray(raw)) throw new Error("not an array");
    const bySymbol = new Map<string, Quote>();
    for (const item of raw) {
      if (!item || typeof item !== "object") continue;
      const rec = item as Record<string, unknown>;
      const sym = typeof rec.symbol === "string" ? rec.symbol : "";
      const q = parseBinanceTicker(rec, sym);
      if (sym && q) bySymbol.set(sym, q);
    }
    return unique.map((s) => bySymbol.get(s)).filter((q): q is Quote => q !== undefined);
  } catch {
    const settled = await Promise.allSettled(unique.map((s) => binanceQuote(s)));
    return settled.filter((r): r is PromiseFulfilledResult<Quote> => r.status === "fulfilled").map((r) => r.value);
  }
}

// ---------------------------------------------------------------------------
// Yahoo Finance (unofficial chart endpoint; delayed data)
// ---------------------------------------------------------------------------

const YAHOO_HOSTS = ["https://query1.finance.yahoo.com", "https://query2.finance.yahoo.com"];
const YAHOO_PLAN: Record<Timeframe, { interval: string; range: string; aggregate?: number }> = {
  "1m": { interval: "1m", range: "5d" },
  "2m": { interval: "1m", range: "5d", aggregate: 120 },
  "3m": { interval: "1m", range: "5d", aggregate: 180 },
  "5m": { interval: "5m", range: "1mo" },
  "10m": { interval: "5m", range: "1mo", aggregate: 600 },
  "15m": { interval: "15m", range: "1mo" },
  "30m": { interval: "30m", range: "1mo" },
  "45m": { interval: "15m", range: "1mo", aggregate: 2700 },
  "1h": { interval: "60m", range: "3mo" },
  "2h": { interval: "60m", range: "6mo", aggregate: 7200 },
  "3h": { interval: "60m", range: "6mo", aggregate: 10800 },
  "4h": { interval: "60m", range: "6mo", aggregate: 14400 },
  "6h": { interval: "60m", range: "1y", aggregate: 21600 },
  "8h": { interval: "60m", range: "1y", aggregate: 28800 },
  "12h": { interval: "60m", range: "1y", aggregate: 43200 },
  "1d": { interval: "1d", range: "2y" },
  "2d": { interval: "1d", range: "5y", aggregate: 172800 },
  "3d": { interval: "1d", range: "5y", aggregate: 259200 },
  "1w": { interval: "1wk", range: "5y" },
  "1M": { interval: "1mo", range: "10y" },
};

interface YahooChart {
  timestamps: number[];
  opens: number[];
  highs: number[];
  lows: number[];
  closes: number[];
  volumes: number[];
  meta: Record<string, unknown>;
}

async function yahooChart(symbol: string, interval: string, range: string): Promise<YahooChart> {
  const path = `/v8/finance/chart/${encodeURIComponent(symbol)}?interval=${interval}&range=${range}&includePrePost=false&events=div%2Csplit`;
  let lastErr: unknown;
  for (const host of YAHOO_HOSTS) {
    try {
      const raw = (await fetchJson(`${host}${path}`, 9000, { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124 Safari/537.36" })) as {
        chart?: { result?: Array<Record<string, unknown>>; error?: { description?: string } };
      };
      if (raw.chart?.error) throw new Error(raw.chart.error.description ?? "Yahoo chart error");
      const result = raw.chart?.result?.[0];
      if (!result) throw new Error("Empty Yahoo chart result");
      const timestamps = (result.timestamp as number[] | undefined) ?? [];
      const quote = ((result.indicators as Record<string, unknown> | undefined)?.quote as Array<Record<string, unknown>> | undefined)?.[0] ?? {};
      const arr = (key: string): number[] => (Array.isArray(quote[key]) ? (quote[key] as unknown[]).map((v) => num(v)) : []);
      return {
        timestamps,
        opens: arr("open"),
        highs: arr("high"),
        lows: arr("low"),
        closes: arr("close"),
        volumes: arr("volume"),
        meta: (result.meta as Record<string, unknown> | undefined) ?? {},
      };
    } catch (e) {
      lastErr = e;
    }
  }
  throw new MarketDataError("yahoo", `Yahoo Finance request failed for ${symbol} (${lastErr instanceof Error ? lastErr.message : "network error"}).`);
}

function yahooRowsToCandles(chart: YahooChart): Candle[] {
  const out: Candle[] = [];
  for (let i = 0; i < chart.timestamps.length; i++) {
    const time = chart.timestamps[i]!;
    const open = chart.opens[i];
    const high = chart.highs[i];
    const low = chart.lows[i];
    const close = chart.closes[i];
    const volume = chart.volumes[i] ?? 0;
    if (open === undefined || high === undefined || low === undefined || close === undefined) continue;
    if (![time, open, high, low, close].every(Number.isFinite)) continue;
    out.push({ time, open, high, low, close, volume: Number.isFinite(volume) ? volume : 0 });
  }
  out.sort((a, b) => a.time - b.time);
  return out;
}

async function yahooCandles(symbol: string, timeframe: Timeframe, limit: number): Promise<Candle[]> {
  const plan = YAHOO_PLAN[timeframe];
  const chart = await yahooChart(symbol, plan.interval, plan.range);
  let candles = yahooRowsToCandles(chart);
  if (plan.aggregate) candles = aggregateCandles(candles, plan.aggregate);
  return candles.slice(-limit);
}

async function yahooQuote(symbol: string): Promise<Quote> {
  const chart = await yahooChart(symbol, "1d", "5d");
  const candles = yahooRowsToCandles(chart);
  const meta = chart.meta;
  const metaPrice = num(meta.regularMarketPrice);
  const price = Number.isFinite(metaPrice) ? metaPrice : candles[candles.length - 1]?.close;
  if (price === undefined || !Number.isFinite(price)) throw new MarketDataError("yahoo", `No price data for ${symbol}.`);
  const prev = num(meta.chartPreviousClose) || num(meta.previousClose) || candles[candles.length - 2]?.close || price;
  const change = price - prev;
  const metaTime = num(meta.regularMarketTime);
  return {
    symbol,
    provider: "yahoo",
    price,
    change,
    changePercent: prev > 0 ? (change / prev) * 100 : 0,
    high: num(meta.regularMarketDayHigh) || undefined,
    low: num(meta.regularMarketDayLow) || undefined,
    volume: num(meta.regularMarketVolume) || undefined,
    time: Number.isFinite(metaTime) ? Math.floor(metaTime) : (candles[candles.length - 1]?.time ?? Math.floor(Date.now() / 1000)),
    status: "delayed",
  };
}

// ---------------------------------------------------------------------------
// Demo provider — deterministic synthetic sample data (NEVER real market data)
// ---------------------------------------------------------------------------

const DEMO_BASE: Record<string, number> = {
  "DEMO-BTC": 64000,
  "DEMO-ETH": 3100,
  "DEMO-EURUSD": 1.085,
  "DEMO-XAUUSD": 2350,
};

function hashSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function demoCandles(symbol: string, timeframe: Timeframe, limit: number): Candle[] {
  const step = timeframeSeconds(timeframe);
  const base = DEMO_BASE[symbol] ?? 100;
  const nowBucket = Math.floor(Date.now() / 1000 / step) * step;
  const rng = mulberry32(hashSeed(symbol));
  // Walk back from a stable origin so the same timestamp always has the same bar.
  const total = Math.min(Math.max(limit, 50), 1000);
  const start = nowBucket - (total - 1) * step;
  const volScale = Math.sqrt(step / 3600);
  const out: Candle[] = [];
  let price = base;
  const origin = Math.floor(Date.now() / 1000 / 86400) * 86400;
  const originBucket = Math.floor((origin - 400 * step) / step) * step;
  // Generate from a fixed origin so historical bars remain stable between requests.
  const generated: Candle[] = [];
  for (let i = 0; i < 420; i++) {
    const time = originBucket + i * step;
    const drift = (rng() - 0.5) * 0.012 * volScale + 0.00002;
    const open = price;
    const rawClose = open * (1 + drift);
    const bodyHigh = Math.max(open, rawClose) * (1 + rng() * 0.004 * volScale);
    const bodyLow = Math.min(open, rawClose) * (1 - rng() * 0.004 * volScale);
    const volume = Math.round((1000 + rng() * 9000) * (symbol.startsWith("DEMO-EURUSD") ? 0.01 : 1));
    generated.push({ time, open, high: bodyHigh, low: bodyLow, close: rawClose, volume });
    price = rawClose;
  }
  // Rebase the fixed history so its last close equals the base price.
  const lastClose = generated[generated.length - 1]?.close ?? base;
  const factor = base / lastClose;
  for (const c of generated) {
    c.open *= factor;
    c.high *= factor;
    c.low *= factor;
    c.close *= factor;
  }
  // Shift to end at the current bucket (only the timeline moves; values stay deterministic).
  const shift = nowBucket - (generated[generated.length - 1]?.time ?? nowBucket);
  for (const c of generated) {
    out.push({ ...c, time: c.time + shift });
  }
  const startIdx = Math.max(0, out.length - total);
  void start;
  return out.slice(startIdx);
}

function demoQuote(symbol: string): Quote {
  const candles = demoCandles(symbol, "1h", 48);
  const last = candles[candles.length - 1];
  const prev = candles[candles.length - 2];
  if (!last) throw new MarketDataError("demo", "Sample generator failed.");
  // Deterministic 5-second sample tick so the sample mode visibly moves.
  const tickBucket = Math.floor(Date.now() / 5000);
  const jitter = (mulberry32(hashSeed(symbol + ":" + tickBucket))() - 0.5) * 0.0012;
  const price = last.close * (1 + jitter);
  const ref = prev?.close ?? last.open;
  return {
    symbol,
    provider: "demo",
    price,
    change: price - ref,
    changePercent: ref > 0 ? ((price - ref) / ref) * 100 : 0,
    high: Math.max(last.high, price),
    low: Math.min(last.low, price),
    volume: last.volume,
    time: Math.floor(Date.now() / 1000),
    status: "sample",
  };
}

// ---------------------------------------------------------------------------
// Public provider facade
// ---------------------------------------------------------------------------

export interface MarketProvider {
  id: ProviderId;
  label: string;
  status: Quote["status"];
  getCandles(symbol: string, timeframe: Timeframe, limit: number): Promise<Candle[]>;
  getQuote(symbol: string): Promise<Quote>;
  getQuotes(symbols: string[]): Promise<Quote[]>;
  getBook(symbol: string): Promise<BookQuote>;
}

function clampLimit(limit: number | undefined, fallback = 500): number {
  const n = Math.round(limit ?? fallback);
  return Math.min(1000, Math.max(20, n));
}

function normalizeSymbol(provider: ProviderId, raw: string): string {
  const s = raw.trim();
  const found = findInstrument(provider, s) ?? findInstrument(provider, s.toUpperCase());
  return found?.symbol ?? s;
}

const providers: Record<ProviderId, MarketProvider> = {
  binance: {
    id: "binance",
    label: "Binance",
    status: "live",
    async getCandles(symbol, timeframe, limit) {
      const sym = normalizeSymbol("binance", symbol);
      const lim = clampLimit(limit);
      return cached(`binance:candles:${sym}:${timeframe}:${lim}`, 5000, () => binanceCandles(sym, timeframe, lim));
    },
    async getQuote(symbol) {
      const sym = normalizeSymbol("binance", symbol);
      return cached(`binance:quote:${sym}`, 4000, () => binanceQuote(sym));
    },
    async getQuotes(symbols) {
      const syms = symbols.map((s) => normalizeSymbol("binance", s));
      const key = `binance:quotes:${syms.slice().sort().join(",")}`;
      return cached(key, 4000, () => binanceQuotes(syms));
    },
    async getBook(symbol) {
      const sym = normalizeSymbol("binance", symbol);
      return cached(`binance:book:${sym}`, 1000, () => binanceBook(sym));
    },
  },
  yahoo: {
    id: "yahoo",
    label: "Yahoo Finance",
    status: "delayed",
    async getCandles(symbol, timeframe, limit) {
      const sym = normalizeSymbol("yahoo", symbol);
      const lim = clampLimit(limit);
      return cached(`yahoo:candles:${sym}:${timeframe}:${lim}`, 20000, () => yahooCandles(sym, timeframe, lim));
    },
    async getQuote(symbol) {
      const sym = normalizeSymbol("yahoo", symbol);
      return cached(`yahoo:quote:${sym}`, 12000, () => yahooQuote(sym));
    },
    async getQuotes(symbols) {
      const syms = [...new Set(symbols.map((s) => normalizeSymbol("yahoo", s)))];
      const settled = await Promise.allSettled(syms.map((s) => this.getQuote(s)));
      return settled.filter((r): r is PromiseFulfilledResult<Quote> => r.status === "fulfilled").map((r) => r.value);
    },
    async getBook(symbol) {
      // Yahoo's public chart/quote endpoints do not publish a comparable real-time book ticker.
      return { symbol: normalizeSymbol("yahoo", symbol), provider: "yahoo", bid: null, ask: null, bidQty: null, askQty: null, time: null, status: "delayed" };
    },
  },
  demo: {
    id: "demo",
    label: "Sample data",
    status: "sample",
    async getCandles(symbol, timeframe, limit) {
      const sym = normalizeSymbol("demo", symbol);
      const lim = clampLimit(limit, 400);
      if (!timeframeSeconds(timeframe) || !isTimeframe(timeframe)) throw new MarketDataError("demo", "Unsupported timeframe.");
      return cached(`demo:candles:${sym}:${timeframe}:${lim}`, 3000, async () => demoCandles(sym, timeframe, lim));
    },
    async getQuote(symbol) {
      const sym = normalizeSymbol("demo", symbol);
      return cached(`demo:quote:${sym}:${Math.floor(Date.now() / 5000)}`, 4000, async () => demoQuote(sym));
    },
    async getQuotes(symbols) {
      const syms = [...new Set(symbols.map((s) => normalizeSymbol("demo", s)))];
      const settled = await Promise.allSettled(syms.map((s) => this.getQuote(s)));
      return settled.filter((r): r is PromiseFulfilledResult<Quote> => r.status === "fulfilled").map((r) => r.value);
    },
    async getBook(symbol) {
      return { symbol: normalizeSymbol("demo", symbol), provider: "demo", bid: null, ask: null, bidQty: null, askQty: null, time: null, status: "sample" };
    },
  },
};

export function getProvider(id: ProviderId): MarketProvider {
  return providers[id];
}

export function providerStatusText(id: ProviderId): string {
  const info = providerInfo(id);
  return info.status === "live" ? "Live market data" : info.status === "delayed" ? "Delayed / unofficial data" : "Sample data (not real market prices)";
}
