import { gzipSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearCache } from "./cache";
import {
  FXCM_SOURCE,
  fxcmArchivePath,
  fxcmProvider,
  fxcmWeekForDate,
  parseFxcmCsv,
  parseFxcmRelayMessage,
  parseFxcmTimestamp,
  previousFxcmWeek,
} from "./adapters/fxcm";
import { fxcmRestBase } from "./config";
import { TIMEFRAMES } from "../types";
import { resetProviderHealth } from "./health";

const originalFetch = globalThis.fetch;
const originalEnv = { ...process.env };

beforeEach(() => {
  clearCache();
  resetProviderHealth();
  delete process.env.FXCM_REST_BASE;
  delete process.env.FXCM_STREAM_WS_URL;
  delete process.env.FXCM_MAX_WEEKS;
});

afterEach(() => {
  vi.unstubAllGlobals();
  globalThis.fetch = originalFetch;
  process.env = { ...originalEnv };
});

function stamp(epochSec: number): string {
  const d = new Date(epochSec * 1000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()}/${d.getUTCFullYear()} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}.000`;
}

const recentStart = Math.floor((Date.now() - 9 * 86400_000) / 3600_000) * 3600;
const recentHours = [recentStart, recentStart + 3600, recentStart + 7200];

function csvFor(hours: number[], bidAsk = { bid: 1.1005, ask: 1.1013 }): string {
  return [
    "DateTime,BidOpen,BidHigh,BidLow,BidClose,AskOpen,AskHigh,AskLow,AskClose",
    ...hours.map(
      (t) =>
        `${stamp(t)},${(bidAsk.bid - 0.0005).toFixed(5)},${(bidAsk.bid + 0.0005).toFixed(5)},${(bidAsk.bid - 0.001).toFixed(5)},${bidAsk.bid.toFixed(5)},${(bidAsk.ask - 0.0005).toFixed(5)},${(bidAsk.ask + 0.0005).toFixed(5)},${(bidAsk.ask - 0.001).toFixed(5)},${bidAsk.ask.toFixed(5)}`,
    ),
  ].join("\r\n");
}

function weekOfRecent() {
  return fxcmWeekForDate(new Date(recentHours[0]! * 1000));
}

function archiveFetchMock(options: { includeRecentWeek?: boolean } = {}) {
  const include = options.includeRecentWeek ?? true;
  const paths = include
    ? [fxcmArchivePath("H1", "EURUSD", weekOfRecent()), fxcmArchivePath("m1", "EURUSD", weekOfRecent())]
    : [];
  return vi.fn(async (input: unknown) => {
    const url = String(input);
    if (paths.some((p) => url.endsWith(p))) {
      return new Response(gzipSync(csvFor(recentHours)), { status: 200, headers: { "Content-Type": "application/x-gzip" } });
    }
    return new Response("not found", { status: 404 });
  });
}

describe("FXCM archive calendar math", () => {
  it("numbers weeks with Sunday starts where week 1 contains January 4", () => {
    expect(fxcmWeekForDate(new Date("2026-12-24T12:00:00Z"))).toEqual({ year: 2026, week: 51 });
    expect(fxcmWeekForDate(new Date("2026-12-13T22:00:00Z"))).toEqual({ year: 2026, week: 50 });
    expect(fxcmWeekForDate(new Date("2026-01-04T22:00:00Z"))).toEqual({ year: 2026, week: 1 });
    expect(fxcmWeekForDate(new Date("2026-01-10T21:00:00Z"))).toEqual({ year: 2026, week: 1 });
    expect(fxcmWeekForDate(new Date("2025-12-28T22:00:00Z"))).toEqual({ year: 2025, week: 53 });
    expect(fxcmWeekForDate(new Date("2026-01-02T21:00:00Z"))).toEqual({ year: 2025, week: 53 });
    expect(fxcmWeekForDate(new Date("2024-12-29T22:00:00Z"))).toEqual({ year: 2025, week: 1 });
    expect(fxcmWeekForDate(new Date("2025-01-12T22:00:00Z"))).toEqual({ year: 2025, week: 3 });
  });

  it("steps backwards across year boundaries and builds archive paths", () => {
    expect(previousFxcmWeek({ year: 2026, week: 2 })).toEqual({ year: 2026, week: 1 });
    expect(previousFxcmWeek({ year: 2026, week: 1 })).toEqual({ year: 2025, week: 53 });
    expect(fxcmArchivePath("H1", "EURUSD", { year: 2026, week: 50 })).toBe("/H1/EURUSD/2026/50.csv.gz");
    expect(fxcmRestBase()).toBe("https://candledata.fxcorporate.com");
    process.env.FXCM_REST_BASE = "https://archive.example.com/";
    expect(fxcmRestBase()).toBe("https://archive.example.com");
  });

  it("declares a source periodicity for every timeframe", () => {
    for (const tf of TIMEFRAMES) {
      expect(["m1", "H1"]).toContain(FXCM_SOURCE[tf.id].periodicity);
    }
    expect(FXCM_SOURCE["1m"]).toEqual({ periodicity: "m1", aggregate: false });
    expect(FXCM_SOURCE["1h"]).toEqual({ periodicity: "H1", aggregate: false });
    expect(FXCM_SOURCE["4h"]).toEqual({ periodicity: "H1", aggregate: true });
  });
});

describe("FXCM CSV parsing", () => {
  it("parses M/D/YYYY HH:mm:ss.SSS timestamps as UTC", () => {
    expect(parseFxcmTimestamp("12/13/2026 22:00:00.000")).toBe(Date.UTC(2026, 11, 13, 22, 0, 0) / 1000);
    expect(parseFxcmTimestamp("1/4/2026 08:30:00.000")).toBe(Date.UTC(2026, 0, 4, 8, 30, 0) / 1000);
    expect(parseFxcmTimestamp("DateTime")).toBeNull();
    expect(parseFxcmTimestamp("nonsense")).toBeNull();
  });

  it("normalizes bid+ask OHLC rows to mid candles with spread and no fabricated volume", () => {
    const csv = [
      "DateTime,BidOpen,BidHigh,BidLow,BidClose,AskOpen,AskHigh,AskLow,AskClose",
      "12/13/2026 22:00:00.000,1.07822,1.07929,1.07822,1.07886,1.07908,1.07976,1.07881,1.07976",
      "12/13/2026 23:00:00.000,1.07886,1.07886,1.07828,1.07846,1.07976,1.07976,1.07830,1.07850",
      "12/13/2026 24:00:00.000,garbage,1,1,1,1,1,1,1",
    ].join("\r\n");
    const candles = parseFxcmCsv(csv, { symbol: "EURUSD", timeframe: "1h", now: 1700000000000 });
    expect(candles).toHaveLength(2);
    expect(candles[0]).toMatchObject({
      time: Date.UTC(2026, 11, 13, 22) / 1000,
      open: 1.07865,
      high: 1.07953,
      low: 1.07851,
      close: 1.07931,
      volume: 0,
      volumeAvailable: false,
      delayed: true,
      closed: true,
      source: "fxcm",
      provider: "fxcm",
      symbol: "EURUSD",
      timeframe: "1h",
      basis: "mid",
      precision: 5,
      receivedAt: 1700000000000,
    });
    expect(candles[0]!.spreadAtClose).toBeCloseTo(0.0009, 6);
    expect(candles[1]).toMatchObject({ time: Date.UTC(2026, 11, 13, 23) / 1000, close: 1.07848 });
  });

  it("uses 3 decimals for JPY pairs", () => {
    const csv = ["DateTime,BidOpen,BidHigh,BidLow,BidClose,AskOpen,AskHigh,AskLow,AskClose", "1/4/2026 22:00:00.000,153.100,153.200,153.000,153.150,153.130,153.230,153.030,153.180"].join("\r\n");
    const [candle] = parseFxcmCsv(csv, { symbol: "USDJPY", timeframe: "1h" });
    expect(candle).toMatchObject({ precision: 3, close: 153.165, spreadAtClose: 0.03 });
  });
});

describe("FXCM adapter", () => {
  it("serves hourly candles from the weekly archive and aggregates 4h bars", async () => {
    vi.stubGlobal("fetch", archiveFetchMock());
    const candles = await fxcmProvider.getCandles("EURUSD", "1h", 50);
    expect(candles).toHaveLength(3);
    expect(candles.every((c) => c.delayed === true && c.basis === "mid" && c.source === "fxcm")).toBe(true);

    const fourHour = await fxcmProvider.getCandles("EURUSD", "4h", 50);
    expect(fourHour.length).toBeGreaterThanOrEqual(1);
    expect(fourHour[0]!.time % 14400).toBe(0);
    expect(fourHour[0]!.basis).toBe("mid");
  });

  it("returns a delayed quote from the latest published bid/ask close", async () => {
    vi.stubGlobal("fetch", archiveFetchMock());
    const quote = await fxcmProvider.getQuote("EURUSD");
    expect(quote).toMatchObject({
      symbol: "EURUSD",
      provider: "fxcm",
      status: "delayed",
      delayed: true,
      bid: 1.1005,
      ask: 1.1013,
      mid: 1.1009,
      precision: 5,
      basis: "mid",
      changeAvailable: true,
      time: recentHours[2],
    });
    expect(quote.spread).toBeCloseTo(0.0008, 6);
    expect(quote.price).toBeCloseTo(1.1009, 8);
  });

  it("reports unknown_symbol when the archive has no data for the instrument", async () => {
    process.env.FXCM_MAX_WEEKS = "3";
    vi.stubGlobal("fetch", archiveFetchMock({ includeRecentWeek: false }));
    await expect(fxcmProvider.getCandles("EURUSD", "1h", 50)).rejects.toMatchObject({ code: "unknown_symbol", provider: "fxcm" });
  });

  it("only lists FX pairs it can serve (no metals in the public archive)", () => {
    const fxcmSymbols = fxcmProvider.normalizeSymbol("eur/usd");
    expect(fxcmSymbols).toBe("EURUSD");
    return fxcmProvider.searchSymbols("XAU").then((results) => {
      expect(results).toHaveLength(0);
    });
  });

  it("refuses live streaming without an operator-configured relay", () => {
    expect(() => fxcmProvider.subscribe!("EURUSD", "1m", { socketFactory: () => { throw new Error("should not connect"); } })).toThrowError(/FXCM_STREAM_WS_URL/);
  });

  it("connects to the relay when FXCM_STREAM_WS_URL is configured and parses normalized frames", async () => {
    process.env.FXCM_STREAM_WS_URL = "wss://relay.example/ws";
    const sockets: Array<{ url: string; sent: string[]; closed: boolean; onopen: ((e: unknown) => void) | null; onmessage: ((e: { data: unknown }) => void) | null; onerror: ((e: unknown) => void) | null; onclose: ((e: { code?: number; reason?: string }) => void) | null; send(d: string): void; close(): void }> = [];
    const factory = (url: string) => {
      const s = {
        url,
        sent: [] as string[],
        closed: false,
        onopen: null as ((e: unknown) => void) | null,
        onmessage: null as ((e: { data: unknown }) => void) | null,
        onerror: null as ((e: unknown) => void) | null,
        onclose: null as ((e: { code?: number; reason?: string }) => void) | null,
        send(d: string) {
          this.sent.push(d);
        },
        close() {
          this.closed = true;
        },
      };
      sockets.push(s);
      return s;
    };
    const ticks: unknown[] = [];
    const candles: unknown[] = [];
    const sub = fxcmProvider.subscribe!("EURUSD", "1m", { onTick: (t) => ticks.push(t), onCandle: (c) => candles.push(c), socketFactory: factory });
    sockets[0]!.onopen?.({});
    expect(JSON.parse(sockets[0]!.sent[0]!)).toEqual({ action: "subscribe", provider: "fxcm", symbol: "EURUSD", timeframe: "1m" });
    sockets[0]!.onmessage?.({ data: JSON.stringify({ type: "tick", time: Date.UTC(2026, 0, 5, 12, 0, 0), bid: 1.101, ask: 1.1013 }) });
    sockets[0]!.onmessage?.({ data: JSON.stringify({ type: "candle", candle: { time: Date.UTC(2026, 0, 5, 12, 0, 0), open: 1.1, high: 1.102, low: 1.099, close: 1.101 } }) });
    expect(ticks[0]).toMatchObject({ provider: "fxcm", symbol: "EURUSD", bid: 1.101, ask: 1.1013, precision: 5, basis: "mid" });
    expect(candles[0]).toMatchObject({ source: "fxcm", basis: "mid", time: Date.UTC(2026, 0, 5, 12, 0, 0) / 1000 });
    sub.close();
    expect(sockets[0]!.closed).toBe(true);
  });

  it("parses relay error frames and rejects malformed ones", () => {
    expect(parseFxcmRelayMessage({ type: "error", message: "overloaded" }, { symbol: "EURUSD", timeframe: "1m" })).toEqual({ kind: "error", message: "overloaded" });
    expect(parseFxcmRelayMessage({ type: "tick", time: "bad", bid: 1 }, { symbol: "EURUSD", timeframe: "1m" })).toBeNull();
    expect(parseFxcmRelayMessage({ type: "candle", candle: { time: 1700000000, open: 0, high: 1, low: 1, close: 1 } }, { symbol: "EURUSD", timeframe: "1m" })).toBeNull();
    expect(parseFxcmRelayMessage(null, { symbol: "EURUSD", timeframe: "1m" })).toBeNull();
  });
});
