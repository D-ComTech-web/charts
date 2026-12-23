"use client";

import { useQuery } from "@tanstack/react-query";
import { fetchCandles, fetchQuotes, fetchScanner, type CandleResponse, type QuotesResponse, type ScannerResponse } from "./api";
import type { ProviderId, Timeframe } from "@/lib/types";
import type { ChartSlot } from "@/store/chart";

export const CANDLE_LIMIT = 500;

export function candleQueryKey(provider: ProviderId, symbol: string, timeframe: Timeframe) {
  return ["candles", provider, symbol, timeframe, CANDLE_LIMIT] as const;
}

/** Polling interval respects the source's data status (and the user's quote preference for live sources). */
export function candleRefetchMs(provider: ProviderId, quotesPollMs: number): number {
  if (provider === "binance") return Math.max(10_000, quotesPollMs * 2);
  if (provider === "yahoo") return 90_000;
  return 10_000;
}

export function useCandles(slot: Pick<ChartSlot, "provider" | "symbol" | "timeframe">, quotesPollMs = 10_000) {
  return useQuery<CandleResponse, Error>({
    queryKey: candleQueryKey(slot.provider, slot.symbol, slot.timeframe),
    queryFn: ({ signal }) => fetchCandles(slot.provider, slot.symbol, slot.timeframe, CANDLE_LIMIT, signal),
    staleTime: slot.provider === "binance" ? 8_000 : 45_000,
    refetchInterval: candleRefetchMs(slot.provider, quotesPollMs),
    refetchIntervalInBackground: false,
    retry: 1,
  });
}

export function quotesQueryKey(provider: ProviderId, symbols: string[]) {
  return ["quotes", provider, symbols.join(",")] as const;
}

export function useQuotes(provider: ProviderId, symbols: string[], pollMs = 10_000, enabled = true) {
  return useQuery<QuotesResponse, Error>({
    queryKey: quotesQueryKey(provider, symbols),
    queryFn: ({ signal }) => fetchQuotes(provider, symbols, signal),
    enabled: enabled && symbols.length > 0,
    staleTime: Math.max(3000, pollMs / 2),
    refetchInterval: provider === "demo" ? Math.max(5000, pollMs) : Math.max(5000, pollMs),
    refetchIntervalInBackground: false,
    retry: 1,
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
