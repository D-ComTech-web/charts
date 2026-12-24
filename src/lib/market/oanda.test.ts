import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearCache } from "./cache";
import {
  OANDA_AGGREGATION,
  OANDA_GRANULARITY,
  fallbackOandaPrecision,
  oandaProvider,
  parseOandaCandlesResponse,
  parseOandaInstrumentsResponse,
  parseOandaPricingResponse,
  parseOandaStreamMessage,
} from "./adapters/oanda";
import { oandaConfig } from "./config";
import { TIMEFRAMES } from "../types";
import { resetProviderHealth } from "./health";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const originalFetch = globalThis.fetch;
const originalEnv = { ...process.env };

function configure(overrides: Record<string, string> = {}) {
  process.env.OANDA_API_TOKEN = "test-token";
  process.env.OANDA_ACCOUNT_ID = "101-001-1234567-001";
  process.env.OANDA_ENVIRONMENT = "practice";
  for (const [k, v] of Object.entries(overrides)) process.env[k] = v;
}

beforeEach(() => {
  clearCache();
  resetProviderHealth();
  delete process.env.OANDA_API_TOKEN;
  delete process.env.OANDA_ACCOUNT_ID;
  delete process.env.OANDA_ENVIRONMENT;
  delete process.env.OANDA_API_HOST;
  delete process.env.OANDA_STREAM_HOST;
});

afterEach(() => {
  vi.unstubAllGlobals();
  globalThis.fetch = originalFetch;
  process.env = { ...originalEnv };
});

describe("OANDA configuration", () => {
  it("supports practice and live environments with separate hosts", () => {
    configure();
    expect(oandaConfig()).toMatchObject({ environment: "practice", apiHost: "https://api-fxpractice.oanda.com", streamHost: "https://stream-fxpractice.oanda.com" });
    configure({ OANDA_ENVIRONMENT: "live" });
    expect(oandaConfig()).toMatchObject({ environment: "live", apiHost: "https://api-fxtrade.oanda.com", streamHost: "https://stream-fxtrade.oanda.com" });
    configure({ OANDA_ENVIRONMENT: "paper" });
    expect(oandaConfig()).toBeNull();
  });

  it("maps every app timeframe to a native granularity or a documented aggregation", () => {
    for (const tf of TIMEFRAMES) {
      const native = OANDA_GRANULARITY[tf.id];
      const agg = OANDA_AGGREGATION[tf.id];
      expect(Boolean(native) || Boolean(agg)).toBe(true);
      if (agg) expect(OANDA_GRANULARITY[agg.base]).toBe(agg.granularity);
    }
    expect(OANDA_GRANULARITY["1M"]).toBe("M");
    expect(OANDA_GRANULARITY["1w"]).toBe("W");
    expect(OANDA_AGGREGATION["3m"]).toEqual({ base: "1m", granularity: "M1", factor: 3 });
    expect(OANDA_AGGREGATION["45m"]).toEqual({ base: "15m", granularity: "M15", factor: 3 });
  });

  it("derives fallback precision from the instrument name", () => {
    expect(fallbackOandaPrecision("EUR_USD")).toBe(5);
    expect(fallbackOandaPrecision("USD_JPY")).toBe(3);
    expect(fallbackOandaPrecision("XAU_USD")).toBe(2);
    expect(fallbackOandaPrecision("XAG_USD")).toBe(3);
  });
});

describe("OANDA parsers", () => {
  const rawCandles = {
    candles: [
      {
        complete: true,
        volume: 100,
        time: "2023-11-14T22:00:00.000000000Z",
        bid: { o: "1.10000", h: "1.10100", l: "1.09900", c: "1.10000" },
        ask: { o: "1.10030", h: "1.10130", l: "1.09930", c: "1.10030" },
      },
      {
        complete: false,
        volume: 40,
        time: "2023-11-14T21:00:00.000000000Z",
        mid: { o: "1.1000", h: "1.1008", l: "1.0996", c: "1.1004" },
      },
      { complete: true, time: "bad-time", mid: { o: "1", h: "1", l: "1", c: "1" } },
      { complete: true, time: "2023-11-14T23:00:00.000000000Z", bid: { o: "1", h: "1", l: "1", c: "1" } },
    ],
  };

  it("normalizes bid+ask candles to mid OHLC with spread metadata, sorted ascending", () => {
    const candles = parseOandaCandlesResponse(rawCandles, { symbol: "EUR_USD", timeframe: "1h", precision: 5, now: 1700000000000 });
    expect(candles).toHaveLength(2);
    // 21:00 is the mid-only, still-forming candle → sorted first, basis mid, no spread fabricated
    expect(candles[0]).toMatchObject({
      time: 1699995600,
      open: 1.1,
      high: 1.1008,
      low: 1.0996,
      close: 1.1004,
      volume: 40,
      volumeAvailable: true,
      closed: false,
      source: "oanda",
      provider: "oanda",
      symbol: "EUR_USD",
      timeframe: "1h",
      basis: "mid",
      precision: 5,
      receivedAt: 1700000000000,
    });
    expect(candles[0]!.spreadAtClose).toBeUndefined();
    // 22:00 is the completed bid+ask candle → mid OHLC with spread metadata
    expect(candles[1]).toMatchObject({ time: 1699999200, open: 1.10015, high: 1.10115, low: 1.09915, close: 1.10015, volume: 100, volumeAvailable: true, closed: true });
    expect(candles[1]!.spreadAtClose).toBeCloseTo(0.0003, 6);
  });

  it("parses pricing snapshots into quotes with distinct bid/ask/mid/spread", () => {
    const quotes = parseOandaPricingResponse(
      {
        prices: [
          {
            instrument: "EUR_USD",
            time: "2023-11-14T22:00:00.000000000Z",
            tradeable: true,
            bids: [{ price: "1.10100", liquidity: 1000 }],
            asks: [{ price: "1.10130", liquidity: 1000 }],
          },
          { instrument: "XAU_USD", time: "2023-11-14T22:00:00.000000000Z", bids: [{ price: "2040.10" }], asks: [] },
          { instrument: "BAD", time: "2023-11-14T22:00:00.000000000Z", bids: [], asks: [] },
        ],
      },
      (sym) => (sym === "EUR_USD" ? 5 : 2),
    );
    expect(quotes).toHaveLength(2);
    expect(quotes[0]).toMatchObject({ symbol: "EUR_USD", provider: "oanda", bid: 1.101, ask: 1.1013, price: 1.10115, basis: "mid", precision: 5, time: 1699999200, status: "live", changeAvailable: false });
    expect(quotes[0]!.spread).toBeCloseTo(0.0003, 6);
    // One-sided book: bid is kept, mid/spread are not fabricated
    expect(quotes[1]).toMatchObject({ symbol: "XAU_USD", bid: 2040.1, price: 2040.1 });
    expect(quotes[1]!.ask).toBeUndefined();
    expect(quotes[1]!.mid).toBeUndefined();
    expect(quotes[1]!.spread).toBeUndefined();
  });

  it("parses pricing stream frames (PRICE, HEARTBEAT, error)", () => {
    const price = parseOandaStreamMessage(
      {
        type: "PRICE",
        instrument: "EUR_USD",
        time: "2023-11-14T22:00:00.000000000Z",
        bids: [{ price: "1.10100" }],
        asks: [{ price: "1.10130" }],
        tradeable: true,
      },
      () => 5,
    );
    expect(price).toMatchObject({ kind: "price", symbol: "EUR_USD", time: 1699999200, bid: 1.101, ask: 1.1013, mid: 1.10115, precision: 5, tradeable: true });
    expect(parseOandaStreamMessage({ type: "HEARTBEAT", time: "2023-11-14T22:00:05.000000000Z" })).toMatchObject({ kind: "heartbeat", time: 1699999205 });
    expect(parseOandaStreamMessage({ type: "PRICE", instrument: "EUR_USD", time: "bad", bids: [], asks: [] })).toBeNull();
  });

  it("maps OANDA instruments with precision and canonical route keys", () => {
    const list = parseOandaInstrumentsResponse({
      instruments: [
        { name: "EUR_USD", displayName: "EUR/USD", type: "CURRENCY", displayPrecision: 5, pipLocation: -4 },
        { name: "XAU_USD", displayName: "XAU/USD", type: "METAL", displayPrecision: 3, pipLocation: -2 },
        { name: "US30_USD", displayName: "US 30", type: "CFD", displayPrecision: 1, pipLocation: 0 },
      ],
    });
    expect(list).toHaveLength(3);
    expect(list[0]).toMatchObject({ name: "EUR_USD", displayPrecision: 5, routeKey: "FX:EURUSD" });
    expect(list[1]).toMatchObject({ name: "XAU_USD", displayPrecision: 3, routeKey: "METAL:XAUUSD" });
    expect(list[2]?.routeKey).toBeUndefined();
  });
});

describe("OANDA adapter", () => {
  it("reports not_configured with the missing env list", async () => {
    await expect(oandaProvider.getCandles("EUR_USD", "1h", 100)).rejects.toMatchObject({
      code: "not_configured",
      provider: "oanda",
      missingEnv: ["OANDA_API_TOKEN", "OANDA_ACCOUNT_ID", "OANDA_ENVIRONMENT"],
    });
  });

  it("rejects an invalid OANDA_ENVIRONMENT value", async () => {
    configure({ OANDA_ENVIRONMENT: "paper" });
    await expect(oandaProvider.getCandles("EUR_USD", "1h", 100)).rejects.toMatchObject({ code: "not_configured" });
  });

  it("fetches candles with Bearer auth from the environment host and mounts the account path", async () => {
    configure({ OANDA_ENVIRONMENT: "live" });
    const fetchMock = vi.fn(async (input: unknown, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/instruments/EUR_USD/candles")) {
        return json({
          candles: [
            {
              complete: true,
              volume: 10,
              time: "2023-11-14T22:00:00.000000000Z",
              bid: { o: "1.1000", h: "1.1010", l: "1.0990", c: "1.1000" },
              ask: { o: "1.1003", h: "1.1013", l: "1.0993", c: "1.1003" },
            },
          ],
        });
      }
      if (url.includes("/instruments")) {
        return json({ instruments: [{ name: "EUR_USD", type: "CURRENCY", displayPrecision: 5 }] });
      }
      return json({}, 404);
    });
    vi.stubGlobal("fetch", fetchMock);
    const candles = await oandaProvider.getCandles("EUR/USD", "1h", 100);
    expect(candles).toHaveLength(1);
    expect(candles[0]!.close).toBeCloseTo(1.10015, 8);
    const candleCall = fetchMock.mock.calls.find(([u]) => String(u).includes("/candles"));
    expect(String(candleCall![0])).toBe("https://api-fxtrade.oanda.com/v3/accounts/101-001-1234567-001/instruments/EUR_USD/candles?granularity=H1&count=100&price=BA");
    expect((candleCall![1] as RequestInit).headers).toMatchObject({ Authorization: "Bearer test-token" });
  });

  it("aggregates 3m candles from 1m when OANDA has no native granularity", async () => {
    configure();
    const start = Date.UTC(2024, 0, 15, 12, 0, 0) / 1000;
    const bar = (t: number, o: number, h: number, l: number, c: number) => ({
      complete: true,
      volume: 1,
      time: new Date(t * 1000).toISOString(),
      bid: { o: String(o - 0.0001), h: String(h - 0.0001), l: String(l - 0.0001), c: String(c - 0.0001) },
      ask: { o: String(o + 0.0001), h: String(h + 0.0001), l: String(l + 0.0001), c: String(c + 0.0001) },
    });
    const fetchMock = vi.fn(async (input: unknown) => {
      const url = String(input);
      if (url.includes("/candles")) {
        expect(url).toContain("granularity=M1");
        return json({
          candles: [
            bar(start, 1.1, 1.102, 1.099, 1.101),
            bar(start + 60, 1.101, 1.104, 1.1, 1.103),
            bar(start + 120, 1.103, 1.105, 1.102, 1.104),
            bar(start + 180, 1.104, 1.106, 1.103, 1.105),
          ],
        });
      }
      return json({ instruments: [{ name: "EUR_USD", type: "CURRENCY", displayPrecision: 5 }] });
    });
    vi.stubGlobal("fetch", fetchMock);
    const candles = await oandaProvider.getCandles("EUR_USD", "3m", 50);
    expect(candles).toHaveLength(2);
    expect(candles[0]).toMatchObject({ time: start, open: 1.1, high: 1.105, low: 1.099, close: 1.104, basis: "mid", provider: "oanda", timeframe: "3m" });
    expect(candles[1]).toMatchObject({ time: start + 180, open: 1.104, high: 1.106, low: 1.103, close: 1.105 });
  });

  it("maps HTTP 401 to an authentication_error without leaking the token", async () => {
    configure();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: unknown) => {
        if (String(input).includes("/candles")) return json({ errorMessage: "Insufficient authorization to perform request." }, 401);
        return json({ instruments: [] });
      }),
    );
    await expect(oandaProvider.getCandles("EUR_USD", "1h", 100)).rejects.toMatchObject({ code: "authentication_error", provider: "oanda" });
    try {
      await oandaProvider.getCandles("EUR_USD", "1h", 100);
    } catch (e) {
      expect((e as Error).message).toContain("OANDA_API_TOKEN");
      expect((e as Error).message).not.toContain("test-token");
    }
  });

  it("maps HTTP 429 to rate_limited", async () => {
    configure();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: unknown) => {
        if (String(input).includes("/candles")) return json({ errorMessage: "Too many requests" }, 429);
        return json({ instruments: [] });
      }),
    );
    await expect(oandaProvider.getCandles("EUR_USD", "1h", 100)).rejects.toMatchObject({ code: "rate_limited" });
  });

  it("streams the pricing endpoint over HTTP NDJSON and emits normalized ticks", async () => {
    configure();
    const frames = [
      JSON.stringify({ type: "HEARTBEAT", time: "2023-11-14T22:00:01.000000000Z" }),
      JSON.stringify({
        type: "PRICE",
        instrument: "EUR_USD",
        time: "2023-11-14T22:00:02.000000000Z",
        bids: [{ price: "1.10100" }],
        asks: [{ price: "1.10130" }],
        tradeable: true,
      }),
    ].join("\n") + "\n";
    const encoder = new TextEncoder();
    let capturedSignal: AbortSignal | undefined;
    const fetchMock = vi.fn(async (input: unknown, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/pricing/stream")) capturedSignal = init?.signal ?? undefined;
      if (url.includes("/pricing/stream")) {
        const stream = new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(encoder.encode(frames));
          },
        });
        return new Response(stream, { status: 200, headers: { "Content-Type": "application/json" } });
      }
      return json({ instruments: [{ name: "EUR_USD", type: "CURRENCY", displayPrecision: 5 }] });
    });
    vi.stubGlobal("fetch", fetchMock);
    const ticks: Array<Record<string, unknown>> = [];
    const sub = oandaProvider.subscribe!("EUR_USD", "1m", { onTick: (t) => ticks.push(t as unknown as Record<string, unknown>) });
    await new Promise((r) => setTimeout(r, 30));
    expect(ticks).toHaveLength(1);
    expect(ticks[0]).toMatchObject({ provider: "oanda", symbol: "EUR_USD", bid: 1.101, ask: 1.1013, mid: 1.10115, spread: 0.0003, basis: "mid", time: 1699999202 });
    const streamCall = fetchMock.mock.calls.find(([u]) => String(u).includes("/pricing/stream"));
    expect(String(streamCall![0])).toBe("https://stream-fxpractice.oanda.com/v3/accounts/101-001-1234567-001/pricing/stream?instruments=EUR_USD");
    expect((streamCall![1] as RequestInit).headers).toMatchObject({ Authorization: "Bearer test-token" });
    sub.close();
    expect(capturedSignal?.aborted).toBe(true);
  });
});
