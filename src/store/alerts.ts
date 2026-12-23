"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { AlertConditionType, AlertParams, AlertState } from "@/lib/alerts";
import { uid } from "@/lib/format";
import type { ProviderId, Timeframe } from "@/lib/types";

export interface AlertRule {
  id: string;
  name: string;
  provider: ProviderId;
  symbol: string;
  timeframe: Timeframe;
  conditionType: AlertConditionType;
  threshold: number | null;
  params: AlertParams;
  active: boolean;
  state: AlertState;
  lastTriggeredAt: string | null;
  lastObserved: number | null;
  lastMessage: string | null;
  triggerCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface AlertEvent {
  id: string;
  alertId: string;
  alertName: string;
  provider: ProviderId;
  symbol: string;
  timeframe: Timeframe;
  conditionType: AlertConditionType;
  message: string;
  observed: number | null;
  triggeredAt: string;
}

export type NewAlertInput = Omit<AlertRule, "id" | "active" | "state" | "lastTriggeredAt" | "lastObserved" | "lastMessage" | "triggerCount" | "createdAt" | "updatedAt"> & {
  active?: boolean;
};

export interface AlertsState {
  alerts: AlertRule[];
  events: AlertEvent[];
  addAlert: (input: NewAlertInput) => string;
  updateAlert: (id: string, patch: Partial<AlertRule>) => void;
  removeAlert: (id: string) => void;
  toggleAlert: (id: string) => void;
  recordTrigger: (id: string, info: { observed: number | null; message: string; at?: string }) => AlertEvent | null;
  updateObserved: (id: string, observed: number | null) => void;
  clearEvents: () => void;
  markAllRead?: () => void;
  replaceAll: (alerts: AlertRule[], events: AlertEvent[]) => void;
}

const MAX_EVENTS = 200;

export const useAlerts = create<AlertsState>()(
  persist(
    (set, get) => ({
      alerts: [],
      events: [],
      addAlert: (input) => {
        const ts = new Date().toISOString();
        const alert: AlertRule = {
          ...input,
          id: uid("al"),
          active: input.active ?? true,
          state: {},
          lastTriggeredAt: null,
          lastObserved: null,
          lastMessage: null,
          triggerCount: 0,
          createdAt: ts,
          updatedAt: ts,
        };
        set({ alerts: [alert, ...get().alerts] });
        return alert.id;
      },
      updateAlert: (id, patch) =>
        set({ alerts: get().alerts.map((a) => (a.id === id ? { ...a, ...patch, id, updatedAt: new Date().toISOString() } : a)) }),
      removeAlert: (id) => set({ alerts: get().alerts.filter((a) => a.id !== id), events: get().events.filter((e) => e.alertId !== id) }),
      toggleAlert: (id) =>
        set({ alerts: get().alerts.map((a) => (a.id === id ? { ...a, active: !a.active, updatedAt: new Date().toISOString() } : a)) }),
      recordTrigger: (id, info) => {
        const alert = get().alerts.find((a) => a.id === id);
        if (!alert) return null;
        const at = info.at ?? new Date().toISOString();
        const event: AlertEvent = {
          id: uid("ev"),
          alertId: alert.id,
          alertName: alert.name,
          provider: alert.provider,
          symbol: alert.symbol,
          timeframe: alert.timeframe,
          conditionType: alert.conditionType,
          message: info.message,
          observed: info.observed,
          triggeredAt: at,
        };
        set({
          events: [event, ...get().events].slice(0, MAX_EVENTS),
          alerts: get().alerts.map((a) =>
            a.id === id ? { ...a, lastTriggeredAt: at, triggerCount: a.triggerCount + 1, lastObserved: info.observed, lastMessage: info.message, updatedAt: at } : a,
          ),
        });
        return event;
      },
      updateObserved: (id, observed) =>
        set({ alerts: get().alerts.map((a) => (a.id === id ? { ...a, lastObserved: observed } : a)) }),
      clearEvents: () => set({ events: [] }),
      replaceAll: (alerts, events) => set({ alerts, events }),
    }),
    { name: "vantick.alerts.v1", version: 1 },
  ),
);
