"use client";

import { useEffect, useRef } from "react";
import { evaluateAlert } from "@/lib/alerts";
import { fetchCandles } from "@/lib/client/api";
import { toast } from "@/lib/client/toast";
import { fmtPrice } from "@/lib/format";
import { instrumentLabel } from "@/lib/market/instruments";
import { timeframeLabel } from "@/lib/types";
import { useAlerts, type AlertRule } from "@/store/alerts";
import { usePreferences } from "@/store/preferences";

const POLL_MS = 30_000;

/**
 * Local alert monitor. While the workspace is open it re-evaluates active alerts every 30s
 * against fresh candles and records edge-triggered events. Signed-in users additionally get
 * server-side evaluation through /api/alerts/evaluate (Vercel Cron), which writes to alert_events.
 * Both use the exact same deterministic `evaluateAlert` function.
 */
export function AlertMonitor() {
  const alerts = useAlerts((s) => s.alerts);
  const alertsRef = useRef<AlertRule[]>(alerts);
  alertsRef.current = alerts;
  // Only the alert definitions matter for restarting the monitor, not every observed-price update.
  const signature = alerts
    .map((a) => `${a.id}:${a.conditionType}:${a.threshold ?? ""}:${a.active ? 1 : 0}:${a.provider}:${a.symbol}:${a.timeframe}`)
    .join("|");
  const runningRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setInterval> | null = null;

    const run = async () => {
      if (runningRef.current || cancelled || typeof document === "undefined") return;
      const active = alertsRef.current.filter((a) => a.active);
      if (active.length === 0) return;
      runningRef.current = true;
      try {
        // Deduplicate market requests by provider|symbol|timeframe.
        const groups = new Map<string, Promise<Awaited<ReturnType<typeof fetchCandles>> | null>>();
        const getCandles = (a: AlertRule) => {
          const key = `${a.provider}|${a.symbol}|${a.timeframe}`;
          let p = groups.get(key);
          if (!p) {
            p = fetchCandles(a.provider, a.symbol, a.timeframe, 300).catch(() => null);
            groups.set(key, p);
          }
          return p;
        };

        for (const alert of active) {
          if (cancelled) return;
          const data = await getCandles(alert);
          if (!data || data.candles.length === 0) continue;
          const result = evaluateAlert({
            conditionType: alert.conditionType,
            threshold: alert.threshold,
            params: alert.params,
            timeframe: alert.timeframe,
            candles: data.candles,
            state: alert.state,
          });
          const store = useAlerts.getState();
          if (result.triggered) {
            const ev = store.recordTrigger(alert.id, { observed: result.observed, message: result.message });
            // Persist the updated edge state (critical for level conditions).
            store.updateAlert(alert.id, { state: result.nextState });
            if (ev) notify(alert, result.message);
          } else {
            const prev = store.alerts.find((a) => a.id === alert.id);
            if (!prev) continue;
            const stateChanged = prev.state.conditionMet !== result.nextState.conditionMet;
            const observedChanged = prev.lastObserved !== result.observed;
            if (stateChanged || observedChanged) {
              store.updateAlert(alert.id, { state: result.nextState, lastObserved: result.observed });
            }
          }
        }
      } finally {
        runningRef.current = false;
      }
    };

    const startTimer = () => {
      if (timer) clearInterval(timer);
      if (document.visibilityState === "visible") timer = setInterval(() => void run(), POLL_MS);
    };

    const onVisible = () => {
      if (document.visibilityState === "visible") {
        void run();
        startTimer();
      } else if (timer) {
        clearInterval(timer);
        timer = null;
      }
    };

    const kick = setTimeout(() => void run(), 1800);
    startTimer();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      clearTimeout(kick);
      if (timer) clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [signature]);

  return null;
}

function notify(alert: AlertRule, message: string) {
  const label = instrumentLabel(alert.provider, alert.symbol);
  const title = `Alert: ${alert.name}`;
  const body = `${label} · ${timeframeLabel(alert.timeframe)} — ${message}`;
  toast(title, { kind: "warning", message: body, ttlMs: 9000 });
  const prefs = usePreferences.getState();
  if (prefs.alertNotifications && typeof window !== "undefined" && "Notification" in window && Notification.permission === "granted") {
    try {
      new Notification(title, { body, tag: alert.id });
    } catch {
      /* ignore */
    }
  }
}

export function observedText(value: number | null | undefined): string {
  return value === null || value === undefined ? "—" : fmtPrice(value);
}
