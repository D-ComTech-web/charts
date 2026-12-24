import type { Candle, Timeframe } from "../types";
import { timeframeSeconds } from "../types";

export interface AggregateOptions {
  /** IANA timezone used to align buckets (e.g. "America/New_York"). Omit for UTC epoch alignment. */
  timezone?: string;
  /** Session open offset in minutes from local midnight (timezone-aware) or UTC midnight. */
  sessionOpenMinutes?: number;
}

interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

function zonedParts(epochSec: number, timeZone: string): ZonedParts {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
  const parts = fmt.formatToParts(new Date(epochSec * 1000));
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const hour = get("hour");
  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour: hour === 24 ? 0 : hour,
    minute: get("minute"),
    second: get("second"),
  };
}

/** Offset (seconds) such that localWallClock = utc + offset for the given IANA timezone. */
export function timezoneOffsetSeconds(epochSec: number, timeZone: string = "UTC"): number {
  if (timeZone === "UTC" || timeZone === "Etc/UTC") return 0;
  const p = zonedParts(epochSec, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) / 1000;
  return Math.round(asUtc - Math.floor(epochSec));
}

/** Epoch seconds of local midnight for a calendar date in a timezone. */
export function zonedDateStartEpoch(year: number, month: number, day: number, timeZone: string = "UTC"): number {
  const guess = Date.UTC(year, month - 1, day, 0, 0, 0) / 1000;
  if (timeZone === "UTC" || timeZone === "Etc/UTC") return guess;
  const off1 = timezoneOffsetSeconds(guess, timeZone);
  const guess2 = guess - off1;
  const off2 = timezoneOffsetSeconds(guess2, timeZone);
  return off2 === off1 ? guess2 : guess - off2;
}

function dateFromDayNumber(dayNumber: number): { year: number; month: number; day: number } {
  const d = new Date(dayNumber * 86400 * 1000);
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
}

type CalendarUnit = "week" | "month";

function bucketStart(epochSec: number, bucketSeconds: number, options: AggregateOptions, calendar?: CalendarUnit): number {
  const tz = options.timezone ?? "UTC";
  const sessionOffsetSec = (options.sessionOpenMinutes ?? 0) * 60;

  if (calendar) {
    const p = zonedParts(epochSec, tz);
    const localDay = Math.floor(Date.UTC(p.year, p.month - 1, p.day) / (86400 * 1000));
    if (calendar === "month") {
      return zonedDateStartEpoch(p.year, p.month, 1, tz) + sessionOffsetSec;
    }
    // Week starting Monday in the local calendar.
    const weekday = new Date(localDay * 86400 * 1000).getUTCDay(); // 0 Sun .. 6 Sat
    const daysSinceMonday = (weekday + 6) % 7;
    const monday = dateFromDayNumber(localDay - daysSinceMonday);
    return zonedDateStartEpoch(monday.year, monday.month, monday.day, tz) + sessionOffsetSec;
  }

  if (tz === "UTC" || tz === "Etc/UTC") {
    return Math.floor((epochSec - sessionOffsetSec) / bucketSeconds) * bucketSeconds + sessionOffsetSec;
  }

  if (bucketSeconds >= 86400 && bucketSeconds % 86400 === 0) {
    const p = zonedParts(epochSec, tz);
    const localDay = Math.floor(Date.UTC(p.year, p.month - 1, p.day) / (86400 * 1000));
    const sessionDays = Math.floor(sessionOffsetSec / 86400);
    const bucketDays = bucketSeconds / 86400;
    const alignedDay = Math.floor((localDay - sessionDays) / bucketDays) * bucketDays + sessionDays;
    const date = dateFromDayNumber(alignedDay);
    return zonedDateStartEpoch(date.year, date.month, date.day, tz) + sessionOffsetSec;
  }

  const offset = timezoneOffsetSeconds(epochSec, tz);
  const localSec = epochSec + offset;
  const alignedLocal = Math.floor((localSec - sessionOffsetSec) / bucketSeconds) * bucketSeconds + sessionOffsetSec;
  const guess = alignedLocal - offset;
  const startOffset = timezoneOffsetSeconds(guess, tz);
  return alignedLocal - startOffset;
}

function aggregateGrouped(candles: Candle[], startFor: (c: Candle) => number): Candle[] {
  const out: Candle[] = [];
  let cur: Candle | null = null;
  let curBucket: number | null = null;
  let volumeAvailable = true;
  let source: Candle | null = null;

  const flush = () => {
    if (!cur) return;
    cur.volumeAvailable = volumeAvailable;
    if (source?.source) cur.source = source.source;
    if (source?.delayed) cur.delayed = true;
    if (source?.synthetic) cur.synthetic = true;
    out.push(cur);
  };

  for (const c of candles) {
    const b = startFor(c);
    if (!cur || b !== curBucket) {
      flush();
      curBucket = b;
      source = c;
      volumeAvailable = c.volumeAvailable !== false;
      cur = {
        time: b,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
        volume: c.volumeAvailable === false ? 0 : c.volume,
        closed: c.closed,
        updatedAt: c.updatedAt,
      };
    } else {
      cur.high = Math.max(cur.high, c.high);
      cur.low = Math.min(cur.low, c.low);
      cur.close = c.close;
      if (c.volumeAvailable === false) volumeAvailable = false;
      cur.volume += c.volumeAvailable === false ? 0 : c.volume;
      cur.closed = c.closed;
      if (c.updatedAt !== undefined) cur.updatedAt = Math.max(cur.updatedAt ?? 0, c.updatedAt);
    }
  }
  flush();
  return out;
}

/** Aggregate lower-timeframe candles into a larger bucket size. */
export function aggregateCandles(candles: Candle[], bucketSeconds: number, options: AggregateOptions = {}): Candle[] {
  if (bucketSeconds <= 0 || candles.length === 0) return [];
  return aggregateGrouped(candles, (c) => bucketStart(c.time, bucketSeconds, options));
}

/** Aggregate candles into calendar weeks (Monday start) or calendar months in a timezone. */
export function aggregateCalendar(candles: Candle[], unit: CalendarUnit, timezone: string = "UTC"): Candle[] {
  if (candles.length === 0) return [];
  const bucketSeconds = unit === "week" ? 7 * 86400 : 30 * 86400;
  return aggregateGrouped(candles, (c) => bucketStart(c.time, bucketSeconds, { timezone }, unit));
}

/** Aggregate source-timeframe candles up to a larger target timeframe (calendar-aware for 1W/1M). */
export function aggregateForTimeframe(
  candles: Candle[],
  source: Timeframe,
  target: Timeframe,
  options: AggregateOptions = {},
): Candle[] {
  const srcSec = timeframeSeconds(source);
  const dstSec = timeframeSeconds(target);
  if (dstSec <= srcSec || candles.length === 0) return candles;
  if (target === "1w") return aggregateCalendar(candles, "week", options.timezone ?? "UTC");
  if (target === "1M") return aggregateCalendar(candles, "month", options.timezone ?? "UTC");
  return aggregateCandles(candles, dstSec, options);
}
