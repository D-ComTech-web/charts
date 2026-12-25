"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { uid } from "@/lib/format";
import type { ProviderId } from "@/lib/types";

export interface WatchItem {
  id: string;
  provider: ProviderId;
  symbol: string;
  note?: string;
  addedAt: string;
}

export interface Watchlist {
  id: string;
  name: string;
  items: WatchItem[];
  createdAt: string;
  updatedAt: string;
}

const now = () => new Date().toISOString();

function defaultLists(): Watchlist[] {
  const ts = now();
  return [{ id: "wl_default", name: "Watchlist", items: [], createdAt: ts, updatedAt: ts }];
}

export interface WatchlistState {
  lists: Watchlist[];
  activeListId: string;
  addList: (name: string) => string;
  renameList: (id: string, name: string) => void;
  removeList: (id: string) => void;
  setActiveList: (id: string) => void;
  addItem: (listId: string, provider: ProviderId, symbol: string, note?: string) => boolean;
  removeItem: (listId: string, itemId: string) => void;
  updateNote: (listId: string, itemId: string, note: string) => void;
  moveItem: (listId: string, itemId: string, dir: -1 | 1) => void;
  replaceLists: (lists: Watchlist[]) => void;
}

export const useWatchlist = create<WatchlistState>()(
  persist(
    (set, get) => ({
      lists: defaultLists(),
      activeListId: "wl_default",
      addList: (name) => {
        const id = uid("wl");
        const ts = now();
        set({ lists: [...get().lists, { id, name: name.trim() || "New watchlist", items: [], createdAt: ts, updatedAt: ts }], activeListId: id });
        return id;
      },
      renameList: (id, name) =>
        set({ lists: get().lists.map((l) => (l.id === id ? { ...l, name: name.trim() || l.name, updatedAt: now() } : l)) }),
      removeList: (id) => {
        const remaining = get().lists.filter((l) => l.id !== id);
        set({ lists: remaining, activeListId: get().activeListId === id ? (remaining[0]?.id ?? "") : get().activeListId });
      },
      setActiveList: (id) => set({ activeListId: id }),
      addItem: (listId, provider, symbol, note) => {
        let added = false;
        set({
          lists: get().lists.map((l) => {
            if (l.id !== listId) return l;
            if (l.items.some((i) => i.provider === provider && i.symbol === symbol)) return l;
            added = true;
            return { ...l, items: [...l.items, { id: uid("wi"), provider, symbol, note, addedAt: now() }], updatedAt: now() };
          }),
        });
        return added;
      },
      removeItem: (listId, itemId) =>
        set({
          lists: get().lists.map((l) => (l.id === listId ? { ...l, items: l.items.filter((i) => i.id !== itemId), updatedAt: now() } : l)),
        }),
      updateNote: (listId, itemId, note) =>
        set({
          lists: get().lists.map((l) =>
            l.id === listId ? { ...l, items: l.items.map((i) => (i.id === itemId ? { ...i, note: note.slice(0, 280) || undefined } : i)), updatedAt: now() } : l,
          ),
        }),
      moveItem: (listId, itemId, dir) =>
        set({
          lists: get().lists.map((l) => {
            if (l.id !== listId) return l;
            const idx = l.items.findIndex((i) => i.id === itemId);
            const to = idx + dir;
            if (idx < 0 || to < 0 || to >= l.items.length) return l;
            const items = l.items.slice();
            const [it] = items.splice(idx, 1);
            if (!it) return l;
            items.splice(to, 0, it);
            return { ...l, items, updatedAt: now() };
          }),
        }),
      replaceLists: (lists) => set({ lists, activeListId: lists.some((l) => l.id === get().activeListId) ? get().activeListId : (lists[0]?.id ?? "") }),
    }),
    { name: "vantick.watchlists.v1", version: 1 },
  ),
);
