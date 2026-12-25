import { describe, expect, it } from "vitest";
import {
  calendarClock,
  calendarDayHeading,
  calendarRangeLabel,
  currencyFocusLabel,
  currenciesForSymbol,
  eventPassesFilter,
  groupCalendarEvents,
  parseForexFactoryFeed,
  type CalendarEvent,
} from "./economic-calendar";

const NOW = Date.UTC(2026, 11, 24, 19, 25); // Thu 24 Dec 2026, 7:25 PM UTC

function ev(partial: Partial<CalendarEvent> & Pick<CalendarEvent, "id" | "time">): CalendarEvent {
  return {
    title: "Event",
    currency: "USD",
    impact: "high",
    forecast: null,
    previous: null,
    ...partial,
  };
}

describe("parseForexFactoryFeed", () => {
  it("normalises the Forex Factory weekly payload and converts ET offsets to UTC", () => {
    const events = parseForexFactoryFeed([
      { title: "Core PCE Price Index m/m", country: "USD", date: "2026-12-23T13:30:00-05:00", impact: "High", forecast: "0.2%", previous: "0.3%" },
      { title: "German Bank Holiday", country: "EUR", date: "2026-12-24T07:02:00-05:00", impact: "Holiday", forecast: "", previous: "" },
      { title: "Factory Orders", country: "USD", date: "2026-12-24T10:00:00-05:00", impact: "Non-Economic", forecast: "", previous: "" },
      { title: "", country: "USD", date: "2026-12-24T10:00:00-05:00", impact: "High" },
      { title: "Bad date", country: "USD", date: "not-a-date", impact: "High" },
      "junk",
    ]);
    expect(events).toHaveLength(3);
    expect(events[0]).toMatchObject({ title: "Core PCE Price Index m/m", currency: "USD", impact: "high", forecast: "0.2%", previous: "0.3%" });
    expect(new Date(events[0]!.time).toISOString()).toBe("2026-12-23T18:30:00.000Z");
    expect(events[1]).toMatchObject({ title: "German Bank Holiday", impact: "holiday", forecast: null, previous: null });
    expect(events[2]).toMatchObject({ title: "Factory Orders", impact: "low" });
    expect(events.every((e, i) => i === 0 || events[i - 1]!.time <= e.time)).toBe(true);
  });

  it("drops exact duplicates and non-array input", () => {
    const row = { title: "GDP m/m", country: "CAD", date: "2026-12-23T08:30:00-05:00", impact: "Medium" };
    expect(parseForexFactoryFeed([row, { ...row }])).toHaveLength(1);
    expect(parseForexFactoryFeed({ events: [] })).toEqual([]);
  });
});

describe("filters", () => {
  it("keeps holidays visible in every filter and low-impact prints only in All", () => {
    const holiday = ev({ id: "h", time: NOW, impact: "holiday" });
    const high = ev({ id: "hi", time: NOW, impact: "high" });
    const medium = ev({ id: "m", time: NOW, impact: "medium" });
    const low = ev({ id: "l", time: NOW, impact: "low" });
    expect([holiday, high, medium, low].filter((e) => eventPassesFilter(e, "high"))).toEqual([holiday, high]);
    expect([holiday, high, medium, low].filter((e) => eventPassesFilter(e, "high_medium"))).toEqual([holiday, high, medium]);
    expect([holiday, high, medium, low].filter((e) => eventPassesFilter(e, "all"))).toHaveLength(4);
  });
});

describe("symbol currencies", () => {
  it("derives the calendar focus currencies from the chart symbol", () => {
    expect(currenciesForSymbol("EURUSD")).toEqual(["EUR", "USD"]);
    expect(currenciesForSymbol("EURUSD=X")).toEqual(["EUR", "USD"]);
    expect(currenciesForSymbol("BTC-USD")).toEqual(["USD"]);
    expect(currenciesForSymbol("USDJPY")).toEqual(["USD", "JPY"]);
    expect(currenciesForSymbol("XAUUSD")).toEqual(["USD"]);
    expect(currenciesForSymbol("US30")).toEqual(["USD"]);
    expect(currenciesForSymbol("GER40")).toEqual(["EUR"]);
    expect(currenciesForSymbol("BTCUSDT")).toEqual([]);
  });

  it("formats the focus checkbox label", () => {
    expect(currencyFocusLabel(["EUR", "USD"])).toBe("Only EUR and USD");
    expect(currencyFocusLabel(["USD"])).toBe("Only USD");
    expect(currencyFocusLabel([])).toBeNull();
  });
});

describe("formatting (UTC)", () => {
  it("formats clock, day headings and range", () => {
    expect(calendarClock(Date.UTC(2026, 11, 24, 23, 30))).toBe("11:30 PM");
    expect(calendarClock(Date.UTC(2026, 11, 24, 7, 2))).toBe("7:02 AM");
    expect(calendarDayHeading(Date.UTC(2026, 11, 24, 9), NOW)).toEqual({ heading: "Today · Thu 24 Dec", relative: "today" });
    expect(calendarDayHeading(Date.UTC(2026, 11, 25, 9), NOW)).toEqual({ heading: "Tomorrow · Fri 25 Dec", relative: "tomorrow" });
    expect(calendarDayHeading(Date.UTC(2026, 11, 23, 9), NOW)).toEqual({ heading: "Yesterday · Wed 23 Dec", relative: "yesterday" });
    expect(calendarDayHeading(Date.UTC(2026, 11, 22, 9), NOW)).toEqual({ heading: "Tue 22 Dec", relative: "earlier" });
    expect(
      calendarRangeLabel([
        ev({ id: "a", time: Date.UTC(2026, 11, 21, 8) }),
        ev({ id: "b", time: Date.UTC(2026, 11, 25, 8) }),
      ]),
    ).toBe("21 – 25 Dec");
    expect(
      calendarRangeLabel([
        ev({ id: "a", time: Date.UTC(2026, 10, 30, 8) }),
        ev({ id: "b", time: Date.UTC(2026, 11, 4, 8) }),
      ]),
    ).toBe("30 Nov – 4 Dec");
  });
});

describe("groupCalendarEvents", () => {
  const events: CalendarEvent[] = [
    ev({ id: "past-wed", time: Date.UTC(2026, 11, 23, 13, 30), currency: "USD" }),
    ev({ id: "past-tue", time: Date.UTC(2026, 11, 22, 15, 0), currency: "USD" }),
    ev({ id: "today-past", time: Date.UTC(2026, 11, 24, 3, 44), currency: "JPY", impact: "medium" }),
    ev({ id: "today-next", time: Date.UTC(2026, 11, 24, 23, 30), currency: "JPY", impact: "high" }),
    ev({ id: "today-low", time: Date.UTC(2026, 11, 24, 20, 0), currency: "USD", impact: "low" }),
    ev({ id: "today-eur", time: Date.UTC(2026, 11, 24, 9, 0), currency: "EUR", impact: "high" }),
    ev({ id: "tomorrow", time: Date.UTC(2026, 11, 25, 8, 0), currency: "GBP", impact: "holiday" }),
  ];

  it("splits into today+upcoming ascending and earlier days newest first", () => {
    const groups = groupCalendarEvents(events, NOW, { filter: "high_medium" });
    expect(groups.live.map((g) => g.dayKey)).toEqual(["2026-12-24", "2026-12-25"]);
    expect(groups.live[0]!.heading).toBe("Today · Thu 24 Dec");
    expect(groups.live[0]!.events.map((e) => e.id)).toEqual(["today-past", "today-eur", "today-next"]);
    expect(groups.live[1]!.relative).toBe("tomorrow");
    expect(groups.earlier.map((g) => g.dayKey)).toEqual(["2026-12-23", "2026-12-22"]);
  });

  it("applies the currency focus and the impact filter together", () => {
    const groups = groupCalendarEvents(events, NOW, { filter: "high_medium", currencies: ["EUR", "USD"] });
    expect(groups.live[0]!.events.map((e) => e.id)).toEqual(["today-eur"]);
    expect(groups.earlier.map((g) => g.events.map((e) => e.id))).toEqual([["past-wed"], ["past-tue"]]);
    const all = groupCalendarEvents(events, NOW, { filter: "all", currencies: ["EUR", "USD"] });
    expect(all.live[0]!.events.map((e) => e.id)).toEqual(["today-eur", "today-low"]);
  });
});
