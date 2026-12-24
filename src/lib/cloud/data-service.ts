"use client";

import { getSupabaseBrowser } from "./supabase";
import { deriveTrade, type JournalTrade } from "@/lib/performance";
import type { AlertConditionType, AlertParams, AlertState } from "@/lib/alerts";
import type { AlertEvent, AlertRule } from "@/store/alerts";
import type { AiConversation } from "@/store/ai";
import type { Drawing, DrawingMap, SavedLayout } from "@/store/chart";
import type { IndicatorPreset } from "@/lib/chart/indicator-model";
import { presetIndicatorsToRow, sanitizePresetIndicators } from "@/lib/cloud/indicator-preset-schema";
import { buildDrawingRows, buildLayoutRows, layoutIdsToDelete } from "@/lib/chart/drawing-sync";
import type { ScannerPreset } from "@/store/scanner";
import type { Watchlist } from "@/store/watchlist";
import type { ProviderId, Timeframe } from "@/lib/types";

export interface CloudSnapshot {
  preferences: Record<string, unknown> | null;
  watchlists: Watchlist[];
  layouts: SavedLayout[];
  drawings: DrawingMap;
  /** Epoch ms of each cloud drawing row's `updated_at`, used for merge-safe sync. */
  drawingUpdatedAt: Record<string, number>;
  indicatorPresets: IndicatorPreset[];
  trades: JournalTrade[];
  scannerPresets: ScannerPreset[];
  alerts: AlertRule[];
  events: AlertEvent[];
  conversations: AiConversation[];
}

export function emptySnapshot(): CloudSnapshot {
  return { preferences: null, watchlists: [], layouts: [], drawings: {}, drawingUpdatedAt: {}, indicatorPresets: [], trades: [], scannerPresets: [], alerts: [], events: [], conversations: [] };
}

export function hasCloudData(s: CloudSnapshot): boolean {
  return Boolean(
    s.preferences ||
      s.watchlists.length ||
      s.layouts.length ||
      Object.keys(s.drawings).length ||
      s.indicatorPresets.length ||
      s.trades.length ||
      s.scannerPresets.length ||
      s.alerts.length ||
      s.events.length ||
      s.conversations.length,
  );
}

function sb() {
  const client = getSupabaseBrowser();
  if (!client) throw new Error("Supabase is not configured.");
  return client;
}

function errMsg(error: { message?: string } | null | undefined, fallback: string): string {
  return error?.message ? `${fallback}: ${error.message}` : fallback;
}

// ---------------------------------------------------------------------------
// Pull
// ---------------------------------------------------------------------------

export async function pullCloud(userId: string): Promise<CloudSnapshot> {
  const supabase = sb();
  const snap = emptySnapshot();

  const [pref, wl, wi, layouts, drawings, indicatorPresetRows, presets, alerts, events, trades, convs, msgs] = await Promise.all([
    supabase.from("user_preferences").select("data").eq("user_id", userId).maybeSingle(),
    supabase.from("watchlists").select("*").eq("user_id", userId).order("position", { ascending: true }),
    supabase.from("watchlist_items").select("*").eq("user_id", userId).order("position", { ascending: true }),
    supabase.from("chart_layouts").select("*").eq("user_id", userId).order("saved_at", { ascending: false }),
    supabase.from("chart_drawings").select("*").eq("user_id", userId),
    supabase.from("indicator_presets").select("*").eq("user_id", userId).order("updated_at", { ascending: false }),
    supabase.from("scanner_presets").select("*").eq("user_id", userId).order("created_at", { ascending: true }),
    supabase.from("alerts").select("*").eq("user_id", userId).order("created_at", { ascending: false }),
    supabase.from("alert_events").select("*").eq("user_id", userId).order("triggered_at", { ascending: false }).limit(200),
    supabase.from("journal_trades").select("*").eq("user_id", userId).order("opened_at", { ascending: false }),
    supabase.from("ai_conversations").select("*").eq("user_id", userId).order("updated_at", { ascending: false }),
    supabase.from("ai_messages").select("*").eq("user_id", userId).order("created_at", { ascending: true }),
  ]);

  const firstError = [pref, wl, wi, layouts, drawings, indicatorPresetRows, presets, alerts, events, trades, convs, msgs].find((r) => r.error)?.error;
  if (firstError) throw new Error(errMsg(firstError, "Could not read cloud data"));

  if (pref.data && typeof pref.data.data === "object" && pref.data.data) {
    snap.preferences = pref.data.data as Record<string, unknown>;
  }

  const itemRows = (wi.data ?? []) as Array<Record<string, unknown>>;
  snap.watchlists = ((wl.data ?? []) as Array<Record<string, unknown>>).map((r) => ({
    id: String(r.id),
    name: String(r.name),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
    items: itemRows
      .filter((i) => i.watchlist_id === r.id)
      .sort((a, b) => Number(a.position) - Number(b.position))
      .map((i) => ({
        id: String(i.id),
        provider: i.provider as ProviderId,
        symbol: String(i.symbol),
        note: (i.note as string | null) ?? undefined,
        addedAt: String(i.created_at),
      })),
  }));

  snap.layouts = ((layouts.data ?? []) as Array<Record<string, unknown>>).map((r) => ({
    id: String(r.id),
    name: String(r.name),
    savedAt: String(r.saved_at ?? r.created_at),
    config: r.data as SavedLayout["config"],
  }));

  for (const row of (drawings.data ?? []) as Array<Record<string, unknown>>) {
    const key = String(row.context_key);
    if (!Array.isArray(row.data)) continue;
    snap.drawings[key] = row.data as Drawing[];
    const stamp = Date.parse(String(row.updated_at ?? ""));
    snap.drawingUpdatedAt[key] = Number.isFinite(stamp) ? stamp : 0;
  }

  snap.indicatorPresets = ((indicatorPresetRows.data ?? []) as Array<Record<string, unknown>>)
    .map((r) => ({
      id: String(r.id),
      name: String(r.name ?? "").slice(0, 80),
      indicators: sanitizePresetIndicators(r.data),
      createdAt: String(r.created_at ?? new Date().toISOString()),
      updatedAt: String(r.updated_at ?? r.created_at ?? new Date().toISOString()),
    }))
    .filter((p) => Boolean(p.name));

  snap.scannerPresets = ((presets.data ?? []) as Array<Record<string, unknown>>).map((r) => ({
    id: String(r.id),
    name: String(r.name),
    provider: r.provider as ProviderId,
    timeframe: r.timeframe as Timeframe,
    bias: (r.bias as ScannerPreset["bias"]) ?? "all",
    minScore: Number(r.min_score ?? 0),
    createdAt: String(r.created_at),
  }));

  snap.alerts = ((alerts.data ?? []) as Array<Record<string, unknown>>).map((r) => ({
    id: String(r.id),
    name: String(r.name),
    provider: r.provider as ProviderId,
    symbol: String(r.symbol),
    timeframe: r.timeframe as Timeframe,
    conditionType: r.condition_type as AlertConditionType,
    threshold: r.threshold === null || r.threshold === undefined ? null : Number(r.threshold),
    params: (r.params as AlertParams) ?? {},
    active: Boolean(r.active),
    state: (r.state as AlertState) ?? {},
    lastTriggeredAt: (r.last_triggered_at as string | null) ?? null,
    lastObserved: r.last_observed === null || r.last_observed === undefined ? null : Number(r.last_observed),
    lastMessage: (r.last_message as string | null) ?? null,
    triggerCount: Number(r.trigger_count ?? 0),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  }));

  snap.events = ((events.data ?? []) as Array<Record<string, unknown>>).map((r) => ({
    id: String(r.id),
    alertId: String(r.alert_id),
    alertName: String(r.alert_name),
    provider: r.provider as ProviderId,
    symbol: String(r.symbol),
    timeframe: r.timeframe as Timeframe,
    conditionType: r.condition_type as AlertConditionType,
    message: String(r.message),
    observed: r.observed === null || r.observed === undefined ? null : Number(r.observed),
    triggeredAt: String(r.triggered_at),
  }));

  snap.trades = ((trades.data ?? []) as Array<Record<string, unknown>>)
    .map((r) => {
      const data = (r.data ?? {}) as JournalTrade;
      return deriveTrade({
        ...data,
        id: String(r.id),
        createdAt: String(r.created_at ?? data.createdAt ?? new Date().toISOString()),
        updatedAt: String(r.updated_at ?? data.updatedAt ?? new Date().toISOString()),
      });
    })
    .sort((a, b) => new Date(b.openedAt).getTime() - new Date(a.openedAt).getTime());

  const messageRows = (msgs.data ?? []) as Array<Record<string, unknown>>;
  snap.conversations = ((convs.data ?? []) as Array<Record<string, unknown>>).map((r) => ({
    id: String(r.id),
    title: String(r.title),
    provider: r.provider as ProviderId,
    symbol: String(r.symbol),
    timeframe: r.timeframe as Timeframe,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
    messages: messageRows
      .filter((m) => m.conversation_id === r.id)
      .map((m) => ({
        id: String(m.id),
        role: m.role === "assistant" ? ("assistant" as const) : ("user" as const),
        content: String(m.content ?? ""),
        createdAt: String(m.created_at),
        ...(m.error ? { error: true } : {}),
      })),
  }));

  return snap;
}

// ---------------------------------------------------------------------------
// Push (full replace per domain; RLS scopes everything to the signed-in user)
// ---------------------------------------------------------------------------

async function deleteAll(table: string, userId: string) {
  const { error } = await sb().from(table).delete().eq("user_id", userId);
  if (error) throw new Error(errMsg(error, `Could not clear ${table}`));
}

async function insertRows(table: string, rows: Record<string, unknown>[]) {
  if (rows.length === 0) return;
  const { error } = await sb().from(table).insert(rows);
  if (error) throw new Error(errMsg(error, `Could not write ${table}`));
}

export async function pushPreferences(userId: string, data: Record<string, unknown>) {
  const { error } = await sb().from("user_preferences").upsert({ user_id: userId, data, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
  if (error) throw new Error(errMsg(error, "Could not save preferences"));
}

export async function pushWatchlists(userId: string, lists: Watchlist[]) {
  await deleteAll("watchlists", userId);
  await insertRows(
    "watchlists",
    lists.map((l, i) => ({ id: l.id, user_id: userId, name: l.name.slice(0, 80), position: i, created_at: l.createdAt, updated_at: l.updatedAt })),
  );
  const items: Record<string, unknown>[] = [];
  for (const l of lists) {
    l.items.forEach((it, idx) => {
      items.push({
        id: it.id,
        user_id: userId,
        watchlist_id: l.id,
        provider: it.provider,
        symbol: it.symbol,
        note: it.note ?? null,
        position: idx,
        created_at: it.addedAt,
      });
    });
  }
  await insertRows("watchlist_items", items);
}

/** Per-user stamp of contexts already written to the cloud, so unchanged drawings are not re-pushed. */
const pushedDrawingStamps = new Map<string, Record<string, number>>();

export function resetChartPushCache(): void {
  pushedDrawingStamps.clear();
}

/**
 * Merge-safe chart push: layout rows and drawing context rows are upserted
 * instead of deleting everything first. Drawing rows are written only when
 * their local context timestamp advanced (cleared contexts are written as
 * empty lists so deletions propagate). Layouts removed locally are deleted by
 * id, never by wiping the table.
 */
export async function pushChart(
  userId: string,
  layouts: SavedLayout[],
  drawings: DrawingMap,
  updatedAt: Record<string, number> = {},
) {
  const supabase = sb();

  if (layouts.length > 0) {
    const { error: layoutError } = await supabase
      .from("chart_layouts")
      .upsert(buildLayoutRows(userId, layouts), { onConflict: "id" });
    if (layoutError) throw new Error(errMsg(layoutError, "Could not write chart_layouts"));
  }
  const { data: existingLayouts, error: existingError } = await supabase.from("chart_layouts").select("id").eq("user_id", userId);
  if (existingError) throw new Error(errMsg(existingError, "Could not read chart_layouts"));
  const removeIds = layoutIdsToDelete(layouts, ((existingLayouts ?? []) as Array<{ id?: unknown }>).map((r) => String(r.id)));
  if (removeIds.length > 0) {
    const { error: deleteError } = await supabase.from("chart_layouts").delete().eq("user_id", userId).in("id", removeIds);
    if (deleteError) throw new Error(errMsg(deleteError, "Could not prune chart_layouts"));
  }

  const pushed = pushedDrawingStamps.get(userId) ?? {};
  const rows = buildDrawingRows(userId, drawings, updatedAt, pushed);
  if (rows.length > 0) {
    const { error: drawingError } = await supabase.from("chart_drawings").upsert(rows, { onConflict: "user_id,context_key" });
    if (drawingError) throw new Error(errMsg(drawingError, "Could not write chart_drawings"));
    const next = { ...pushed };
    for (const row of rows) next[row.context_key] = Date.parse(row.updated_at);
    pushedDrawingStamps.set(userId, next);
  }
}

export async function pushJournal(userId: string, trades: JournalTrade[]) {
  await deleteAll("journal_trades", userId);
  await insertRows(
    "journal_trades",
    trades.map((t) => ({
      id: t.id,
      user_id: userId,
      symbol: t.symbol,
      direction: t.direction,
      status: t.status,
      opened_at: t.openedAt,
      closed_at: t.closedAt ?? null,
      data: t,
      created_at: t.createdAt ?? new Date().toISOString(),
      updated_at: t.updatedAt ?? new Date().toISOString(),
    })),
  );
}

/**
 * Indicator presets use the existing `indicator_presets` table (owner-only RLS).
 * Rows are upserted by id and removed presets are pruned by id, never by wiping the table.
 */
export async function pushIndicatorPresets(userId: string, presets: IndicatorPreset[]) {
  const supabase = sb();
  const rows = presets.map((p) => ({
    id: p.id,
    user_id: userId,
    name: p.name.trim().slice(0, 80) || "Preset",
    data: presetIndicatorsToRow(p.indicators),
    created_at: p.createdAt,
    updated_at: p.updatedAt,
  }));
  if (rows.length > 0) {
    const { error } = await supabase.from("indicator_presets").upsert(rows, { onConflict: "id" });
    if (error) throw new Error(errMsg(error, "Could not write indicator_presets"));
  }
  const { data: existing, error: existingError } = await supabase.from("indicator_presets").select("id").eq("user_id", userId);
  if (existingError) throw new Error(errMsg(existingError, "Could not read indicator_presets"));
  const localIds = new Set(presets.map((p) => p.id));
  const removeIds = ((existing ?? []) as Array<{ id?: unknown }>).map((r) => String(r.id)).filter((id) => !localIds.has(id));
  if (removeIds.length > 0) {
    const { error } = await supabase.from("indicator_presets").delete().eq("user_id", userId).in("id", removeIds);
    if (error) throw new Error(errMsg(error, "Could not prune indicator_presets"));
  }
}

export async function pushScannerPresets(userId: string, presets: ScannerPreset[]) {
  await deleteAll("scanner_presets", userId);
  await insertRows(
    "scanner_presets",
    presets.map((p) => ({
      id: p.id,
      user_id: userId,
      name: p.name.slice(0, 80),
      provider: p.provider,
      timeframe: p.timeframe,
      bias: p.bias,
      min_score: p.minScore,
      created_at: p.createdAt,
      updated_at: p.createdAt,
    })),
  );
}

export async function pushAlerts(userId: string, alerts: AlertRule[], events: AlertEvent[]) {
  await deleteAll("alert_events", userId);
  await deleteAll("alerts", userId);
  await insertRows(
    "alerts",
    alerts.map((a) => ({
      id: a.id,
      user_id: userId,
      name: a.name.slice(0, 120),
      provider: a.provider,
      symbol: a.symbol,
      timeframe: a.timeframe,
      condition_type: a.conditionType,
      threshold: a.threshold,
      params: a.params,
      active: a.active,
      state: a.state,
      last_triggered_at: a.lastTriggeredAt,
      last_observed: a.lastObserved,
      last_message: a.lastMessage,
      trigger_count: a.triggerCount,
      created_at: a.createdAt,
      updated_at: a.updatedAt,
    })),
  );
  await insertRows(
    "alert_events",
    events.map((e) => ({
      id: e.id,
      user_id: userId,
      alert_id: e.alertId,
      alert_name: e.alertName,
      provider: e.provider,
      symbol: e.symbol,
      timeframe: e.timeframe,
      condition_type: e.conditionType,
      message: e.message,
      observed: e.observed,
      triggered_at: e.triggeredAt,
    })),
  );
}

export async function pushAi(userId: string, conversations: AiConversation[]) {
  await deleteAll("ai_conversations", userId);
  await insertRows(
    "ai_conversations",
    conversations.map((c) => ({
      id: c.id,
      user_id: userId,
      title: c.title.slice(0, 160),
      provider: c.provider,
      symbol: c.symbol,
      timeframe: c.timeframe,
      created_at: c.createdAt,
      updated_at: c.updatedAt,
    })),
  );
  const msgs: Record<string, unknown>[] = [];
  for (const c of conversations) {
    for (const m of c.messages) {
      msgs.push({
        id: m.id,
        user_id: userId,
        conversation_id: c.id,
        role: m.role,
        content: m.content.slice(0, 24_000),
        error: Boolean(m.error),
        created_at: m.createdAt,
      });
    }
  }
  await insertRows("ai_messages", msgs);
}

/** Upload a journal screenshot to the private bucket, returning a week-long signed URL. */
export async function uploadJournalScreenshot(userId: string, tradeId: string, file: Blob, fileName: string): Promise<{ url: string; path: string }> {
  const supabase = sb();
  const safe = fileName.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-60) || "screenshot.jpg";
  const path = `${userId}/${tradeId}/${Date.now()}_${safe}`;
  const { error } = await supabase.storage.from("journal-screenshots").upload(path, file, { upsert: false, contentType: file.type || "image/jpeg" });
  if (error) throw new Error(errMsg(error, "Screenshot upload failed"));
  const { data, error: signErr } = await supabase.storage.from("journal-screenshots").createSignedUrl(path, 60 * 60 * 24 * 7);
  if (signErr || !data?.signedUrl) throw new Error(errMsg(signErr, "Could not create a signed URL for the screenshot"));
  return { url: data.signedUrl, path };
}
