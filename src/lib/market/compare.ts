import type { AssetClass, DataStatus, PriceBasis, ProviderId, Timeframe } from "../types";
import { providerInfo } from "../types";
import { PROVIDER_CAPABILITIES } from "./capabilities";
import { providerConfiguration } from "./config";
import { findInstrument, normalizeInstrumentSymbol } from "./instruments";
import { MarketDataError } from "./providers";
import { fetchCandlesRouted, fetchQuoteRouted, resolveAutoInstrument, type RouteOptions } from "./router";
import { routingCandidatesFor, selectableSourcesFor } from "./routing-priority";

export interface CompareProviderResult {
  provider: ProviderId;
  label: string;
  configured: boolean;
  dataStatus: DataStatus;
  delayed: boolean;
  ok: boolean;
  error?: string;
  code?: string;
  requestedSource: "explicit" | "auto";
  symbol: string;
  display: string;
  precision?: number;
  basis?: PriceBasis;
  quote?: {
    bid?: number;
    ask?: number;
    mid?: number;
    spread?: number;
    price: number;
    time: number;
    status: DataStatus;
  };
  candleCount: number;
  firstCandleTime: number | null;
  lastCandleTime: number | null;
  lastClose: number | null;
  lastSpreadAtClose: number | null;
  volume: string;
  latencyMs: number;
}

export interface CompareResult {
  requested: string;
  requestedProvider: ProviderId;
  assetClass: AssetClass;
  timeframe: Timeframe;
  limit: number;
  providers: CompareProviderResult[];
  alignment: {
    comparedProviders: ProviderId[];
    closeDiffAbs: number | null;
    closeDiffPct: number | null;
    note: string;
  };
  notes: string[];
  fetchedAt: string;
}

export interface CompareOptions {
  providers?: ProviderId[];
  env?: RouteOptions["env"];
  now?: () => number;
}

/**
 * Fetch the same canonical instrument from several providers independently and report each
 * source's own history/quote side by side. Series are never merged or substituted: every row
 * carries its provider, and a provider failure is reported as a row error instead of falling
 * back to another provider.
 */
export async function compareProviders(requestedProvider: ProviderId | "auto", symbol: string, timeframe: Timeframe, limit = 200, options: CompareOptions = {}): Promise<CompareResult> {
  const auto = requestedProvider === "auto" ? resolveAutoInstrument(symbol, { timeframe, env: options.env }) : null;
  const provider: ProviderId = auto ? auto.provider : (requestedProvider as ProviderId);
  const nativeSymbol = normalizeInstrumentSymbol(provider, auto ? auto.symbol : symbol);
  const instrument = findInstrument(provider, nativeSymbol);
  if (!instrument) {
    throw new MarketDataError(provider, `This symbol is not in the supported ${providerInfo(provider).label} list.`, { code: "unknown_symbol" });
  }

  const selectable = selectableSourcesFor(instrument.routeKey, instrument.assetClass);
  const defaults = routingCandidatesFor(instrument.routeKey, instrument.assetClass);
  const chosen = options.providers && options.providers.length > 0 ? selectable.filter((s) => options.providers!.includes(s.provider)) : defaults.length > 0 ? defaults : [instrument];
  const candidates = chosen.map((s) => ({ provider: s.provider, instrument: s.provider === provider ? instrument : s }));

  const rows = await Promise.all(
    candidates.map(async (candidate): Promise<CompareProviderResult> => {
      const config = providerConfiguration(candidate.provider, options.env);
      const caps = PROVIDER_CAPABILITIES[candidate.provider];
      const startedAt = (options.now ?? Date.now)();
      const base: CompareProviderResult = {
        provider: candidate.provider,
        label: providerInfo(candidate.provider).label,
        configured: config.configured,
        dataStatus: caps.dataStatus,
        delayed: caps.dataStatus === "delayed",
        ok: false,
        requestedSource: options.providers?.includes(candidate.provider) ? "explicit" : "auto",
        symbol: candidate.instrument.symbol,
        display: candidate.instrument.display,
        candleCount: 0,
        firstCandleTime: null,
        lastCandleTime: null,
        lastClose: null,
        lastSpreadAtClose: null,
        volume: caps.volume,
        latencyMs: 0,
      };
      if (!config.configured) {
        return { ...base, error: `Not configured (missing ${config.missingEnv.join(", ")})`, code: "not_configured" };
      }
      try {
        const [candlesResult, quoteAttempt] = await Promise.allSettled([
          fetchCandlesRouted(candidate.provider, candidate.instrument.symbol, timeframe, limit, { allowFallback: false, env: options.env, timeframe }),
          fetchQuoteRouted(candidate.provider, candidate.instrument.symbol, { allowFallback: false, env: options.env }),
        ]);
        const latencyMs = (options.now ?? Date.now)() - startedAt;
        if (candlesResult.status === "rejected") {
          const err = candlesResult.reason;
          if (err instanceof MarketDataError) return { ...base, latencyMs, error: err.message, code: err.code };
          return { ...base, latencyMs, error: err instanceof Error ? err.message : "Request failed", code: "provider_error" };
        }
        const series = candlesResult.value;
        const last = series.candles[series.candles.length - 1];
        const first = series.candles[0];
        const quote = quoteAttempt.status === "fulfilled" ? quoteAttempt.value.quote : undefined;
        return {
          ...base,
          ok: true,
          basis: last?.basis ?? "mid",
          precision: last?.precision,
          candleCount: series.candles.length,
          firstCandleTime: first?.time ?? null,
          lastCandleTime: last?.time ?? null,
          lastClose: last?.close ?? null,
          lastSpreadAtClose: last?.spreadAtClose ?? null,
          ...(quote
            ? {
                quote: {
                  price: quote.price,
                  time: quote.time,
                  status: quote.status,
                  ...(quote.bid !== undefined ? { bid: quote.bid } : {}),
                  ...(quote.ask !== undefined ? { ask: quote.ask } : {}),
                  ...(quote.mid !== undefined ? { mid: quote.mid } : {}),
                  ...(quote.spread !== undefined ? { spread: quote.spread } : {}),
                },
              }
            : {}),
          latencyMs,
        };
      } catch (e) {
        const latencyMs = (options.now ?? Date.now)() - startedAt;
        if (e instanceof MarketDataError) return { ...base, latencyMs, error: e.message, code: e.code };
        return { ...base, latencyMs, error: e instanceof Error ? e.message : "Request failed", code: "provider_error" };
      }
    }),
  );

  const okRows = rows.filter((r) => r.ok && r.lastClose !== null);
  let closeDiffAbs: number | null = null;
  let closeDiffPct: number | null = null;
  let note = "No two providers returned data for this instrument and timeframe.";
  if (okRows.length >= 2) {
    const [a, b] = okRows as [CompareProviderResult, CompareProviderResult];
    const abs = Math.abs(a.lastClose! - b.lastClose!);
    closeDiffAbs = abs;
    closeDiffPct = a.lastClose && b.lastClose ? (abs / ((a.lastClose + b.lastClose) / 2)) * 100 : null;
    const sameTime = a.lastCandleTime === b.lastCandleTime;
    note = `${a.label} and ${b.label} are separate feeds and need not match tick-for-tick${sameTime ? "" : " or share the same last bar time"}. Each column shows its own provider's data; nothing is merged.`;
  } else if (okRows.length === 1) {
    note = `Only ${okRows[0]!.label} returned data. No comparison is shown for providers that are unavailable or unconfigured.`;
  }

  return {
    requested: symbol,
    requestedProvider: provider,
    assetClass: instrument.assetClass,
    timeframe,
    limit,
    providers: rows,
    alignment: {
      comparedProviders: okRows.map((r) => r.provider),
      closeDiffAbs,
      closeDiffPct,
      note,
    },
    notes: [
      "Each provider is fetched with allowFallback=false, so a row never contains another provider's prices.",
      "Bid, ask, mid and spread come from the provider's own book fields; mid is never used as bid or ask.",
      "Differences between OANDA and FXCM are expected: separate liquidity, timestamps and archive publication lag.",
    ],
    fetchedAt: new Date().toISOString(),
  };
}
