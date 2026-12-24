"use client";

import { cls } from "@/lib/format";
import { CONNECTION_STATE_LABEL, providerInfo, type ConnectionState, type ProviderId } from "@/lib/types";

export function statusDotClass(state: ConnectionState): string {
  if (state === "live") return "bg-up";
  if (state === "delayed" || state === "stale" || state === "degraded") return "bg-warn";
  if (state === "demo") return "bg-purple";
  if (state === "offline" || state === "not_configured") return "bg-down";
  if (state === "connecting" || state === "reconnecting") return "bg-accent animate-pulse";
  return "bg-faint";
}

export function statusTextClass(state: ConnectionState): string {
  if (state === "live") return "text-up";
  if (state === "delayed" || state === "stale" || state === "degraded") return "text-warn";
  if (state === "demo") return "text-purple";
  if (state === "offline" || state === "not_configured") return "text-down";
  if (state === "connecting" || state === "reconnecting") return "text-accent";
  return "text-muted";
}

export function formatFeedTime(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return "";
  const d = new Date(ms);
  const now = new Date();
  const sameDay = d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
  const time = d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
  if (sameDay) return time;
  return `${d.toLocaleDateString(undefined, { month: "short", day: "numeric" })} ${time}`;
}

export interface MarketStatusBadgeProps {
  state: ConnectionState;
  provider?: ProviderId;
  providerLabel?: string;
  lastUpdate?: number | null;
  note?: string | null;
  compact?: boolean;
  showTime?: boolean;
  className?: string;
}

/**
 * Market-data status chip. Polling, delayed and sample feeds are never labelled LIVE.
 * Shows the feed state, provider and last-update timestamp.
 */
export function MarketStatusBadge({ state, provider, providerLabel, lastUpdate, note, compact, showTime = true, className }: MarketStatusBadgeProps) {
  const label = CONNECTION_STATE_LABEL[state];
  const source = providerLabel ?? (provider ? providerInfo(provider).label : undefined);
  const time = formatFeedTime(lastUpdate);
  const titleParts = [`${label}${source ? ` · ${source}` : ""}`];
  if (time) titleParts.push(`Last update ${time}`);
  if (note) titleParts.push(note);
  return (
    <span
      role="status"
      aria-live="polite"
      title={titleParts.join(" — ")}
      data-market-state={state}
      className={cls(
        "inline-flex min-w-0 items-center gap-1 whitespace-nowrap font-medium",
        compact ? "text-[10px]" : "text-[11px]",
        statusTextClass(state),
        className,
      )}
    >
      <span className={cls("inline-block h-1.5 w-1.5 shrink-0 rounded-full", statusDotClass(state))} aria-hidden="true" />
      <span className="font-semibold tracking-wide">{label}</span>
      {source ? <span className="truncate font-normal text-muted">· {source}</span> : null}
      {showTime && time ? <span className="tabular hidden font-normal text-faint sm:inline">· {time}</span> : null}
    </span>
  );
}
