import { nextBarClose } from "./live";
import type { Candle, Timeframe } from "./types";
import { timeframeSeconds } from "./types";

export interface TimeDisplayOptions {
  timeZone: "utc" | "local";
  hourFormat: "12" | "24";
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function parts(epochSec: number, timeZone: TimeDisplayOptions["timeZone"]) {
  const d = new Date(epochSec * 1000);
  const utc = timeZone === "utc";
  return {
    year: utc ? d.getUTCFullYear() : d.getFullYear(),
    month: utc ? d.getUTCMonth() : d.getMonth(),
    day: utc ? d.getUTCDate() : d.getDate(),
    hours: utc ? d.getUTCHours() : d.getHours(),
    minutes: utc ? d.getUTCMinutes() : d.getMinutes(),
    seconds: utc ? d.getUTCSeconds() : d.getSeconds(),
  };
}

const pad = (n: number) => String(n).padStart(2, "0");

export function formatChartTime(epochSec: number, opts: TimeDisplayOptions & { seconds?: boolean }): string {
  const p = parts(epochSec, opts.timeZone);
  if (opts.hourFormat === "12") {
    const suffix = p.hours >= 12 ? "PM" : "AM";
    const h12 = p.hours % 12 === 0 ? 12 : p.hours % 12;
    return opts.seconds ? `${h12}:${pad(p.minutes)}:${pad(p.seconds)} ${suffix}` : `${h12}:${pad(p.minutes)} ${suffix}`;
  }
  return opts.seconds ? `${pad(p.hours)}:${pad(p.minutes)}:${pad(p.seconds)}` : `${pad(p.hours)}:${pad(p.minutes)}`;
}

export function formatChartDate(epochSec: number, opts: TimeDisplayOptions): string {
  const p = parts(epochSec, opts.timeZone);
  return `${MONTHS[p.month]} ${p.day} ${p.year}`;
}

/** Tick-mark label for the chart time axis (tickMarkType follows lightweight-charts' enum). */
export function formatTickMark(epochSec: number, tickMarkType: number, opts: TimeDisplayOptions): string {
  const p = parts(epochSec, opts.timeZone);
  if (tickMarkType === 0) return String(p.year);
  if (tickMarkType === 1) return MONTHS[p.month]!;
  if (tickMarkType === 2) return String(p.day);
  if (tickMarkType === 4) return formatChartTime(epochSec, { ...opts, seconds: true });
  if (tickMarkType === 3) return formatChartTime(epochSec, opts);
  return `${p.day} ${MONTHS[p.month]}`;
}

export function formatCrosshairTime(epochSec: number, intraday: boolean, opts: TimeDisplayOptions): string {
  const p = parts(epochSec, opts.timeZone);
  const date = `${MONTHS[p.month]} ${p.day} ${p.year}`;
  return intraday ? `${date} ${formatChartTime(epochSec, opts)}` : date;
}

/** Clock text for the chart status bar; `epochMs` is milliseconds since the epoch. */
export function formatChartClock(epochMs: number, opts: TimeDisplayOptions): string {
  return formatChartTime(Math.floor(epochMs / 1000), { ...opts, seconds: true });
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** SLK-style data-window date: "Thu, 24 Dec '26". */
export function formatDataWindowDate(epochSec: number, opts: TimeDisplayOptions): string {
  const p = parts(epochSec, opts.timeZone);
  const d = new Date(epochSec * 1000);
  const weekday = WEEKDAYS[opts.timeZone === "utc" ? d.getUTCDay() : d.getDay()] ?? "";
  const yy = String(p.year).slice(-2);
  return `${weekday}, ${pad(p.day)} ${MONTHS[p.month]} '${yy}`;
}

/** SLK-style data-window time: "8:00 AM UTC" or "08:00 Local". */
export function formatDataWindowTime(epochSec: number, opts: TimeDisplayOptions): string {
  const zone = opts.timeZone === "utc" ? "UTC" : "Local";
  return `${formatChartTime(epochSec, opts)} ${zone}`;
}

export interface SessionBreak {
  /** Timestamp of the first candle in the new session. */
  time: number;
  prevTime: number;
}

/**
 * Finds gaps between candles that exceed the expected next bar open (weekends, overnight sessions,
 * holidays). Continuous 24/7 feeds yield an empty list. Calendar month boundaries are not gaps.
 */
export function findSessionBreaks(candles: Candle[], timeframe: Timeframe): SessionBreak[] {
  if (candles.length < 2) return [];
  const sec = timeframeSeconds(timeframe);
  const tolerance = Math.max(60, sec * 0.25);
  const out: SessionBreak[] = [];
  for (let i = 1; i < candles.length; i++) {
    const prev = candles[i - 1]!;
    const cur = candles[i]!;
    const expected = nextBarClose(timeframe, prev.time);
    if (cur.time > expected + tolerance) out.push({ time: cur.time, prevTime: prev.time });
  }
  return out.slice(-240);
}
