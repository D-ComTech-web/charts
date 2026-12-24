import type { AssetClass } from "../types";

export interface MarketStatus {
  /** Whether the regular market session is open at the given time. */
  open: boolean;
  /** Short human-readable session label. */
  session: string;
  note: string;
  /** ISO time of the check. */
  checkedAt: string;
}

function zonedParts(date: Date, timeZone: string): { weekday: string; hour: number; minute: number } {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const parts = fmt.formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  const hourRaw = Number(get("hour"));
  return { weekday: get("weekday"), hour: hourRaw === 24 ? 0 : hourRaw, minute: Number(get("minute")) };
}

/**
 * Coarse market-session status by asset class. Provider/exchange state is authoritative;
 * this is used for diagnostics and to explain why a market may not be printing new bars.
 */
export function marketStatusFor(assetClass: AssetClass, at: Date = new Date()): MarketStatus {
  const checkedAt = at.toISOString();
  const day = at.getUTCDay(); // 0 Sun .. 6 Sat
  const minutesUtc = at.getUTCHours() * 60 + at.getUTCMinutes();

  if (assetClass === "crypto" || assetClass === "synthetic") {
    return {
      open: true,
      session: assetClass === "synthetic" ? "Deriv synthetic · 24/7" : "Crypto · 24/7",
      note: assetClass === "synthetic" ? "Synthetic indices quote continuously." : "Spot crypto trades continuously.",
      checkedAt,
    };
  }

  if (assetClass === "forex") {
    // Forex opens Sunday 22:00 UTC and closes Friday 22:00 UTC.
    const closedWeekend =
      day === 6 || (day === 5 && minutesUtc >= 22 * 60) || (day === 0 && minutesUtc < 22 * 60);
    return {
      open: !closedWeekend,
      session: closedWeekend ? "Forex closed (weekend)" : "Forex session · Sun 22:00 – Fri 22:00 UTC",
      note: "Forex trades 24/5. Holiday schedules are not tracked here.",
      checkedAt,
    };
  }

  if (assetClass === "stocks" || assetClass === "indices") {
    // US regular session 09:30–16:00 America/New_York, Mon–Fri.
    const ny = zonedParts(at, "America/New_York");
    const isWeekday = !["Sat", "Sun"].includes(ny.weekday);
    const sessionMinutes = ny.hour * 60 + ny.minute;
    const open = isWeekday && sessionMinutes >= 9 * 60 + 30 && sessionMinutes < 16 * 60;
    return {
      open,
      session: open ? "US regular session" : isWeekday ? "US pre/post or closed" : "US market closed (weekday only)",
      note: "Approximate US equity/index hours (09:30–16:00 New York). Other exchanges and holidays are not tracked here.",
      checkedAt,
    };
  }

  // Commodities / futures: approximate CME Globex schedule (Sun 22:00 UTC – Fri 21:00 UTC, daily break 21:00–22:00 UTC).
  const weekend = day === 6 || (day === 5 && minutesUtc >= 21 * 60) || (day === 0 && minutesUtc < 22 * 60);
  const dailyBreak = minutesUtc >= 21 * 60 && minutesUtc < 22 * 60;
  const open = !weekend && !dailyBreak;
  return {
    open,
    session: open ? "Futures · approximate session" : weekend ? "Futures closed (weekend)" : "Futures daily break",
    note: "Approximate futures hours; exchange holiday schedules are not tracked here.",
    checkedAt,
  };
}
