"use client";

import { create } from "zustand";

export type SyncStatus = "local" | "idle" | "syncing" | "synced" | "error";

export interface SyncState {
  status: SyncStatus;
  lastSyncedAt: string | null;
  error: string | null;
  hydratedFor: string | null;
  setStatus: (status: SyncStatus, error?: string | null) => void;
  markSynced: () => void;
  setHydratedFor: (userId: string | null) => void;
  reset: () => void;
}

export const useSyncStatus = create<SyncState>()((set) => ({
  status: "local",
  lastSyncedAt: null,
  error: null,
  hydratedFor: null,
  setStatus: (status, error = null) => set({ status, error }),
  markSynced: () => set({ status: "synced", lastSyncedAt: new Date().toISOString(), error: null }),
  setHydratedFor: (userId) => set({ hydratedFor: userId }),
  reset: () => set({ status: "local", lastSyncedAt: null, error: null, hydratedFor: null }),
}));
