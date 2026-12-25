import { gzipSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearCache } from "./cache";
import { fxcmArchivePath, fxcmWeekForDate } from "./adapters/fxcm";
import { GET as candlesGET } from "@/app/api/market/candles/route";
import { GET as quotesGET } from "@/app/api/market/quotes/route";
import { GET as instrumentsGET } from "@/app/api/market/instruments/route";
import { GET as providersGET } from "@/app/api/market/providers/route";
import { GET as lookupGET } from "@/app/api/market/lookup/route";
import { GET as ticksGET } from "@/app/api/market/ticks/route";
import { GET as streamGET } from "@/app/api/market/stream/route";

let ipCounter = 0;
const req = (path: string) => new Request(`http://localhost${path}`, { headers: { "x-forwarded-for": `10.0.0.${++ipCounter}` } });

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const T = 1700000000;
const yahooChart = {
  chart: {
    result: [
      {
        meta: { regularMarketPrice: 1.105, chartPreviousClose: 1.1, regularMarketTime: T },
        timestamp: [T - 3600, T - 1800, T],
        indicators: {
          quote: [{ open: [1.1, 1.101, 1.102], high: [1.105, 1.106, 1.108], low: [1.099, 1.1, 1.101], close: [1.101, 1.102, 1.104], volume: [null, null, null] }],
        },
      },
    ],
  },
};

// FXCM archive fixture: two hourly bars in the most recent closed week
const fxcmStart = Math.floor((Date.now() - 9 * 86400_000) / 3600_000) * 3600;
const fxcmHours = [fxcmStart, fxcmStart + 3600];

function fxcmStamp(epochSec: number): string {
  const d = new Date(epochSec * 1000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()}/${d.getUTCFullYear()} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}.000`;
}

const FXCM_CSV = [
  "DateTime,BidOpen,BidHigh,BidLow,BidClose,AskOpen,AskHigh,AskLow,AskClose",
  ...fxcmHours.map((t) => `${fxcmStamp(t)},1.10000,1.10100,1.09950,1.10050,1.10080,1.10180,1.10020,1.10130`),
].join("\r\n");
const FXCM_WEEK = fxcmWeekForDate(new Date(fxcmHours[0]! * 1000));
const FXCM_PATHS = [fxcmArchivePath("H1", "EURUSD", FXCM_WEEK), fxcmArchivePath("m1", "EURUSD", FXCM_WEEK)];

function fxcmFetchMock() {
  return vi.fn(async (input: unknown) => {
    const url = String(input);
    if (FXCM_PATHS.some((p) => url.endsWith(p))) {
      return new Response(gzipSync(FXCM_CSV), { status: 200, headers: { "Content-Type": "application/x-gzip" } });
    }
    return new Response("not found", { status: 404 });
  });
}

const originalFetch = globalThis.fetch;
const originalEnv = { ...process.env };

beforeEach(() => {
  clearCache();
  delete process.env.TWELVE_DATA_API_KEY;
  delete process.env.TWELVE_DATA_RPM;
  delete process.env.DERIV_APP_ID;
  delete process.env.DERIV_WS_URL;
  delete process.env.OANDA_API_TOKEN;
  delete process.env.OANDA_ACCOUNT_ID;
  delete process.env.OANDA_ENVIRONMENT;
  delete process.env.FXCM_STREAM_WS_URL;
  delete process.env.FXCM_REST_BASE;
});

afterEach(() => {
  vi.unstubAllGlobals();
  globalThis.fetch = originalFetch;
  process.env = { ...originalEnv };
});

describe("GET /api/market/candles", () => {
  it("routes unconfigured Twelve Data forex to delayed FXCM with annotations", async () => {
    vi.stubGlobal("fetch", fxcmFetchMock());
    const res = await candlesGET(req("/api/market/candles?provider=twelvedata&symbol=EUR%2FUSD&timeframe=1h&limit=100"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({
      provider: "fxcm",
      requestedProvider: "twelvedata",
      symbol: "EURUSD",
      requestedSymbol: "EUR/USD",
      status: "delayed",
      delayed: true,
      synthetic: false,
      display: "EUR/USD",
      timeframe: "1h",
    });
    expect(body.routing.fallback).toBe(true);
    expect(body.routing.skips[0]).toMatchObject({ provider: "twelvedata", code: "not_configured" });
    expect(body.quality.delayed).toBe(true);
    expect(body.candles[0]).toMatchObject({ delayed: true, source: "fxcm", basis: "mid", volumeAvailable: false });
    expect(body.streaming.available).toBe(false);
    expect(body.marketStatus.session).toBeTruthy();
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });

  it("auto-routes a symbol-only request to the default provider", async () => {
    vi.stubGlobal("fetch", fxcmFetchMock());
    const res = await candlesGET(req("/api/market/candles?symbol=EUR%2FUSD&timeframe=1h&limit=100"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.provider).toBe("fxcm");
    expect(body.requestedProvider).toBe("fxcm");
    expect(body.symbol).toBe("EURUSD");
  });

  it("returns 503 not_configured with missingEnv for symbols with no fallback", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const res = await candlesGET(req("/api/market/candles?provider=twelvedata&symbol=XAU%2FUSD&timeframe=1h"));
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body).toMatchObject({ code: "not_configured", provider: "twelvedata", missingEnv: ["TWELVE_DATA_API_KEY"] });
    expect(body.error).toContain("TWELVE_DATA_API_KEY");
    expect(body.error).toContain("no demo");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns 503 not_configured for OANDA symbols without credentials", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const res = await candlesGET(req("/api/market/candles?provider=oanda&symbol=XAU_USD&timeframe=1h"));
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({
      code: "not_configured",
      provider: "oanda",
      missingEnv: ["OANDA_API_TOKEN", "OANDA_ACCOUNT_ID", "OANDA_ENVIRONMENT"],
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("validates provider, symbol and timeframe", async () => {
    expect((await candlesGET(req("/api/market/candles?provider=unknown&symbol=BTCUSDT"))).status).toBe(400);
    expect((await candlesGET(req("/api/market/candles?provider=binance&symbol=BTCUSDT&timeframe=7m"))).status).toBe(400);
    expect((await candlesGET(req("/api/market/candles?provider=binance&symbol="))).status).toBe(400);
    const unknown = await candlesGET(req("/api/market/candles?provider=binance&symbol=NOPE&timeframe=1h"));
    expect(unknown.status).toBe(404);
    expect(await unknown.json()).toMatchObject({ code: "unknown_symbol", provider: "binance" });
  });

  it("serves DEMO only when explicitly requested", async () => {
    const res = await candlesGET(req("/api/market/candles?provider=demo&symbol=DEMO-BTC&timeframe=1h&limit=50"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ provider: "demo", status: "sample", synthetic: true });
    expect(body.candles.every((c: { synthetic?: boolean }) => c.synthetic === true)).toBe(true);
  });

  it("returns an honest 502 when the provider fails, never DEMO", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("network down")));
    const res = await candlesGET(req("/api/market/candles?provider=binance&symbol=BTCUSDT&timeframe=1h"));
    expect(res.status).toBe(502);
    const body = await res.json();
    expect(body.provider).toBe("binance");
    expect(body.code).toBe("network_error");
    expect(body.provider).not.toBe("demo");
  });
});

describe("GET /api/market/quotes", () => {
  it("routes quotes and maps them back to the requested symbol", async () => {
    vi.stubGlobal("fetch", fxcmFetchMock());
    const res = await quotesGET(req("/api/market/quotes?provider=twelvedata&symbols=EUR%2FUSD,NOPE"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.rejected).toEqual(["NOPE"]);
    expect(body.provider).toBe("fxcm");
    expect(body.requestedProvider).toBe("twelvedata");
    expect(body.status).toBe("delayed");
    expect(body.quotes[0]).toMatchObject({ symbol: "EUR/USD", provider: "fxcm", providerSymbol: "EURUSD", status: "delayed", delayed: true, bid: 1.1005, ask: 1.1013 });
    expect(body.routing.fallback).toBe(true);
  });

  it("returns 503 for unconfigured OANDA quotes and validates input", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    // XAU_USD has no FXCM equivalent, so an unconfigured OANDA surfaces the missing env listing.
    const res = await quotesGET(req("/api/market/quotes?provider=oanda&symbols=XAU_USD"));
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ code: "not_configured", missingEnv: ["OANDA_API_TOKEN", "OANDA_ACCOUNT_ID", "OANDA_ENVIRONMENT"] });
    expect(fetchMock).not.toHaveBeenCalled();
    expect((await quotesGET(req("/api/market/quotes?provider=binance&symbols="))).status).toBe(400);
    expect((await quotesGET(req("/api/market/quotes?provider=wat&symbols=BTCUSDT"))).status).toBe(400);
  });
});

describe("GET /api/market/providers", () => {
  it("lists all providers with configuration status and capabilities but never secret values", async () => {
    process.env.TWELVE_DATA_API_KEY = "super-secret-value";
    const res = await providersGET(req("/api/market/providers"));
    expect(res.status).toBe(200);
    const body = await res.json();
    const ids = body.providers.map((p: { id: string }) => p.id);
    expect(ids).toEqual(["binance", "oanda", "fxcm", "deriv", "twelvedata", "yahoo", "demo"]);
    const td = body.providers.find((p: { id: string }) => p.id === "twelvedata");
    expect(td.configured).toBe(true);
    expect(td.missingEnv).toEqual([]);
    expect(td.capabilities.liveStreaming.available).toBe(true);
    const oanda = body.providers.find((p: { id: string }) => p.id === "oanda");
    expect(oanda.configured).toBe(false);
    expect(oanda.missingEnv).toEqual(["OANDA_API_TOKEN", "OANDA_ACCOUNT_ID", "OANDA_ENVIRONMENT"]);
    expect(oanda.health.state).toBe("not_configured");
    const fxcm = body.providers.find((p: { id: string }) => p.id === "fxcm");
    expect(fxcm.configured).toBe(true);
    expect(fxcm.capabilities.dataStatus).toBe("delayed");
    expect(fxcm.health.state).toBe("delayed");
    const deriv = body.providers.find((p: { id: string }) => p.id === "deriv");
    expect(deriv.configured).toBe(true);
    expect(deriv.missingEnv).toEqual([]);
    expect(JSON.stringify(body)).not.toContain("super-secret-value");
    expect(body.routingPolicy).toContain("OANDA primary, FXCM secondary");
    expect(body.routingPolicy).toContain("never to DEMO");
  });
});

describe("GET /api/market/instruments", () => {
  it("includes the new providers, providerStatus and routing policy", async () => {
    const res = await instrumentsGET(req("/api/market/instruments?provider=all&limit=200"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.instruments.some((i: { provider: string; symbol: string }) => i.provider === "deriv" && i.symbol === "R_100")).toBe(true);
    expect(body.instruments.some((i: { provider: string; symbol: string }) => i.provider === "twelvedata" && i.symbol === "EUR/USD")).toBe(true);
    expect(body.instruments.some((i: { provider: string; symbol: string }) => i.provider === "oanda" && i.symbol === "EUR_USD")).toBe(true);
    expect(body.instruments.some((i: { provider: string; symbol: string }) => i.provider === "fxcm" && i.symbol === "EURUSD")).toBe(true);
    expect(body.providers).toHaveLength(7);
    expect(body.providerStatus.find((p: { id: string }) => p.id === "twelvedata").configured).toBe(false);
    expect(body.providerStatus.find((p: { id: string }) => p.id === "deriv").configured).toBe(true);
    expect(body.routingPolicy).toBeTruthy();
    const filtered = await (await instrumentsGET(req("/api/market/instruments?provider=deriv"))).json();
    expect(filtered.instruments.every((i: { provider: string }) => i.provider === "deriv")).toBe(true);
    expect((await instrumentsGET(req("/api/market/instruments?provider=bad"))).status).toBe(400);
  });
});

describe("GET /api/market/lookup", () => {
  it("uses the catalog when unconfigured and makes no external call", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const res = await lookupGET(req("/api/market/lookup?provider=twelvedata&q=EUR"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.configured).toBe(false);
    expect(body.missingEnv).toEqual(["TWELVE_DATA_API_KEY"]);
    expect(body.results.some((i: { symbol: string }) => i.symbol === "EUR/USD")).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();

    const all = await (await lookupGET(req("/api/market/lookup?provider=all&q=R_100"))).json();
    expect(all.results.some((i: { symbol: string }) => i.symbol === "R_100")).toBe(true);
  });
});

describe("GET /api/market/ticks", () => {
  it("returns 503 not_configured for OANDA ticks without credentials", async () => {
    const res = await ticksGET(req("/api/market/ticks?provider=oanda&symbol=EUR_USD&count=10"));
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ code: "not_configured", provider: "oanda", missingEnv: ["OANDA_API_TOKEN", "OANDA_ACCOUNT_ID", "OANDA_ENVIRONMENT"] });
  });

  it("rejects providers without tick history and invalid params", async () => {
    const unsupported = await ticksGET(req("/api/market/ticks?provider=yahoo&symbol=EURUSD=X&count=10"));
    expect(unsupported.status).toBe(400);
    expect(await unsupported.json()).toMatchObject({ code: "unsupported_operation" });
    const fxcmUnsupported = await ticksGET(req("/api/market/ticks?provider=fxcm&symbol=EURUSD&count=10"));
    expect(fxcmUnsupported.status).toBe(400);
    expect(await fxcmUnsupported.json()).toMatchObject({ code: "unsupported_operation" });
    expect((await ticksGET(req("/api/market/ticks?provider=deriv&symbol="))).status).toBe(400);
    expect((await ticksGET(req("/api/market/ticks?provider=bad&symbol=R_100"))).status).toBe(400);
  });
});

describe("GET /api/market/stream (SSE)", () => {
  it("returns 503 JSON (not a stream) when the provider is not configured", async () => {
    const res = await streamGET(req("/api/market/stream?provider=oanda&symbol=EUR_USD&timeframe=1m"));
    expect(res.status).toBe(503);
    expect(res.headers.get("Content-Type")).toContain("application/json");
    expect(await res.json()).toMatchObject({ code: "not_configured", provider: "oanda", missingEnv: ["OANDA_API_TOKEN", "OANDA_ACCOUNT_ID", "OANDA_ENVIRONMENT"] });
  });

  it("rejects unsupported streaming providers and invalid input", async () => {
    const yahoo = await streamGET(req("/api/market/stream?provider=yahoo&symbol=EURUSD=X&timeframe=1h"));
    expect(yahoo.status).toBe(400);
    expect(await yahoo.json()).toMatchObject({ code: "unsupported_operation" });
    const fxcm = await streamGET(req("/api/market/stream?provider=fxcm&symbol=EURUSD&timeframe=1h"));
    expect(fxcm.status).toBe(400);
    expect(await fxcm.json()).toMatchObject({ code: "unsupported_operation" });
    const binance = await streamGET(req("/api/market/stream?provider=binance&symbol=BTCUSDT&timeframe=1m"));
    expect(binance.status).toBe(400);
    expect((await streamGET(req("/api/market/stream?provider=nope&symbol=R_100"))).status).toBe(400);
    expect((await streamGET(req("/api/market/stream?provider=deriv&symbol=R_100&timeframe=bad"))).status).toBe(400);
  });

  it("rejects aggregated Deriv timeframes for streaming", async () => {
    const res = await streamGET(req("/api/market/stream?provider=deriv&symbol=R_100&timeframe=1w"));
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ code: "unsupported_operation" });
  });
});
