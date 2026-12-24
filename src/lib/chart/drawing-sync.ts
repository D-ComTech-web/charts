import type { Drawing, DrawingMap } from "@/store/chart";

/**
 * Drawings sync per chart context (`provider:symbol:timeframe`), not per
 * individual drawing: each context row carries the full ordered drawing list
 * plus the timestamp of the last local mutation. Merging compares those
 * timestamps so an older snapshot never overwrites newer local edits (and vice
 * versa), and pushes upsert rows instead of deleting-and-reinserting every
 * drawing row for the user.
 */

export interface RemoteDrawingContext {
  drawings: Drawing[];
  /** Epoch ms of the remote row's `updated_at`. */
  updatedAt: number;
}

export interface MergeResult {
  drawings: DrawingMap;
  updatedAt: Record<string, number>;
  changed: boolean;
  adoptedKeys: string[];
}

function equalDrawingLists(a: Drawing[] | undefined, b: Drawing[] | undefined): boolean {
  if (!a || !b) return (a?.length ?? 0) === (b?.length ?? 0);
  if (a.length !== b.length) return false;
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * Last-write-wins per context. Local contexts absent remotely are kept;
 * remote contexts with a newer timestamp replace the local list (including
 * remote clears encoded as an empty list).
 */
export function mergeRemoteDrawings(
  local: DrawingMap,
  localUpdatedAt: Record<string, number>,
  remote: Record<string, RemoteDrawingContext>,
): MergeResult {
  const drawings: DrawingMap = { ...local };
  const updatedAt: Record<string, number> = { ...localUpdatedAt };
  const adoptedKeys: string[] = [];
  for (const [key, row] of Object.entries(remote)) {
    const localTs = localUpdatedAt[key] ?? 0;
    const remoteTs = row.updatedAt;
    if (remoteTs > localTs) {
      const prev = drawings[key];
      drawings[key] = row.drawings.map((d) => ({ ...d }));
      updatedAt[key] = remoteTs;
      if (!equalDrawingLists(prev, row.drawings)) adoptedKeys.push(key);
    }
  }
  return { drawings, updatedAt, changed: adoptedKeys.length > 0, adoptedKeys };
}

export interface DrawingRow {
  id: string;
  user_id: string;
  provider: string;
  symbol: string;
  timeframe: string;
  context_key: string;
  data: Drawing[];
  updated_at: string;
}

export function splitContextKey(key: string): { provider: string; symbol: string; timeframe: string } {
  const [provider = "binance", symbol = "", timeframe = "1h"] = key.split(":");
  return { provider, symbol, timeframe };
}

export function drawingRowId(userId: string, contextKey: string): string {
  return `${userId}_${contextKey}`.slice(0, 200);
}

/**
 * Rows to upsert for a push. When `pushedAt` is supplied (per-context stamp of
 * the last successful push), unchanged contexts are skipped; empty lists whose
 * timestamp advanced are still written so deletions propagate to the cloud.
 */
export function buildDrawingRows(
  userId: string,
  drawings: DrawingMap,
  updatedAt: Record<string, number>,
  pushedAt?: Record<string, number>,
  now = Date.now(),
): DrawingRow[] {
  const rows: DrawingRow[] = [];
  const keys = new Set<string>([...Object.keys(drawings), ...Object.keys(updatedAt ?? {})]);
  for (const key of keys) {
    const list = drawings[key];
    if (!Array.isArray(list)) continue;
    const stamp = updatedAt[key] ?? (list.length > 0 ? now : 0);
    if (stamp <= 0) continue;
    if (pushedAt && (pushedAt[key] ?? 0) >= stamp) continue;
    if (list.length === 0 && !(key in updatedAt)) continue;
    const { provider, symbol, timeframe } = splitContextKey(key);
    rows.push({
      id: drawingRowId(userId, key),
      user_id: userId,
      provider,
      symbol,
      timeframe,
      context_key: key,
      data: list,
      updated_at: new Date(stamp).toISOString(),
    });
  }
  return rows.sort((a, b) => a.context_key.localeCompare(b.context_key));
}

/**
 * Remote drawing rows to delete after a push: only contexts that exist locally as an explicit empty list
 * (the user cleared that chart). Contexts this device has never seen are left alone so another device's
 * drawings are never wiped by a stale local snapshot.
 */
export function drawingContextsToDelete(existingRemoteKeys: string[], local: DrawingMap): string[] {
  return existingRemoteKeys.filter((key) => key in local && (local[key] ?? []).length === 0);
}

/** Layout rows whose `saved_at` is newer than the last push. */
export function buildLayoutRows(userId: string, layouts: Array<{ id: string; name: string; savedAt: string; config: unknown }>): Record<string, unknown>[] {
  return layouts.map((l) => ({
    id: l.id,
    user_id: userId,
    name: l.name.slice(0, 80),
    data: l.config,
    saved_at: l.savedAt,
    created_at: l.savedAt,
    updated_at: l.savedAt,
  }));
}

/** Ids of remote layouts that no longer exist locally and should be deleted. */
export function layoutIdsToDelete(localLayouts: Array<{ id: string }>, remoteIds: string[]): string[] {
  const local = new Set(localLayouts.map((l) => l.id));
  return remoteIds.filter((id) => !local.has(id));
}
