import { gunzipSync } from "node:zlib";
import type { Candle, Instrument, Quote, Timeframe } from "../../types";
import { aggregateCalendar, aggregateCandles } from "../aggregate";
import { cached } from "../cache";
import { PROVIDER_CAPABILITIES, providerSupportsStreaming } from "../capabilities";
import { fxcmRestBase, fxcmStreamRelayUrl, readEnv } from "../config";
import { MarketStreamConnection } from "../connection";
import { instrumentsForProvider, normalizeInstrumentSymbol } from "../instruments";
import { annotateCandle, createNormalizedTick, midBar, roundToPrecision, toUtcEpochMs, type MidBar } from "../normalize";
import { MarketDataError, type MarketProvider, type ProviderStreamHandlers, type ProviderSubscription } from "../provider-types";
import { ProviderRateLimiter } from "../rate-limit";
import { createSocketTransport, socketFactoryOrDefault } from "../ws";

/**
 * FXCM adapter.
 *
 * FXCM's official streaming APIs (ForexConnect, Java API, FIX) need an account entitlement and a
 * separate runtime, and FXCM's former REST API is no longer offered. What is publicly available —
 * and what this adapter uses — is FXCM's weekly candle archive:
 *
 *   https://candledata.fxcorporate.com/{m1|H1}/{INSTRUMENT}/{year}/{week}.csv.gz
 *
 * Files are gzip CSV with bid OHLC and ask OHLC columns, timestamps in UTC, weeks running
 * Sunday 22:00 UTC → Friday 21:00 UTC and numbered so that week 1 contains January 4th.
 * The archive is published with a lag (the current week is not available), so FXCM data is
 * labelled DELAYED. Live streaming is only enabled when the operator configures a relay
 * (FXCM_STREAM_WS_URL) — no browser WebSocket endpoint is fabricated here.
 */

export const FXCM_SOURCE: Record<Timeframe, { periodicity: "m1" | "H1"; aggregate: boolean }> = {
  "1m": { periodicity: "m1", aggregate: false },
  "2m": { periodicity: "m1", aggregate: true },
  "3m": { periodicity: "m1", aggregate: true },
  "5m": { periodicity: "m1", aggregate: true },
  "10m": { periodicity: "m1", aggregate: true },
  "15m": { periodicity: "m1", aggregate: true },
  "30m": { periodicity: "m1", aggregate: true },
  "45m": { periodicity: "m1", aggregate: true },
  "1h": { periodicity: "H1", aggregate: false },
  "2h": { periodicity: "H1", aggregate: true },
  "3h": { periodicity: "H1", aggregate: true },
  "4h": { periodicity: "H1", aggregate: true },
  "6h": { periodicity: "H1", aggregate: true },
  "8h": { periodicity: "H1", aggregate: true },
  "12h": { periodicity: "H1", aggregate: true },
  "1d": { periodicity: "H1", aggregate: true },
  "2d": { periodicity: "H1", aggregate: true },
  "3d": { periodicity: "H1", aggregate: true },
  "1w": { periodicity: "H1", aggregate: true },
  "1M": { periodicity: "H1", aggregate: true },
};

const WEEK_MS = 7 * 86400 * 1000;

function utcDateOnly(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

/** Sunday that starts the Sunday-based week containing `date`. */
function weekStartSunday(date: Date): Date {
  const d = utcDateOnly(date);
  d.setUTCDate(d.getUTCDate() - d.getUTCDay());
  return d;
}

/** First Sunday-based week of a year is the week containing January 4th (≥4 days in the year). */
function firstWeekStart(year: number): Date {
  return weekStartSunday(new Date(Date.UTC(year, 0, 4)));
}

/** FXCM week file coordinates for a UTC instant (e.g. 2026-12-24 → 2026/51). */
export function fxcmWeekForDate(date: Date): { year: number; week: number } {
  const ws = weekStartSunday(date);
  let year = ws.getUTCFullYear();
  if (ws.getTime() >= firstWeekStart(year + 1).getTime()) year += 1;
  const week = Math.round((ws.getTime() - firstWeekStart(year).getTime()) / WEEK_MS) + 1;
  return { year, week };
}

export function previousFxcmWeek(current: { year: number; week: number }): { year: number; week: number } {
  if (current.week > 1) return { year: current.year, week: current.week - 1 };
  const prevYear = current.year - 1;
  const weeksInPrev = Math.round((firstWeekStart(prevYear + 1).getTime() - firstWeekStart(prevYear).getTime()) / WEEK_MS);
  return { year: prevYear, week: weeksInPrev };
}

export function fxcmArchivePath(periodicity: "m1" | "H1", instrument: string, week: { year: number; week: number }): string {
  return `/${periodicity}/${encodeURIComponent(instrument)}/${week.year}/${week.week}.csv.gz`;
}

function fallbackFxcmPrecision(symbol: string): number {
  const s = symbol.toUpperCase();
  if (s.endsWith("JPY")) return 3;
  if (s.startsWith("XAU")) return 2;
  if (s.startsWith("XAG")) return 3;
  return 5;
}

/** Parse FXCM's `M/D/YYYY HH:mm:ss.SSS` timestamp as UTC epoch seconds. */
export function parseFxcmTimestamp(value: string): number | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?$/.exec(value.trim());
  if (!m) return null;
  const [, mm, dd, yyyy, hh, mi, ss] = m;
  const ms = Date.UTC(Number(yyyy), Number(mm) - 1, Number(dd), Number(hh), Number(mi), Number(ss ?? "0"));
  return Number.isFinite(ms) ? Math.floor(ms / 1000) : null;
}

export interface FxcmArchiveRow {
  time: number;
  bid: MidBar;
  ask: MidBar;
}

/** Parse one FXCM archive CSV (header + `DateTime,BidO,H,L,C,AskO,H,L,C` rows). */
export function parseFxcmCsvRows(text: string): FxcmArchiveRow[] {
  const out: FxcmArchiveRow[] = [];
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const cols = line.split(",");
    if (cols.length < 9) continue;
    const time = parseFxcmTimestamp(cols[0]!);
    if (time === null) continue; // header row
    const n = (i: number) => Number(cols[i]);
    const bid = { open: n(1), high: n(2), low: n(3), close: n(4) };
    const ask = { open: n(5), high: n(6), low: n(7), close: n(8) };
    if (![bid.open, bid.high, bid.low, bid.close, ask.open, ask.high, ask.low, ask.close].every((v) => Number.isFinite(v) && v > 0)) continue;
    out.push({ time, bid, ask });
  }
  out.sort((a, b) => a.time - b.time);
  return out;
}

export interface FxcmCandleParseOptions {
  symbol: string;
  timeframe: Timeframe;
  precision?: number;
  now?: number;
}

/** Convert archive rows to normalized mid-price candles with spread-at-close metadata. */
export function parseFxcmCsv(text: string, opts: FxcmCandleParseOptions): Candle[] {
  return frameRows(parseFxcmCsvRows(text), opts);
}

let limiter: ProviderRateLimiter | null = null;
function limiterFor(): ProviderRateLimiter {
  if (!limiter) limiter = new ProviderRateLimiter({ requestsPerMinute: 240, maxWaitMs: 15_000 });
  return limiter;
}

function maxWeeksToScan(): number {
  const raw = Number(readEnv(undefined, "FXCM_MAX_WEEKS") ?? "104");
  return Number.isFinite(raw) ? Math.min(300, Math.max(2, Math.round(raw))) : 104;
}

/** Download and decompress one archive file. Returns null when the week file does not exist (404). */
async function fetchFxcmArchive(periodicity: "m1" | "H1", instrument: string, week: { year: number; week: number }): Promise<string | null> {
  const url = `${fxcmRestBase()}${fxcmArchivePath(periodicity, instrument, week)}`;
  // Published week files are immutable; the newest week is cached briefly.
  const ttl = 6 * 60 * 60 * 1000;
  return cached(`fxcm:file:${url}`, ttl, async () => {
    let res: Response;
    try {
      res = await limiterFor().run(() =>
        fetch(url, {
          headers: { Accept: "application/gzip, application/octet-stream" },
          signal: AbortSignal.timeout(20_000),
          cache: "no-store",
        }),
      );
    } catch (e) {
      throw new MarketDataError("fxcm", `FXCM archive request failed (${e instanceof Error ? e.message : "network error"}).`, {
        code: "network_error",
        cause: e,
      });
    }
    if (res.status === 404) return null;
    if (res.status === 429) throw new MarketDataError("fxcm", "FXCM archive rate limit reached (HTTP 429).", { code: "rate_limited" });
    if (!res.ok) throw new MarketDataError("fxcm", `FXCM archive request failed (HTTP ${res.status}).`, { code: "provider_error" });
    try {
      return gunzipSync(Buffer.from(await res.arrayBuffer())).toString("utf8");
    } catch (e) {
      throw new MarketDataError("fxcm", "FXCM archive file could not be decompressed.", { code: "provider_error", cause: e });
    }
  });
}

/**
 * Walk backwards from the current week collecting archive bars until `needBars` are available
 * or FXCM_MAX_WEEKS is reached. Weeks are requested in small parallel batches.
 */
async function loadFxcmRows(instrument: string, periodicity: "m1" | "H1", needBars: number, now = new Date()): Promise<FxcmArchiveRow[]> {
  const maxWeeks = maxWeeksToScan();
  let cursor = fxcmWeekForDate(now);
  const collected: FxcmArchiveRow[][] = [];
  let count = 0;
  let scanned = 0;
  const BATCH = 8;
  while (scanned < maxWeeks && count < needBars) {
    const batch: Array<{ year: number; week: number }> = [];
    for (let i = 0; i < BATCH && scanned < maxWeeks; i++) {
      batch.push(cursor);
      cursor = previousFxcmWeek(cursor);
      scanned += 1;
    }
    const texts = await Promise.all(batch.map((w) => fetchFxcmArchive(periodicity, instrument, w)));
    const batches: FxcmArchiveRow[][] = [];
    for (const text of texts) {
      if (!text) continue;
      const rows = parseFxcmCsvRows(text);
      if (rows.length === 0) continue;
      batches.push(rows);
      count += rows.length;
    }
    collected.push(...batches);
  }
  const merged = collected.reverse().flat();
  return merged;
}

function frameRows(rows: FxcmArchiveRow[], opts: FxcmCandleParseOptions): Candle[] {
  const precision = opts.precision ?? fallbackFxcmPrecision(opts.symbol);
  const receivedAt = opts.now ?? Date.now();
  const out: Candle[] = [];
  for (const row of rows) {
    const mixed = midBar(row.bid, row.ask);
    if (!mixed) continue;
    out.push(
      annotateCandle(
        {
          time: row.time,
          open: roundToPrecision(mixed.bar.open, precision),
          high: roundToPrecision(mixed.bar.high, precision),
          low: roundToPrecision(mixed.bar.low, precision),
          close: roundToPrecision(mixed.bar.close, precision),
          volume: 0,
          volumeAvailable: false,
          closed: true,
          source: "fxcm",
          delayed: true,
        },
        {
          provider: "fxcm",
          symbol: opts.symbol,
          timeframe: opts.timeframe,
          basis: "mid",
          precision,
          spreadAtClose: roundToPrecision(mixed.spreadAtClose, precision),
          receivedAt,
        },
      ),
    );
  }
  return out;
}

function instrumentPrecision(symbol: string): number {
  return fallbackFxcmPrecision(symbol);
}

/** Most recent published week that contains rows for this instrument (used for delayed quotes). */
async function loadLatestFxcmRows(instrument: string, periodicity: "m1" | "H1", now = new Date()): Promise<FxcmArchiveRow[] | null> {
  let cursor = fxcmWeekForDate(now);
  for (let i = 0; i < 8; i++) {
    const text = await fetchFxcmArchive(periodicity, instrument, cursor);
    if (text) {
      const rows = parseFxcmCsvRows(text);
      if (rows.length > 0) return rows;
    }
    cursor = previousFxcmWeek(cursor);
  }
  return null;
}

const RELAY_PROTOCOL_NOTE = "FXCM live streaming is not available from the public archive and no browser endpoint is fabricated. Configure FXCM_STREAM_WS_URL with a relay that emits the documented normalized frames ({type:'candle'|'tick'|'error'}).";

export type ParsedFxcmRelayMessage =
  | { kind: "candle"; candle: Candle; closed: boolean }
  | { kind: "tick"; tick: NonNullable<ReturnType<typeof createNormalizedTick>> }
  | { kind: "error"; message: string };

/** Parse a frame from the operator-configured FXCM relay (documented in docs/market-data). */
export function parseFxcmRelayMessage(raw: unknown, opts: { symbol: string; timeframe: Timeframe; precision?: number }): ParsedFxcmRelayMessage | null {
  if (!raw || typeof raw !== "object") return null;
  const rec = raw as Record<string, unknown>;
  if (rec.type === "error") return { kind: "error", message: typeof rec.message === "string" ? rec.message : "FXCM relay error" };
  if (rec.type === "candle" && rec.candle && typeof rec.candle === "object") {
    const c = rec.candle as Record<string, unknown>;
    const time = toUtcEpochMs(c.time ?? c.epoch);
    const o = Number(c.open);
    const h = Number(c.high);
    const l = Number(c.low);
    const cl = Number(c.close);
    if (time === null || ![o, h, l, cl].every((v) => Number.isFinite(v) && v > 0)) return null;
    const closed = c.closed === true;
    const precision = opts.precision ?? fallbackFxcmPrecision(opts.symbol);
    return {
      kind: "candle",
      closed,
      candle: annotateCandle(
        { time: Math.floor(time / 1000), open: o, high: h, low: l, close: cl, volume: 0, volumeAvailable: false, closed, source: "fxcm", delayed: true },
        { provider: "fxcm", symbol: opts.symbol, timeframe: opts.timeframe, basis: "mid", precision, receivedAt: Date.now() },
      ),
    };
  }
  if (rec.type === "tick") {
    const tick = createNormalizedTick({
      provider: "fxcm",
      symbol: opts.symbol,
      time: rec.time ?? rec.epoch,
      bid: Number.isFinite(Number(rec.bid)) ? Number(rec.bid) : undefined,
      ask: Number.isFinite(Number(rec.ask)) ? Number(rec.ask) : undefined,
      quote: Number.isFinite(Number(rec.quote ?? rec.mid)) ? Number(rec.quote ?? rec.mid) : undefined,
      precision: opts.precision ?? fallbackFxcmPrecision(opts.symbol),
    });
    return tick ? { kind: "tick", tick } : null;
  }
  return null;
}

export const fxcmProvider: MarketProvider = {
  id: "fxcm",
  label: "FXCM",
  dataStatus: "delayed",
  capabilities: PROVIDER_CAPABILITIES.fxcm,
  isConfigured: () => true,
  missingEnv: () => [],
  normalizeSymbol: (symbol) => normalizeInstrumentSymbol("fxcm", symbol),

  async getCandles(symbol, timeframe, limit) {
    const sym = normalizeInstrumentSymbol("fxcm", symbol);
    const lim = Math.min(5000, Math.max(1, Math.round(limit || 500)));
    const source = FXCM_SOURCE[timeframe];
    const precision = instrumentPrecision(sym);
    const ttl = timeframe === "1m" || timeframe === "5m" ? 60_000 : 10 * 60_000;
    return cached(`fxcm:candles:${sym}:${timeframe}:${lim}`, ttl, async () => {
      const factor = source.aggregate
        ? timeframe === "1w"
          ? 7 * 24
          : timeframe === "1M"
            ? 31 * 24
            : estimateFactor(timeframe, source.periodicity)
        : 1;
      const need = source.periodicity === "m1" ? Math.min(30000, lim * factor + 120) : Math.min(24000, lim * factor + 240);
      const rows = await loadFxcmRows(sym, source.periodicity, need);
      if (rows.length === 0) {
        throw new MarketDataError(
          "fxcm",
          `No FXCM archive data found for ${sym}. The public archive (candledata.fxcorporate.com) may not cover this instrument or period.`,
          { code: "unknown_symbol" },
        );
      }
      const base = frameRows(rows, { symbol: sym, timeframe: source.periodicity === "m1" ? "1m" : "1h", precision });
      if (!source.aggregate) return base.slice(-lim);
      if (timeframe === "1w") {
        const agg = aggregateCalendar(base, "week", "UTC").slice(-lim);
        return agg.map((c) => annotateCandle(c, { provider: "fxcm", symbol: sym, timeframe, basis: "mid", precision }));
      }
      if (timeframe === "1M") {
        const agg = aggregateCalendar(base, "month", "UTC").slice(-lim);
        return agg.map((c) => annotateCandle(c, { provider: "fxcm", symbol: sym, timeframe, basis: "mid", precision }));
      }
      const seconds = timeframeSecondsFor(timeframe);
      const agg = aggregateCandles(base, seconds).slice(-lim);
      return agg.map((c) => annotateCandle(c, { provider: "fxcm", symbol: sym, timeframe, basis: "mid", precision }));
    });
  },

  async getQuote(symbol) {
    const sym = normalizeInstrumentSymbol("fxcm", symbol);
    const precision = instrumentPrecision(sym);
    return cached(`fxcm:quote:${sym}`, 60_000, async () => {
      const rows = (await cached(`fxcm:latest:${sym}`, 10 * 60_000, () => loadLatestFxcmRows(sym, "H1"))) ?? [];
      if (rows.length === 0) throw new MarketDataError("fxcm", `No FXCM archive data found for ${sym}.`, { code: "unknown_symbol" });
      const last = rows[rows.length - 1]!;
      const bid = roundToPrecision(last.bid.close, precision);
      const ask = roundToPrecision(last.ask.close, precision);
      const spread = ask - bid;
      const mid = roundToPrecision((bid + ask) / 2, precision);
      const prev = rows.length >= 2 ? rows[rows.length - 2]! : undefined;
      const prevMid = prev ? (prev.bid.close + prev.ask.close) / 2 : undefined;
      const changeAvailable = prevMid !== undefined && prevMid > 0;
      const change = changeAvailable ? mid - prevMid! : 0;
      return {
        symbol: sym,
        provider: "fxcm",
        price: mid,
        change,
        changePercent: changeAvailable ? (change / prevMid!) * 100 : 0,
        changeAvailable,
        time: last.time,
        status: "delayed",
        delayed: true,
        bid,
        ask,
        mid,
        spread: spread >= 0 ? roundToPrecision(spread, precision) : undefined,
        precision,
        basis: "mid",
      } satisfies Quote;
    });
  },

  async getQuotes(symbols) {
    const syms = [...new Set(symbols.map((s) => normalizeInstrumentSymbol("fxcm", s)))];
    const settled = await Promise.allSettled(syms.map((s) => this.getQuote(s)));
    const quotes = settled.filter((r): r is PromiseFulfilledResult<Quote> => r.status === "fulfilled").map((r) => r.value);
    if (quotes.length === 0 && syms.length > 0) {
      const first = settled.find((r): r is PromiseRejectedResult => r.status === "rejected")?.reason;
      throw first instanceof MarketDataError ? first : new MarketDataError("fxcm", "FXCM quote request failed.");
    }
    return quotes;
  },

  async searchSymbols(query, limit = 20) {
    const q = query.trim().toLowerCase();
    const catalog = instrumentsForProvider("fxcm");
    if (!q) return catalog.slice(0, limit);
    return catalog
      .filter((i) => i.symbol.toLowerCase().includes(q) || i.display.toLowerCase().includes(q) || i.name.toLowerCase().includes(q))
      .slice(0, limit);
  },

  subscribe(symbol, timeframe, handlers: ProviderStreamHandlers): ProviderSubscription {
    const relay = fxcmStreamRelayUrl();
    if (!relay) throw new MarketDataError("fxcm", RELAY_PROTOCOL_NOTE, { code: "unsupported_operation" });
    if (!providerSupportsStreaming("fxcm", timeframe)) {
      throw new MarketDataError("fxcm", `FXCM streaming does not support ${timeframe}.`, { code: "unsupported_timeframe" });
    }
    const sym = normalizeInstrumentSymbol("fxcm", symbol);
    const precision = instrumentPrecision(sym);
    const factory = socketFactoryOrDefault(handlers.socketFactory);
    const connection = new MarketStreamConnection({
      connect: (h) => {
        let created: { send(data: string): void; close(): void } | null = null;
        created = createSocketTransport(relay, factory, {
          onOpen: () => {
            created?.send(JSON.stringify({ action: "subscribe", provider: "fxcm", symbol: sym, timeframe }));
            h.onOpen();
          },
          onMessage: h.onMessage,
          onError: h.onError,
          onClose: h.onClose,
        });
        return created;
      },
      onMessage: (data) => {
        const parsed = parseFxcmRelayMessage(data, { symbol: sym, timeframe, precision });
        if (parsed?.kind === "candle") handlers.onCandle?.(parsed.candle, { closed: parsed.closed });
        else if (parsed?.kind === "tick") handlers.onTick?.(parsed.tick);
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
    });
    connection.start();
    return { close: () => connection.stop() };
  },
};

function timeframeSecondsFor(timeframe: Timeframe): number {
  const map: Record<Timeframe, number> = {
    "1m": 60,
    "2m": 120,
    "3m": 180,
    "5m": 300,
    "10m": 600,
    "15m": 900,
    "30m": 1800,
    "45m": 2700,
    "1h": 3600,
    "2h": 7200,
    "3h": 10800,
    "4h": 14400,
    "6h": 21600,
    "8h": 28800,
    "12h": 43200,
    "1d": 86400,
    "2d": 172800,
    "3d": 259200,
    "1w": 604800,
    "1M": 2592000,
  };
  return map[timeframe] ?? 3600;
}

function estimateFactor(timeframe: Timeframe, periodicity: "m1" | "H1"): number {
  if (timeframe === "1w" || timeframe === "1M") return periodicity === "H1" ? 120 : 5000;
  const base = periodicity === "m1" ? 60 : 3600;
  return Math.max(1, Math.ceil(timeframeSecondsFor(timeframe) / base));
}
