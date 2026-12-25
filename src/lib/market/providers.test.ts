import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearCache } from "./cache";
import { PROVIDER_CAPABILITIES, allProviderCapabilities, providerCapabilities, providerSupportsStreaming } from "./capabilities";
import { providerConfiguration } from "./config";
import { binanceProvider } from "./adapters/binance";
import { demoProvider } from "./adapters/demo";
import { derivProvider, derivWsUrl } from "./adapters/deriv";
import { fxcmProvider } from "./adapters/fxcm";
import { twelveDataProvider } from "./adapters/twelvedata";
import { yahooProvider } from "./adapters/yahoo";
import { MarketDataError } from "./provider-types";
import { PROVIDER_IDS, isTimeframe } from "../types";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const originalFetch = globalThis.fetch;
const originalWebSocket = (globalThis as { WebSocket?: unknown }).WebSocket;

function resetMarketEnv() {
  delete process.env.TWELVE_DATA_API_KEY;
  delete process.env.TWELVE_DATA_RPM;
  delete process.env.DERIV_APP_ID;
  delete process.env.DERIV_WS_URL;
}

beforeEach(() => {
  clearCache();
  resetMarketEnv();
});

afterEach(() => {
  resetMarketEnv();
  vi.unstubAllGlobals();
  globalThis.fetch = originalFetch;
  (globalThis as { WebSocket?: unknown }).WebSocket = originalWebSocket;
});

class ManualSocket {
  url: string;
  sent: string[] = [];
  closed = false;
  onopen: ((e: unknown) => void) | null = null;
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onerror: ((e: unknown) => void) | null = null;
  onclose: ((e: { code?: number; reason?: string }) => void) | null = null;
  constructor(url: string) {
    this.url = url;
  }
  send(d: string) {
    this.sent.push(d);
  }
  close() {
    this.closed = true;
  }
  triggerOpen() {
    this.onopen?.({});
  }
  triggerMessage(data: unknown) {
    this.onmessage?.({ data: typeof data === "string" ? data : JSON.stringify(data) });
  }
  triggerError() {
    this.onerror?.({});
  }
  triggerClose(code = 1006) {
    this.onclose?.({ code, reason: "closed" });
  }
}

describe("provider capabilities", () => {
  it("declares every required capability for all providers", () => {
    const caps = allProviderCapabilities();
    expect(caps.map((c) => c.id)).toEqual(PROVIDER_IDS);
    for (const cap of caps) {
      expect(cap.assetClasses.length).toBeGreaterThan(0);
      expect(cap.timeframes.length).toBeGreaterThan(0);
      expect(cap.timeframes.every(isTimeframe)).toBe(true);
      expect(typeof cap.historicalCandles.available).toBe("boolean");
      expect(typeof cap.liveStreaming.available).toBe("boolean");
      expect(typeof cap.quotes.available).toBe("boolean");
      expect(cap.rateLimit.requestsPerMinute).toBeGreaterThan(0);
      expect(cap.subscriptionLimit.note.length).toBeGreaterThan(0);
      expect(cap.marketHours.length).toBeGreaterThan(0);
      expect(cap.licensing.length).toBeGreaterThan(0);
    }
  });

  it("marks delayed, DEMO and streaming capabilities honestly", () => {
    expect(providerCapabilities("yahoo").dataStatus).toBe("delayed");
    expect(providerCapabilities("yahoo").liveStreaming.available).toBe(false);
    expect(providerCapabilities("demo").dataStatus).toBe("sample");
    expect(providerCapabilities("demo").liveStreaming.available).toBe(false);
    expect(providerCapabilities("binance").liveStreaming.available).toBe(true);
    expect(providerCapabilities("twelvedata").requiresCredentials).toEqual(["TWELVE_DATA_API_KEY"]);
    expect(providerCapabilities("deriv").requiresCredentials).toEqual([]);
    expect(providerCapabilities("oanda").requiresCredentials).toEqual(["OANDA_API_TOKEN", "OANDA_ACCOUNT_ID", "OANDA_ENVIRONMENT"]);
    expect(providerCapabilities("oanda").assetClasses).toEqual(["forex", "commodities"]);
    expect(providerCapabilities("oanda").liveStreaming.available).toBe(true);
    expect(providerCapabilities("fxcm").dataStatus).toBe("delayed");
    expect(providerCapabilities("fxcm").assetClasses).toEqual(["forex"]);
    expect(providerCapabilities("fxcm").liveStreaming.available).toBe(false);
    expect(providerSupportsStreaming("deriv", "1h")).toBe(true);
    expect(providerSupportsStreaming("deriv", "1w")).toBe(false);
    expect(providerSupportsStreaming("yahoo")).toBe(false);
    expect(providerSupportsStreaming("fxcm", "1h")).toBe(false);
    expect(providerSupportsStreaming("fxcm", "1h", { FXCM_STREAM_WS_URL: "wss://relay.example/ws" })).toBe(true);
  });

  it("reports configuration without exposing values", () => {
    process.env.OANDA_API_TOKEN = "super-secret-token";
    process.env.OANDA_ACCOUNT_ID = "101-001-1234567-001";
    process.env.OANDA_ENVIRONMENT = "practice";
    expect(PROVIDER_CAPABILITIES.deriv.requiresCredentials).toEqual([]);
    expect(derivProvider.isConfigured()).toBe(true);
    expect(derivProvider.isConfigured({})).toBe(true);
    expect(twelveDataProvider.isConfigured()).toBe(false);
    expect(demoProvider.isConfigured()).toBe(true);
    const cfg = providerConfiguration("twelvedata", {});
    expect(cfg).toEqual({ id: "twelvedata", configured: false, missingEnv: ["TWELVE_DATA_API_KEY"], requiresCredentials: ["TWELVE_DATA_API_KEY"] });
    const oandaCfg = providerConfiguration("oanda", {});
    expect(oandaCfg).toEqual({
      id: "oanda",
      configured: false,
      missingEnv: ["OANDA_API_TOKEN", "OANDA_ACCOUNT_ID", "OANDA_ENVIRONMENT"],
      requiresCredentials: ["OANDA_API_TOKEN", "OANDA_ACCOUNT_ID", "OANDA_ENVIRONMENT"],
    });
    process.env.OANDA_ENVIRONMENT = "invalid";
    expect(providerConfiguration("oanda").missingEnv).toEqual([]);
    expect(fxcmProvider.isConfigured()).toBe(true);
    expect(JSON.stringify(providerConfiguration("oanda"))).not.toContain("super-secret-token");
  });
});

describe("Binance adapter", () => {
  it("parses klines and falls back to the second REST host", async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new Error("host down"))
      .mockResolvedValueOnce(
        json([
          [1700000000000, "100", "112", "95", "110", "1234", 0, "0", 0, "0", "0", "0"],
          [1700000060000, "110", "115", "108", "114", "567", 0, "0", 0, "0", "0", "0"],
        ]),
      );
    vi.stubGlobal("fetch", fetchMock);
    const candles = await binanceProvider.getCandles("BTCUSDT", "1m", 20);
    expect(candles).toHaveLength(2);
    expect(candles[0]).toMatchObject({ time: 1700000000, open: 100, high: 112, low: 95, close: 110, volume: 1234, volumeAvailable: true, source: "binance" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const firstUrl = String(fetchMock.mock.calls[0]?.[0]);
    const secondUrl = String(fetchMock.mock.calls[1]?.[0]);
    expect(firstUrl).toContain("data-api.binance.vision");
    expect(secondUrl).toContain("api.binance.com");
  });

  it("drops malformed kline rows instead of repairing them", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        json([
          [1700000000000, "100", "112", "95", "110", "1234"],
          ["bad", "1", "2", "3", "4", "5"],
          [1700000060000, "110", "105", "108", "114", "567"], // invalid high/low handled by validation layer
        ]),
      ),
    );
    const candles = await binanceProvider.getCandles("BTCUSDT", "1m", 20);
    expect(candles).toHaveLength(2);
    expect(candles.every((c) => Number.isFinite(c.close))).toBe(true);
  });

  it("returns an honest network error when both hosts fail", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    await expect(binanceProvider.getCandles("BTCUSDT", "1h", 20)).rejects.toMatchObject({ name: "MarketDataError", code: "network_error", provider: "binance" });
  });

  it("parses quotes and batch quotes", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.includes("symbols=")) {
          return json([
            { symbol: "BTCUSDT", lastPrice: "65000", priceChangePercent: "2.5", priceChange: "1500", highPrice: "66000", lowPrice: "63000", quoteVolume: "999", closeTime: 1700000000000 },
          ]);
        }
        return json({ symbol: "ETHUSDT", lastPrice: "3200", priceChangePercent: "-1.2", priceChange: "-40", highPrice: "3300", lowPrice: "3100", quoteVolume: "555", closeTime: 1700000000000 });
      }),
    );
    const q = await binanceProvider.getQuote("ETHUSDT");
    expect(q).toMatchObject({ symbol: "ETHUSDT", provider: "binance", price: 3200, changePercent: -1.2, status: "live", changeAvailable: true });
    const batch = await binanceProvider.getQuotes(["BTCUSDT", "ETHUSDT"]);
    expect(batch).toHaveLength(1);
    expect(batch[0]).toMatchObject({ symbol: "BTCUSDT", price: 65000, status: "live" });
  });

  it("streams klines over WebSocket, parses updates and cleans up on close", async () => {
    const sockets: ManualSocket[] = [];
    const factory = (url: string) => {
      const s = new ManualSocket(url);
      sockets.push(s);
      return s;
    };
    const candles: unknown[] = [];
    const states: string[] = [];
    const sub = binanceProvider.subscribe!("BTCUSDT", "1m", {
      onCandle: (c, meta) => candles.push({ c, meta }),
      onStateChange: (s) => states.push(s.state),
      socketFactory: factory,
    });
    expect(sockets).toHaveLength(1);
    expect(sockets[0]!.url).toContain("btcusdt@kline_1m");
    sockets[0]!.triggerOpen();
    expect(states).toContain("connected");
    sockets[0]!.triggerMessage({
      e: "kline",
      k: { t: 1700000000000, o: "100", h: "110", l: "90", c: "105", v: "42", x: false },
    });
    expect(candles).toHaveLength(1);
    expect(candles[0]).toMatchObject({ meta: { closed: false }, c: { time: 1700000000, close: 105, source: "binance" } });
    sockets[0]!.triggerMessage({ e: "kline", k: { t: 1700000000000, o: "100", h: "112", l: "90", c: "108", v: "50", x: true } });
    expect(candles[1]).toMatchObject({ meta: { closed: true } });
    sub.close();
    expect(sockets[0]!.closed).toBe(true);
  });
});

describe("Twelve Data adapter", () => {
  it("reports not_configured with the missing env var and makes no network call", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(twelveDataProvider.getCandles("EUR/USD", "1h", 100)).rejects.toMatchObject({
      name: "MarketDataError",
      code: "not_configured",
      provider: "twelvedata",
      missingEnv: ["TWELVE_DATA_API_KEY"],
    });
    await expect(twelveDataProvider.getQuote("EUR/USD")).rejects.toBeInstanceOf(MarketDataError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("parses time_series into UTC candles and never invents volume", async () => {
    process.env.TWELVE_DATA_API_KEY = "test-key";
    process.env.TWELVE_DATA_RPM = "600";
    const fetchMock = vi.fn().mockResolvedValue(
      json({
        meta: { symbol: "EUR/USD", interval: "1h" },
        values: [
          { datetime: "2024-01-15 12:00:00", open: "1.1", high: "1.2", low: "1.0", close: "1.15" },
          { datetime: "2024-01-15 13:00:00", open: "1.15", high: "1.2", low: "1.1", close: "1.18", volume: "100" },
        ],
        status: "ok",
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const candles = await twelveDataProvider.getCandles("EUR/USD", "1h", 100);
    const url = new URL(String(fetchMock.mock.calls[0]?.[0]));
    expect(url.origin + url.pathname).toBe("https://api.twelvedata.com/time_series");
    expect(url.searchParams.get("symbol")).toBe("EUR/USD");
    expect(url.searchParams.get("interval")).toBe("1h");
    expect(url.searchParams.get("timezone")).toBe("UTC");
    expect(url.searchParams.get("apikey")).toBe("test-key");
    expect(candles).toHaveLength(2);
    expect(candles[0]).toMatchObject({ time: Date.UTC(2024, 0, 15, 12) / 1000, open: 1.1, close: 1.15, volume: 0, volumeAvailable: false, source: "twelvedata" });
    expect(candles[1]).toMatchObject({ volume: 100, volumeAvailable: true });
  });

  it("maps provider API errors and rate limits honestly", async () => {
    process.env.TWELVE_DATA_API_KEY = "test-key";
    process.env.TWELVE_DATA_RPM = "600";
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(json({ code: 429, message: "API limit reached", status: "error" })));
    clearCache();
    await expect(twelveDataProvider.getCandles("AAPL", "1h", 50)).rejects.toMatchObject({ code: "rate_limited" });
    clearCache();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(json({ code: 400, message: "symbol not found", status: "error" })));
    await expect(twelveDataProvider.getCandles("AAPL", "1h", 50)).rejects.toMatchObject({ code: "provider_error" });
  });

  it("parses quotes and symbol search results", async () => {
    process.env.TWELVE_DATA_API_KEY = "test-key";
    process.env.TWELVE_DATA_RPM = "600";
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes("/quote")) {
        return json({
          symbol: "EUR/USD",
          close: "1.15",
          previous_close: "1.10",
          change: "0.05",
          percent_change: "4.545",
          high: "1.2",
          low: "1.05",
          timestamp: 1700000000,
        });
      }
      return json({
        data: [
          { symbol: "EUR/USD", instrument_name: "Euro / US Dollar", instrument_type: "Physical Currency", exchange: "FX" },
          { symbol: "AAPL", instrument_name: "Apple Inc", instrument_type: "Common Stock", exchange: "NASDAQ" },
          { symbol: "BTC/USD", instrument_name: "Bitcoin", instrument_type: "Digital Currency", exchange: "Crypto" },
        ],
        status: "ok",
      });
    });
    vi.stubGlobal("fetch", fetchMock);
    const quote = await twelveDataProvider.getQuote("EUR/USD");
    expect(quote).toMatchObject({ symbol: "EUR/USD", provider: "twelvedata", price: 1.15, change: 0.05, changePercent: 4.545, status: "live", changeAvailable: true });
    const results = await twelveDataProvider.searchSymbols("USD", 20);
    expect(results.some((r) => r.symbol === "EUR/USD" && r.assetClass === "forex")).toBe(true);
    expect(results.some((r) => r.symbol === "AAPL" && r.assetClass === "stocks")).toBe(true);
  });

  it("streams price ticks through the documented price WebSocket (server-side key only)", async () => {
    process.env.TWELVE_DATA_API_KEY = "secret-key";
    process.env.TWELVE_DATA_RPM = "600";
    const sockets: ManualSocket[] = [];
    const ticks: unknown[] = [];
    const sub = twelveDataProvider.subscribe!("EUR/USD", "1m", {
      onTick: (t) => ticks.push(t),
      socketFactory: (url) => {
        const s = new ManualSocket(url);
        sockets.push(s);
        return s;
      },
    });
    expect(sockets[0]!.url).toContain("wss://ws.twelvedata.com/v1/quotes/price");
    expect(sockets[0]!.url).toContain("apikey=secret-key");
    sockets[0]!.triggerOpen();
    const subscribeMsg = JSON.parse(sockets[0]!.sent[0]!);
    expect(subscribeMsg).toEqual({ action: "subscribe", params: { symbols: "EUR/USD" } });
    sockets[0]!.triggerMessage({ event: "price", symbol: "EUR/USD", price: 1.155, timestamp: 1700000000 });
    expect(ticks).toEqual([{ price: 1.155, time: 1700000000 }]);
    sub.close();
    expect(sockets[0]!.closed).toBe(true);
  });
});

class DerivAutoSocket {
  static responder: (payload: Record<string, unknown>) => unknown = () => ({});
  static instances: DerivAutoSocket[] = [];
  url: string;
  sent: Record<string, unknown>[] = [];
  closed = false;
  onopen: ((e: unknown) => void) | null = null;
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onerror: ((e: unknown) => void) | null = null;
  onclose: ((e: { code?: number; reason?: string }) => void) | null = null;
  constructor(url: string) {
    this.url = url;
    DerivAutoSocket.instances.push(this);
    queueMicrotask(() => {
      if (!this.closed) this.onopen?.({});
    });
  }
  send(raw: string) {
    const payload = JSON.parse(raw) as Record<string, unknown>;
    this.sent.push(payload);
    const response = DerivAutoSocket.responder(payload);
    queueMicrotask(() => {
      if (!this.closed) this.onmessage?.({ data: JSON.stringify(response) });
    });
  }
  close() {
    this.closed = true;
  }
}

describe("Deriv adapter", () => {
  it("uses the official public market-data endpoint with no app_id or credentials", () => {
    expect(derivWsUrl()).toBe("wss://api.derivws.com/trading/v1/options/ws/public");
    expect(derivWsUrl("42")).toBe("wss://api.derivws.com/trading/v1/options/ws/public?app_id=42");
    process.env.DERIV_WS_URL = "wss://ws.derivws.com/websockets/v3";
    expect(derivWsUrl("1089")).toBe("wss://ws.derivws.com/websockets/v3?app_id=1089");
  });

  it("requests candles from the public endpoint without requiring DERIV_APP_ID", async () => {
    DerivAutoSocket.instances = [];
    DerivAutoSocket.responder = (payload) => {
      if (payload.ticks_history === "R_100" && payload.style === "candles") {
        return { candles: [{ epoch: 1700000000, open: "1000", high: "1010", low: "995", close: "1005" }] };
      }
      return {};
    };
    vi.stubGlobal("WebSocket", DerivAutoSocket);
    const candles = await derivProvider.getCandles("R_100", "1h", 50);
    expect(DerivAutoSocket.instances[0]!.url).toBe("wss://api.derivws.com/trading/v1/options/ws/public");
    expect(candles[0]).toMatchObject({ time: 1700000000, open: 1000, close: 1005, source: "deriv", provider: "deriv", symbol: "R_100", timeframe: "1h", basis: "mid", volumeAvailable: false });
  });

  it("maps public active_symbols (underlying_symbol) to synthetic instruments", async () => {
    DerivAutoSocket.responder = (payload) => {
      if (payload.active_symbols) {
        expect(payload).not.toHaveProperty("product_type");
        return {
          active_symbols: [
            { underlying_symbol: "R_100", underlying_symbol_name: "Volatility 100 Index", market: "synthetic_index", submarket: "random_index", pip_size: 2 },
            { underlying_symbol: "frxEURUSD", underlying_symbol_name: "EUR/USD", market: "forex", submarket: "major_pairs" },
          ],
        };
      }
      return {};
    };
    vi.stubGlobal("WebSocket", DerivAutoSocket);
    clearCache();
    const results = await derivProvider.searchSymbols("volatility", 10);
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({ symbol: "R_100", display: "Volatility 100 Index", provider: "deriv", assetClass: "synthetic" });
  });

  it("normalizes Deriv tick subscriptions with bid/ask/spread kept distinct", async () => {
    const sockets: ManualSocket[] = [];
    const ticks: unknown[] = [];
    const sub = derivProvider.subscribe!("R_100", "1m", {
      onTick: (t) => ticks.push(t),
      socketFactory: (url) => {
        const s = new ManualSocket(url);
        sockets.push(s);
        return s;
      },
    });
    sockets[0]!.triggerOpen();
    expect(sockets[0]!.url).toBe("wss://api.derivws.com/trading/v1/options/ws/public");
    const payloads = sockets[0]!.sent.map((s) => JSON.parse(s));
    expect(payloads[0]).toMatchObject({ ticks_history: "R_100", style: "candles", granularity: 60, subscribe: 1 });
    expect(payloads[1]).toMatchObject({ ticks: "R_100", subscribe: 1 });
    sockets[0]!.triggerMessage({ tick: { symbol: "R_100", quote: 341.38, bid: 341.34, ask: 341.42, epoch: 1700000010, pip_size: 2 } });
    expect(ticks[0]).toMatchObject({ price: 341.38, provider: "deriv", symbol: "R_100", bid: 341.34, ask: 341.42, mid: 341.38, spread: 0.08, precision: 2, basis: "mid" });
    sub.close();
  });

  it("fetches and parses historical candles with no fabricated volume", async () => {
    process.env.DERIV_APP_ID = "1089";
    DerivAutoSocket.instances = [];
    DerivAutoSocket.responder = (payload) => {
      if (payload.ticks_history === "R_100" && payload.style === "candles") {
        return {
          msg_type: "candles",
          candles: [
            { epoch: 1700000000, open: 1000, high: 1010, low: 995, close: 1005 },
            { epoch: 1700003600, open: 1005, high: 1020, low: 1000, close: 1015 },
          ],
        };
      }
      return {};
    };
    vi.stubGlobal("WebSocket", DerivAutoSocket);
    const candles = await derivProvider.getCandles("R_100", "1h", 50);
    expect(DerivAutoSocket.instances[0]!.url).toContain("app_id=1089");
    const sent = DerivAutoSocket.instances[0]!.sent[0]!;
    expect(sent).toMatchObject({ ticks_history: "R_100", style: "candles", granularity: 3600, count: 50, end: "latest" });
    expect(candles).toHaveLength(2);
    expect(candles[0]).toMatchObject({ time: 1700000000, open: 1000, close: 1005, volume: 0, volumeAvailable: false, source: "deriv" });
  });

  it("aggregates Deriv daily candles into weekly candles for 1w", async () => {
    process.env.DERIV_APP_ID = "1089";
    DerivAutoSocket.instances = [];
    // 10 consecutive days starting Monday 2024-01-15 00:00 UTC
    const start = Date.UTC(2024, 0, 15) / 1000;
    DerivAutoSocket.responder = (payload) => {
      if (payload.style === "candles" && payload.granularity === 86400) {
        return {
          candles: Array.from({ length: 10 }, (_, i) => ({
            epoch: start + i * 86400,
            open: 100 + i,
            high: 101 + i,
            low: 99 + i,
            close: 100.5 + i,
          })),
        };
      }
      return {};
    };
    vi.stubGlobal("WebSocket", DerivAutoSocket);
    const candles = await derivProvider.getCandles("R_100", "1w", 50);
    expect(candles).toHaveLength(2);
    expect(candles[0]!.time).toBe(start);
    expect(candles[0]!.open).toBe(100);
    expect(candles[1]!.time).toBe(start + 7 * 86400);
    expect(candles.every((c) => c.volumeAvailable === false)).toBe(true);
  });

  it("builds quotes from a live tick plus previous daily close", async () => {
    process.env.DERIV_APP_ID = "1089";
    DerivAutoSocket.responder = (payload) => {
      if (payload.ticks) return { tick: { quote: 115, epoch: 1700007200, symbol: "R_100" } };
      if (payload.style === "candles" && payload.granularity === 86400) {
        return {
          candles: [
            { epoch: 1699920000, open: 100, high: 105, low: 99, close: 100 },
            { epoch: 1700006400, open: 100, high: 112, low: 100, close: 110 },
          ],
        };
      }
      return {};
    };
    vi.stubGlobal("WebSocket", DerivAutoSocket);
    clearCache();
    const quote = await derivProvider.getQuote("R_100");
    expect(quote).toMatchObject({ symbol: "R_100", provider: "deriv", price: 115, change: 15, status: "live", changeAvailable: true });
    expect(quote.changePercent).toBeCloseTo(15, 4);
    expect(quote.volume).toBeUndefined();
  });

  it("returns historical ticks", async () => {
    process.env.DERIV_APP_ID = "1089";
    DerivAutoSocket.responder = (payload) => {
      if (payload.style === "ticks") {
        return { history: { prices: [101, 102, 103], times: [1700000000, 1700000001, 1700000002] } };
      }
      return {};
    };
    vi.stubGlobal("WebSocket", DerivAutoSocket);
    clearCache();
    const ticks = await derivProvider.getTickHistory!("R_100", 100);
    expect(ticks).toEqual([
      { time: 1700000000, price: 101 },
      { time: 1700000001, price: 102 },
      { time: 1700000002, price: 103 },
    ]);
  });

  it("filters Deriv active symbols to synthetic indices", async () => {
    process.env.DERIV_APP_ID = "1089";
    DerivAutoSocket.responder = (payload) => {
      if (payload.active_symbols) {
        return {
          active_symbols: [
            { symbol: "R_100", display_name: "Volatility 100 Index", market: "synthetic_index", submarket: "random_index" },
            { symbol: "frxEURUSD", display_name: "EUR/USD", market: "forex", submarket: "major_pairs" },
          ],
        };
      }
      return {};
    };
    vi.stubGlobal("WebSocket", DerivAutoSocket);
    const results = await derivProvider.searchSymbols("volatility", 10);
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({ symbol: "R_100", provider: "deriv", assetClass: "synthetic" });
  });

  it("subscribes to live Deriv ohlc updates and cleans up", async () => {
    process.env.DERIV_APP_ID = "1089";
    const sockets: ManualSocket[] = [];
    const candles: unknown[] = [];
    const sub = derivProvider.subscribe!("R_100", "1m", {
      onCandle: (c, meta) => candles.push({ c, meta }),
      socketFactory: (url) => {
        const s = new ManualSocket(url);
        sockets.push(s);
        return s;
      },
    });
    sockets[0]!.triggerOpen();
    const payload = JSON.parse(sockets[0]!.sent[0]!);
    expect(payload).toMatchObject({ ticks_history: "R_100", style: "candles", granularity: 60, subscribe: 1 });
    sockets[0]!.triggerMessage({ ohlc: { open: 100, high: 102, low: 99, close: 101, open_time: 1700000000, epoch: 1700000010 } });
    expect(candles[0]).toMatchObject({ c: { time: 1700000000, close: 101, volumeAvailable: false, source: "deriv" } });
    sub.close();
    expect(sockets[0]!.closed).toBe(true);
  });

  it("rejects streaming for aggregated timeframes", () => {
    process.env.DERIV_APP_ID = "1089";
    expect(() =>
      derivProvider.subscribe!("R_100", "1w", { socketFactory: (url) => new ManualSocket(url) as never }),
    ).toThrowError(/does not support/);
  });
});

describe("Yahoo Finance adapter", () => {
  const chartResponse = {
    chart: {
      result: [
        {
          meta: { regularMarketPrice: 1.105, chartPreviousClose: 1.1, regularMarketTime: 1700000000, regularMarketDayHigh: 1.11, regularMarketDayLow: 1.09 },
          timestamp: [1700000000, 1700000600, 1700003600, 1700007200],
          indicators: {
            quote: [
              {
                open: [1.1, 1.101, 1.102, 1.103],
                high: [1.105, 1.106, 1.107, 1.108],
                low: [1.099, 1.1, 1.101, 1.102],
                close: [1.101, 1.102, 1.103, 1.104],
                volume: [null, null, null, null],
              },
            ],
          },
        },
      ],
    },
  };

  it("labels delayed data and marks absent volume as unavailable", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(json(chartResponse)));
    const candles = await yahooProvider.getCandles("EURUSD=X", "1h", 100);
    expect(candles).toHaveLength(4);
    expect(candles.every((c) => c.delayed === true && c.source === "yahoo")).toBe(true);
    expect(candles.every((c) => c.volumeAvailable === false && c.volume === 0)).toBe(true);
  });

  it("aggregates Yahoo 2H candles from 1H bars", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(json(chartResponse)));
    clearCache();
    const candles = await yahooProvider.getCandles("EURUSD=X", "2h", 100);
    expect(candles).toHaveLength(2);
    expect(candles[0]).toMatchObject({ time: Math.floor(1700000000 / 7200) * 7200, open: 1.1, close: 1.103, delayed: true });
  });

  it("returns delayed quotes with computed change", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(json(chartResponse)));
    const quote = await yahooProvider.getQuote("EURUSD=X");
    expect(quote).toMatchObject({ symbol: "EURUSD=X", provider: "yahoo", price: 1.105, status: "delayed", delayed: true, changeAvailable: true });
    expect(quote.changePercent).toBeCloseTo((0.005 / 1.1) * 100, 5);
  });
});

describe("DEMO adapter", () => {
  it("returns deterministic synthetic data explicitly flagged as DEMO", async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2024-01-15T12:00:00Z"));
      clearCache();
      const a = await demoProvider.getCandles("DEMO-BTC", "1h", 50);
      const b = await demoProvider.getCandles("DEMO-BTC", "1h", 50);
      expect(a).toHaveLength(50);
      expect(a[49]!.time).toBe(b[49]!.time);
      expect(a[49]!.close).toBeCloseTo(b[49]!.close, 10);
      expect(a.every((c) => c.synthetic === true && c.source === "demo")).toBe(true);
      const quote = await demoProvider.getQuote("DEMO-BTC");
      expect(quote).toMatchObject({ provider: "demo", status: "sample", synthetic: true });
      expect(demoProvider.subscribe).toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
  });
});
