"use client";

import { create } from "zustand";
import type { ConnectionState, ProviderId, Timeframe } from "@/lib/types";

export type FeedTransport = "websocket" | "sse" | "polling" | "none";

export interface MarketStatusEntry {
  key: string;
  requestedProvider: ProviderId;
  provider: ProviderId;
  symbol: string;
  timeframe?: Timeframe;
  state: ConnectionState;
  transport: FeedTransport;
  attempt: number;
  /** Epoch ms of the last successful data update (market fetch or stream message). */
  lastUpdate: number | null;
  /** Epoch ms (local clock) of the last stream message. */
  lastMessageAt: number | null;
  error: string | null;
  fallback: boolean;
  routingReason: string | null;
  sessionNote?: string | null;
  marketOpen?: boolean | null;
  /** Latest normalized book fields from the provider's live ticks/preview quote. */
  bid?: number | null;
  ask?: number | null;
  spread?: number | null;
  precision?: number | null;
  priceBasis?: "bid" | "ask" | "mid" | null;
  /** Provider timestamp (epoch ms) of the last tick. */
  lastTickAt?: number | null;
  updatedAt: number;
}

interface MarketStatusState {
  entries: Record<string, MarketStatusEntry>;
  setEntry: (key: string, entry: MarketStatusEntry) => void;
  patchEntry: (key: string, patch: Partial<MarketStatusEntry>) => void;
  removeEntry: (key: string) => void;
  clear: () => void;
}

export const useMarketStatusStore = create<MarketStatusState>()((set) => ({
  entries: {},
  setEntry: (key, entry) => set((state) => ({ entries: { ...state.entries, [key]: entry } })),
  patchEntry: (key, patch) =>
    set((state) => {
      const current = state.entries[key];
      if (!current) return state;
      return { entries: { ...state.entries, [key]: { ...current, ...patch, updatedAt: Date.now() } } };
    }),
  removeEntry: (key) =>
    set((state) => {
      if (!(key in state.entries)) return state;
      const next = { ...state.entries };
      delete next[key];
      return { entries: next };
    }),
  clear: () => set({ entries: {} }),
}));

export function useMarketStatusEntry(key: string): MarketStatusEntry | undefined {
  return useMarketStatusStore((s) => s.entries[key]);
}

/** Initial honest state before any stream/poll result arrives. Polling providers are never labelled LIVE. */
export function defaultConnectionState(provider: ProviderId): ConnectionState {
  if (provider === "demo") return "demo";
  if (provider === "yahoo" || provider === "fxcm") return "delayed";
  return "polling";
}

export function slotStatusKey(slot: { provider: ProviderId; symbol: string; timeframe: Timeframe }): string {
  return `${slot.provider}:${slot.symbol}:${slot.timeframe}`;
}
