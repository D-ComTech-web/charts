import type { Candle, Quote, Timeframe } from "../../types";
import { cached } from "../cache";
import { PROVIDER_CAPABILITIES, providerSupportsTimeframe } from "../capabilities";
import { aggregateCandles } from "../aggregate";
import { fetchJson, toNumber as num } from "../fetch";
import { normalizeInstrumentSymbol, searchInstruments } from "../instruments";
import { MarketDataError, type MarketProvider } from "../provider-types";

const YAHOO_HOSTS = ["https://query1.finance.yahoo.com", "https://query2.finance.yahoo.com"];
const YAHOO_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124 Safari/537.36";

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

async function yahooChart(symbol: string, interval: string, range: string, signal?: AbortSignal): Promise<YahooChart> {
  const path = `/v8/finance/chart/${encodeURIComponent(symbol)}?interval=${interval}&range=${range}&includePrePost=false&events=div%2Csplit`;
  let lastErr: unknown;
  for (const host of YAHOO_HOSTS) {
    try {
      const raw = (await fetchJson(`${host}${path}`, {
        timeoutMs: 9000,
        headers: { "User-Agent": YAHOO_UA },
        signal,
      })) as {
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
  const message = lastErr instanceof Error ? lastErr.message : "network error";
  throw new MarketDataError("yahoo", `Yahoo Finance request failed for ${symbol} (${message}).`, { code: "network_error" });
}

function yahooRowsToCandles(chart: YahooChart): Candle[] {
  const out: Candle[] = [];
  for (let i = 0; i < chart.timestamps.length; i++) {
    const time = chart.timestamps[i]!;
    const open = chart.opens[i];
    const high = chart.highs[i];
    const low = chart.lows[i];
    const close = chart.closes[i];
    const rawVol = chart.volumes[i];
    if (open === undefined || high === undefined || low === undefined || close === undefined) continue;
    if (![time, open, high, low, close].every(Number.isFinite)) continue;
    const volumeAvailable = rawVol !== undefined && Number.isFinite(rawVol);
    out.push({
      time,
      open,
      high,
      low,
      close,
      volume: volumeAvailable ? rawVol! : 0,
      volumeAvailable,
      source: "yahoo",
      delayed: true,
    });
  }
  out.sort((a, b) => a.time - b.time);
  return out;
}

async function yahooCandles(symbol: string, timeframe: Timeframe, limit: number, signal?: AbortSignal): Promise<Candle[]> {
  const plan = YAHOO_PLAN[timeframe];
  if (!plan) throw new MarketDataError("yahoo", `Yahoo Finance does not support ${timeframe}.`, { code: "unsupported_timeframe" });
  const chart = await yahooChart(symbol, plan.interval, plan.range, signal);
  let candles = yahooRowsToCandles(chart);
  if (plan.aggregate) candles = aggregateCandles(candles, plan.aggregate);
  if (candles.length === 0) throw new MarketDataError("yahoo", `No candles returned for ${symbol}.`, { code: "no_data" });
  return candles.slice(-limit);
}

async function yahooQuote(symbol: string, signal?: AbortSignal): Promise<Quote> {
  const chart = await yahooChart(symbol, "1d", "5d", signal);
  const candles = yahooRowsToCandles(chart);
  const meta = chart.meta;
  const metaPrice = num(meta.regularMarketPrice);
  const price = Number.isFinite(metaPrice) ? metaPrice : candles[candles.length - 1]?.close;
  if (price === undefined || !Number.isFinite(price)) throw new MarketDataError("yahoo", `No price data for ${symbol}.`, { code: "no_data" });
  const prevRaw = num(meta.chartPreviousClose) || num(meta.previousClose) || candles[candles.length - 2]?.close;
  const changeAvailable = prevRaw !== undefined && Number.isFinite(prevRaw) && prevRaw > 0;
  const prev = changeAvailable ? prevRaw! : price;
  const change = price - prev;
  const metaTime = num(meta.regularMarketTime);
  const high = num(meta.regularMarketDayHigh);
  const low = num(meta.regularMarketDayLow);
  const volume = num(meta.regularMarketVolume);
  return {
    symbol,
    provider: "yahoo",
    price,
    change,
    changePercent: prev > 0 ? (change / prev) * 100 : 0,
    changeAvailable,
    high: Number.isFinite(high) ? high : undefined,
    low: Number.isFinite(low) ? low : undefined,
    volume: Number.isFinite(volume) ? volume : undefined,
    time: Number.isFinite(metaTime) ? Math.floor(metaTime) : (candles[candles.length - 1]?.time ?? Math.floor(Date.now() / 1000)),
    status: "delayed",
    delayed: true,
  };
}

function clampLimit(limit: number | undefined, fallback = 500): number {
  const n = Math.round(limit ?? fallback);
  return Math.min(1000, Math.max(20, Number.isFinite(n) ? n : fallback));
}

const cachedYahooQuote = (sym: string) => cached(`yahoo:quote:${sym}`, 12_000, () => yahooQuote(sym));

export const yahooProvider: MarketProvider = {
  id: "yahoo",
  label: "Yahoo Finance",
  dataStatus: "delayed",
  capabilities: PROVIDER_CAPABILITIES.yahoo,
  isConfigured: () => true,
  missingEnv: () => [],
  normalizeSymbol: (symbol) => normalizeInstrumentSymbol("yahoo", symbol),

  async getCandles(symbol, timeframe, limit) {
    const sym = normalizeInstrumentSymbol("yahoo", symbol);
    if (!providerSupportsTimeframe("yahoo", timeframe)) {
      throw new MarketDataError("yahoo", `Yahoo Finance does not support ${timeframe}.`, { code: "unsupported_timeframe" });
    }
    const lim = clampLimit(limit);
    return cached(`yahoo:candles:${sym}:${timeframe}:${lim}`, 20_000, () => yahooCandles(sym, timeframe, lim));
  },

  async getQuote(symbol) {
    return cachedYahooQuote(normalizeInstrumentSymbol("yahoo", symbol));
  },

  async getQuotes(symbols) {
    const syms = [...new Set(symbols.map((s) => normalizeInstrumentSymbol("yahoo", s)))];
    const settled = await Promise.allSettled(syms.map((s) => cachedYahooQuote(s)));
    const quotes = settled.filter((r): r is PromiseFulfilledResult<Quote> => r.status === "fulfilled").map((r) => r.value);
    if (quotes.length === 0 && syms.length > 0) {
      const firstError = settled.find((r): r is PromiseRejectedResult => r.status === "rejected")?.reason;
      throw firstError instanceof MarketDataError ? firstError : new MarketDataError("yahoo", "Yahoo Finance quote request failed.", { code: "provider_error" });
    }
    return quotes;
  },

  async searchSymbols(query, limit = 20) {
    return searchInstruments("yahoo", query, limit);
  },
};
