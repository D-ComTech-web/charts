import type { AssetClass, Instrument, ProviderId } from "../types";
import { instrumentsByRouteKey } from "./instruments";

/**
 * Central default routing policy (pure data — safe to import from client components).
 *
 * - Synthetic indices: Deriv only.
 * - Forex: OANDA primary, FXCM secondary. Twelve Data and Yahoo are manual-only for forex.
 * - Gold / silver: whichever provider actually lists the instrument (OANDA spot metals).
 * - Crypto: Binance primary; Yahoo Finance is an explicit (manual-only) alternative.
 */
export const DEFAULT_ROUTE_PRIORITY: Record<AssetClass, ProviderId[]> = {
  synthetic: ["deriv"],
  forex: ["oanda", "fxcm"],
  commodities: ["oanda", "twelvedata", "yahoo"],
  crypto: ["binance"],
  stocks: ["twelvedata", "yahoo"],
  indices: ["twelvedata", "yahoo"],
};

/** Providers that stay selectable for an asset class but are never used for automatic fallback. */
export const MANUAL_ONLY_PROVIDERS: Partial<Record<AssetClass, ProviderId[]>> = {
  forex: ["twelvedata", "yahoo"],
  crypto: ["yahoo"],
};

export const LEGACY_FOREX_PROVIDERS: ProviderId[] = ["twelvedata", "yahoo"];

export function providerPriorityFor(assetClass: AssetClass): ProviderId[] {
  return DEFAULT_ROUTE_PRIORITY[assetClass] ?? [];
}

export function isManualOnlyFor(assetClass: AssetClass, provider: ProviderId): boolean {
  return (MANUAL_ONLY_PROVIDERS[assetClass] ?? []).includes(provider);
}

export function isLegacyForexProvider(provider: ProviderId): boolean {
  return LEGACY_FOREX_PROVIDERS.includes(provider);
}

/** Order instruments (same routeKey) by the default priority for their asset class. */
export function orderInstrumentsByPriority(instruments: Instrument[]): Instrument[] {
  return instruments.slice().sort((a, b) => {
    const order = providerPriorityFor(a.assetClass);
    const ai = order.indexOf(a.provider);
    const bi = order.indexOf(b.provider);
    return (ai === -1 ? order.length : ai) - (bi === -1 ? order.length : bi);
  });
}

/**
 * Instruments the router may use for a given canonical instrument: never DEMO, never a
 * manual-only provider for that asset class, ordered by policy priority.
 */
export function routingCandidatesFor(routeKey: string | undefined, assetClass?: AssetClass): Instrument[] {
  if (!routeKey) return [];
  const all = instrumentsByRouteKey(routeKey).filter((i) => i.provider !== "demo");
  const usable = all.filter((i) => !isManualOnlyFor(assetClass ?? i.assetClass, i.provider));
  return orderInstrumentsByPriority(usable);
}

/**
 * Every listing that can be chosen explicitly for an instrument: policy-preferred providers first
 * (OANDA, FXCM for forex) followed by manual-only providers (Twelve Data, Yahoo) clearly last.
 */
export function selectableSourcesFor(routeKey: string | undefined, assetClass: AssetClass): Instrument[] {
  if (!routeKey) return [];
  const all = instrumentsByRouteKey(routeKey).filter((i) => i.provider !== "demo");
  const manualOnly = MANUAL_ONLY_PROVIDERS[assetClass] ?? [];
  const recommended = orderInstrumentsByPriority(all.filter((i) => !manualOnly.includes(i.provider)));
  const manual = all
    .filter((i) => manualOnly.includes(i.provider))
    .sort((a, b) => manualOnly.indexOf(a.provider) - manualOnly.indexOf(b.provider));
  return [...recommended, ...manual];
}
