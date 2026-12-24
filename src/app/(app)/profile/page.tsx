"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  AtSign,
  Check,
  Clock,
  Cloud,
  Copy,
  Database,
  Download,
  Info,
  KeyRound,
  Lock,
  LogIn,
  LogOut,
  Mail,
  Pencil,
  RefreshCw,
  ShieldCheck,
  Trash2,
  TriangleAlert,
  Upload,
  UserRound,
} from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import {
  Badge,
  Button,
  Callout,
  Card,
  CardHeader,
  EmptyState,
  Field,
  Input,
  Modal,
  PageHeader,
  Skeleton,
} from "@/components/ui";
import { backupFileName, clearLocalData, downloadBackup, fmtBytes, importBackupText, storageUsage } from "@/lib/client/backup";
import { toast } from "@/lib/client/toast";
import { cls } from "@/lib/format";
import { usePreferences } from "@/store/preferences";
import { useSyncStatus } from "@/store/sync";

const SYNC_ROWS = [
  ["Theme, defaults, polling and toggles", "Preferences pushed after each change; pulled on a new device only when the cloud copy exists."],
  ["Watchlists and notes", "Lists replaced by the cloud copy when present, otherwise local lists are uploaded."],
  ["Chart drawings and saved layouts", "Drawing maps are merged on pull; saved layouts come from the cloud when present."],
  ["Journal trades, notes and screenshots", "Trades are pushed with derived P&L. Screenshots upload to the private storage bucket; expired signed links can be re-saved."],
  ["Scanner presets", "Saved scan presets sync per account."],
  ["Alert rules and event log", "Rules and triggered events sync both ways."],
  ["AI conversations", "Threads sync as text; API keys are never stored in the browser or database."],
] as const;

function initials(name: string, email?: string | null): string {
  const src = name.trim() || email?.trim() || "V";
  const parts = src.split(/[\s@._-]+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0]![0]! + parts[1]![0]!).toUpperCase();
  return src.slice(0, 2).toUpperCase();
}

export default function ProfilePage() {
  const auth = useAuth();
  const syncStatus = useSyncStatus((s) => s.status);
  const lastSyncedAt = useSyncStatus((s) => s.lastSyncedAt);
  const syncError = useSyncStatus((s) => s.error);

  const [nameDraft, setNameDraft] = useState("");
  const [nameSaving, setNameSaving] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [nameSaved, setNameSaved] = useState(false);

  const [pw1, setPw1] = useState("");
  const [pw2, setPw2] = useState("");
  const [pwSaving, setPwSaving] = useState(false);
  const [pwError, setPwError] = useState<string | null>(null);

  const [resetBusy, setResetBusy] = useState(false);
  const [resetSent, setResetSent] = useState<string | null>(null);
  const [signOutBusy, setSignOutBusy] = useState(false);
  const [copiedId, setCopiedId] = useState(false);

  useEffect(() => {
    setNameDraft(auth.displayName);
    setNameSaved(false);
    setNameError(null);
  }, [auth.displayName, auth.user?.id]);

  const user = auth.user;
  const configured = auth.configured;

  async function saveName() {
    const clean = nameDraft.trim();
    if (clean.length < 2) {
      setNameError("Display name must be at least 2 characters.");
      return;
    }
    if (clean.length > 60) {
      setNameError("Display name must be 60 characters or fewer.");
      return;
    }
    setNameSaving(true);
    setNameError(null);
    setNameSaved(false);
    try {
      const res = await auth.updateDisplayName(clean);
      if (res.error) {
        setNameError(res.error);
        return;
      }
      setNameSaved(true);
      toast("Display name updated", { kind: "success", message: `You'll appear as ${clean}.` });
    } finally {
      setNameSaving(false);
    }
  }

  async function changePassword() {
    setPwError(null);
    if (pw1.length < 6) {
      setPwError("Password must be at least 6 characters.");
      return;
    }
    if (pw1 !== pw2) {
      setPwError("The two passwords do not match.");
      return;
    }
    setPwSaving(true);
    try {
      const res = await auth.updatePassword(pw1);
      if (res.error) {
        setPwError(res.error);
        return;
      }
      setPw1("");
      setPw2("");
      toast("Password changed", { kind: "success", message: "Use the new password next time you sign in." });
    } finally {
      setPwSaving(false);
    }
  }

  async function sendReset() {
    if (!user?.email) return;
    setResetBusy(true);
    setResetSent(null);
    try {
      const res = await auth.resetPassword(user.email);
      if (res.error) {
        toast("Could not send reset email", { kind: "error", message: res.error });
        return;
      }
      setResetSent(user.email);
      toast("Reset email requested", { kind: "success", message: `If ${user.email} is registered, a reset link is on its way.` });
    } finally {
      setResetBusy(false);
    }
  }

  async function handleSignOut() {
    setSignOutBusy(true);
    try {
      await auth.signOut();
      toast("Signed out", { kind: "info", message: "Local workspace data stays on this device and sync pauses until you sign in again." });
    } finally {
      setSignOutBusy(false);
    }
  }

  async function copyUserId() {
    if (!user?.id) return;
    try {
      await navigator.clipboard.writeText(user.id);
      setCopiedId(true);
      window.setTimeout(() => setCopiedId(false), 1600);
    } catch {
      toast("Could not copy", { kind: "error" });
    }
  }

  const syncBadge: { label: string; tone: "up" | "warn" | "down" | "neutral" } =
    !configured || !user
      ? { label: "Local only", tone: "neutral" }
      : syncStatus === "synced"
        ? { label: "Synced", tone: "up" }
        : syncStatus === "syncing"
          ? { label: "Syncing…", tone: "warn" }
          : syncStatus === "error"
            ? { label: "Sync error", tone: "down" }
            : { label: "Waiting for changes", tone: "neutral" };

  return (
    <div>
      <PageHeader
        eyebrow="Account"
        title="Profile"
        description="Manage your Vantick identity, password, cloud sync and this device's local data. Accounts are optional — the workspace runs fully in local mode when Supabase is not configured."
        actions={
          configured && user ? (
            <Button variant="secondary" size="sm" icon={<LogOut size={14} />} loading={signOutBusy} onClick={() => void handleSignOut()}>
              Sign out
            </Button>
          ) : configured ? (
            <Link
              href="/login"
              className="focus-ring inline-flex h-9 items-center gap-2 rounded-lg bg-accent px-3.5 text-sm font-semibold text-accent-ink shadow-sm transition hover:bg-accent-strong"
            >
              <LogIn size={15} /> Sign in
            </Link>
          ) : null
        }
      />

      {!configured ? (
        /* ------------------------------------------------------------ */
        /* Local mode                                                    */
        /* ------------------------------------------------------------ */
        <div className="grid gap-4 xl:grid-cols-3">
          <div className="space-y-4 xl:col-span-2">
            <Card>
              <CardHeader
                title="Local workspace — no account required"
                subtitle="Supabase environment variables are not configured on this deployment"
                icon={<Cloud size={16} />}
                action={<Badge tone="neutral">Local mode</Badge>}
              />
              <div className="space-y-3 p-4 sm:p-5">
                <Callout tone="info" title="Everything you've logged stays in this browser" icon={<Info size={15} />}>
                  Preferences, watchlists, journal trades and screenshots, scanner presets, alerts, AI chats, chart drawings and saved layouts are stored under <code className="font-mono text-[10.5px]">localStorage</code> keys
                  prefixed <code className="font-mono text-[10.5px]">vantick.</code>. There is no server database, so nothing leaves this device and nothing syncs between browsers. Export backups regularly.
                </Callout>
                <div>
                  <p className="mb-2 text-xs font-semibold text-ink">To turn on accounts, sync and server-side alerts</p>
                  <ol className="list-decimal space-y-2 pl-5 text-xs leading-relaxed text-muted">
                    <li>
                      Create a free project at supabase.com and copy the project URL and anon key into{" "}
                      <code className="rounded bg-surface-3 px-1 font-mono text-[10.5px]">.env.local</code> as{" "}
                      <code className="rounded bg-surface-3 px-1 font-mono text-[10.5px]">NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
                      <code className="rounded bg-surface-3 px-1 font-mono text-[10.5px]">NEXT_PUBLIC_SUPABASE_ANON_KEY</code>.
                    </li>
                    <li>
                      Add the server-only keys <code className="rounded bg-surface-3 px-1 font-mono text-[10.5px]">SUPABASE_SERVICE_ROLE_KEY</code> (for the alert worker) and{" "}
                      <code className="rounded bg-surface-3 px-1 font-mono text-[10.5px]">CRON_SECRET</code> (protects <code className="font-mono text-[10.5px]">/api/alerts/evaluate</code>).
                    </li>
                    <li>
                      In the Supabase SQL editor, run <code className="rounded bg-surface-3 px-1 font-mono text-[10.5px]">supabase/migrations/0001_init.sql</code> from this repository. It creates the tables, Row Level
                      Security policies and profile trigger.
                    </li>
                    <li>
                      In Storage, create a <strong className="text-ink">private</strong> bucket named <code className="rounded bg-surface-3 px-1 font-mono text-[10.5px]">journal-screenshots</code>. The migration adds the
                      per-user storage policies for it.
                    </li>
                    <li>
                      In Authentication → URL Configuration, set the Site URL and add redirect URLs{" "}
                      <code className="rounded bg-surface-3 px-1 font-mono text-[10.5px]">/auth/callback</code> and <code className="rounded bg-surface-3 px-1 font-mono text-[10.5px]">/reset-password</code> for your domain
                      (and <code className="rounded bg-surface-3 px-1 font-mono text-[10.5px]">http://localhost:3000</code> in development).
                    </li>
                    <li>Restart the server. This page will then offer sign in, sign up and a full profile.</li>
                  </ol>
                </div>
                <p className="text-[11px] leading-relaxed text-faint">
                  Until then, accounts and server alerts are simply off — every other feature works locally with Binance streaming, delayed Yahoo, optional Twelve Data/Deriv (when server keys are configured) and clearly labelled DEMO sample data. AI responses only need{" "}
                  <code className="font-mono text-[10.5px]">GROQ_API_KEY</code>, independent of Supabase.
                </p>
              </div>
            </Card>

            <BackupTools />
          </div>

          <div className="space-y-4">
            <SyncScopeCard />
            <TroubleshootingCard />
          </div>
        </div>
      ) : !auth.ready ? (
        <div className="grid gap-4 xl:grid-cols-3">
          <div className="space-y-4 xl:col-span-2">
            <Skeleton className="h-[260px] w-full rounded-2xl" />
            <Skeleton className="h-[300px] w-full rounded-2xl" />
          </div>
          <div className="space-y-4">
            <Skeleton className="h-[200px] w-full rounded-2xl" />
            <Skeleton className="h-[320px] w-full rounded-2xl" />
          </div>
        </div>
      ) : !user ? (
        /* ------------------------------------------------------------ */
        /* Configured, signed out                                        */
        /* ------------------------------------------------------------ */
        <div className="grid gap-4 xl:grid-cols-3">
          <div className="space-y-4 xl:col-span-2">
            <Card>
              <EmptyState
                icon={<UserRound size={22} />}
                title="You're not signed in"
                description="Sign in to sync your watchlists, journal, chart drawings, alerts and AI threads across devices. You can also keep working locally — nothing is lost by staying signed out."
                action={
                  <div className="flex flex-wrap justify-center gap-2">
                    <Link
                      href="/login"
                      className="focus-ring inline-flex h-9 items-center gap-2 rounded-lg bg-accent px-4 text-sm font-semibold text-accent-ink shadow-sm transition hover:bg-accent-strong"
                    >
                      <LogIn size={15} /> Sign in
                    </Link>
                    <Link
                      href="/signup"
                      className="focus-ring inline-flex h-9 items-center gap-2 rounded-lg border border-line bg-surface-2 px-4 text-sm font-medium text-ink transition hover:bg-surface-3"
                    >
                      Create account
                    </Link>
                  </div>
                }
              />
            </Card>
            <BackupTools />
          </div>
          <div className="space-y-4">
            <SyncScopeCard />
            <TroubleshootingCard />
          </div>
        </div>
      ) : (
        /* ------------------------------------------------------------ */
        /* Signed in                                                     */
        /* ------------------------------------------------------------ */
        <div className="grid gap-4 xl:grid-cols-3">
          <div className="space-y-4 xl:col-span-2">
            {/* Identity */}
            <Card>
              <CardHeader
                title="Account details"
                subtitle="Identity and display name from your Supabase account"
                icon={<UserRound size={16} />}
                action={<Badge tone="up">Signed in</Badge>}
              />
              <div className="space-y-4 p-4 sm:p-5">
                <div className="flex items-center gap-3.5">
                  <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-accent/30 bg-accent/12 text-lg font-bold text-accent">
                    {initials(auth.displayName, user.email)}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-base font-semibold text-ink">{auth.displayName}</p>
                    <p className="flex items-center gap-1.5 truncate text-xs text-muted">
                      <Mail size={12} className="shrink-0" /> {user.email ?? "No email on account"}
                    </p>
                  </div>
                </div>

                {nameError ? (
                  <Callout tone="warn" title="Could not update display name" icon={<TriangleAlert size={15} />}>
                    {nameError}
                  </Callout>
                ) : null}

                <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                  <Field label="Display name" hint="Shown in the sidebar greeting and profile. 2–60 characters." className="flex-1">
                    <Input
                      value={nameDraft}
                      maxLength={60}
                      onChange={(e) => {
                        setNameDraft(e.target.value);
                        setNameSaved(false);
                        setNameError(null);
                      }}
                      placeholder="Your name"
                    />
                  </Field>
                  <Button
                    variant="primary"
                    icon={nameSaved && nameDraft.trim() === auth.displayName ? <Check size={14} /> : <Pencil size={14} />}
                    loading={nameSaving}
                    disabled={nameDraft.trim() === auth.displayName || !nameDraft.trim()}
                    onClick={() => void saveName()}
                    className="sm:mb-[1px]"
                  >
                    {nameSaved && nameDraft.trim() === auth.displayName ? "Saved" : "Save name"}
                  </Button>
                </div>

                <dl className="grid gap-x-4 gap-y-3 border-t border-line pt-4 text-xs sm:grid-cols-2">
                  <div className="min-w-0">
                    <dt className="flex items-center gap-1.5 text-[10.5px] uppercase tracking-wide text-faint">
                      <AtSign size={11} /> Email
                    </dt>
                    <dd className="mt-1 truncate font-medium text-ink">{user.email ?? "—"}</dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="flex items-center gap-1.5 text-[10.5px] uppercase tracking-wide text-faint">
                      <Clock size={11} /> Joined
                    </dt>
                    <dd className="mt-1 font-medium text-ink">{user.created_at ? new Date(user.created_at).toLocaleString() : "—"}</dd>
                  </div>
                  <div className="min-w-0 sm:col-span-2">
                    <dt className="text-[10.5px] uppercase tracking-wide text-faint">User ID</dt>
                    <dd className="mt-1 flex items-center gap-2">
                      <code className="min-w-0 truncate rounded-md border border-line bg-surface-2 px-2 py-1 font-mono text-[11px] text-muted">{user.id}</code>
                      <button
                        type="button"
                        onClick={() => void copyUserId()}
                        className="focus-ring inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-line bg-surface-2 px-2 py-1 text-[11px] font-medium text-muted transition hover:bg-surface-3 hover:text-ink"
                      >
                        {copiedId ? <Check size={12} className="text-up" /> : <Copy size={12} />}
                        {copiedId ? "Copied" : "Copy"}
                      </button>
                    </dd>
                  </div>
                  {user.last_sign_in_at ? (
                    <div className="min-w-0">
                      <dt className="text-[10.5px] uppercase tracking-wide text-faint">Last sign-in</dt>
                      <dd className="mt-1 font-medium text-ink">{new Date(user.last_sign_in_at).toLocaleString()}</dd>
                    </div>
                  ) : null}
                </dl>
              </div>
            </Card>

            {/* Password */}
            <Card>
              <CardHeader title="Password & security" subtitle="Change your password or request a reset email" icon={<Lock size={16} />} />
              <div className="space-y-4 p-4 sm:p-5">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="New password" hint="At least 6 characters.">
                    <Input
                      type="password"
                      autoComplete="new-password"
                      value={pw1}
                      onChange={(e) => {
                        setPw1(e.target.value);
                        setPwError(null);
                      }}
                      placeholder="••••••••"
                    />
                  </Field>
                  <Field label="Confirm new password">
                    <Input
                      type="password"
                      autoComplete="new-password"
                      value={pw2}
                      onChange={(e) => {
                        setPw2(e.target.value);
                        setPwError(null);
                      }}
                      placeholder="••••••••"
                    />
                  </Field>
                </div>
                {pwError ? (
                  <Callout tone="warn" title="Password not changed" icon={<TriangleAlert size={15} />}>
                    {pwError}
                  </Callout>
                ) : null}
                <div className="flex flex-wrap items-center gap-2">
                  <Button variant="primary" icon={<KeyRound size={14} />} loading={pwSaving} disabled={!pw1 || !pw2} onClick={() => void changePassword()}>
                    Update password
                  </Button>
                  <span className="text-[11px] text-faint">You stay signed in on this device after changing it.</span>
                </div>

                <div className="flex flex-col gap-2 rounded-xl border border-line bg-surface-2/50 p-3.5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-ink">Forgot your password?</p>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-muted">
                      Send a reset link to <span className="font-medium text-ink">{user.email ?? "your email"}</span>. The link opens <code className="font-mono text-[10.5px]">/reset-password</code> on this app.
                    </p>
                    {resetSent ? <p className="mt-1 text-[11px] text-up">Reset email requested for {resetSent}. Check your inbox and spam folder.</p> : null}
                  </div>
                  <Button variant="secondary" size="sm" icon={<Mail size={14} />} loading={resetBusy} disabled={!user.email} onClick={() => void sendReset()} className="shrink-0">
                    Send reset email
                  </Button>
                </div>
                <p className="text-[11px] leading-relaxed text-faint">
                  Your password is handled by Supabase Auth and never touches Vantick&apos;s own database or logs. Vantick never asks for broker credentials and cannot place trades.
                </p>
              </div>
            </Card>

            <BackupTools />
          </div>

          {/* Right column */}
          <div className="space-y-4">
            <Card>
              <CardHeader
                title="Cloud sync"
                subtitle="Local-first stores synced with your Supabase account"
                icon={<Cloud size={16} />}
                action={<Badge tone={syncBadge.tone}>{syncBadge.label}</Badge>}
              />
              <div className="space-y-3 p-4 text-xs leading-relaxed text-muted sm:p-5">
                <dl className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-faint">Status</dt>
                    <dd>
                      <Badge tone={syncBadge.tone}>{syncBadge.label}</Badge>
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-faint">Account</dt>
                    <dd className="truncate font-medium text-ink">{user.email ?? user.id.slice(0, 8)}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt className="flex items-center gap-1 text-faint">
                      <Clock size={11} /> Last synced
                    </dt>
                    <dd className="tabular font-medium text-ink">{lastSyncedAt ? new Date(lastSyncedAt).toLocaleString() : "Not yet this session"}</dd>
                  </div>
                </dl>
                {syncError ? (
                  <Callout tone="warn" title="Last sync attempt failed" icon={<TriangleAlert size={15} />}>
                    {syncError}
                  </Callout>
                ) : null}
                <p>
                  Your browser stores the working copy so the app stays fast and offline-tolerant; changes push automatically about a second after you make them. On sign-in, Vantick pulls the cloud copy per
                  domain where one exists, then pushes the merged snapshot. If a cloud domain is empty, this device&apos;s data is uploaded.
                </p>
                <div className="rounded-lg border border-line bg-surface-2/50 px-3 py-2 text-[11px] leading-relaxed text-muted">
                  <strong className="text-ink">Seeing stale data on another device?</strong> Make sure the first device shows “Synced” before switching, then reload the second device after signing in there.
                </div>
              </div>
            </Card>

            <SyncScopeCard />

            <Card>
              <CardHeader title="Session" subtitle="Local data stays when you sign out" icon={<ShieldCheck size={16} />} />
              <div className="space-y-3 p-4 text-xs leading-relaxed text-muted sm:p-5">
                <p>
                  Signing out pauses sync and returns this browser to local-only mode. Everything currently cached on this device — including trades, alerts, drawings and AI threads — remains in local storage so you
                  never lose work. To remove it, use <strong className="text-ink">Clear local data</strong> under Data &amp; backups.
                </p>
                <Button variant="secondary" icon={<LogOut size={14} />} loading={signOutBusy} onClick={() => void handleSignOut()}>
                  Sign out of this device
                </Button>
              </div>
            </Card>

            <TroubleshootingCard />
          </div>
        </div>
      )}

      <p className="mt-4 text-[11px] leading-relaxed text-faint">
        Vantick accounts only store workspace data you create (preferences, watchlists, journal entries and screenshots, alert rules, scan presets, AI chats, chart drawings and saved layouts). Market data is
        fetched from public providers; Vantick does not execute trades and is not a broker or financial adviser.
      </p>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Shared cards                                                        */
/* ------------------------------------------------------------------ */

function SyncScopeCard() {
  return (
    <Card>
      <CardHeader title="What syncs when signed in" subtitle="Per-account data, protected by Row Level Security" icon={<Database size={16} />} />
      <ul className="divide-y divide-line text-xs">
        {SYNC_ROWS.map(([title, body]) => (
          <li key={title} className="flex items-start gap-2.5 px-4 py-2.5 sm:px-5">
            <Check size={13} className="mt-0.5 shrink-0 text-up" />
            <div className="min-w-0">
              <p className="font-medium text-ink">{title}</p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-muted">{body}</p>
            </div>
          </li>
        ))}
        <li className="flex items-start gap-2.5 px-4 py-2.5 text-[11px] leading-relaxed text-faint sm:px-5">
          <Info size={13} className="mt-0.5 shrink-0" />
          <span>Row Level Security ties every row to your <code className="font-mono text-[10px]">auth.uid()</code>, so accounts can never read each other&apos;s data. Candle caches stay in memory only.</span>
        </li>
      </ul>
    </Card>
  );
}

function TroubleshootingCard() {
  const items: Array<[string, React.ReactNode]> = [
    [
      "“relation does not exist” or tables missing",
      <>
        The schema hasn&apos;t been applied. Run <code className="font-mono text-[10.5px]">supabase/migrations/0001_init.sql</code> in the Supabase SQL editor, then reload.
      </>,
    ],
    [
      "Row Level Security / permission denied",
      <>
        The provided migration creates per-user policies. Confirm you ran the whole file and did not disable RLS. Sign out and back in to refresh tokens. Service-role keys must never be exposed with{" "}
        <code className="font-mono text-[10.5px]">NEXT_PUBLIC_</code>.
      </>,
    ],
    [
      "Confirmation or reset links go to the wrong address",
      <>
        Set the Site URL and add <code className="font-mono text-[10.5px]">/auth/callback</code> and <code className="font-mono text-[10.5px]">/reset-password</code> (full URLs on your domain, plus{" "}
        <code className="font-mono text-[10.5px]">http://localhost:3000</code> for dev) in Supabase Authentication → URL Configuration.
      </>,
    ],
    [
      "Journal screenshot upload fails",
      <>
        Create a <strong className="text-ink">private</strong> bucket named <code className="font-mono text-[10.5px]">journal-screenshots</code>. If an upload fails, Vantick warns you and stores a compressed copy locally
        as a fallback.
      </>,
    ],
    [
      "Server alerts never fire while the app is closed",
      <>
        Set <code className="font-mono text-[10.5px]">SUPABASE_SERVICE_ROLE_KEY</code> and <code className="font-mono text-[10.5px]">CRON_SECRET</code> on the server and deploy with the included{" "}
        <code className="font-mono text-[10.5px]">vercel.json</code> cron (every 5 minutes). The route lives at <code className="font-mono text-[10.5px]">/api/alerts/evaluate</code>. Locally, rules still run every 30 seconds
        while Vantick is open in a browser tab.
      </>,
    ],
    [
      "AI says it isn't configured",
      <>
        Add <code className="font-mono text-[10.5px]">GROQ_API_KEY</code> (optionally <code className="font-mono text-[10.5px]">GROQ_MODEL</code>) to <code className="font-mono text-[10.5px]">.env.local</code> and restart the server.
        Supabase is not required for AI.
      </>,
    ],
  ];
  return (
    <Card>
      <CardHeader title="Troubleshooting" subtitle="Common setup issues and fixes" icon={<Info size={16} />} />
      <ul className="divide-y divide-line text-xs">
        {items.map(([title, body]) => (
          <li key={title} className="px-4 py-3 sm:px-5">
            <p className="font-medium text-ink">{title}</p>
            <p className="mt-0.5 text-[11px] leading-relaxed text-muted">{body}</p>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2 border-t border-line px-4 py-3 sm:px-5">
        <Link
          href="/settings"
          className="focus-ring inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-surface-2 px-3 text-[11px] font-medium text-ink transition hover:bg-surface-3"
        >
          Settings &amp; status <ArrowUpRight size={12} />
        </Link>
        <Link
          href="/alerts"
          className="focus-ring inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-surface-2 px-3 text-[11px] font-medium text-ink transition hover:bg-surface-3"
        >
          Alert monitor <ArrowUpRight size={12} />
        </Link>
      </div>
    </Card>
  );
}

function BackupTools() {
  const confirmDelete = usePreferences((s) => s.confirmDelete);
  const importRef = useRef<HTMLInputElement>(null);
  const [storage, setStorage] = useState<{ bytes: number; keys: number } | null>(null);
  const [clearOpen, setClearOpen] = useState(false);
  const [importing, setImporting] = useState(false);

  function refresh() {
    setStorage(storageUsage());
  }

  useEffect(() => {
    refresh();
  }, []);

  function exportBackup() {
    try {
      downloadBackup();
      refresh();
      toast("Backup exported", { kind: "success", message: `${backupFileName()} downloaded with your local workspace data.` });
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
      if (confirmDelete && !window.confirm(`Import ${file.name}? It replaces your current local workspace data with the backup's contents.`)) return;
      const res = importBackupText(text);
      if (!res.ok) {
        toast("Import failed", { kind: "error", message: res.error });
        return;
      }
      refresh();
      toast("Backup imported", { kind: "success", message: `Restored ${res.summary}.` });
    } catch (err) {
      toast("Import failed", { kind: "error", message: err instanceof Error ? err.message : "Could not read the file." });
    } finally {
      setImporting(false);
    }
  }

  return (
    <Card>
      <CardHeader
        title="Data & backups"
        subtitle="Local storage on this device"
        icon={<Database size={16} />}
        action={
          <Button variant="ghost" size="sm" icon={<RefreshCw size={13} />} onClick={refresh}>
            Refresh
          </Button>
        }
      />
      <div className="space-y-3 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface-2/50 px-3.5 py-3">
          <div>
            <p className="text-xs font-medium text-ink">Vantick local storage</p>
            <p className="mt-0.5 text-[11px] text-faint">Keys starting with <code className="font-mono text-[10.5px]">vantick.</code> in this browser</p>
          </div>
          <span className="tabular text-sm font-semibold text-ink">
            {storage ? `${fmtBytes(storage.bytes)} · ${storage.keys} key${storage.keys === 1 ? "" : "s"}` : "Calculating…"}
          </span>
        </div>
        <div className="grid gap-2 sm:grid-cols-3">
          <Button variant="secondary" icon={<Download size={14} />} onClick={exportBackup}>
            Export backup
          </Button>
          <Button variant="secondary" icon={<Upload size={14} />} loading={importing} onClick={() => importRef.current?.click()}>
            Import backup
          </Button>
          <Button variant="danger" icon={<Trash2 size={14} />} onClick={() => setClearOpen(true)}>
            Clear local data
          </Button>
          <input ref={importRef} type="file" accept=".json,application/json" className="hidden" onChange={(e) => void onImportFile(e)} />
        </div>
        <p className="text-[11px] leading-relaxed text-faint">
          The export is a single JSON file containing preferences, watchlists, trades, alert rules and events, scan presets, AI conversations, chart drawings, workspace state and saved layouts. Screenshots
          embedded in local mode are included, so keep the file private.
        </p>
      </div>

      <Modal
        open={clearOpen}
        onClose={() => setClearOpen(false)}
        title="Clear local workspace data?"
        subtitle="Deletes every Vantick key from this browser and reloads."
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setClearOpen(false)}>
              Cancel
            </Button>
            <Button variant="danger" icon={<Trash2 size={14} />} onClick={() => clearLocalData()}>
              Clear this browser
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-xs leading-relaxed text-muted">
          <Callout tone="warn" title="This cannot be undone on this device" icon={<TriangleAlert size={15} />}>
            Local preferences, watchlists, trades and screenshots, alerts and events, scan presets, AI chats, chart drawings and layouts will be removed from this browser.
          </Callout>
          <ul className="list-disc space-y-1 pl-4">
            <li>Export a backup first if you may want the data back.</li>
            <li>If you are signed in, the cloud copy is not deleted and will be pulled again after reload. Sign out first to clear this device without cloud restoring it.</li>
            <li>Supabase auth session keys are left alone; only <code className="font-mono text-[10.5px]">vantick.*</code> keys are removed.</li>
          </ul>
        </div>
      </Modal>
    </Card>
  );
}
