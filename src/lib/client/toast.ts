"use client";

import { create } from "zustand";
import { uid } from "@/lib/format";

export type ToastKind = "success" | "error" | "info" | "warning";

export interface ToastItem {
  id: string;
  kind: ToastKind;
  title: string;
  message?: string;
}

interface ToastState {
  toasts: ToastItem[];
  push: (t: Omit<ToastItem, "id">, ttlMs?: number) => void;
  dismiss: (id: string) => void;
}

export const useToasts = create<ToastState>()((set, get) => ({
  toasts: [],
  push: (t, ttlMs = 4500) => {
    const id = uid("toast");
    set({ toasts: [...get().toasts.slice(-3), { ...t, id }] });
    if (typeof window !== "undefined") {
      window.setTimeout(() => get().dismiss(id), ttlMs);
    }
  },
  dismiss: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),
}));

export function toast(title: string, opts: { kind?: ToastKind; message?: string; ttlMs?: number } = {}) {
  useToasts.getState().push({ kind: opts.kind ?? "info", title, message: opts.message }, opts.ttlMs);
}
