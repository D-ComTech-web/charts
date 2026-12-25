import { gzipSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearCache } from "./cache";
import { fxcmArchivePath, fxcmWeekForDate } from "./adapters/fxcm";
import { MarketDataError } from "./provider-types";
import { fetchCandlesRouted, fetchQuoteRouted, fetchQuotesRouted, fetchTicksRouted, resolveAutoInstrument, resolveInstrumentRoute } from "./router";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const T = 1700000000;

function yahooChart(overrides: { price?: number; previous?: number } = {}) {
  return {
    chart: {
      result: [
        {
          meta: {
            regularMarketPrice: overrides.price ?? 1.105,
            chartPreviousClose: overrides.previous ?? 1.1,
            regularMarketTime: T,
            regularMarketDayHigh: 1.11,
            regularMarketDayLow: 1.09,
            regularMarketVolume: 1000,
          },
          timestamp: [T - 3600, T - 1800, T],
          indicators: {
            quote: [
              {
                open: [1.1, 1.101, 1.102],
                high: [1.105, 1.106, 1.108],
                low: [1.099, 1.1, 1.101],
                close: [1.101, 1.102, 1.104],
                volume: [null, null, null],
              },
            ],
          },
        },
      ],
    },
  };
}

// ---------------------------------------------------------------------------
// FXCM archive fixture: 3 hourly bars in the most recent closed week
// ---------------------------------------------------------------------------

const fxcmBarStart = Math.floor((Date.now() - 9 * 86400_000) / 3600_000) * 3600;
const fxcmHours = [fxcmBarStart, fxcmBarStart + 3600, fxcmBarStart + 7200];

function fxcmStamp(epochSec: number): string {
  const d = new Date(epochSec * 1000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()}/${d.getUTCFullYear()} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}.000`;
}

const FXCM_CSV = [
  "DateTime,BidOpen,BidHigh,BidLow,BidClose,AskOpen,AskHigh,AskLow,AskClose",
  ...fxcmHours.map((t) => `${fxcmStamp(t)},1.10000,1.10100,1.09950,1.10050,1.10080,1.10180,1.10020,1.10130`),
].join("\r\n");

const fxcmWeek = fxcmWeekForDate(new Date(fxcmHours[0]! * 1000));
const FXCM_PATHS = [fxcmArchivePath("H1", "EURUSD", fxcmWeek), fxcmArchivePath("m1", "EURUSD", fxcmWeek)];

function fxcmFetchMock() {
  return vi.fn(async (input: unknown, _init?: RequestInit) => {
    const url = String(input);
    if (FXCM_PATHS.some((p) => url.endsWith(p))) {
      return new Response(gzipSync(FXCM_CSV), { status: 200, headers: { "Content-Type": "application/x-gzip" } });
    }
    return new Response("not found", { status: 404 });
  });
}

// ---------------------------------------------------------------------------
// OANDA fixture
// ---------------------------------------------------------------------------

const oandaCandles = {
  instrument: "EUR_USD",
  granularity: "H1",
  candles: [
    {
      complete: true,
      volume: 120,
      time: "2023-11-14T21:00:00.000000000Z",
      bid: { o: "1.10000", h: "1.10100", l: "1.09900", c: "1.10000" },
      ask: { o: "1.10030", h: "1.10130", l: "1.09930", c: "1.10030" },
    },
    {
      complete: true,
      volume: 140,
      time: "2023-11-14T22:00:00.000000000Z",
      bid: { o: "1.10000", h: "1.10200", l: "1.09950", c: "1.10100" },
      ask: { o: "1.10030", h: "1.10230", l: "1.09980", c: "1.10130" },
    },
  ],
};

function oandaFetchMock(options: { candleStatus?: number; instrumentsStatus?: number; pricingStatus?: number } = {}) {
  return vi.fn(async (input: unknown) => {
    const url = String(input);
    if (url.includes("/instruments/EUR_USD/candles")) {
      return options.candleStatus ? json({ errorMessage: "auth" }, options.candleStatus) : json(oandaCandles);
    }
    if (url.includes("/pricing")) {
      if (options.pricingStatus) return json({ errorMessage: "auth" }, options.pricingStatus);
      return json({
        prices: [
          {
            type: "PRICE",
            instrument: "EUR_USD",
            time: "2023-11-14T22:00:00.000000000Z",
            tradeable: true,
            bids: [{ price: "1.10100", liquidity: 1000000 }],
            asks: [{ price: "1.10130", liquidity: 1000000 }],
          },
        ],
      });
    }
    if (url.includes("/instruments")) {
      if (options.instrumentsStatus) return json({ errorMessage: "auth" }, options.instrumentsStatus);
      return json({
        instruments: [{ name: "EUR_USD", displayName: "EUR/USD", type: "CURRENCY", displayPrecision: 5, pipLocation: -4 }],
      });
    }
    return json({}, 404);
  });
}

const originalFetch = globalThis.fetch;
const originalEnv = { ...process.env };

function resetMarketEnv() {
  delete process.env.TWELVE_DATA_API_KEY;
  delete process.env.TWELVE_DATA_RPM;
  delete process.env.DERIV_APP_ID;
  delete process.env.DERIV_WS_URL;
  delete process.env.OANDA_API_TOKEN;
  delete process.env.OANDA_ACCOUNT_ID;
  delete process.env.OANDA_ENVIRONMENT;
  delete process.env.FXCM_STREAM_WS_URL;
  delete process.env.FXCM_REST_BASE;
}

function configureOanda() {
  process.env.OANDA_API_TOKEN = "test-token";
  process.env.OANDA_ACCOUNT_ID = "101-001-1234567-001";
  process.env.OANDA_ENVIRONMENT = "practice";
}

beforeEach(() => {
  clearCache();
  resetMarketEnv();
});

afterEach(() => {
  vi.unstubAllGlobals();
  globalThis.fetch = originalFetch;
  process.env = { ...originalEnv };
});

describe("resolveInstrumentRoute", () => {
  it("uses the requested provider when it is configured", () => {
    const d = resolveInstrumentRoute("twelvedata", "EUR/USD", { timeframe: "1h", env: { TWELVE_DATA_API_KEY: "k" } });
    expect(d.provider).toBe("twelvedata");
    expect(d.fallback).toBe(false);
    expect(d.instrument.symbol).toBe("EUR/USD");
  });

  it("routes unconfigured Twelve Data forex to FXCM (secondary), never to legacy Yahoo", () => {
    const d = resolveInstrumentRoute("twelvedata", "EUR/USD", { timeframe: "1h", env: {} });
    expect(d.provider).toBe("fxcm");
    expect(d.fallback).toBe(true);
    expect(d.instrument.symbol).toBe("EURUSD");
    expect(d.instrument.routeKey).toBe("FX:EURUSD");
    expect(d.skips[0]).toMatchObject({ provider: "twelvedata", code: "not_configured" });
    expect(d.reason).toContain("TWELVE_DATA_API_KEY");
    expect(d.reason).toContain("FXCM");
    expect(d.reason).not.toContain("Yahoo");
  });

  it("prefers OANDA over FXCM for forex when OANDA is configured", () => {
    const d = resolveInstrumentRoute("twelvedata", "EUR/USD", {
      timeframe: "1h",
      env: { OANDA_API_TOKEN: "t", OANDA_ACCOUNT_ID: "a", OANDA_ENVIRONMENT: "practice" },
    });
    expect(d.provider).toBe("oanda");
    expect(d.fallback).toBe(true);
    expect(d.instrument.symbol).toBe("EUR_USD");
    expect(d.reason).toContain("OANDA");
  });

  it("routes synthetic indices to Deriv only (no credentials required on the public endpoint)", () => {
    const d = resolveInstrumentRoute("deriv", "R_100", { timeframe: "1h", env: {} });
    expect(d.provider).toBe("deriv");
    expect(d.fallback).toBe(false);
    const auto = resolveAutoInstrument("R_100", { timeframe: "1h", env: {} });
    expect(auto.provider).toBe("deriv");
  });

  it("resolves gold to OANDA when configured and never across spot/futures routeKeys", () => {
    const auto = resolveAutoInstrument("XAU/USD", {
      timeframe: "1h",
      env: { OANDA_API_TOKEN: "t", OANDA_ACCOUNT_ID: "a", OANDA_ENVIRONMENT: "practice" },
    });
    expect(auto.provider).toBe("oanda");
    expect(auto.symbol).toBe("XAU_USD");
    expect(auto.routeKey).toBe("METAL:XAUUSD");
    // OANDA unconfigured and Twelve Data unconfigured → honest error, no arbitrary substitution
    expect(() => resolveInstrumentRoute("oanda", "XAU_USD", { env: {} })).toThrowError(MarketDataError);
  });

  it("never routes away from an explicit DEMO request", () => {
    const d = resolveInstrumentRoute("demo", "DEMO-BTC", { env: { TWELVE_DATA_API_KEY: "k", DERIV_APP_ID: "1" } });
    expect(d.provider).toBe("demo");
    expect(d.fallback).toBe(false);
  });

  it("honours an explicit Yahoo request even when other providers are configured", () => {
    const d = resolveInstrumentRoute("yahoo", "EURUSD=X", { env: { TWELVE_DATA_API_KEY: "k" } });
    expect(d.provider).toBe("yahoo");
  });

  it("rejects unknown symbols with unknown_symbol", () => {
    try {
      resolveInstrumentRoute("binance", "NOPE", {});
      throw new Error("expected throw");
    } catch (e) {
      expect((e as MarketDataError).code).toBe("unknown_symbol");
    }
  });

  it("maps SPX to the same index on Yahoo", () => {
    const d = resolveInstrumentRoute("twelvedata", "SPX", { timeframe: "1d", env: {} });
    expect(d.provider).toBe("yahoo");
    expect(d.instrument.symbol).toBe("^GSPC");
  });

  it("auto-routes EUR/USD to OANDA (primary) and to FXCM when OANDA is unconfigured", () => {
    expect(
      resolveAutoInstrument("EUR/USD", { timeframe: "1h", env: { OANDA_API_TOKEN: "t", OANDA_ACCOUNT_ID: "a", OANDA_ENVIRONMENT: "practice" } }).provider,
    ).toBe("oanda");
    expect(resolveAutoInstrument("EUR/USD", { timeframe: "1h", env: {} }).provider).toBe("fxcm");
    expect(resolveAutoInstrument("BTCUSDT", { timeframe: "1h", env: {} }).provider).toBe("binance");
  });
});

describe("fetchCandlesRouted", () => {
  it("serves OANDA forex as normalized mid candles built from bid + ask", async () => {
    configureOanda();
    vi.stubGlobal("fetch", oandaFetchMock());
    const result = await fetchCandlesRouted("auto", "EUR/USD", "1h", 100);
    expect(result.provider).toBe("oanda");
    expect(result.requestedProvider).toBe("oanda");
    expect(result.symbol).toBe("EUR_USD");
    expect(result.display).toBe("EUR/USD");
    expect(result.status).toBe("live");
    expect(result.delayed).toBe(false);
    expect(result.candles).toHaveLength(2);
    expect(result.candles[0]).toMatchObject({ time: 1699995600, open: 1.10015, high: 1.10115, low: 1.09915, close: 1.10015, source: "oanda", basis: "mid", precision: 5, volume: 120, volumeAvailable: true, closed: true });
    expect(result.candles[0]!.spreadAtClose).toBeCloseTo(0.0003, 6);
    expect(result.candles[1]).toMatchObject({ time: 1699999200, close: 1.10115 });
  });

  it("serves unconfigured Twelve Data forex from delayed FXCM archive, annotated", async () => {
    vi.stubGlobal("fetch", fxcmFetchMock());
    const result = await fetchCandlesRouted("twelvedata", "EUR/USD", "1h", 100);
    expect(result.provider).toBe("fxcm");
    expect(result.requestedProvider).toBe("twelvedata");
    expect(result.status).toBe("delayed");
    expect(result.delayed).toBe(true);
    expect(result.synthetic).toBe(false);
    expect(result.symbol).toBe("EURUSD");
    expect(result.display).toBe("EUR/USD");
    expect(result.routing.fallback).toBe(true);
    expect(result.routing.reason).toContain("TWELVE_DATA_API_KEY");
    expect(result.candles.every((c) => c.delayed === true && c.source === "fxcm" && c.basis === "mid")).toBe(true);
    expect(result.candles[0]).toMatchObject({ open: 1.1004, high: 1.1014, low: 1.09985, close: 1.1009, volume: 0, volumeAvailable: false });
    expect(result.candles[0]!.spreadAtClose).toBeCloseTo(0.0008, 6);
    expect(result.quality.delayed).toBe(true);
    expect(result.quality.volumeAvailable).toBe(false);
    expect(result.streaming.available).toBe(false);
  });

  it("returns an honest not_configured error for symbols with no safe fallback and never touches DEMO", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(fetchCandlesRouted("twelvedata", "XAU/USD", "1h", 100)).rejects.toMatchObject({
      code: "not_configured",
      provider: "twelvedata",
      missingEnv: ["TWELVE_DATA_API_KEY"],
    });
    await expect(fetchCandlesRouted("oanda", "XAU_USD", "1h", 100)).rejects.toMatchObject({
      code: "not_configured",
      provider: "oanda",
      missingEnv: ["OANDA_API_TOKEN", "OANDA_ACCOUNT_ID", "OANDA_ENVIRONMENT"],
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns DEMO data only when explicitly requested, clearly flagged", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const result = await fetchCandlesRouted("demo", "DEMO-BTC", "1h", 100);
    expect(result.provider).toBe("demo");
    expect(result.status).toBe("sample");
    expect(result.synthetic).toBe(true);
    expect(result.candles.every((c) => c.synthetic === true && c.source === "demo")).toBe(true);
    expect(result.quality.synthetic).toBe(true);
    expect(result.streaming.available).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("does not fall back to DEMO when Binance fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    try {
      await fetchCandlesRouted("binance", "BTCUSDT", "1h", 50);
      throw new Error("expected throw");
    } catch (e) {
      const err = e as MarketDataError;
      expect(err.provider).toBe("binance");
      expect(err.code).toBe("network_error");
    }
  });

  it("falls back from OANDA to FXCM at runtime and annotates the reason", async () => {
    configureOanda();
    const fxcm = fxcmFetchMock();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: unknown, init?: RequestInit) => {
        const url = String(input);
        if (url.includes("oanda.com")) return json({ errorMessage: "upstream failure" }, 500);
        return fxcm(input, init);
      }),
    );
    const result = await fetchCandlesRouted("oanda", "EUR_USD", "1h", 100);
    expect(result.provider).toBe("fxcm");
    expect(result.requestedProvider).toBe("oanda");
    expect(result.routing.fallback).toBe(true);
    expect(result.routing.skips.some((s) => s.provider === "oanda" && /request failed/.test(s.reason))).toBe(true);
  });

  it("reports OANDA authentication errors honestly", async () => {
    configureOanda();
    vi.stubGlobal("fetch", oandaFetchMock({ candleStatus: 401, instrumentsStatus: 401 }));
    await expect(fetchCandlesRouted("oanda", "EUR_USD", "1h", 100, { allowFallback: false })).rejects.toMatchObject({
      code: "authentication_error",
      provider: "oanda",
    });
  });

  it("returns an error when every real provider fails — never demo", async () => {
    configureOanda();
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    try {
      await fetchCandlesRouted("oanda", "EUR_USD", "1h", 100);
      throw new Error("expected throw");
    } catch (e) {
      const err = e as MarketDataError;
      expect(err).toBeInstanceOf(MarketDataError);
      expect(err.provider).not.toBe("demo");
      expect(["oanda", "fxcm"]).toContain(err.provider);
    }
  });

  it("honours the requested timeframe and validates candles", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(json(yahooChart())));
    const result = await fetchCandlesRouted("yahoo", "EURUSD=X", "1h", 100);
    expect(result.provider).toBe("yahoo");
    expect(result.timeframe).toBe("1h");
    expect(result.candles.length).toBeGreaterThan(0);
    expect(result.lastUpdate).toBe(new Date(T * 1000).toISOString());
    expect(result.quality.outputCount).toBe(result.candles.length);
  });
});

describe("fetchQuoteRouted and fetchQuotesRouted", () => {
  it("returns an OANDA quote with distinct bid, ask, mid and spread", async () => {
    configureOanda();
    vi.stubGlobal("fetch", oandaFetchMock());
    const res = await fetchQuoteRouted("oanda", "EUR_USD");
    expect(res.provider).toBe("oanda");
    expect(res.quote).toMatchObject({
      symbol: "EUR_USD",
      provider: "oanda",
      bid: 1.101,
      ask: 1.1013,
      mid: 1.10115,
      status: "live",
      delayed: false,
      basis: "mid",
      precision: 5,
    });
    expect(res.quote.spread).toBeCloseTo(0.0003, 6);
    expect(res.quote.price).toBeCloseTo(1.10115, 8);
  });

  it("returns a delayed FXCM quote with bid/ask kept distinct when routed", async () => {
    vi.stubGlobal("fetch", fxcmFetchMock());
    const res = await fetchQuoteRouted("twelvedata", "EUR/USD");
    expect(res.provider).toBe("fxcm");
    expect(res.quote.symbol).toBe("EUR/USD");
    expect(res.quote.provider).toBe("fxcm");
    expect(res.quote.providerSymbol).toBe("EURUSD");
    expect(res.quote.requestedProvider).toBe("twelvedata");
    expect(res.quote.status).toBe("delayed");
    expect(res.quote.delayed).toBe(true);
    expect(res.quote.bid).toBe(1.1005);
    expect(res.quote.ask).toBe(1.1013);
    expect(res.quote.mid).toBeCloseTo(1.1009, 8);
    expect(res.quote.spread).toBeCloseTo(0.0008, 6);
  });

  it("routes a mixed quote batch and reports rejected symbols", async () => {
    vi.stubGlobal("fetch", fxcmFetchMock());
    const res = await fetchQuotesRouted("twelvedata", ["EUR/USD", "NOPE"]);
    expect(res.rejected).toEqual(["NOPE"]);
    expect(res.quotes).toHaveLength(1);
    expect(res.quotes[0]).toMatchObject({ symbol: "EUR/USD", provider: "fxcm", providerSymbol: "EURUSD", status: "delayed", delayed: true });
    expect(res.status).toBe("delayed");
    expect(res.providers).toEqual(["fxcm"]);
    expect(res.routing.fallback).toBe(true);
    expect(res.routing.reasons.length).toBeGreaterThan(0);
  });

  it("fails honestly for OANDA quotes when credentials are missing", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    // Metals have no FXCM equivalent, so an unconfigured OANDA surfaces the missing env listing.
    await expect(fetchQuotesRouted("oanda", ["XAU_USD"])).rejects.toMatchObject({
      code: "not_configured",
      missingEnv: ["OANDA_API_TOKEN", "OANDA_ACCOUNT_ID", "OANDA_ENVIRONMENT"],
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns DEMO quotes only when explicit", async () => {
    const res = await fetchQuotesRouted("demo", ["DEMO-BTC"]);
    expect(res.quotes[0]).toMatchObject({ symbol: "DEMO-BTC", provider: "demo", status: "sample", synthetic: true });
    expect(res.status).toBe("sample");
  });
});

describe("fetchTicksRouted", () => {
  it("fails not_configured for OANDA ticks when credentials are missing", async () => {
    await expect(fetchTicksRouted("oanda", "EUR_USD", 10, { allowFallback: false })).rejects.toMatchObject({
      code: "not_configured",
      provider: "oanda",
    });
    await expect(fetchTicksRouted("oanda", "XAU_USD", 10)).rejects.toMatchObject({
      code: "not_configured",
      provider: "oanda",
    });
  });

  it("rejects providers that do not support historical ticks", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(fetchTicksRouted("yahoo", "EURUSD=X", 10, { allowFallback: false })).rejects.toMatchObject({ code: "unsupported_operation" });
    await expect(fetchTicksRouted("fxcm", "EURUSD", 10, { allowFallback: false })).rejects.toMatchObject({ code: "unsupported_operation" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
