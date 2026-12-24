import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearCache } from "./cache";
import { MarketDataError } from "./provider-types";
import { fetchCandlesRouted, fetchQuoteRouted, fetchQuotesRouted, fetchTicksRouted, resolveInstrumentRoute } from "./router";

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

const originalFetch = globalThis.fetch;
const originalEnv = { ...process.env };

beforeEach(() => {
  clearCache();
  delete process.env.TWELVE_DATA_API_KEY;
  delete process.env.TWELVE_DATA_RPM;
  delete process.env.DERIV_APP_ID;
  delete process.env.DERIV_WS_URL;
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

  it("falls back to a configured provider for the same canonical instrument", () => {
    const d = resolveInstrumentRoute("twelvedata", "EUR/USD", { timeframe: "1h", env: {} });
    expect(d.provider).toBe("yahoo");
    expect(d.fallback).toBe(true);
    expect(d.instrument.symbol).toBe("EURUSD=X");
    expect(d.instrument.routeKey).toBe("FX:EURUSD");
    expect(d.skips[0]).toMatchObject({ provider: "twelvedata", code: "not_configured" });
    expect(d.reason).toContain("TWELVE_DATA_API_KEY");
    expect(d.reason).toContain("Yahoo Finance");
  });

  it("never falls back across different instruments (spot gold vs gold futures)", () => {
    expect(() => resolveInstrumentRoute("twelvedata", "XAU/USD", { env: {} })).toThrowError(MarketDataError);
    try {
      resolveInstrumentRoute("twelvedata", "XAU/USD", { env: {} });
    } catch (e) {
      const err = e as MarketDataError;
      expect(err.code).toBe("not_configured");
      expect(err.missingEnv).toEqual(["TWELVE_DATA_API_KEY"]);
    }
  });

  it("reports not configured for Deriv synthetic indices with no equivalent", () => {
    try {
      resolveInstrumentRoute("deriv", "R_100", { env: {} });
      throw new Error("expected throw");
    } catch (e) {
      const err = e as MarketDataError;
      expect(err.code).toBe("not_configured");
      expect(err.missingEnv).toEqual(["DERIV_APP_ID"]);
    }
  });

  it("never routes away from an explicit DEMO request", () => {
    const d = resolveInstrumentRoute("demo", "DEMO-BTC", { env: { TWELVE_DATA_API_KEY: "k", DERIV_APP_ID: "1" } });
    expect(d.provider).toBe("demo");
    expect(d.fallback).toBe(false);
  });

  it("honours an explicit Yahoo request even when Twelve Data is configured", () => {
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
});

describe("fetchCandlesRouted", () => {
  it("serves twelvedata forex from delayed Yahoo when Twelve Data is unconfigured, annotated", async () => {
    const fetchMock = vi.fn().mockResolvedValue(json(yahooChart()));
    vi.stubGlobal("fetch", fetchMock);
    const result = await fetchCandlesRouted("twelvedata", "EUR/USD", "1h", 100);
    expect(result.provider).toBe("yahoo");
    expect(result.requestedProvider).toBe("twelvedata");
    expect(result.status).toBe("delayed");
    expect(result.delayed).toBe(true);
    expect(result.synthetic).toBe(false);
    expect(result.symbol).toBe("EURUSD=X");
    expect(result.display).toBe("EUR/USD");
    expect(result.routing.fallback).toBe(true);
    expect(result.routing.reason).toContain("TWELVE_DATA_API_KEY");
    expect(result.candles.every((c) => c.delayed === true && c.source === "yahoo")).toBe(true);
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
    await expect(fetchCandlesRouted("deriv", "R_100", "1h", 100)).rejects.toMatchObject({
      code: "not_configured",
      provider: "deriv",
      missingEnv: ["DERIV_APP_ID"],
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

  it("falls back to another real provider at runtime and annotates the reason", async () => {
    process.env.TWELVE_DATA_API_KEY = "k";
    process.env.TWELVE_DATA_RPM = "600";
    const fetchMock = vi.fn(async (url: string) => {
      if (String(url).includes("twelvedata.com")) {
        return json({ code: 500, status: "error", message: "upstream failure" });
      }
      return json(yahooChart());
    });
    vi.stubGlobal("fetch", fetchMock);
    const result = await fetchCandlesRouted("twelvedata", "EUR/USD", "1h", 100);
    expect(result.provider).toBe("yahoo");
    expect(result.routing.fallback).toBe(true);
    expect(result.routing.skips.some((s) => s.provider === "twelvedata" && /request failed/.test(s.reason))).toBe(true);
  });

  it("returns an error when every real provider fails — never demo", async () => {
    process.env.TWELVE_DATA_API_KEY = "k";
    process.env.TWELVE_DATA_RPM = "600";
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    try {
      await fetchCandlesRouted("twelvedata", "EUR/USD", "1h", 100);
      throw new Error("expected throw");
    } catch (e) {
      const err = e as MarketDataError;
      expect(err).toBeInstanceOf(MarketDataError);
      expect(err.provider).not.toBe("demo");
      expect(["twelvedata", "yahoo"]).toContain(err.provider);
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
  it("returns a quote annotated with requested/native symbol when routed", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(json(yahooChart())));
    const res = await fetchQuoteRouted("twelvedata", "EUR/USD");
    expect(res.provider).toBe("yahoo");
    expect(res.quote.symbol).toBe("EUR/USD");
    expect(res.quote.provider).toBe("yahoo");
    expect(res.quote.providerSymbol).toBe("EURUSD=X");
    expect(res.quote.requestedProvider).toBe("twelvedata");
    expect(res.quote.status).toBe("delayed");
    expect(res.quote.delayed).toBe(true);
  });

  it("routes a mixed quote batch and reports rejected symbols", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(json(yahooChart())));
    const res = await fetchQuotesRouted("twelvedata", ["EUR/USD", "NOPE"]);
    expect(res.rejected).toEqual(["NOPE"]);
    expect(res.quotes).toHaveLength(1);
    expect(res.quotes[0]).toMatchObject({ symbol: "EUR/USD", provider: "yahoo", providerSymbol: "EURUSD=X", status: "delayed", delayed: true });
    expect(res.status).toBe("delayed");
    expect(res.providers).toEqual(["yahoo"]);
    expect(res.routing.fallback).toBe(true);
    expect(res.routing.reasons.length).toBeGreaterThan(0);
  });

  it("fails honestly for Deriv quotes when unconfigured", async () => {
    await expect(fetchQuotesRouted("deriv", ["R_100"])).rejects.toMatchObject({ code: "not_configured", missingEnv: ["DERIV_APP_ID"] });
  });

  it("returns DEMO quotes only when explicit", async () => {
    const res = await fetchQuotesRouted("demo", ["DEMO-BTC"]);
    expect(res.quotes[0]).toMatchObject({ symbol: "DEMO-BTC", provider: "demo", status: "sample", synthetic: true });
    expect(res.status).toBe("sample");
  });
});

describe("fetchTicksRouted", () => {
  it("fails not_configured for Deriv ticks without app id", async () => {
    await expect(fetchTicksRouted("deriv", "R_100", 10)).rejects.toMatchObject({ code: "not_configured", missingEnv: ["DERIV_APP_ID"] });
  });

  it("rejects providers that do not support historical ticks", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(fetchTicksRouted("yahoo", "EURUSD=X", 10, { allowFallback: false })).rejects.toMatchObject({ code: "unsupported_operation" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
