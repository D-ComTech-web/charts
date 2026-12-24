import type { AssetClass, Candle, DataStatus, Instrument, ProviderId, Quote, Tick, Timeframe } from "../types";
import { providerInfo } from "../types";
import { PROVIDER_CAPABILITIES, providerSupportsStreaming, providerSupportsTimeframe } from "./capabilities";
import { isProviderConfigured, missingEnvForProvider, notConfiguredMessage } from "./config";
import { marketStatusFor, type MarketStatus } from "./market-hours";
import { getProvider, MarketDataError } from "./providers";
import { findInstrument, INSTRUMENTS } from "./instruments";
import { recordProviderFailure, recordProviderSuccess } from "./health";
import { isManualOnlyFor, providerPriorityFor, routingCandidatesFor } from "./routing-priority";
import { validateCandleSequence, type DataQualityReport } from "./quality";

type EnvLike = Record<string, string | undefined>;

export interface RouteSkip {
  provider: ProviderId;
  reason: string;
  code?: string;
}

export interface RouteDecision {
  requestedProvider: ProviderId;
  requestedInstrument: Instrument;
  provider: ProviderId;
  instrument: Instrument;
  fallback: boolean;
  skips: RouteSkip[];
  reason: string | null;
}

export interface RoutingInfo {
  requestedProvider: ProviderId;
  provider: ProviderId;
  fallback: boolean;
  skips: RouteSkip[];
  reason: string | null;
  policy: string;
}

export interface RouteOptions {
  timeframe?: Timeframe;
  env?: EnvLike;
  allowFallback?: boolean;
}

export const ROUTING_POLICY =
  "Central provider router. Default routing: synthetic indices → Deriv; forex → OANDA primary, FXCM secondary; gold/silver → the provider that actually lists the instrument (OANDA); crypto → Binance. An explicit provider selection is honored when configured and the timeframe is supported. Fallback only happens between providers serving the same canonical instrument (same routeKey), in the asset class's priority order, and never to DEMO or to manual-only legacy forex providers (Twelve Data, Yahoo). A response always reports the provider that actually served it, and a chart's history and live stream always come from that single provider.";

/**
 * Resolve a provider + native instrument for symbol-only requests ("auto" routing).
 * Used when the API caller does not pass a provider, so EUR/USD lands on OANDA (or FXCM when
 * OANDA is unconfigured) and R_100 lands on Deriv.
 */
export function resolveAutoInstrument(symbol: string, options: RouteOptions = {}): Instrument {
  const norm = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const target = norm(symbol);
  if (!target) throw new MarketDataError("binance", "Missing symbol.", { code: "unknown_symbol" });
  const matches = INSTRUMENTS.filter((i) => norm(i.symbol) === target);
  if (matches.length === 0) throw new MarketDataError("binance", `Unknown symbol "${symbol}".`, { code: "unknown_symbol" });

  const rank = (i: Instrument) => {
    const order = providerPriorityFor(i.assetClass);
    const idx = order.indexOf(i.provider);
    return idx === -1 ? order.length + (isManualOnlyFor(i.assetClass, i.provider) ? 10 : 0) : idx;
  };
  const ordered = matches.slice().sort((a, b) => rank(a) - rank(b));
  for (const inst of ordered) {
    if (inst.provider === "demo") continue;
    if (isManualOnlyFor(inst.assetClass, inst.provider)) continue;
    if (!isProviderConfigured(inst.provider, options.env)) continue;
    if (options.timeframe && !providerSupportsTimeframe(inst.provider, options.timeframe)) continue;
    return inst;
  }
  // No configured preferred provider: return the highest-priority listing so the normal
  // not_configured / unsupported_timeframe error path explains the problem honestly.
  return ordered.find((i) => i.provider !== "demo") ?? ordered[0]!;
}

function skipReason(provider: ProviderId, timeframe?: Timeframe, env?: EnvLike): RouteSkip | null {
  if (!isProviderConfigured(provider, env)) {
    const missing = missingEnvForProvider(provider, env);
    return { provider, reason: `not configured (missing ${missing.join(", ")})`, code: "not_configured" };
  }
  if (timeframe && !providerSupportsTimeframe(provider, timeframe)) {
    return { provider, reason: `does not support ${timeframe}`, code: "unsupported_timeframe" };
  }
  return null;
}

/** Resolve which provider will serve a requested catalog instrument. Never returns the DEMO provider for a non-demo request. */
export function resolveInstrumentRoute(requestedProvider: ProviderId, symbol: string, options: RouteOptions = {}): RouteDecision {
  const requestedInstrument = findInstrument(requestedProvider, symbol);
  if (!requestedInstrument) {
    throw new MarketDataError(requestedProvider, `This symbol is not in the supported ${providerInfo(requestedProvider).label} list.`, {
      code: "unknown_symbol",
    });
  }
  const { timeframe, env, allowFallback = true } = options;
  const base: RouteDecision = {
    requestedProvider,
    requestedInstrument,
    provider: requestedProvider,
    instrument: requestedInstrument,
    fallback: false,
    skips: [],
    reason: null,
  };

  if (requestedProvider === "demo") {
    if (timeframe && !providerSupportsTimeframe("demo", timeframe)) {
      throw new MarketDataError("demo", `DEMO does not support ${timeframe}.`, { code: "unsupported_timeframe" });
    }
    return base;
  }

  const requestedSkip = skipReason(requestedProvider, timeframe, env);
  if (!requestedSkip) return base;

  const skips: RouteSkip[] = [requestedSkip];
  if (allowFallback && requestedInstrument.routeKey) {
    const candidates = routingCandidatesFor(requestedInstrument.routeKey, requestedInstrument.assetClass).filter((i) => i.provider !== requestedProvider);
    for (const candidate of candidates) {
      const skip = skipReason(candidate.provider, timeframe, env);
      if (skip) {
        skips.push(skip);
        continue;
      }
      const reason = `${providerInfo(requestedProvider).label} skipped: ${requestedSkip.reason}. Routed to ${providerInfo(candidate.provider).label} (${providerCapabilitiesLabel(candidate.provider)} data) for the same instrument.`;
      return {
        requestedProvider,
        requestedInstrument,
        provider: candidate.provider,
        instrument: candidate,
        fallback: true,
        skips,
        reason,
      };
    }
  }

  if (requestedSkip.code === "not_configured") {
    const missing = missingEnvForProvider(requestedProvider, env);
    throw new MarketDataError(requestedProvider, notConfiguredMessage(requestedProvider, providerInfo(requestedProvider).label, missing), {
      code: "not_configured",
      missingEnv: missing,
    });
  }
  throw new MarketDataError(requestedProvider, `${providerInfo(requestedProvider).label} does not support the ${timeframe ?? "requested"} timeframe for ${requestedInstrument.display}.`, {
    code: "unsupported_timeframe",
  });
}

function providerCapabilitiesLabel(provider: ProviderId): string {
  const status = PROVIDER_CAPABILITIES[provider].dataStatus;
  return status === "sample" ? "DEMO sample" : status;
}

function toRoutingInfo(decision: RouteDecision, skips: RouteSkip[], reason: string | null, fallback: boolean): RoutingInfo {
  return {
    requestedProvider: decision.requestedProvider,
    provider: decision.provider,
    fallback,
    skips,
    reason,
    policy: ROUTING_POLICY,
  };
}

function fallbackCandidates(decision: RouteDecision, tried: Set<ProviderId>, resolvedSkips: RouteSkip[], options: RouteOptions): RouteDecision | null {
  if (decision.requestedProvider === "demo") return null;
  if (options.allowFallback === false) return null;
  const routeKey = decision.requestedInstrument.routeKey;
  if (!routeKey) return null;
  for (const candidate of routingCandidatesFor(routeKey, decision.requestedInstrument.assetClass)) {
    if (candidate.provider === "demo" || tried.has(candidate.provider)) continue;
    const skip = skipReason(candidate.provider, options.timeframe, options.env);
    if (skip) continue;
    const reason = `${providerInfo(decision.provider).label} request failed. Fell back to ${providerInfo(candidate.provider).label} (${providerCapabilitiesLabel(candidate.provider)} data) for the same instrument.`;
    return {
      requestedProvider: decision.requestedProvider,
      requestedInstrument: decision.requestedInstrument,
      provider: candidate.provider,
      instrument: candidate,
      fallback: true,
      skips: resolvedSkips,
      reason,
    };
  }
  return null;
}

export interface RoutedCandlesResult {
  provider: ProviderId;
  requestedProvider: ProviderId;
  instrument: Instrument;
  requestedInstrument: Instrument;
  symbol: string;
  requestedSymbol: string;
  display: string;
  name: string;
  assetClass: AssetClass;
  timeframe: Timeframe;
  limit: number;
  status: DataStatus;
  delayed: boolean;
  synthetic: boolean;
  source: string;
  candles: Candle[];
  quality: DataQualityReport;
  routing: RoutingInfo;
  marketStatus: MarketStatus;
  streaming: { available: boolean; note: string };
  volume: string;
  lastUpdate: string;
  fetchedAt: string;
}

export async function fetchCandlesRouted(
  requestedProviderInput: ProviderId | "auto",
  symbolInput: string,
  timeframe: Timeframe,
  limit: number,
  options: RouteOptions = {},
): Promise<RoutedCandlesResult> {
  let requestedProvider: ProviderId;
  let symbol: string;
  if ((requestedProviderInput as string) === "auto") {
    const auto = resolveAutoInstrument(symbolInput, { timeframe, env: options.env });
    requestedProvider = auto.provider;
    symbol = auto.symbol;
  } else {
    requestedProvider = requestedProviderInput as ProviderId;
    symbol = symbolInput;
  }
  let decision = resolveInstrumentRoute(requestedProvider, symbol, { ...options, timeframe });
  const skips: RouteSkip[] = [...decision.skips];
  const tried = new Set<ProviderId>();
  let lastError: MarketDataError | null = null;

  while (true) {
    if (tried.has(decision.provider)) break;
    tried.add(decision.provider);
    const provider = getProvider(decision.provider);
    const startedAt = Date.now();
    try {
      const caps = provider.capabilities;
      const raw = await provider.getCandles(decision.instrument.symbol, timeframe, limit);
      const delayed = caps.dataStatus === "delayed";
      const synthetic = caps.dataStatus === "sample";
      const { candles, report } = validateCandleSequence(raw, {
        provider: decision.provider,
        timeframe,
        delayed,
        synthetic,
        volumeReported: caps.volume !== "unavailable",
      });
      if (candles.length === 0) {
        throw new MarketDataError(decision.provider, `No candles returned for ${decision.requestedInstrument.display} ${timeframe} from ${provider.label}.`, {
          code: "no_data",
        });
      }
      const last = candles[candles.length - 1]!;
      recordProviderSuccess(decision.provider, { latencyMs: Date.now() - startedAt, tickAtMs: last.time * 1000 });
      return {
        provider: decision.provider,
        requestedProvider,
        instrument: decision.instrument,
        requestedInstrument: decision.requestedInstrument,
        symbol: decision.instrument.symbol,
        requestedSymbol: decision.requestedInstrument.symbol,
        display: decision.requestedInstrument.display,
        name: decision.requestedInstrument.name,
        assetClass: decision.requestedInstrument.assetClass,
        timeframe,
        limit,
        status: caps.dataStatus,
        delayed,
        synthetic,
        source: provider.label,
        candles,
        quality: report,
        routing: toRoutingInfo(decision, skips, decision.reason, decision.fallback),
        marketStatus: marketStatusFor(decision.instrument.assetClass),
        streaming: {
          available: providerSupportsStreaming(decision.provider, timeframe),
          note: caps.liveStreaming.note,
        },
        volume: caps.volume,
        lastUpdate: new Date(last.time * 1000).toISOString(),
        fetchedAt: new Date().toISOString(),
      };
    } catch (e) {
      const err =
        e instanceof MarketDataError
          ? e
          : new MarketDataError(decision.provider, e instanceof Error ? e.message : "Market data request failed.", { cause: e });
      lastError = err;
      recordProviderFailure(decision.provider, { code: err.code, message: err.message });
      if (err.code === "not_configured" || err.code === "unsupported_timeframe" || err.code === "unknown_symbol") {
        // Try a fallback (e.g. upstream says symbol unsupported) before giving up.
      }
      skips.push({ provider: decision.provider, reason: `request failed: ${err.message}`, code: err.code });
      const next = fallbackCandidates(decision, tried, skips, { ...options, timeframe });
      if (!next) throw err;
      decision = next;
    }
  }
  throw lastError ?? new MarketDataError(requestedProvider, "Market data request failed.", { code: "provider_error" });
}

export interface RoutedQuoteResult {
  quote: Quote;
  provider: ProviderId;
  requestedProvider: ProviderId;
  providerSymbol: string;
  delayed: boolean;
  synthetic: boolean;
}

async function quoteAttempt(requestedProvider: ProviderId, symbol: string, options: RouteOptions = {}): Promise<RoutedQuoteResult> {
  let decision = resolveInstrumentRoute(requestedProvider, symbol, options);
  const skips: RouteSkip[] = [...decision.skips];
  const tried = new Set<ProviderId>();
  while (true) {
    if (tried.has(decision.provider)) break;
    tried.add(decision.provider);
    const provider = getProvider(decision.provider);
    const startedAt = Date.now();
    try {
      const raw = await provider.getQuote(decision.instrument.symbol);
      recordProviderSuccess(decision.provider, { latencyMs: Date.now() - startedAt, tickAtMs: raw.time * 1000 });
      const caps = provider.capabilities;
      const delayed = caps.dataStatus === "delayed";
      const synthetic = caps.dataStatus === "sample";
      const quote: Quote = {
        ...raw,
        symbol: decision.requestedInstrument.symbol,
        provider: decision.provider,
        status: caps.dataStatus,
        requestedProvider,
        requestedSymbol: decision.requestedInstrument.symbol,
        providerSymbol: decision.instrument.symbol,
        delayed,
        synthetic,
      };
      return { quote, provider: decision.provider, requestedProvider, providerSymbol: decision.instrument.symbol, delayed, synthetic };
    } catch (e) {
      const err = e instanceof MarketDataError ? e : new MarketDataError(decision.provider, e instanceof Error ? e.message : "Quote request failed.", { cause: e });
      recordProviderFailure(decision.provider, { code: err.code, message: err.message });
      skips.push({ provider: decision.provider, reason: `request failed: ${err.message}`, code: err.code });
      const next = fallbackCandidates(decision, tried, skips, options);
      if (!next) throw err;
      decision = next;
    }
  }
  throw new MarketDataError(requestedProvider, "Quote request failed.", { code: "provider_error" });
}

export async function fetchQuoteRouted(requestedProvider: ProviderId, symbol: string, options: RouteOptions = {}): Promise<RoutedQuoteResult> {
  return quoteAttempt(requestedProvider, symbol, options);
}

export interface RoutedQuotesResult {
  provider: ProviderId;
  providers: ProviderId[];
  requestedProvider: ProviderId;
  status: DataStatus;
  source: string;
  quotes: Quote[];
  rejected: string[];
  unavailable: Array<{ symbol: string; error: string; code?: string; missingEnv?: string[] }>;
  routing: {
    policy: string;
    fallback: boolean;
    skips: RouteSkip[];
    reasons: string[];
  };
}

function worstStatus(statuses: DataStatus[]): DataStatus {
  if (statuses.length === 0) return "live";
  if (statuses.every((s) => s === "live")) return "live";
  if (statuses.every((s) => s === "sample")) return "sample";
  return "delayed";
}

export async function fetchQuotesRouted(requestedProvider: ProviderId, symbols: string[], options: RouteOptions = {}): Promise<RoutedQuotesResult> {
  const rejected: string[] = [];
  const unavailable: RoutedQuotesResult["unavailable"] = [];
  const skips: RouteSkip[] = [];
  const reasons: string[] = [];

  interface Resolved {
    requestedInstrument: Instrument;
    decision: RouteDecision;
  }
  const resolutions: Resolved[] = [];
  let firstFatal: MarketDataError | null = null;

  for (const rawSymbol of symbols) {
    const inst = findInstrument(requestedProvider, rawSymbol);
    if (!inst) {
      rejected.push(rawSymbol);
      continue;
    }
    try {
      const decision = resolveInstrumentRoute(requestedProvider, inst.symbol, options);
      resolutions.push({ requestedInstrument: inst, decision });
      if (decision.fallback && decision.reason) {
        reasons.push(decision.reason);
        skips.push(...decision.skips);
      }
    } catch (e) {
      const err = e instanceof MarketDataError ? e : new MarketDataError(requestedProvider, e instanceof Error ? e.message : "Route failed.");
      if (!firstFatal) firstFatal = err;
      unavailable.push({ symbol: inst.symbol, error: err.message, code: err.code, missingEnv: err.missingEnv });
    }
  }

  if (resolutions.length === 0 && firstFatal) throw firstFatal;

  // Group by resolved provider so batch-capable adapters make one call per provider.
  const groups = new Map<ProviderId, Resolved[]>();
  for (const r of resolutions) {
    const arr = groups.get(r.decision.provider) ?? [];
    arr.push(r);
    groups.set(r.decision.provider, arr);
  }

  const quotes: Quote[] = [];
  const providers = new Set<ProviderId>();

  for (const [providerId, items] of groups) {
    const provider = getProvider(providerId);
    const caps = provider.capabilities;
    const nativeSymbols = items.map((i) => i.decision.instrument.symbol);
    let batch: Quote[] = [];
    let batchError: MarketDataError | null = null;
    const batchStartedAt = Date.now();
    try {
      batch = await provider.getQuotes(nativeSymbols);
      recordProviderSuccess(providerId, { latencyMs: Date.now() - batchStartedAt });
    } catch (e) {
      batchError = e instanceof MarketDataError ? e : new MarketDataError(providerId, e instanceof Error ? e.message : "Batch quote request failed.", { cause: e });
      recordProviderFailure(providerId, { code: batchError.code, message: batchError.message });
    }
    const byNative = new Map<string, Quote>();
    for (const q of batch) byNative.set(q.symbol, q);

    for (const item of items) {
      const native = item.decision.instrument.symbol;
      let rawQuote = byNative.get(native);
      if (rawQuote) {
        const delayed = caps.dataStatus === "delayed";
        const synthetic = caps.dataStatus === "sample";
        quotes.push({
          ...rawQuote,
          symbol: item.requestedInstrument.symbol,
          provider: providerId,
          status: caps.dataStatus,
          requestedProvider,
          requestedSymbol: item.requestedInstrument.symbol,
          providerSymbol: native,
          delayed,
          synthetic,
        });
        providers.add(providerId);
        continue;
      }
      // Batch miss/failure: try per-symbol routing including runtime fallback.
      try {
        const routed = await quoteAttempt(requestedProvider, item.requestedInstrument.symbol, options);
        quotes.push(routed.quote);
        providers.add(routed.provider);
      } catch (e) {
        const err = e instanceof MarketDataError ? e : batchError ?? new MarketDataError(providerId, e instanceof Error ? e.message : "Quote request failed.");
        unavailable.push({ symbol: item.requestedInstrument.symbol, error: err.message, code: err.code, missingEnv: err.missingEnv });
        skips.push({ provider: providerId, reason: `request failed: ${err.message}`, code: err.code });
      }
    }
  }

  const providerList = [...providers];
  const statuses = quotes.map((q) => q.status);
  const status = quotes.length > 0 ? worstStatus(statuses) : worstStatus(resolutions.map((r) => getProvider(r.decision.provider).capabilities.dataStatus));
  const source = providerList.length > 0 ? providerList.map((p) => providerInfo(p).label).join(" + ") : providerInfo(requestedProvider).label;
  const fallback = [...providers].some((p) => p !== requestedProvider);

  return {
    provider: providerList.length === 1 ? providerList[0]! : requestedProvider,
    providers: providerList,
    requestedProvider,
    status,
    source,
    quotes,
    rejected,
    unavailable,
    routing: { policy: ROUTING_POLICY, fallback, skips, reasons: [...new Set(reasons)] },
  };
}

export interface RoutedTicksResult {
  provider: ProviderId;
  symbol: string;
  requestedProvider: ProviderId;
  requestedSymbol: string;
  ticks: Tick[];
  routing: RoutingInfo;
}

export async function fetchTicksRouted(requestedProvider: ProviderId, symbol: string, count: number, options: RouteOptions = {}): Promise<RoutedTicksResult> {
  const decision = resolveInstrumentRoute(requestedProvider, symbol, options);
  const provider = getProvider(decision.provider);
  if (!provider.getTickHistory) {
    throw new MarketDataError(decision.provider, `${provider.label} does not provide historical ticks.`, { code: "unsupported_operation" });
  }
  const startedAt = Date.now();
  let ticks: Tick[];
  try {
    ticks = await provider.getTickHistory(decision.instrument.symbol, count);
    const lastTick = ticks[ticks.length - 1];
    recordProviderSuccess(decision.provider, { latencyMs: Date.now() - startedAt, tickAtMs: lastTick ? lastTick.time * 1000 : undefined });
  } catch (e) {
    const err = e instanceof MarketDataError ? e : new MarketDataError(decision.provider, e instanceof Error ? e.message : "Tick request failed.", { cause: e });
    recordProviderFailure(decision.provider, { code: err.code, message: err.message });
    throw err;
  }
  return {
    provider: decision.provider,
    symbol: decision.instrument.symbol,
    requestedProvider,
    requestedSymbol: decision.requestedInstrument.symbol,
    ticks,
    routing: toRoutingInfo(decision, decision.skips, decision.reason, decision.fallback),
  };
}

export function httpStatusForMarketError(error: MarketDataError): number {
  switch (error.code) {
    case "not_configured":
      return 503;
    case "rate_limited":
      return 429;
    case "unknown_symbol":
    case "unsupported_symbol":
      return 404;
    case "unsupported_timeframe":
    case "unsupported_operation":
      return 400;
    case "no_data":
    case "provider_error":
    case "network_error":
    case "provider_unavailable":
    case "authentication_error":
    case "subscription_error":
    default:
      return 502;
  }
}
