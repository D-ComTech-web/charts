import type { Candle } from "@/lib/types";

export type TickKind = "year" | "month" | "day" | "time" | "seconds";

export interface SessionMarker {
  time: number;
  label: string;
}

function resolveZone(timeZone: string): string | undefined {
  if (!timeZone || timeZone === "local") return undefined;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone }).format(0);
    return timeZone;
  } catch {
    return undefined;
  }
}

export function formatZoned(epochSeconds: number, timeZone: string, options: Intl.DateTimeFormatOptions): string {
  const date = new Date(epochSeconds * 1000);
  const zone = resolveZone(timeZone);
  try {
    return new Intl.DateTimeFormat("en-US", { ...options, ...(zone ? { timeZone: zone } : {}) }).format(date);
  } catch {
    return date.toLocaleString("en-US", options);
  }
}

/** Crosshair / axis readout for a bar timestamp in the configured time zone. */
export function formatCrosshairTime(epochSeconds: number, timeZone: string, intraday: boolean): string {
  if (intraday) {
    return formatZoned(epochSeconds, timeZone, { month: "short", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false });
  }
  return formatZoned(epochSeconds, timeZone, { year: "numeric", month: "short", day: "2-digit" });
}

/** Time-scale tick label for a bar timestamp in the configured time zone. */
export function formatTickLabel(epochSeconds: number, timeZone: string, intraday: boolean, kind: TickKind): string {
  if (kind === "year") return formatZoned(epochSeconds, timeZone, { year: "numeric" });
  if (kind === "month") return formatZoned(epochSeconds, timeZone, { month: "short" });
  if (kind === "day") return formatZoned(epochSeconds, timeZone, { day: "2-digit" });
  if (kind === "seconds") {
    return formatZoned(epochSeconds, timeZone, { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
  }
  if (intraday) return formatZoned(epochSeconds, timeZone, { hour: "2-digit", minute: "2-digit", hour12: false });
  return formatZoned(epochSeconds, timeZone, { month: "short", day: "2-digit" });
}

/** Calendar-day key (YYYY-MM-DD) used to detect session boundaries. */
export function sessionKey(epochSeconds: number, timeZone: string): string {
  const zone = resolveZone(timeZone);
  if (!zone) {
    const d = new Date(epochSeconds * 1000);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(epochSeconds * 1000));
  } catch {
    const d = new Date(epochSeconds * 1000);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }
}

/** First bar of every calendar day (session start) with a short date label. */
export function sessionMarkers(candles: Candle[], timeZone: string): SessionMarker[] {
  const markers: SessionMarker[] = [];
  let prev = "";
  for (const c of candles) {
    const key = sessionKey(c.time, timeZone);
    if (key === prev) continue;
    prev = key;
    if (markers.length === 0) {
      // Still emit the first session so the left edge is labelled consistently.
      markers.push({ time: c.time, label: formatZoned(c.time, timeZone, { month: "short", day: "numeric" }) });
      continue;
    }
    markers.push({ time: c.time, label: formatZoned(c.time, timeZone, { month: "short", day: "numeric" }) });
  }
  return markers;
}
