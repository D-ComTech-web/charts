import { describe, expect, it } from "vitest";
import { instrumentsForProvider } from "./instruments";
import { DEFAULT_ROUTE_PRIORITY, MANUAL_ONLY_PROVIDERS, isLegacyForexProvider, routingCandidatesFor, selectableSourcesFor } from "./routing-priority";

describe("default provider routing policy", () => {
  it("routes synthetic → Deriv, forex → OANDA then FXCM, crypto → Binance", () => {
    expect(DEFAULT_ROUTE_PRIORITY.synthetic).toEqual(["deriv"]);
    expect(DEFAULT_ROUTE_PRIORITY.forex).toEqual(["oanda", "fxcm"]);
    expect(DEFAULT_ROUTE_PRIORITY.crypto).toEqual(["binance"]);
    expect(MANUAL_ONLY_PROVIDERS.forex).toEqual(["twelvedata", "yahoo"]);
    expect(MANUAL_ONLY_PROVIDERS.crypto).toEqual(["yahoo"]);
    expect(isLegacyForexProvider("twelvedata")).toBe(true);
    expect(isLegacyForexProvider("yahoo")).toBe(true);
    expect(isLegacyForexProvider("fxcm")).toBe(false);
  });

  it("excludes Twelve Data and Yahoo from automatic forex fallback", () => {
    expect(routingCandidatesFor("FX:EURUSD", "forex").map((i) => i.provider)).toEqual(["oanda", "fxcm"]);
    expect(routingCandidatesFor("FX:GBPJPY", "forex").map((i) => i.provider)).toEqual(["oanda", "fxcm"]);
  });

  it("uses only Deriv for synthetic indices and Binance for crypto", () => {
    expect(routingCandidatesFor("SYNTH:R_100", "synthetic").map((i) => i.provider)).toEqual(["deriv"]);
    expect(routingCandidatesFor("CRYPTO:BTCUSDT", "crypto").map((i) => i.provider)).toEqual(["binance"]);
  });

  it("keeps FXCM out of metals (the archive does not cover gold/silver)", () => {
    expect(routingCandidatesFor("METAL:XAUUSD", "commodities").map((i) => i.provider)).toEqual(["oanda", "twelvedata"]);
    expect(routingCandidatesFor("METAL:XAGUSD", "commodities").map((i) => i.provider)).toEqual(["oanda", "twelvedata"]);
  });

  it("lists manual-only providers last for explicit selection in the UI", () => {
    const sources = selectableSourcesFor("FX:EURUSD", "forex").map((i) => i.provider);
    expect(sources).toEqual(["oanda", "fxcm", "twelvedata", "yahoo"]);
    expect(sources).not.toContain("demo");
    expect(selectableSourcesFor("SYNTH:R_100", "synthetic").map((i) => i.provider)).toEqual(["deriv"]);
    expect(selectableSourcesFor(undefined, "forex")).toEqual([]);
  });

  it("offers Yahoo as an explicit crypto alternative for every Binance listing", () => {
    expect(selectableSourcesFor("CRYPTO:BTCUSDT", "crypto").map((i) => i.provider)).toEqual(["binance", "yahoo"]);
    const yahooCryptoRoutes = new Set(
      instrumentsForProvider("yahoo")
        .filter((i) => i.assetClass === "crypto")
        .map((i) => i.routeKey),
    );
    for (const listing of instrumentsForProvider("binance")) {
      expect(yahooCryptoRoutes.has(listing.routeKey)).toBe(true);
    }
  });
});
