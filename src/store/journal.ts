"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { uid } from "@/lib/format";
import { deriveTrade, type JournalTrade } from "@/lib/performance";

export type NewTradeInput = Omit<JournalTrade, "id" | "createdAt" | "updatedAt"> & { id?: string };

export interface JournalState {
  trades: JournalTrade[];
  closedSampleSeeded?: boolean;
  addTrade: (input: NewTradeInput) => string;
  updateTrade: (id: string, patch: Partial<JournalTrade>) => void;
  removeTrade: (id: string) => void;
  clearAll: () => void;
  replaceTrades: (trades: JournalTrade[]) => void;
}

function normalize(input: JournalTrade): JournalTrade {
  const ts = new Date().toISOString();
  const base: JournalTrade = {
    ...input,
    id: input.id || uid("tr"),
    createdAt: input.createdAt ?? ts,
    updatedAt: ts,
    fees: Number.isFinite(input.fees) ? Math.max(0, Number(input.fees)) : 0,
    tags: Array.isArray(input.tags) ? [...new Set(input.tags.map((t) => t.trim()).filter(Boolean))].slice(0, 12) : [],
  };
  return deriveTrade(base);
}

export const useJournal = create<JournalState>()(
  persist(
    (set, get) => ({
      trades: [],
      addTrade: (input) => {
        const trade = normalize(input as JournalTrade);
        set({ trades: [trade, ...get().trades] });
        return trade.id;
      },
      updateTrade: (id, patch) =>
        set({
          trades: get().trades.map((t) => (t.id === id ? normalize({ ...t, ...patch, id, updatedAt: new Date().toISOString() }) : t)),
        }),
      removeTrade: (id) => set({ trades: get().trades.filter((t) => t.id !== id) }),
      clearAll: () => set({ trades: [] }),
      replaceTrades: (trades) => set({ trades }),
    }),
    { name: "vantick.journal.v1", version: 1 },
  ),
);
