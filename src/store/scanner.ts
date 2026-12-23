"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { uid } from "@/lib/format";
import type { ProviderId, Timeframe } from "@/lib/types";

export interface ScannerPreset {
  id: string;
  name: string;
  provider: ProviderId;
  timeframe: Timeframe;
  bias: "all" | "bullish" | "bearish" | "neutral";
  minScore: number;
  createdAt: string;
}

export interface ScannerState {
  presets: ScannerPreset[];
  activePresetId: string;
  savePreset: (input: Omit<ScannerPreset, "id" | "createdAt">) => string;
  removePreset: (id: string) => void;
  setActive: (id: string) => void;
  replacePresets: (presets: ScannerPreset[]) => void;
}

export const useScannerPresets = create<ScannerState>()(
  persist(
    (set, get) => ({
      presets: [
        { id: "sc_binance_1h", name: "Crypto momentum · 1H", provider: "binance", timeframe: "1h", bias: "bullish", minScore: 2, createdAt: new Date().toISOString() },
        { id: "sc_binance_4h", name: "Crypto swing · 4H", provider: "binance", timeframe: "4h", bias: "all", minScore: 3, createdAt: new Date().toISOString() },
        { id: "sc_yahoo_1d", name: "Macro & equities · 1D", provider: "yahoo", timeframe: "1d", bias: "all", minScore: 2, createdAt: new Date().toISOString() },
      ],
      activePresetId: "sc_binance_1h",
      savePreset: (input) => {
        const id = uid("sc");
        set({ presets: [...get().presets, { ...input, id, createdAt: new Date().toISOString() }], activePresetId: id });
        return id;
      },
      removePreset: (id) => {
        const remaining = get().presets.filter((p) => p.id !== id);
        set({ presets: remaining, activePresetId: get().activePresetId === id ? (remaining[0]?.id ?? "") : get().activePresetId });
      },
      setActive: (id) => set({ activePresetId: id }),
      replacePresets: (presets) => set({ presets, activePresetId: presets.some((p) => p.id === get().activePresetId) ? get().activePresetId : (presets[0]?.id ?? "") }),
    }),
    { name: "vantick.scanner.v1", version: 1 },
  ),
);
