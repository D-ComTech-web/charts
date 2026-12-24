import { gzipSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearCache } from "./cache";
import { fxcmArchivePath, fxcmWeekForDate } from "./adapters/fxcm";
import { compareProviders } from "./compare";
import { resetProviderHealth } from "./health";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const originalFetch = globalThis.fetch;
const originalEnv = { ...process.env };

const fxcmStart = Math.floor((Date.now() - 9 * 86400_000) / 3600_000) * 3600;
function stamp(epochSec: number): string {
  const d = new Date(epochSec * 1000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()}/${d.getUTCFullYear()} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}.000`;
}
const FXCM_CSV = [
  "DateTime,BidOpen,BidHigh,BidLow,BidClose,AskOpen,AskHigh,AskLow,AskClose",
  `${stamp(fxcmStart)},1.10000,1.10100,1.09950,1.10050,1.10080,1.10180,1.10020,1.10130`,
  `${stamp(fxcmStart + 3600)},1.10050,1.10150,1.10000,1.10100,1.10130,1.10230,1.10080,1.10180`,
].join("\r\n");
const FXCM_PATH = fxcmArchivePath("H1", "EURUSD", fxcmWeekForDate(new Date(fxcmStart * 1000)));

function configureOanda() {
  process.env.OANDA_API_TOKEN = "t";
  process.env.OANDA_ACCOUNT_ID = "a";
  process.env.OANDA_ENVIRONMENT = "practice";
}

function mockBoth(options: { fxcmOk?: boolean; oandaStatus?: number } = {}) {
  const fxcmOk = options.fxcmOk ?? true;
  return vi.fn(async (input: unknown) => {
    const url = String(input);
    if (url.includes("oanda.com")) {
      if (options.oandaStatus) return json({ errorMessage: "auth" }, options.oandaStatus);
      if (url.includes("/candles")) {
        return json({
          candles: [
            {
              complete: true,
              volume: 10,
              time: "2023-11-14T22:00:00.000000000Z",
              bid: { o: "1.10000", h: "1.10100", l: "1.09900", c: "1.10000" },
              ask: { o: "1.10030", h: "1.10130", l: "1.09930", c: "1.10030" },
            },
          ],
        });
      }
      if (url.includes("/pricing")) {
        return json({ prices: [{ instrument: "EUR_USD", time: "2023-11-14T22:00:00.000000000Z", bids: [{ price: "1.10100" }], asks: [{ price: "1.10130" }] }] });
      }
      return json({ instruments: [{ name: "EUR_USD", type: "CURRENCY", displayPrecision: 5 }] });
    }
    if (url.includes("candledata.fxcorporate.com")) {
      if (fxcmOk && url.endsWith(FXCM_PATH)) {
        return new Response(gzipSync(FXCM_CSV), { status: 200, headers: { "Content-Type": "application/x-gzip" } });
      }
      return new Response("not found", { status: 404 });
    }
    return json({}, 404);
  });
}

beforeEach(() => {
  clearCache();
  resetProviderHealth();
  delete process.env.OANDA_API_TOKEN;
  delete process.env.OANDA_ACCOUNT_ID;
  delete process.env.OANDA_ENVIRONMENT;
  delete process.env.FXCM_REST_BASE;
  delete process.env.FXCM_STREAM_WS_URL;
  delete process.env.FXCM_MAX_WEEKS;
  process.env.FXCM_MAX_WEEKS = "3";
});

afterEach(() => {
  vi.unstubAllGlobals();
  globalThis.fetch = originalFetch;
  process.env = { ...originalEnv };
});

describe("compareProviders", () => {
  it("fetches OANDA and FXCM independently, labels each source, and never merges series", async () => {
    configureOanda();
    vi.stubGlobal("fetch", mockBoth());
    const result = await compareProviders("auto", "EUR/USD", "1h", 50);
    expect(result.requestedProvider).toBe("oanda");
    expect(result.providers.map((p) => p.provider)).toEqual(["oanda", "fxcm"]);

    const oanda = result.providers.find((p) => p.provider === "oanda")!;
    const fxcm = result.providers.find((p) => p.provider === "fxcm")!;
    expect(oanda).toMatchObject({ ok: true, symbol: "EUR_USD", display: "EUR/USD", delayed: false, dataStatus: "live", basis: "mid", precision: 5, candleCount: 1, lastClose: 1.10015 });
    expect(oanda.quote).toMatchObject({ bid: 1.101, ask: 1.1013, mid: 1.10115, spread: 0.0003, status: "live" });
    expect(fxcm).toMatchObject({ ok: true, symbol: "EURUSD", display: "EUR/USD", delayed: true, dataStatus: "delayed", basis: "mid", precision: 5, candleCount: 2, lastClose: 1.1014 });
    expect(fxcm.quote).toMatchObject({ bid: 1.101, ask: 1.1018, mid: 1.1014, status: "delayed" });
    expect(fxcm.lastSpreadAtClose).toBeCloseTo(0.0008, 6);

    expect(result.alignment.comparedProviders).toEqual(["oanda", "fxcm"]);
    expect(result.alignment.closeDiffAbs).toBeCloseTo(0.00125, 8);
    expect(result.alignment.note).toContain("separate feeds");
    expect(result.alignment.note).toContain("nothing is merged");
    // Each provider's row is annotated with its own provider id — no mixing.
    expect(oanda.ok && fxcm.ok).toBe(true);
  });

  it("reports a failing provider as a row error instead of substituting another source", async () => {
    configureOanda();
    vi.stubGlobal("fetch", mockBoth({ fxcmOk: false }));
    const result = await compareProviders("oanda", "EUR_USD", "1h", 50);
    const oanda = result.providers.find((p) => p.provider === "oanda")!;
    const fxcm = result.providers.find((p) => p.provider === "fxcm")!;
    expect(oanda.ok).toBe(true);
    expect(fxcm.ok).toBe(false);
    expect(fxcm.code).toBe("unknown_symbol");
    expect(fxcm.candleCount).toBe(0);
    expect(fxcm.lastClose).toBeNull();
    expect(result.alignment.comparedProviders).toEqual(["oanda"]);
    expect(result.alignment.note).toContain("Only OANDA returned data");
  });

  it("shows unconfigured providers as rows without calling them", async () => {
    vi.stubGlobal("fetch", mockBoth());
    const result = await compareProviders("fxcm", "EURUSD", "1h", 50);
    expect(result.requestedProvider).toBe("fxcm");
    const oanda = result.providers.find((p) => p.provider === "oanda")!;
    expect(oanda).toMatchObject({ ok: false, configured: false, code: "not_configured" });
    expect(oanda.error).toContain("OANDA_API_TOKEN");
    expect(result.providers.find((p) => p.provider === "fxcm")!.ok).toBe(true);
  });
});
