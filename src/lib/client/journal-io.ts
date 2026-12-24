"use client";

import type { JournalTrade, TradeDirection, TradeStatus } from "@/lib/performance";
import type { ProviderId } from "@/lib/types";

export type ImportedTrade = Omit<JournalTrade, "id" | "createdAt" | "updatedAt"> & { id?: string };

const CSV_COLUMNS: Array<{ key: keyof JournalTrade; label: string }> = [
  { key: "id", label: "id" },
  { key: "symbol", label: "symbol" },
  { key: "provider", label: "provider" },
  { key: "direction", label: "direction" },
  { key: "status", label: "status" },
  { key: "entryPrice", label: "entry_price" },
  { key: "exitPrice", label: "exit_price" },
  { key: "stopLoss", label: "stop_loss" },
  { key: "takeProfit", label: "take_profit" },
  { key: "size", label: "size" },
  { key: "fees", label: "fees" },
  { key: "pnl", label: "pnl" },
  { key: "rrPlanned", label: "rr_planned" },
  { key: "rrRealized", label: "rr_realized" },
  { key: "timeframe", label: "timeframe" },
  { key: "strategy", label: "strategy" },
  { key: "setup", label: "setup" },
  { key: "emotions", label: "emotions" },
  { key: "tags", label: "tags" },
  { key: "openedAt", label: "opened_at" },
  { key: "closedAt", label: "closed_at" },
  { key: "notes", label: "notes" },
  { key: "executionNotes", label: "execution_notes" },
];

function csvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  const s = Array.isArray(value) ? value.join("|") : typeof value === "string" ? value : String(value);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/**
 * CSV export intentionally omits the screenshot payload (which can be large) and
 * instead leaves a marker column so you know which rows had an attachment.
 */
export function tradesToCsv(trades: JournalTrade[]): string {
  const header = [...CSV_COLUMNS.map((c) => c.label), "has_screenshot"];
  const lines = [header.join(",")];
  for (const t of trades) {
    const cells = CSV_COLUMNS.map((c) => csvCell(t[c.key]));
    cells.push(t.screenshotUrl ? "yes" : "");
    lines.push(cells.join(","));
  }
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}

function num(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

function str(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

function parseDate(v: unknown, fallback: string): string {
  if (typeof v !== "string" && typeof v !== "number") return fallback;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? fallback : d.toISOString();
}

function parseTags(v: unknown): string[] {
  if (Array.isArray(v)) return [...new Set(v.map((x) => String(x).trim()).filter(Boolean))].slice(0, 12);
  if (typeof v === "string") {
    return [...new Set(v.split(/[|,]/).map((x) => x.trim()).filter(Boolean))].slice(0, 12);
  }
  return [];
}

/**
 * Accepts either the raw JSON export array or a Vantick backup file ({ trades: [...] }).
 * Rows without a symbol/direction/positive entry price/size are skipped and counted.
 * P&L and R:R are re-derived from prices by the journal store so imported numbers stay consistent.
 */
export function parseJournalImport(text: string): { ok: true; trades: ImportedTrade[]; skipped: number } | { ok: false; error: string } {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: "The file is not valid JSON. Export a journal JSON file from Vantick or import a full backup." };
  }
  const list = Array.isArray(raw)
    ? raw
    : raw && typeof raw === "object" && Array.isArray((raw as { trades?: unknown }).trades)
      ? (raw as { trades: unknown[] }).trades
      : null;
  if (!list) return { ok: false, error: "Expected a JSON array of trades or a { \"trades\": [...] } object." };
  if (list.length > 5000) return { ok: false, error: "Too many trades in one import (limit 5000)." };

  const now = new Date().toISOString();
  const trades: ImportedTrade[] = [];
  let skipped = 0;
  for (const item of list) {
    if (!item || typeof item !== "object") {
      skipped++;
      continue;
    }
    const r = item as Record<string, unknown>;
    const symbol = str(r.symbol).toUpperCase();
    const direction = str(r.direction).toLowerCase();
    const entryPrice = num(r.entryPrice);
    const size = num(r.size);
    if (!symbol || (direction !== "long" && direction !== "short") || entryPrice === null || entryPrice <= 0 || size === null || size <= 0) {
      skipped++;
      continue;
    }
    let status: TradeStatus = str(r.status).toLowerCase() === "closed" ? "closed" : "open";
    let exitPrice = num(r.exitPrice);
    if (status === "closed" && (exitPrice === null || exitPrice <= 0)) {
      // A "closed" record without an exit price cannot produce a P&L; keep it open instead of inventing one.
      status = "open";
      exitPrice = null;
    }
    if (status === "open") exitPrice = null;
    const openedAt = parseDate(r.openedAt, now);
    const closedAt = status === "closed" ? parseDate(r.closedAt, openedAt) : null;
    const stop = num(r.stopLoss);
    const target = num(r.takeProfit);
    const fees = num(r.fees);
    const providerRaw = str(r.provider);
    const provider = providerRaw === "binance" || providerRaw === "yahoo" || providerRaw === "demo" ? (providerRaw as ProviderId) : undefined;
    const id = str(r.id) || undefined;
    trades.push({
      id,
      symbol,
      provider,
      direction: direction as TradeDirection,
      entryPrice,
      exitPrice,
      stopLoss: stop !== null && stop > 0 ? stop : null,
      takeProfit: target !== null && target > 0 ? target : null,
      size,
      fees: fees !== null && fees >= 0 ? fees : 0,
      timeframe: str(r.timeframe) || undefined,
      strategy: str(r.strategy) || undefined,
      setup: str(r.setup) || undefined,
      emotions: str(r.emotions) || undefined,
      tags: parseTags(r.tags),
      openedAt,
      closedAt,
      status,
      notes: str(r.notes) || undefined,
      executionNotes: str(r.executionNotes) || undefined,
      screenshotUrl: typeof r.screenshotUrl === "string" && r.screenshotUrl.trim() ? r.screenshotUrl.trim() : null,
      pnl: null,
      rrPlanned: null,
      rrRealized: null,
    });
  }
  return { ok: true, trades, skipped };
}

export function journalExportStamp(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
}
