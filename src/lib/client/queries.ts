"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  fetchCandles,
  fetchProviderStatus,
  fetchQuotes,
  fetchScanner,
  type CandleResponse,
  type ProvidersResponse,
  type QuotesResponse,
  type ScannerResponse,
} from "./api";
import { mergeCandleHistory } from "@/lib/market/quality";
import type { ProviderId, Timeframe } from "@/lib/types";
import type { ChartSlot } from "@/store/chart";

export const CANDLE_LIMIT = 500;

export function candleQueryKey(provider: ProviderId, symbol: string, timeframe: Timeframe) {
  return ["candles", provider, symbol, timeframe, CANDLE_LIMIT] as const;
}

/**
 * Polling is only a safety net / source-of-truth refresh now that stream-capable providers
 * receive live updates. Streaming state is reported separately and polling is never labelled LIVE.
 */
export function candleRefetchMs(provider: ProviderId, quotesPollMs: number): number {
  if (provider === "yahoo") return 90_000;
  if (provider === "fxcm") return Math.max(120_000, quotesPollMs * 6);
  if (provider === "demo") return Math.max(10_000, quotesPollMs);
  // OANDA / Deriv stream live; REST polling is only a safety net.
  if (provider === "oanda" || provider === "deriv") return Math.max(30_000, quotesPollMs * 3);
  return Math.max(30_000, quotesPollMs * 3);
}

export function useCandles(slot: Pick<ChartSlot, "provider" | "symbol" | "timeframe">, quotesPollMs = 10_000) {
  const qc = useQueryClient();
  const key = candleQueryKey(slot.provider, slot.symbol, slot.timeframe);
  return useQuery<CandleResponse, Error>({
    queryKey: key,
    queryFn: async ({ signal }) => {
      const fresh = await fetchCandles(slot.provider, slot.symbol, slot.timeframe, CANDLE_LIMIT, signal);
      const prev = qc.getQueryData<CandleResponse>(key);
      if (!prev) return fresh;
      return { ...fresh, candles: mergeCandleHistory(prev.candles, fresh.candles) };
    },
    staleTime: slot.provider === "yahoo" ? 60_000 : 10_000,
    refetchInterval: candleRefetchMs(slot.provider, quotesPollMs),
    refetchIntervalInBackground: false,
    retry: 1,
  });
}

export function quotesQueryKey(provider: ProviderId, symbols: string[]) {
  return ["quotes", provider, symbols.join(",")] as const;
}

export function quoteRefetchMs(provider: ProviderId, pollMs: number): number {
  if (provider === "yahoo") return Math.max(60_000, pollMs * 6);
  if (provider === "fxcm") return Math.max(120_000, pollMs * 6);
  if (provider === "twelvedata") return Math.max(30_000, pollMs * 3);
  if (provider === "deriv") return Math.max(15_000, pollMs * 2);
  if (provider === "oanda") return Math.max(5000, pollMs);
  return Math.max(5000, pollMs);
}

export function useQuotes(provider: ProviderId, symbols: string[], pollMs = 10_000, enabled = true) {
  return useQuery<QuotesResponse, Error>({
    queryKey: quotesQueryKey(provider, symbols),
    queryFn: ({ signal }) => fetchQuotes(provider, symbols, signal),
    enabled: enabled && symbols.length > 0,
    staleTime: Math.max(3000, Math.min(pollMs / 2, 15_000)),
    refetchInterval: quoteRefetchMs(provider, pollMs),
    refetchIntervalInBackground: false,
    retry: 1,
  });
}

export function providerStatusQueryKey() {
  return ["market-providers"] as const;
}

export function useProviderStatus() {
  return useQuery<ProvidersResponse, Error>({
    queryKey: providerStatusQueryKey(),
    queryFn: ({ signal }) => fetchProviderStatus(signal),
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    retry: 0,
  });
}

export function scannerQueryKey(params: { provider: ProviderId; timeframe: Timeframe; bias: string; minScore: number; symbols?: string[] }) {
  return ["scanner", params.provider, params.timeframe, params.bias, params.minScore, (params.symbols ?? []).join(",")] as const;
}

export function useScanner(
  params: { provider: ProviderId; timeframe: Timeframe; bias: string; minScore: number; symbols?: string[] },
  enabled = true,
) {
  return useQuery<ScannerResponse, Error>({
    queryKey: scannerQueryKey(params),
    queryFn: ({ signal }) => fetchScanner(params, signal),
    enabled,
    staleTime: 20_000,
    retry: 1,
  });
}
