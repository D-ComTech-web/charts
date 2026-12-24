"use client";

import { useEffect, useRef } from "react";
import { useAuth } from "@/components/auth-provider";
import {
  hasCloudData,
  pullCloud,
  pushAi,
  pushAlerts,
  pushChart,
  pushIndicatorPresets,
  pushJournal,
  pushPreferences,
  pushScannerPresets,
  pushWatchlists,
  type CloudSnapshot,
} from "@/lib/cloud/data-service";
import { useAi } from "@/store/ai";
import { useAlerts } from "@/store/alerts";
import { useChart } from "@/store/chart";
import { useJournal } from "@/store/journal";
import { usePreferences } from "@/store/preferences";
import { useScannerPresets } from "@/store/scanner";
import { useSyncStatus } from "@/store/sync";
import { useWatchlist } from "@/store/watchlist";

type Domain = "preferences" | "watchlists" | "chart" | "indicatorPresets" | "journal" | "scanner" | "alerts" | "ai";
const DOMAINS: Domain[] = ["preferences", "watchlists", "chart", "indicatorPresets", "journal", "scanner", "alerts", "ai"];

function prefPayload() {
  const p = usePreferences.getState();
  return {
    theme: p.theme,
    defaultProvider: p.defaultProvider,
    defaultSymbol: p.defaultSymbol,
    defaultTimeframe: p.defaultTimeframe,
    quotesPollMs: p.quotesPollMs,
    compactNumbers: p.compactNumbers,
    reduceMotion: p.reduceMotion,
    confirmDelete: p.confirmDelete,
    alertNotifications: p.alertNotifications,
    smcAlertsDefault: p.smcAlertsDefault,
    onboardingDismissed: p.onboardingDismissed,
  };
}

async function pushDomain(userId: string, domain: Domain) {
  switch (domain) {
    case "preferences":
      return pushPreferences(userId, prefPayload());
    case "watchlists":
      return pushWatchlists(userId, useWatchlist.getState().lists);
    case "chart": {
      const c = useChart.getState();
      return pushChart(userId, c.savedLayouts, c.drawings, c.drawingUpdatedAt);
    }
    case "indicatorPresets":
      return pushIndicatorPresets(userId, useChart.getState().indicatorPresets);
    case "journal":
      return pushJournal(userId, useJournal.getState().trades);
    case "scanner":
      return pushScannerPresets(userId, useScannerPresets.getState().presets);
    case "alerts": {
      const a = useAlerts.getState();
      return pushAlerts(userId, a.alerts, a.events);
    }
    case "ai":
      return pushAi(userId, useAi.getState().conversations);
  }
}

async function pushAll(userId: string) {
  for (const d of DOMAINS) await pushDomain(userId, d);
}

function applyRemote(snap: CloudSnapshot) {
  if (snap.preferences && typeof snap.preferences === "object") {
    const src = snap.preferences;
    const cur = usePreferences.getState();
    const patch: Record<string, unknown> = {};
    if (src.theme === "dark" || src.theme === "light") patch.theme = src.theme;
    if (src.defaultProvider === "binance" || src.defaultProvider === "yahoo" || src.defaultProvider === "demo") patch.defaultProvider = src.defaultProvider;
    if (typeof src.defaultSymbol === "string" && src.defaultSymbol) patch.defaultSymbol = src.defaultSymbol;
    if (typeof src.defaultTimeframe === "string") patch.defaultTimeframe = src.defaultTimeframe;
    for (const k of ["quotesPollMs"] as const) {
      if (typeof src[k] === "number" && Number.isFinite(src[k])) patch[k] = Math.min(120_000, Math.max(3000, src[k] as number));
    }
    for (const k of ["compactNumbers", "reduceMotion", "confirmDelete", "alertNotifications", "smcAlertsDefault", "onboardingDismissed"] as const) {
      if (typeof src[k] === "boolean") patch[k] = src[k];
    }
    cur.update(patch as Parameters<typeof cur.update>[0]);
  }
  if (snap.watchlists.length > 0) useWatchlist.getState().replaceLists(snap.watchlists);
  if (snap.layouts.length > 0) {
    useChart.setState((state) => ({ savedLayouts: snap.layouts.length > 0 ? snap.layouts : state.savedLayouts }));
  }
  if (Object.keys(snap.drawings).length > 0) {
    const remote = Object.fromEntries(
      Object.entries(snap.drawings).map(([key, list]) => [key, { drawings: list, updatedAt: snap.drawingUpdatedAt[key] ?? 0 }]),
    );
    useChart.getState().mergeCloudDrawings(remote);
  }
  if (snap.indicatorPresets.length > 0) useChart.getState().replaceIndicatorPresets(snap.indicatorPresets);
  if (snap.trades.length > 0) useJournal.getState().replaceTrades(snap.trades);
  if (snap.scannerPresets.length > 0) useScannerPresets.getState().replacePresets(snap.scannerPresets);
  if (snap.alerts.length > 0 || snap.events.length > 0) useAlerts.getState().replaceAll(snap.alerts, snap.events);
  if (snap.conversations.length > 0) useAi.getState().replaceConversations(snap.conversations);
}

/**
 * Keeps local stores and Supabase in sync for signed-in users.
 * On sign-in: remote data is pulled and merged domain-by-domain (remote wins where present),
 * then the merged snapshot is written back. Later local edits are pushed with a short debounce.
 * If Supabase env vars are absent, nothing runs and the app stays fully local.
 */
export function SyncBridge() {
  const { configured, ready, user } = useAuth();
  const hydrating = useRef(false);
  const currentUser = useRef<string | null>(null);
  const pending = useRef<Set<Domain>>(new Set());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flushing = useRef(false);

  useEffect(() => {
    if (!configured) {
      currentUser.current = null;
      useSyncStatus.getState().reset();
      return;
    }
    if (!ready) return;
    if (!user) {
      currentUser.current = null;
      pending.current.clear();
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      useSyncStatus.getState().reset();
      return;
    }

    let cancelled = false;
    const userId = user.id;
    currentUser.current = userId;
    useSyncStatus.getState().setStatus("syncing");

    const schedule = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        void flush();
      }, 1200);
    };

    const flush = async () => {
      if (flushing.current) return;
      flushing.current = true;
      try {
        while (pending.current.size > 0) {
          if (currentUser.current !== userId) break;
          const domain = [...pending.current][0]!;
          pending.current.delete(domain);
          useSyncStatus.getState().setStatus("syncing");
          await pushDomain(userId, domain);
          if (currentUser.current === userId) useSyncStatus.getState().markSynced();
        }
      } catch (e) {
        if (currentUser.current === userId) {
          useSyncStatus.getState().setStatus("error", e instanceof Error ? e.message : "Cloud sync failed.");
        }
      } finally {
        flushing.current = false;
        if (pending.current.size > 0 && currentUser.current === userId) schedule();
      }
    };

    const onDomain = (domain: Domain) => {
      if (hydrating.current || currentUser.current !== userId) return;
      pending.current.add(domain);
      schedule();
    };

    (async () => {
      try {
        const snap = await pullCloud(userId);
        if (cancelled) return;
        hydrating.current = true;
        if (hasCloudData(snap)) applyRemote(snap);
        useSyncStatus.getState().setHydratedFor(userId);
        await new Promise((r) => setTimeout(r, 80));
        if (cancelled) {
          hydrating.current = false;
          return;
        }
        await pushAll(userId);
        hydrating.current = false;
        if (!cancelled) useSyncStatus.getState().markSynced();
      } catch (e) {
        hydrating.current = false;
        if (!cancelled) useSyncStatus.getState().setStatus("error", e instanceof Error ? e.message : "Cloud sync failed. Have you run the Supabase migration?");
      }
    })();

    const unsubs = [
      usePreferences.subscribe(() => onDomain("preferences")),
      useWatchlist.subscribe(() => onDomain("watchlists")),
      useChart.subscribe((s, prev) => {
        if (s.drawings !== prev.drawings || s.savedLayouts !== prev.savedLayouts) onDomain("chart");
        if (s.indicatorPresets !== prev.indicatorPresets) onDomain("indicatorPresets");
      }),
      useJournal.subscribe((s, prev) => {
        if (s.trades !== prev.trades) onDomain("journal");
      }),
      useScannerPresets.subscribe((s, prev) => {
        if (s.presets !== prev.presets) onDomain("scanner");
      }),
      useAlerts.subscribe((s, prev) => {
        if (s.alerts !== prev.alerts || s.events !== prev.events) onDomain("alerts");
      }),
      useAi.subscribe((s, prev) => {
        if (s.conversations !== prev.conversations) onDomain("ai");
      }),
    ];

    return () => {
      cancelled = true;
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      for (const u of unsubs) u();
    };
  }, [configured, ready, user]);

  return null;
}
