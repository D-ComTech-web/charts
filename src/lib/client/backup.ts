"use client";

import { DEFAULT_APPEARANCE, DEFAULT_SMC, snapshotConfig, useChart, type Appearance, type ChartIndicator, type ChartSlot, type ChartTab, type DrawingMap, type LayoutCount, type SavedLayout, type SmcSettings } from "@/store/chart";
import { usePreferences, type ThemeMode } from "@/store/preferences";
import { useWatchlist, type Watchlist } from "@/store/watchlist";
import { useJournal } from "@/store/journal";
import { useAlerts, type AlertEvent, type AlertRule } from "@/store/alerts";
import { useScannerPresets, type ScannerPreset } from "@/store/scanner";
import { useAi, type AiConversation } from "@/store/ai";
import type { JournalTrade } from "@/lib/performance";
import type { ProviderId, Timeframe } from "@/lib/types";

export interface PreferencesBackup {
  theme: ThemeMode;
  defaultProvider: string;
  defaultSymbol: string;
  defaultTimeframe: string;
  quotesPollMs: number;
  panelWidth?: number;
  compactNumbers: boolean;
  reduceMotion: boolean;
  confirmDelete: boolean;
  alertNotifications: boolean;
  smcAlertsDefault: boolean;
  onboardingDismissed: boolean;
}

export interface ChartBackup {
  layout: LayoutCount;
  slots: ChartSlot[];
  activeSlot: number;
  indicators: ChartIndicator[];
  appearance: Appearance;
  smc: SmcSettings;
  drawings: DrawingMap;
  savedLayouts: SavedLayout[];
  /** Open chart tabs; older backups omit them and restore a single tab. */
  tabs?: ChartTab[];
  activeTabId?: string;
}

export interface VantickBackup {
  app: "vantick";
  version: 1;
  exportedAt: string;
  preferences: PreferencesBackup;
  watchlists: Watchlist[];
  trades: JournalTrade[];
  alerts: AlertRule[];
  events: AlertEvent[];
  scannerPresets: ScannerPreset[];
  aiConversations: AiConversation[];
  chart: ChartBackup;
}

export function buildBackup(): VantickBackup {
  const p = usePreferences.getState();
  const c = useChart.getState();
  return {
    app: "vantick",
    version: 1,
    exportedAt: new Date().toISOString(),
    preferences: {
      theme: p.theme,
      defaultProvider: p.defaultProvider,
      defaultSymbol: p.defaultSymbol,
      defaultTimeframe: p.defaultTimeframe,
      quotesPollMs: p.quotesPollMs,
      panelWidth: p.panelWidth,
      compactNumbers: p.compactNumbers,
      reduceMotion: p.reduceMotion,
      confirmDelete: p.confirmDelete,
      alertNotifications: p.alertNotifications,
      smcAlertsDefault: p.smcAlertsDefault,
      onboardingDismissed: p.onboardingDismissed,
    },
    watchlists: useWatchlist.getState().lists,
    trades: useJournal.getState().trades,
    alerts: useAlerts.getState().alerts,
    events: useAlerts.getState().events,
    scannerPresets: useScannerPresets.getState().presets,
    aiConversations: useAi.getState().conversations,
    chart: {
      layout: c.layout,
      slots: c.slots,
      activeSlot: c.activeSlot,
      indicators: c.indicators,
      appearance: c.appearance,
      smc: c.smc,
      drawings: c.drawings,
      savedLayouts: c.savedLayouts,
      tabs: c.tabs.map((t) =>
        t.id === c.activeTabId
          ? {
              ...t,
              config: snapshotConfig({
                layout: c.layout,
                slots: c.slots,
                activeSlot: c.activeSlot,
                indicators: c.indicators,
                appearance: c.appearance,
                smc: c.smc,
              }),
            }
          : { ...t },
      ),
      activeTabId: c.activeTabId,
    },
  };
}

export function backupFileName(): string {
  const d = new Date();
  const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}-${String(d.getHours()).padStart(2, "0")}${String(d.getMinutes()).padStart(2, "0")}`;
  return `vantick-backup-${stamp}.json`;
}

export function downloadTextFile(filename: string, content: string, mime = "application/json"): void {
  const blob = new Blob([content], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function downloadBackup(): void {
  downloadTextFile(backupFileName(), JSON.stringify(buildBackup(), null, 2), "application/json");
}

const FALLBACK_SLOT: ChartSlot = { provider: "binance", symbol: "BTCUSDT", timeframe: "1h" };

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function arr<T = unknown>(v: unknown): T[] {
  return Array.isArray(v) ? (v as T[]) : [];
}

function str(v: unknown, fallback: string): string {
  return typeof v === "string" && v.trim() ? v : fallback;
}

export function validateBackup(raw: unknown): { ok: true; backup: VantickBackup } | { ok: false; error: string } {
  if (!isObj(raw)) return { ok: false, error: "The backup file is not a JSON object." };
  if (raw.app !== "vantick") return { ok: false, error: "This file is not a Vantick backup (missing app: \"vantick\")." };
  if (raw.version !== 1) return { ok: false, error: `Unsupported backup version: ${String(raw.version)}.` };
  const prefsRaw = isObj(raw.preferences) ? raw.preferences : {};
  const preferences: PreferencesBackup = {
    theme: prefsRaw.theme === "light" ? "light" : "dark",
    defaultProvider: str(prefsRaw.defaultProvider, "binance"),
    defaultSymbol: str(prefsRaw.defaultSymbol, "BTCUSDT"),
    defaultTimeframe: str(prefsRaw.defaultTimeframe, "1h"),
    quotesPollMs: typeof prefsRaw.quotesPollMs === "number" && Number.isFinite(prefsRaw.quotesPollMs) ? Math.min(120_000, Math.max(3000, prefsRaw.quotesPollMs)) : 10_000,
    panelWidth: typeof prefsRaw.panelWidth === "number" && Number.isFinite(prefsRaw.panelWidth) ? Math.min(560, Math.max(240, Math.round(prefsRaw.panelWidth))) : 300,
    compactNumbers: Boolean(prefsRaw.compactNumbers),
    reduceMotion: Boolean(prefsRaw.reduceMotion),
    confirmDelete: prefsRaw.confirmDelete !== false,
    alertNotifications: prefsRaw.alertNotifications !== false,
    smcAlertsDefault: prefsRaw.smcAlertsDefault !== false,
    onboardingDismissed: Boolean(prefsRaw.onboardingDismissed),
  };

  const chartRaw = isObj(raw.chart) ? raw.chart : {};
  const layoutNum = Number(chartRaw.layout);
  const layout: LayoutCount = layoutNum === 2 || layoutNum === 3 || layoutNum === 4 ? layoutNum : 1;
  const slots = arr<ChartSlot>(chartRaw.slots)
    .filter((s) => isObj(s) && typeof s.symbol === "string" && typeof s.provider === "string" && typeof s.timeframe === "string")
    .slice(0, 4);
  const indicators = arr<ChartIndicator>(chartRaw.indicators).filter((i) => isObj(i) && typeof i.id === "string" && typeof i.type === "string");
  const drawings: DrawingMap = {};
  if (isObj(chartRaw.drawings)) {
    for (const [k, v] of Object.entries(chartRaw.drawings)) {
      if (Array.isArray(v)) drawings[k] = v.filter((d) => isObj(d) && typeof d.id === "string") as unknown as DrawingMap[string];
    }
  }
  const tabsRaw = arr<ChartTab>(chartRaw.tabs).filter(
    (t) => isObj(t) && typeof t.id === "string" && isObj(t.config) && Array.isArray((t.config as { slots?: unknown }).slots),
  );
  const tabs: ChartTab[] | undefined =
    tabsRaw.length > 0
      ? tabsRaw.map((t) => ({
          id: t.id,
          ...(typeof t.name === "string" && t.name.trim() ? { name: t.name.trim().slice(0, 40) } : {}),
          config: t.config,
        }))
      : undefined;
  const activeTabId = tabs
    ? typeof chartRaw.activeTabId === "string" && tabs.some((t) => t.id === chartRaw.activeTabId)
      ? chartRaw.activeTabId
      : tabs[0]?.id
    : undefined;
  const chart: ChartBackup = {
    layout,
    slots: slots.length > 0 ? slots : [FALLBACK_SLOT],
    activeSlot: Math.min(layout - 1, Math.max(0, Number(chartRaw.activeSlot) || 0)),
    indicators: indicators.length > 0 ? indicators : [],
    appearance: { ...DEFAULT_APPEARANCE, ...(isObj(chartRaw.appearance) ? (chartRaw.appearance as Partial<Appearance>) : {}) },
    smc: { ...DEFAULT_SMC, ...(isObj(chartRaw.smc) ? (chartRaw.smc as Partial<SmcSettings>) : {}) },
    drawings,
    savedLayouts: arr<SavedLayout>(chartRaw.savedLayouts).filter((l) => isObj(l) && typeof l.id === "string" && isObj(l.config)),
    ...(tabs ? { tabs, activeTabId } : {}),
  };

  const backup: VantickBackup = {
    app: "vantick",
    version: 1,
    exportedAt: typeof raw.exportedAt === "string" ? raw.exportedAt : new Date().toISOString(),
    preferences,
    watchlists: arr<Watchlist>(raw.watchlists).filter((l) => isObj(l) && typeof l.id === "string" && Array.isArray(l.items)),
    trades: arr<JournalTrade>(raw.trades).filter((t) => isObj(t) && typeof t.id === "string" && typeof t.symbol === "string"),
    alerts: arr<AlertRule>(raw.alerts).filter((a) => isObj(a) && typeof a.id === "string" && typeof a.conditionType === "string"),
    events: arr<AlertEvent>(raw.events).filter((e) => isObj(e) && typeof e.id === "string"),
    scannerPresets: arr<ScannerPreset>(raw.scannerPresets).filter((p) => isObj(p) && typeof p.id === "string" && typeof p.name === "string"),
    aiConversations: arr<AiConversation>(raw.aiConversations).filter((c) => isObj(c) && typeof c.id === "string" && Array.isArray(c.messages)),
    chart,
  };
  return { ok: true, backup };
}

export function parseBackupText(text: string): { ok: true; backup: VantickBackup } | { ok: false; error: string } {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: "The file is not valid JSON." };
  }
  return validateBackup(raw);
}

/**
 * Replace all local workspace data with the backup contents. Cloud sync (when signed in)
 * will then push the restored state to Supabase automatically.
 */
export function applyBackup(backup: VantickBackup): void {
  const p = backup.preferences;
  usePreferences.getState().update({
    theme: p.theme === "light" ? "light" : "dark",
    defaultProvider: (p.defaultProvider === "yahoo" ? p.defaultProvider : "binance") as ProviderId,
    defaultSymbol: p.defaultSymbol,
    defaultTimeframe: p.defaultTimeframe as Timeframe,
    quotesPollMs: p.quotesPollMs,
    panelWidth: p.panelWidth ?? 300,
    compactNumbers: p.compactNumbers,
    reduceMotion: p.reduceMotion,
    confirmDelete: p.confirmDelete,
    alertNotifications: p.alertNotifications,
    smcAlertsDefault: p.smcAlertsDefault,
    onboardingDismissed: p.onboardingDismissed,
  });

  if (backup.watchlists.length > 0) useWatchlist.getState().replaceLists(backup.watchlists);
  if (backup.scannerPresets.length > 0) useScannerPresets.getState().replacePresets(backup.scannerPresets);
  useJournal.getState().replaceTrades(backup.trades);
  useAlerts.getState().replaceAll(backup.alerts, backup.events);
  if (backup.aiConversations.length > 0) useAi.getState().replaceConversations(backup.aiConversations);

  const c = backup.chart;
  const slots: ChartSlot[] = c.slots.length > 0 ? c.slots : [FALLBACK_SLOT];
  const appearance = { ...DEFAULT_APPEARANCE, ...c.appearance };
  const smc = { ...DEFAULT_SMC, ...c.smc };
  const importedTabs = (c.tabs ?? []).filter((t) => t && typeof t.id === "string" && t.config && Array.isArray(t.config.slots));
  const tabs: ChartTab[] =
    importedTabs.length > 0
      ? importedTabs
      : [
          {
            id: "main",
            config: snapshotConfig({ layout: c.layout, slots, activeSlot: c.activeSlot, indicators: c.indicators, appearance, smc }),
          },
        ];
  const activeTabId = tabs.some((t) => t.id === c.activeTabId) ? (c.activeTabId as string) : (tabs[0]?.id ?? "main");
  useChart.setState({
    layout: c.layout,
    slots,
    activeSlot: c.activeSlot,
    tabs,
    activeTabId,
    indicators: c.indicators,
    appearance,
    smc,
    drawings: c.drawings,
    savedLayouts: c.savedLayouts,
    past: [],
    future: [],
    activeTool: "cursor",
  });
}

export function importBackupText(text: string): { ok: true; summary: string } | { ok: false; error: string } {
  const parsed = parseBackupText(text);
  if (!parsed.ok) return parsed;
  applyBackup(parsed.backup);
  const b = parsed.backup;
  return {
    ok: true,
    summary: `${b.trades.length} trades, ${b.watchlists.length} watchlists, ${b.alerts.length} alerts, ${b.chart.savedLayouts.length} layouts, ${b.aiConversations.length} AI chats`,
  };
}

export function clearLocalData(): void {
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith("vantick.")) keys.push(k);
    }
    for (const k of keys) localStorage.removeItem(k);
  } catch {
    /* ignore */
  }
  window.location.reload();
}

export function storageUsage(): { bytes: number; keys: number } {
  try {
    let bytes = 0;
    let keys = 0;
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k || !k.startsWith("vantick.")) continue;
      const v = localStorage.getItem(k) ?? "";
      bytes += (k.length + v.length) * 2;
      keys++;
    }
    return { bytes, keys };
  } catch {
    return { bytes: 0, keys: 0 };
  }
}

export function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}
