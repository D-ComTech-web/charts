/**
 * Economic calendar backed by the public Forex Factory weekly feed.
 * Pure parsing / filtering / formatting helpers live here so the chart's
 * News panel (SLK Radar parity) renders deterministic UTC output.
 */

export type CalendarImpact = "high" | "medium" | "low" | "holiday";

export type ImpactFilter = "high" | "high_medium" | "all";

export interface CalendarEvent {
  id: string;
  title: string;
  currency: string;
  /** Event time in Unix epoch milliseconds (UTC). */
  time: number;
  impact: CalendarImpact;
  forecast: string | null;
  previous: string | null;
}

export interface CalendarFeed {
  events: CalendarEvent[];
  source: "forex-factory";
  fetchedAt: number;
}

export interface CalendarDayGroup {
  dayKey: string;
  /** Midnight UTC of the day, in epoch milliseconds. */
  dayStart: number;
  /** "Today · Thu 24 Dec", "Tomorrow · Fri 25 Dec", "Tue 22 Dec". */
  heading: string;
  relative: "today" | "tomorrow" | "future" | "yesterday" | "earlier";
  events: CalendarEvent[];
}

export interface CalendarGroups {
  /** Today and upcoming days, ascending. */
  live: CalendarDayGroup[];
  /** Days before today, most recent first. */
  earlier: CalendarDayGroup[];
}

const FEED_URL = "https://nfs.faireconomy.media/ff_calendar_thisweek.json";
const DAY_MS = 86_400_000;
/** Reminder fires this long before an event. */
export const NEWS_REMINDER_LEAD_MS = 60 * 60_000;

const IMPACTS: Record<string, CalendarImpact> = {
  high: "high",
  medium: "medium",
  low: "low",
  holiday: "holiday",
};

const CURRENCY_CODES = [
  "USD", "EUR", "GBP", "JPY", "AUD", "NZD", "CAD", "CHF", "CNY", "HKD",
  "SGD", "NOK", "SEK", "DKK", "PLN", "MXN", "ZAR", "TRY", "INR", "KRW", "BRL",
];

/** Index / metal symbols whose calendar currency is implied by the instrument. */
const INSTRUMENT_CURRENCY: Record<string, string> = {
  US30: "USD",
  US500: "USD",
  SPX500: "USD",
  NAS100: "USD",
  USTEC: "USD",
  GER40: "EUR",
  DAX40: "EUR",
  UK100: "GBP",
  JP225: "JPY",
  HK50: "HKD",
  AUS200: "AUD",
};

function cleanText(value: unknown, max = 160): string {
  if (typeof value !== "string") return "";
  return value.replace(/\s+/g, " ").trim().slice(0, max);
}

/** Normalise the raw weekly feed, dropping malformed rows and exact duplicates. */
export function parseForexFactoryFeed(raw: unknown): CalendarEvent[] {
  if (!Array.isArray(raw)) return [];
  const out: CalendarEvent[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const title = cleanText(rec.title);
    const currency = cleanText(rec.country, 8).toUpperCase();
    const time = typeof rec.date === "string" ? Date.parse(rec.date) : Number.NaN;
    if (!title || !currency || !Number.isFinite(time)) continue;
    const impact = IMPACTS[cleanText(rec.impact).toLowerCase()] ?? "low";
    const id = `${time}|${currency}|${title}`;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({
      id,
      title,
      currency,
      time,
      impact,
      forecast: cleanText(rec.forecast, 32) || null,
      previous: cleanText(rec.previous, 32) || null,
    });
  }
  return out.sort((a, b) => a.time - b.time || a.currency.localeCompare(b.currency));
}

/** Fetch and normalise the current week's Forex Factory calendar. Throws when the feed is unreachable or empty. */
export async function fetchEconomicCalendar(): Promise<CalendarFeed> {
  const res = await fetch(FEED_URL, {
    headers: { Accept: "application/json", "User-Agent": "Vantick calendar proxy" },
    signal: AbortSignal.timeout(8_000),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Forex Factory calendar feed responded with HTTP ${res.status}.`);
  const events = parseForexFactoryFeed(await res.json());
  if (events.length === 0) throw new Error("Forex Factory calendar feed returned no events.");
  return { events, source: "forex-factory", fetchedAt: Date.now() };
}

/** Holidays stay visible in every filter; low-impact prints only in "All". */
export function eventPassesFilter(event: CalendarEvent, filter: ImpactFilter): boolean {
  if (event.impact === "holiday") return true;
  if (filter === "all") return true;
  if (filter === "high_medium") return event.impact === "high" || event.impact === "medium";
  return event.impact === "high";
}

/** Calendar currencies to focus for a symbol: EURUSD → ["EUR", "USD"], XAUUSD → ["USD"]. */
export function currenciesForSymbol(symbol: string): string[] {
  // Yahoo forex tickers carry a "=X" suffix (EURUSD=X) — strip it before reading base and quote.
  const s = symbol.toUpperCase().replace(/=X$/, "").replace(/[^A-Z0-9]/g, "");
  const implied = INSTRUMENT_CURRENCY[s];
  if (implied) return [implied];
  const base = s.length >= 6 ? CURRENCY_CODES.find((c) => s.startsWith(c)) : undefined;
  const quote = CURRENCY_CODES.find((c) => s.endsWith(c));
  const out: string[] = [];
  if (base) out.push(base);
  if (quote && !out.includes(quote)) out.push(quote);
  return out;
}

/** "Only EUR and USD" for the currency focus checkbox. */
export function currencyFocusLabel(currencies: string[]): string | null {
  if (currencies.length === 0) return null;
  if (currencies.length === 1) return `Only ${currencies[0]}`;
  return `Only ${currencies.slice(0, -1).join(", ")} and ${currencies[currencies.length - 1]}`;
}

export function calendarDayKey(ms: number): string {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

function dayStartMs(ms: number): number {
  return Date.parse(`${calendarDayKey(ms)}T00:00:00Z`);
}

function dayParts(ms: number): { weekday: string; day: string; month: string } {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" }).formatToParts(new Date(ms));
  const pick = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return { weekday: pick("weekday"), day: pick("day"), month: pick("month") };
}

function dayName(ms: number): string {
  const { weekday, day, month } = dayParts(ms);
  return `${weekday} ${day} ${month}`;
}

export function calendarDayHeading(ms: number, nowMs: number): { heading: string; relative: CalendarDayGroup["relative"] } {
  const diff = Math.round((dayStartMs(ms) - dayStartMs(nowMs)) / DAY_MS);
  const name = dayName(ms);
  if (diff === 0) return { heading: `Today · ${name}`, relative: "today" };
  if (diff === 1) return { heading: `Tomorrow · ${name}`, relative: "tomorrow" };
  if (diff === -1) return { heading: `Yesterday · ${name}`, relative: "yesterday" };
  return { heading: name, relative: diff > 1 ? "future" : "earlier" };
}

/** "11:30 PM" in UTC, matching the reference calendar (times always UTC). */
export function calendarClock(ms: number): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: "UTC", hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(ms));
}

/** Header range such as "21 – 25 Dec" (or "30 Nov – 4 Dec" across months). */
export function calendarRangeLabel(events: CalendarEvent[]): string {
  if (events.length === 0) return "";
  const times = events.map((e) => e.time);
  const min = Math.min(...times);
  const max = Math.max(...times);
  const a = dayParts(min);
  const b = dayParts(max);
  if (a.month === b.month) return a.day === b.day ? `${b.day} ${b.month}` : `${a.day} – ${b.day} ${b.month}`;
  return `${a.day} ${a.month} – ${b.day} ${b.month}`;
}

export function groupCalendarEvents(
  events: CalendarEvent[],
  nowMs: number,
  options: { filter: ImpactFilter; currencies?: string[] | null },
): CalendarGroups {
  const focus = options.currencies && options.currencies.length > 0 ? new Set(options.currencies) : null;
  const visible = events
    .filter((e) => eventPassesFilter(e, options.filter) && (!focus || focus.has(e.currency)))
    .sort((a, b) => a.time - b.time);
  const todayKey = calendarDayKey(nowMs);
  const live: CalendarDayGroup[] = [];
  const earlier: CalendarDayGroup[] = [];
  for (const event of visible) {
    const dayKey = calendarDayKey(event.time);
    const target = dayKey >= todayKey ? live : earlier;
    let group = target[target.length - 1];
    if (!group || group.dayKey !== dayKey) {
      const { heading, relative } = calendarDayHeading(event.time, nowMs);
      group = { dayKey, dayStart: dayStartMs(event.time), heading, relative, events: [] };
      target.push(group);
    }
    group.events.push(event);
  }
  earlier.reverse();
  return { live, earlier };
}
