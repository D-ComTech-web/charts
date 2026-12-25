"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { ProviderId, Timeframe } from "@/lib/types";

export type ThemeMode = "dark" | "light";

export interface PreferencesState {
  theme: ThemeMode;
  defaultProvider: ProviderId;
  defaultSymbol: string;
  defaultTimeframe: Timeframe;
  quotesPollMs: number;
  /** Width (px) of the desktop chart side panel; resizable between 240 and 560. */
  panelWidth: number;
  compactNumbers: boolean;
  reduceMotion: boolean;
  confirmDelete: boolean;
  alertNotifications: boolean;
  smcAlertsDefault: boolean;
  onboardingDismissed: boolean;
  setTheme: (theme: ThemeMode) => void;
  update: (patch: Partial<Omit<PreferencesState, "setTheme" | "update" | "reset">>) => void;
  reset: () => void;
}

const DEFAULTS = {
  theme: "dark" as ThemeMode,
  defaultProvider: "binance" as ProviderId,
  defaultSymbol: "BTCUSDT",
  defaultTimeframe: "1h" as Timeframe,
  quotesPollMs: 10_000,
  panelWidth: 300,
  compactNumbers: false,
  reduceMotion: false,
  confirmDelete: true,
  alertNotifications: true,
  smcAlertsDefault: true,
  onboardingDismissed: false,
};

export const usePreferences = create<PreferencesState>()(
  persist(
    (set) => ({
      ...DEFAULTS,
      setTheme: (theme) => set({ theme }),
      update: (patch) => set(patch),
      reset: () => set({ ...DEFAULTS }),
    }),
    { name: "vantick.preferences.v1", version: 1 },
  ),
);
