"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowUpRight,
  BellRing,
  Bot,
  Check,
  Clock,
  Cloud,
  Database,
  Download,
  Info,
  Keyboard,
  Palette,
  RefreshCw,
  Settings2,
  Trash2,
  TriangleAlert,
  Upload,
} from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { ProviderHealthPanel } from "@/components/provider-health-panel";
import {
  Badge,
  Button,
  Callout,
  Card,
  CardHeader,
  Field,
  Kbd,
  Modal,
  PageHeader,
  Segmented,
  Select,
  Toggle,
} from "@/components/ui";
import {
  backupFileName,
  clearLocalData,
  downloadBackup,
  fmtBytes,
  importBackupText,
  storageUsage,
} from "@/lib/client/backup";
import { fetchAiStatus } from "@/lib/client/api";
import { toast } from "@/lib/client/toast";
import { isSupabaseConfigured } from "@/lib/cloud/supabase";
import { cls } from "@/lib/format";
import { findInstrument, instrumentLabel, INSTRUMENTS } from "@/lib/market/instruments";
import { isProvider, isTimeframe, PROVIDERS, TIMEFRAMES, providerInfo, type ProviderId, type Timeframe } from "@/lib/types";
import { usePreferences, type ThemeMode } from "@/store/preferences";
import { useSyncStatus } from "@/store/sync";

const POLL_OPTIONS = [
  { value: 5000, label: "5 seconds (fastest live polling)" },
  { value: 10000, label: "10 seconds (recommended)" },
  { value: 15000, label: "15 seconds" },
  { value: 30000, label: "30 seconds (lighter on rate limits)" },
  { value: 60000, label: "60 seconds (lowest traffic)" },
];

const TYPICAL_QUOTA_BYTES = 5 * 1024 * 1024;

function storageTone(pct: number): string {
  if (pct >= 85) return "bg-down";
  if (pct >= 60) return "bg-warn";
  return "bg-accent";
}

export default function SettingsPage() {
  const prefs = usePreferences();
  const auth = useAuth();
  const syncStatus = useSyncStatus((s) => s.status);
  const lastSyncedAt = useSyncStatus((s) => s.lastSyncedAt);
  const syncError = useSyncStatus((s) => s.error);

  const [storage, setStorage] = useState<{ bytes: number; keys: number } | null>(null);
  const [perm, setPerm] = useState<NotificationPermission | "unsupported">("default");
  const [clearOpen, setClearOpen] = useState(false);
  const [importing, setImporting] = useState(false);

  const aiStatus = useQuery({ queryKey: ["ai-status"], queryFn: ({ signal }) => fetchAiStatus(signal), staleTime: 60_000, retry: 0 });

  const supabaseConfigured = isSupabaseConfigured();
  const providerInstruments = useMemo(() => INSTRUMENTS.filter((i) => i.provider === prefs.defaultProvider), [prefs.defaultProvider]);

  function refreshStorage() {
    setStorage(storageUsage());
  }

  useEffect(() => {
    refreshStorage();
    if (typeof window === "undefined" || !("Notification" in window)) {
      setPerm("unsupported");
      return;
    }
    setPerm(Notification.permission);
  }, []);

  useEffect(() => {
    refreshStorage();
  }, [prefs.compactNumbers, prefs.theme, prefs.reduceMotion]);

  const usedPct = storage ? Math.min(100, (storage.bytes / TYPICAL_QUOTA_BYTES) * 100) : 0;

  async function toggleAlertNotifications(next: boolean) {
    if (!next) {
      prefs.update({ alertNotifications: false });
      return;
    }
    prefs.update({ alertNotifications: true });
    if (typeof window === "undefined" || !("Notification" in window)) {
      setPerm("unsupported");
      toast("In-app alerts only", { kind: "info", message: "This browser does not support system notifications; triggered alerts still appear as in-app toasts and in the event log." });
      return;
    }
    if (Notification.permission === "granted") {
      setPerm("granted");
      toast("System notifications are on", { kind: "success" });
      return;
    }
    if (Notification.permission === "denied") {
      setPerm("denied");
      toast("System notifications are blocked", {
        kind: "warning",
        message: "Allow notifications for this site in your browser's site settings, then reload. In-app alerts still work.",
      });
      return;
    }
    try {
      const result = await Notification.requestPermission();
      setPerm(result);
      if (result === "granted") toast("System notifications are on", { kind: "success", message: "Keep Vantick open for local alerts to notify you." });
      else toast("Permission not granted", { kind: "info", message: "Alerts will still appear in-app and in the event log." });
    } catch {
      toast("Could not request permission", { kind: "error" });
    }
  }

  function changeDefaultProvider(next: ProviderId) {
    const list = INSTRUMENTS.filter((i) => i.provider === next);
    const keep = findInstrument(next, prefs.defaultSymbol)?.symbol;
    const symbol = keep ?? list[0]?.symbol ?? prefs.defaultSymbol;
    prefs.update({ defaultProvider: next, defaultSymbol: symbol });
    toast("Default market updated", { kind: "info", message: `New pages will open on ${instrumentLabel(next, symbol)}.` });
  }

  function resetPreferences() {
    if (prefs.confirmDelete && !window.confirm("Reset every preference (theme, defaults, polling, alerts, display) to its default? Journal, watchlists, alerts, drawings and AI chats are not touched.")) return;
    prefs.reset();
    toast("Preferences reset", { kind: "success", message: "Theme, default market, polling and toggles are back to defaults." });
  }

  function exportBackup() {
    try {
      downloadBackup();
      toast("Backup exported", {
        kind: "success",
        message: `${backupFileName()} — includes preferences, watchlists, trades, alerts, events, scanner presets, AI chats, chart drawings and saved layouts.`,
      });
    } catch (e) {
      toast("Export failed", { kind: "error", message: e instanceof Error ? e.message : "Could not build the backup." });
    }
  }

  async function onImportFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 12 * 1024 * 1024) {
      toast("File too large", { kind: "error", message: "Backup files must be under 12 MB." });
      return;
    }
    setImporting(true);
    try {
      const text = await file.text();
      if (prefs.confirmDelete && !window.confirm(`Import ${file.name}? It replaces your current local workspace data with the backup's contents.`)) return;
      const res = importBackupText(text);
      if (!res.ok) {
        toast("Import failed", { kind: "error", message: res.error });
        return;
      }
      refreshStorage();
      toast("Backup imported", { kind: "success", message: `Restored ${res.summary}.` });
    } catch (err) {
      toast("Import failed", { kind: "error", message: err instanceof Error ? err.message : "Could not read the file." });
    } finally {
      setImporting(false);
    }
  }

  function confirmClear() {
    setClearOpen(false);
    clearLocalData();
  }

  const syncBadge: { label: string; tone: "up" | "warn" | "down" | "neutral" } = !auth.configured || !auth.user
    ? { label: "Local only", tone: "neutral" }
    : syncStatus === "synced"
      ? { label: "Synced", tone: "up" }
      : syncStatus === "syncing"
        ? { label: "Syncing…", tone: "warn" }
        : syncStatus === "error"
          ? { label: "Sync error", tone: "down" }
          : { label: "Signed in", tone: "neutral" };

  return (
    <div>
      <PageHeader
        eyebrow="Workspace"
        title="Settings,"
        accent="tune your workspace."
        description="Tune how Vantick looks and behaves, set your default market, control alerts and storage, and check which optional server integrations (Groq AI, Supabase accounts & sync) are active."
        actions={
          <Button variant="secondary" size="sm" icon={<RefreshCw size={13} />} onClick={refreshStorage}>
            Refresh storage info
          </Button>
        }
      />

      <div className="grid gap-4 xl:grid-cols-3">
        {/* Main column */}
        <div className="space-y-4 xl:col-span-2">
          {/* Appearance */}
          <Card>
            <CardHeader title="Appearance & display" subtitle="Saved to this browser and synced to your account when signed in." icon={<Palette size={16} />} />
            <div className="divide-y divide-line">
              <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-5">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-ink">Theme</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-muted">Dark is tuned for chart work; light keeps the same layout tokens and chart palette.</p>
                </div>
                <Segmented<ThemeMode>
                  options={[
                    { value: "dark", label: "Dark" },
                    { value: "light", label: "Light" },
                  ]}
                  value={prefs.theme}
                  onChange={(next) => prefs.setTheme(next)}
                />
              </div>
              <div className="px-4 py-3.5 sm:px-5">
                <Toggle
                  checked={prefs.reduceMotion}
                  onChange={(next) => prefs.update({ reduceMotion: next })}
                  label="Reduce motion"
                  description="Shortens animations and transitions across the workspace (also useful for motion sensitivity or slower devices)."
                />
              </div>
              <div className="px-4 py-3.5 sm:px-5">
                <Toggle
                  checked={prefs.compactNumbers}
                  onChange={(next) => prefs.update({ compactNumbers: next })}
                  label="Compact volume numbers"
                  description="Show large volumes as 1.25M / 3.4B in tables, legend chips and reports. Turn off to show full comma-separated numbers."
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-surface-2/30 px-4 py-3 sm:px-5">
              <p className="text-[11px] leading-relaxed text-faint">Reset only preferences — your journal, watchlists, alerts, drawings and chats stay intact.</p>
              <Button variant="ghost" size="sm" onClick={resetPreferences}>
                Reset preferences
              </Button>
            </div>
          </Card>

          {/* Default market */}
          <Card>
            <CardHeader title="Default market & data polling" subtitle="Where charts, scanner, intelligence, assistant and new alerts start." icon={<Database size={16} />} />
            <div className="grid gap-3 p-4 sm:grid-cols-2 sm:p-5">
              <Field label="Default provider" hint={providerInfo(prefs.defaultProvider).note}>
                <Select value={prefs.defaultProvider} onChange={(e) => changeDefaultProvider(e.target.value as ProviderId)}>
                  {PROVIDERS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label} — {p.status === "live" ? "live" : p.status === "delayed" ? "delayed" : "sample data"}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Default instrument" hint="Used when a page opens without an explicit instrument in the link.">
                <Select
                  value={findInstrument(prefs.defaultProvider, prefs.defaultSymbol)?.symbol ?? providerInstruments[0]?.symbol ?? ""}
                  onChange={(e) => {
                    if (findInstrument(prefs.defaultProvider, e.target.value)) {
                      prefs.update({ defaultSymbol: e.target.value });
                    }
                  }}
                >
                  {providerInstruments.map((inst) => (
                    <option key={inst.symbol} value={inst.symbol}>
                      {inst.display} — {inst.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Default timeframe" hint="Starting interval for charts and analysis pages.">
                <Select value={prefs.defaultTimeframe} onChange={(e) => prefs.update({ defaultTimeframe: e.target.value as Timeframe })}>
                  {TIMEFRAMES.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field
                label="Quote polling interval"
                hint="How often watchlists and pages re-request quotes and recent candles. Lower intervals use more requests; providers may throttle."
              >
                <Select value={prefs.quotesPollMs} onChange={(e) => prefs.update({ quotesPollMs: Number(e.target.value) })}>
                  {POLL_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            <div className="flex flex-wrap items-center gap-2 border-t border-line px-4 py-3 text-[11px] text-faint sm:px-5">
              <Info size={13} className="shrink-0" />
              <span>
                Sample data ({providerInfo("demo").label}) is synthetic and deterministic — useful offline, never for real decisions. Yahoo data is delayed/unofficial. Binance public market data is live.
              </span>
            </div>
          </Card>

          {/* Provider health monitor (Phase 9) */}
          <ProviderHealthPanel />

          {/* Alerts & safety */}
          <Card>
            <CardHeader title="Alerts & safety" subtitle="Notification and deletion behaviour." icon={<BellRing size={16} />} />
            <div className="divide-y divide-line">
              <div className="px-4 py-3.5 sm:px-5">
                <Toggle
                  checked={prefs.alertNotifications}
                  onChange={(next) => void toggleAlertNotifications(next)}
                  label="System notifications for triggered alerts"
                  description="When a rule fires while the workspace is open, show a browser notification in addition to the in-app toast. Requires browser permission."
                />
                <div className="mt-2 flex flex-wrap items-center gap-2 pl-0 text-[11px] text-faint">
                  <span>Browser permission:</span>
                  <Badge tone={perm === "granted" ? "up" : perm === "denied" ? "down" : perm === "unsupported" ? "neutral" : "warn"}>
                    {perm === "granted" ? "Granted" : perm === "denied" ? "Blocked" : perm === "unsupported" ? "Unsupported" : "Not requested"}
                  </Badge>
                  {perm === "default" ? (
                    <button type="button" onClick={() => void toggleAlertNotifications(true)} className="focus-ring cursor-pointer font-semibold text-accent hover:underline">
                      Request permission now
                    </button>
                  ) : null}
                </div>
              </div>
              <div className="px-4 py-3.5 sm:px-5">
                <Toggle
                  checked={prefs.smcAlertsDefault}
                  onChange={(next) => prefs.update({ smcAlertsDefault: next })}
                  label="Start new alerts with a market-structure condition"
                  description="When creating an alert, preselect a structure event (e.g. bullish BOS) instead of a plain price level. The alert form always lets you pick any condition."
                />
              </div>
              <div className="px-4 py-3.5 sm:px-5">
                <Toggle
                  checked={prefs.confirmDelete}
                  onChange={(next) => prefs.update({ confirmDelete: next })}
                  label="Confirm before deleting or importing"
                  description="Ask for confirmation before removing trades, alerts, conversations, watchlists, drawings or backups. Recommended."
                />
              </div>
            </div>
            <p className="border-t border-line px-4 py-2.5 text-[11px] leading-relaxed text-faint sm:px-5">
              Alert evaluation runs locally every 30 seconds while this tab is open. To evaluate while closed, connect Supabase and deploy the scheduled <code className="font-mono text-[10.5px]">/api/alerts/evaluate</code> route with{" "}
              <code className="font-mono text-[10.5px]">CRON_SECRET</code>. See <Link href="/alerts" className="font-medium text-accent hover:underline">Alerts</Link>.
            </p>
          </Card>

          {/* Data & backups */}
          <Card>
            <CardHeader
              title="Data & backups"
              subtitle="Everything in Vantick is local-first. Export a backup before clearing your browser or switching devices."
              icon={<Database size={16} />}
              action={
                <Button variant="ghost" size="sm" icon={<RefreshCw size={13} />} onClick={refreshStorage}>
                  Recalculate
                </Button>
              }
            />
            <div className="space-y-3 p-4 sm:p-5">
              <div>
                <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-2">
                  <span className="text-xs font-medium text-ink">Local storage used by Vantick</span>
                  <span className="tabular text-xs text-muted">
                    {storage ? `${fmtBytes(storage.bytes)} across ${storage.keys} key${storage.keys === 1 ? "" : "s"}` : "Calculating…"}
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full border border-line bg-surface-3" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(usedPct)}>
                  <div className={cls("h-full rounded-full transition-all", storageTone(usedPct))} style={{ width: `${Math.max(usedPct > 0 ? 2 : 0, usedPct)}%` }} />
                </div>
                <p className="mt-1.5 text-[11px] leading-relaxed text-faint">
                  {usedPct.toFixed(1)}% of a typical 5 MB browser quota. Journal screenshots stored locally are compressed but still the largest contributor — export a backup or connect Supabase to keep them in private
                  storage. Browsers report quota differently; this is an estimate from key sizes.
                </p>
              </div>

              <div className="grid gap-2 sm:grid-cols-3">
                <Button variant="secondary" icon={<Download size={14} />} onClick={exportBackup}>
                  Export backup
                </Button>
                <label
                  className={cls(
                    "focus-ring inline-flex h-9 cursor-pointer items-center justify-center gap-2 rounded-lg border border-line bg-surface-2 px-3.5 text-sm font-medium text-ink transition hover:bg-surface-3",
                    importing && "pointer-events-none opacity-60",
                  )}
                >
                  <Upload size={14} /> {importing ? "Importing…" : "Import backup"}
                  <input type="file" accept=".json,application/json" className="sr-only" onChange={(e) => void onImportFile(e)} />
                </label>
                <Button variant="danger" icon={<Trash2 size={14} />} onClick={() => setClearOpen(true)}>
                  Clear local data
                </Button>
              </div>

              <div className="rounded-xl border border-line bg-surface-2/40 p-3 text-[11px] leading-relaxed text-muted">
                <p className="font-semibold text-ink">What the backup contains</p>
                <p className="mt-0.5">
                  Preferences, watchlists, journal trades (including embedded local screenshots), alerts and their event log, scanner presets, AI conversations (without API keys — they are never stored here), chart drawings, workspace state
                  and saved layouts. Backups are plain JSON files downloaded to your device; keep them private.
                </p>
              </div>
            </div>
          </Card>
        </div>

        {/* Right column */}
        <div className="space-y-4">
          {/* AI */}
          <Card>
            <CardHeader
              title="AI analyst"
              subtitle="Groq streaming, server-side only"
              icon={<Bot size={16} />}
              action={
                aiStatus.data ? (
                  <Badge tone={aiStatus.data.configured ? "up" : "warn"}>{aiStatus.data.configured ? "Configured" : "Not configured"}</Badge>
                ) : aiStatus.isPending ? (
                  <Badge tone="neutral">Checking…</Badge>
                ) : (
                  <Badge tone="warn">Unknown</Badge>
                )
              }
            />
            <div className="space-y-3 p-4 text-xs leading-relaxed text-muted sm:p-5">
              {aiStatus.isError ? (
                <Callout tone="warn" title="Could not check AI status" icon={<TriangleAlert size={15} />}>
                  {aiStatus.error instanceof Error ? aiStatus.error.message : "The status request failed."} The AI route may still be reachable when you send a message.
                </Callout>
              ) : aiStatus.data?.configured ? (
                <>
                  <dl className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-faint">Provider</dt>
                      <dd className="font-medium text-ink">{aiStatus.data.provider}</dd>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-faint">Model</dt>
                      <dd className="font-mono text-[11px] font-medium text-ink">{aiStatus.data.model}</dd>
                    </div>
                  </dl>
                  <p>{aiStatus.data.note} Override the model with <code className="font-mono text-[10.5px]">GROQ_MODEL</code> on the server.</p>
                  <p>The model never receives <code className="font-mono text-[10.5px]">GROQ_API_KEY</code>; requests are proxied through <code className="font-mono text-[10.5px]">/api/ai</code> with rate limiting and a grounded context built in your browser.</p>
                </>
              ) : aiStatus.data ? (
                <>
                  <Callout tone="warn" title="Local mode — AI responses disabled" icon={<TriangleAlert size={15} />}>
                    {aiStatus.data.note}
                  </Callout>
                  <ol className="list-decimal space-y-1 pl-4 text-[11.5px]">
                    <li>
                      Copy <code className="font-mono text-[10.5px]">.env.example</code> to <code className="font-mono text-[10.5px]">.env.local</code>.
                    </li>
                    <li>
                      Set <code className="font-mono text-[10.5px]">GROQ_API_KEY</code> from console.groq.com (optionally <code className="font-mono text-[10.5px]">GROQ_MODEL</code>).
                    </li>
                    <li>Restart the dev or production server, then reload this page.</li>
                  </ol>
                </>
              ) : (
                <p>Checking the server route…</p>
              )}
              <Link
                href="/assistant"
                className="focus-ring inline-flex h-9 items-center gap-2 rounded-lg border border-line bg-surface-2 px-3.5 text-xs font-medium text-ink transition hover:bg-surface-3"
              >
                Open AI Assistant <ArrowUpRight size={13} />
              </Link>
            </div>
          </Card>

          {/* Supabase */}
          <Card>
            <CardHeader
              title="Accounts & cloud sync"
              subtitle="Supabase auth, Postgres and private storage"
              icon={<Cloud size={16} />}
              action={<Badge tone={supabaseConfigured ? (auth.user ? "up" : "warn") : "neutral"}>{supabaseConfigured ? (auth.user ? "Signed in" : "Sign in required") : "Local mode"}</Badge>}
            />
            <div className="space-y-3 p-4 text-xs leading-relaxed text-muted sm:p-5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-faint">Sync status</span>
                <Badge tone={syncBadge.tone}>{syncBadge.label}</Badge>
              </div>
              {syncError ? <p className="text-[11px] text-down">Last sync error: {syncError}</p> : null}
              {lastSyncedAt ? (
                <p className="flex items-center gap-1.5 text-[11px] text-faint">
                  <Clock size={11} /> Last synced {new Date(lastSyncedAt).toLocaleString()}
                </p>
              ) : null}

              {!supabaseConfigured ? (
                <>
                  <Callout tone="info" title="Running fully local — no account required" icon={<Info size={15} />}>
                    Without Supabase, Vantick keeps every store in this browser. Accounts, cross-device sync, private screenshot uploads and server-side cron alerts stay off; nothing breaks.
                  </Callout>
                  <div>
                    <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-faint">Enable cloud features</p>
                    <ol className="list-decimal space-y-1 pl-4 text-[11.5px]">
                      <li>
                        Create a Supabase project and set <code className="font-mono text-[10.5px]">NEXT_PUBLIC_SUPABASE_URL</code> and <code className="font-mono text-[10.5px]">NEXT_PUBLIC_SUPABASE_ANON_KEY</code> in{" "}
                        <code className="font-mono text-[10.5px]">.env.local</code>.
                      </li>
                      <li>
                        Set server-only <code className="font-mono text-[10.5px]">SUPABASE_SERVICE_ROLE_KEY</code> and <code className="font-mono text-[10.5px]">CRON_SECRET</code>.
                      </li>
                      <li>
                        Run <code className="font-mono text-[10.5px]">supabase/migrations/0001_init.sql</code> in the SQL editor (tables, RLS policies, triggers). Create a private storage bucket named{" "}
                        <code className="font-mono text-[10.5px]">journal-screenshots</code>.
                      </li>
                      <li>
                        Add auth redirect URLs <code className="font-mono text-[10.5px]">{"/auth/callback"}</code> and <code className="font-mono text-[10.5px]">{"/reset-password"}</code> in Supabase Auth settings, then restart.
                      </li>
                    </ol>
                  </div>
                </>
              ) : auth.user ? (
                <p>
                  Signed in as <span className="font-medium text-ink">{auth.displayName}</span>
                  {auth.user.email ? ` (${auth.user.email})` : ""}. Changes push automatically after a short debounce; the first sign-in on a device pulls your cloud copy. Manage your account on the Profile page.
                </p>
              ) : (
                <p>
                  Supabase is configured. Sign in to sync your workspace across devices, upload journal screenshots to private storage and let the scheduled alert worker evaluate rules while Vantick is closed.
                </p>
              )}

              <div className="flex flex-wrap gap-2">
                <Link
                  href="/profile"
                  className="focus-ring inline-flex h-9 items-center gap-2 rounded-lg border border-line bg-surface-2 px-3.5 text-xs font-medium text-ink transition hover:bg-surface-3"
                >
                  Profile & sync <ArrowUpRight size={13} />
                </Link>
                {supabaseConfigured && !auth.user ? (
                  <Link
                    href="/login"
                    className="focus-ring inline-flex h-9 items-center gap-2 rounded-lg bg-accent px-3.5 text-xs font-semibold text-accent-ink transition hover:bg-accent-strong"
                  >
                    Sign in
                  </Link>
                ) : null}
              </div>
            </div>
          </Card>

          {/* Shortcuts */}
          <Card>
            <CardHeader title="Keyboard shortcuts" subtitle="Workspace-wide bindings" icon={<Keyboard size={16} />} />
            <ul className="divide-y divide-line text-xs">
              <Shortcut keys={["Ctrl / ⌘", "K"]} label="Open or close the command palette" />
              <Shortcut keys={["/"]} label="Quick search (when not typing in a field)" />
              <Shortcut keys={["↑", "↓"]} label="Move through palette results" />
              <Shortcut keys={["Enter"]} label="Run the highlighted palette command" />
              <Shortcut keys={["Esc"]} label="Close dialogs, palette or menus" />
              <Shortcut keys={["Ctrl / ⌘", "Z"]} label="Undo last chart drawing (Charts page)" />
              <Shortcut keys={["Ctrl / ⌘", "Shift", "Z"]} label="Redo drawing — or Ctrl/⌘ + Y" />
              <Shortcut keys={["Enter"]} label="Send AI message (Shift+Enter for a new line)" />
            </ul>
            <div className="flex items-start gap-2 border-t border-line px-4 py-2.5 text-[11px] leading-relaxed text-faint sm:px-5">
              <Settings2 size={13} className="mt-0.5 shrink-0" />
              <span>Shortcuts are ignored while you are typing in an input, textarea or select, so they never interrupt notes or orders-free journal entries.</span>
            </div>
          </Card>
        </div>
      </div>

      <p className="mt-4 text-[11px] leading-relaxed text-faint">
        Vantick is a local-first market analysis workspace for education. It does not connect to a broker, execute trades, or provide financial advice. Data may be live, delayed or synthetic depending on the provider shown on each page.
      </p>

      {/* Clear local data confirmation */}
      <Modal
        open={clearOpen}
        onClose={() => setClearOpen(false)}
        title="Clear local workspace data?"
        subtitle="This removes every Vantick key from this browser and reloads the app."
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setClearOpen(false)}>
              Cancel
            </Button>
            <Button variant="danger" icon={<Trash2 size={14} />} onClick={confirmClear}>
              Clear this browser
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-xs leading-relaxed text-muted">
          <Callout tone="warn" title="This cannot be undone on this device" icon={<TriangleAlert size={15} />}>
            Preferences, watchlists, journal trades and screenshots, alerts and events, scanner presets, AI chats, chart drawings and saved layouts saved only in this browser will be deleted.
          </Callout>
          <ul className="list-disc space-y-1 pl-4">
            <li>
              <strong className="text-ink">Export a backup first</strong> from Data &amp; backups if you might want this workspace back.
            </li>
            <li>If you are signed in with Supabase, your cloud copy is not deleted here — it will be pulled again on reload. Sign out first to clear this device without cloud restoring it, or delete your account data from Profile.</li>
            <li>Supabase auth session keys are not removed by this action (only <code className="font-mono text-[10.5px]">vantick.*</code> keys are).</li>
          </ul>
        </div>
      </Modal>
    </div>
  );
}

function Shortcut({ keys, label }: { keys: string[]; label: string }) {
  return (
    <li className="flex items-center justify-between gap-3 px-4 py-2.5 sm:px-5">
      <span className="text-muted">{label}</span>
      <span className="flex shrink-0 items-center gap-1">
        {keys.map((k) => (
          <Kbd key={k}>{k}</Kbd>
        ))}
      </span>
    </li>
  );
}
