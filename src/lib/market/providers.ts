import type { ProviderId } from "../types";
import { PROVIDER_IDS, providerInfo } from "../types";
import { binanceProvider } from "./adapters/binance";
import { demoProvider } from "./adapters/demo";
import { derivProvider } from "./adapters/deriv";
import { fxcmProvider } from "./adapters/fxcm";
import { oandaProvider } from "./adapters/oanda";
import { twelveDataProvider } from "./adapters/twelvedata";
import { yahooProvider } from "./adapters/yahoo";
import { PROVIDER_CAPABILITIES } from "./capabilities";
import { MarketDataError, type MarketProvider } from "./provider-types";

export { MarketDataError };
export type { MarketProvider } from "./provider-types";
export type { ProviderCapabilities } from "./capabilities";

const providers: Record<ProviderId, MarketProvider> = {
  binance: binanceProvider,
  oanda: oandaProvider,
  fxcm: fxcmProvider,
  twelvedata: twelveDataProvider,
  deriv: derivProvider,
  yahoo: yahooProvider,
  demo: demoProvider,
};

export function getProvider(id: ProviderId): MarketProvider {
  return providers[id];
}

export function allProviders(): MarketProvider[] {
  return PROVIDER_IDS.map((id) => providers[id]);
}

export function providerStatusText(id: ProviderId): string {
  const info = providerInfo(id);
  const caps = PROVIDER_CAPABILITIES[id];
  if (info.status === "live") {
    return `${info.label} — real-time provider (${caps.liveStreaming.available ? "WebSocket streaming" : "REST only"})`;
  }
  if (info.status === "delayed") return "Delayed / unofficial data";
  return "DEMO sample data (not real market prices)";
}
