import type { Candle, Quote, Timeframe } from "../../types";
import { isTimeframe, timeframeSeconds } from "../../types";
import { cached } from "../cache";
import { PROVIDER_CAPABILITIES, providerSupportsTimeframe } from "../capabilities";
import { normalizeInstrumentSymbol, searchInstruments } from "../instruments";
import { MarketDataError, type MarketProvider } from "../provider-types";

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
  const total = Math.min(Math.max(limit, 50), 1000);
  const volScale = Math.sqrt(step / 3600);
  const origin = Math.floor(Date.now() / 1000 / 86400) * 86400;
  const originBucket = Math.floor((origin - 400 * step) / step) * step;
  const generated: Candle[] = [];
  let price = base;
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
  const lastClose = generated[generated.length - 1]?.close ?? base;
  const factor = base / lastClose;
  for (const c of generated) {
    c.open *= factor;
    c.high *= factor;
    c.low *= factor;
    c.close *= factor;
  }
  const shift = nowBucket - (generated[generated.length - 1]?.time ?? nowBucket);
  const out: Candle[] = generated.map((c) => ({
    ...c,
    time: c.time + shift,
    volumeAvailable: true,
    source: "demo" as const,
    synthetic: true,
  }));
  const startIdx = Math.max(0, out.length - total);
  return out.slice(startIdx);
}

function demoQuote(symbol: string): Quote {
  const candles = demoCandles(symbol, "1h", 48);
  const last = candles[candles.length - 1];
  const prev = candles[candles.length - 2];
  if (!last) throw new MarketDataError("demo", "Sample generator failed.", { code: "provider_error" });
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
    changeAvailable: true,
    high: Math.max(last.high, price),
    low: Math.min(last.low, price),
    volume: last.volume,
    time: Math.floor(Date.now() / 1000),
    status: "sample",
    synthetic: true,
  };
}

function clampLimit(limit: number | undefined, fallback = 400): number {
  const n = Math.round(limit ?? fallback);
  return Math.min(1000, Math.max(20, Number.isFinite(n) ? n : fallback));
}

const cachedDemoQuote = (sym: string) =>
  cached(`demo:quote:${sym}:${Math.floor(Date.now() / 5000)}`, 4000, async () => demoQuote(sym));

export const demoProvider: MarketProvider = {
  id: "demo",
  label: "DEMO (sample data)",
  dataStatus: "sample",
  capabilities: PROVIDER_CAPABILITIES.demo,
  isConfigured: () => true,
  missingEnv: () => [],
  normalizeSymbol: (symbol) => normalizeInstrumentSymbol("demo", symbol),

  async getCandles(symbol, timeframe, limit) {
    const sym = normalizeInstrumentSymbol("demo", symbol);
    if (!isTimeframe(timeframe) || !providerSupportsTimeframe("demo", timeframe)) {
      throw new MarketDataError("demo", "Unsupported timeframe.", { code: "unsupported_timeframe" });
    }
    const lim = clampLimit(limit);
    return cached(`demo:candles:${sym}:${timeframe}:${lim}`, 3000, async () => demoCandles(sym, timeframe, lim));
  },

  async getQuote(symbol) {
    return cachedDemoQuote(normalizeInstrumentSymbol("demo", symbol));
  },

  async getQuotes(symbols) {
    const syms = [...new Set(symbols.map((s) => normalizeInstrumentSymbol("demo", s)))];
    const settled = await Promise.allSettled(syms.map((s) => cachedDemoQuote(s)));
    return settled.filter((r): r is PromiseFulfilledResult<Quote> => r.status === "fulfilled").map((r) => r.value);
  },

  async searchSymbols(query, limit = 20) {
    return searchInstruments("demo", query, limit);
  },
};
