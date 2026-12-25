"use client";

import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Bell, BellOff, CalendarDays, RefreshCw } from "lucide-react";
import { Button, EmptyState, Spinner } from "@/components/ui";
import { fetchCalendar } from "@/lib/client/api";
import { cls } from "@/lib/format";
import {
  calendarClock,
  currencyFocusLabel,
  currenciesForSymbol,
  groupCalendarEvents,
  type CalendarEvent,
  type CalendarFeed,
  type CalendarGroups,
  type CalendarImpact,
  type ImpactFilter,
} from "@/lib/market/economic-calendar";
import type { ChartSlot } from "@/store/chart";
import { useNewsReminders } from "@/store/news-reminders";

const FILTERS: Array<{ id: ImpactFilter; label: string }> = [
  { id: "high", label: "High" },
  { id: "high_medium", label: "High + medium" },
  { id: "all", label: "All" },
];

/** Shared with the side-panel header so it can show "News 21 – 25 Dec" like the reference. */
export function useCalendarFeed(enabled = true) {
  return useQuery<CalendarFeed, Error>({
    queryKey: ["calendar", "forex-factory"],
    queryFn: ({ signal }) => fetchCalendar(signal),
    staleTime: 10 * 60_000,
    refetchInterval: 15 * 60_000,
    refetchOnWindowFocus: false,
    retry: 1,
    enabled,
  });
}

function ImpactBars({ impact }: { impact: CalendarImpact }) {
  if (impact === "holiday") return null;
  const lit = impact === "high" ? 3 : impact === "medium" ? 2 : 1;
  const tone = impact === "high" ? "bg-down" : impact === "medium" ? "bg-warn" : "bg-faint";
  return (
    <span className="inline-flex h-4 shrink-0 items-end gap-[2px]" title={`${impact[0]!.toUpperCase()}${impact.slice(1)} impact`} aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <span key={i} className={cls("w-[3px] rounded-[1px]", i === 0 ? "h-1.5" : i === 1 ? "h-2.5" : "h-3.5", i < lit ? tone : "bg-line")} />
      ))}
    </span>
  );
}

function ReminderButton({ event, active, onToggle }: { event: CalendarEvent; active: boolean; onToggle: (event: CalendarEvent) => void }) {
  const title = active ? `Remove 60-minute reminder for ${event.title}` : `Remind me 60 minutes before ${event.title}`;
  return (
    <button
      type="button"
      onClick={() => onToggle(event)}
      title={title}
      aria-label={title}
      aria-pressed={active}
      className={cls(
        "focus-ring flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md transition-colors",
        active ? "text-accent hover:bg-accent/10" : "text-faint hover:bg-surface-2 hover:text-ink",
      )}
    >
      {active ? <Bell size={13} fill="currentColor" /> : <BellOff size={13} />}
    </button>
  );
}

function EventRow({
  event,
  nowMs,
  reminderOn,
  onToggleReminder,
}: {
  event: CalendarEvent;
  nowMs: number;
  reminderOn: boolean;
  onToggleReminder: (event: CalendarEvent) => void;
}) {
  const isHoliday = event.impact === "holiday";
  const hasNumbers = Boolean(event.forecast || event.previous);
  const upcoming = event.time > nowMs;
  return (
    <div className="group flex items-start gap-2 px-3 py-1.5 transition-colors hover:bg-surface-2/60">
      <span className="tabular w-[56px] shrink-0 pt-[3px] text-right text-[11px] leading-4 text-muted">{calendarClock(event.time)}</span>
      <span className="mt-[1px] w-[36px] shrink-0 rounded bg-surface-2 px-1 py-0.5 text-center text-[10px] font-semibold uppercase leading-4 text-muted">
        {event.currency}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[12px] leading-snug text-ink">{event.title}</p>
        {hasNumbers && !isHoliday ? (
          <p className="tabular mt-0.5 flex flex-wrap gap-x-2 text-[10.5px] leading-4 text-muted">
            <span>F: {event.forecast ?? "—"}</span>
            <span>P: {event.previous ?? "—"}</span>
          </p>
        ) : null}
      </div>
      {isHoliday ? (
        <span className="mt-[2px] shrink-0 text-[10.5px] leading-4 text-faint">Holiday</span>
      ) : (
        <span className="mt-[2px] flex shrink-0 items-center gap-1">
          <ImpactBars impact={event.impact} />
          {(event.impact === "high" || event.impact === "medium") && upcoming ? (
            <ReminderButton event={event} active={reminderOn} onToggle={onToggleReminder} />
          ) : null}
        </span>
      )}
    </div>
  );
}

function NowDivider({ nowMs }: { nowMs: number }) {
  return (
    <div className="flex items-center gap-1 px-3 py-0.5" aria-hidden="true">
      <span className="w-[56px] shrink-0" />
      <span className="rounded-full bg-accent px-2 py-0.5 text-[10px] font-semibold leading-4 text-accent-ink">Now {calendarClock(nowMs)}</span>
      <span className="h-px flex-1 bg-accent/50" />
    </div>
  );
}

function DayGroup({
  group,
  nowMs,
  reminderIds,
  onToggleReminder,
}: {
  group: CalendarGroups["live"][number];
  nowMs: number;
  reminderIds: Set<string>;
  onToggleReminder: (event: CalendarEvent) => void;
}) {
  const isToday = group.relative === "today";
  const firstUpcoming = isToday ? group.events.findIndex((e) => e.time >= nowMs) : -1;
  const nowIndex = firstUpcoming === -1 ? group.events.length : firstUpcoming;
  return (
    <section aria-label={group.heading}>
      <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-y border-line bg-surface-2/95 px-3 py-1.5 backdrop-blur">
        <span className="text-[11.5px] font-semibold text-ink">{group.heading}</span>
        <span className="text-[10.5px] text-muted">
          {group.events.length} {group.events.length === 1 ? "event" : "events"}
        </span>
      </div>
      {group.events.map((event, i) => (
        <div key={event.id}>
          {isToday && i === nowIndex ? <NowDivider nowMs={nowMs} /> : null}
          <EventRow event={event} nowMs={nowMs} reminderOn={reminderIds.has(event.id)} onToggleReminder={onToggleReminder} />
        </div>
      ))}
      {isToday && nowIndex === group.events.length ? <NowDivider nowMs={nowMs} /> : null}
    </section>
  );
}

/**
 * SLK Radar "News: the economic calendar" right-rail module.
 * Segmented impact filter, symbol-currency focus, Today / Tomorrow groups with a
 * live "Now" divider, the rest of the week under "Earlier this week", and a
 * 60-minute bell reminder on high / medium releases.
 */
export function NewsCalendarPanel({ slot }: { slot: ChartSlot }) {
  const [filter, setFilter] = useState<ImpactFilter>("high_medium");
  const currencies = useMemo(() => currenciesForSymbol(slot.symbol), [slot.symbol]);
  const [focusOnly, setFocusOnly] = useState(true);
  const [nowMs, setNowMs] = useState(0);
  const query = useCalendarFeed();
  const reminders = useNewsReminders((s) => s.reminders);
  const toggleReminder = useNewsReminders((s) => s.toggle);
  const reminderIds = useMemo(() => new Set(reminders.map((r) => r.eventId)), [reminders]);

  useEffect(() => {
    const tick = () => setNowMs(Date.now());
    tick();
    const id = window.setInterval(tick, 30_000);
    return () => window.clearInterval(id);
  }, []);

  const events = query.data?.events ?? [];
  const groups = useMemo(
    () =>
      groupCalendarEvents(events, nowMs, {
        filter,
        currencies: focusOnly && currencies.length > 0 ? currencies : null,
      }),
    [events, nowMs, filter, focusOnly, currencies],
  );

  const onToggleReminder = (event: CalendarEvent) => {
    const active = reminderIds.has(event.id);
    if (!active && typeof Notification !== "undefined" && Notification.permission === "default") {
      void Notification.requestPermission();
    }
    toggleReminder({ eventId: event.id, title: event.title, currency: event.currency, time: event.time });
  };

  const focusLabel = currencyFocusLabel(currencies);
  const total = groups.live.reduce((n, g) => n + g.events.length, 0) + groups.earlier.reduce((n, g) => n + g.events.length, 0);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="shrink-0 space-y-2.5 border-b border-line px-3 pb-3 pt-2.5">
        <div role="group" aria-label="Impact filter" className="grid grid-cols-3 gap-1 rounded-lg bg-surface-2 p-1">
          {FILTERS.map((f) => {
            const active = filter === f.id;
            return (
              <button
                key={f.id}
                type="button"
                aria-pressed={active}
                onClick={() => setFilter(f.id)}
                className={cls(
                  "focus-ring h-7 cursor-pointer rounded-md px-1 text-[11.5px] font-medium transition-colors",
                  active ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink",
                )}
              >
                {f.label}
              </button>
            );
          })}
        </div>
        {focusLabel ? (
          <label className="flex cursor-pointer items-center gap-2 text-[12px] text-muted">
            <input
              type="checkbox"
              checked={focusOnly}
              onChange={(e) => setFocusOnly(e.target.checked)}
              className="h-3.5 w-3.5 cursor-pointer accent-[var(--c-accent)]"
            />
            {focusLabel}
          </label>
        ) : null}
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {query.isLoading ? (
          <div className="flex items-center justify-center gap-2 px-3 py-10 text-[12px] text-muted" role="status">
            <Spinner size={15} /> Loading calendar…
          </div>
        ) : query.isError ? (
          <EmptyState
            icon={<CalendarDays size={18} />}
            title="Calendar unavailable"
            description={query.error instanceof Error ? query.error.message : "The Forex Factory calendar could not be reached."}
            action={
              <Button size="sm" variant="secondary" icon={<RefreshCw size={13} />} loading={query.isFetching} onClick={() => void query.refetch()}>
                Try again
              </Button>
            }
          />
        ) : nowMs === 0 || total === 0 ? (
          <EmptyState icon={<CalendarDays size={18} />} title="No releases match" description="No calendar events match this impact and currency filter for the loaded week." />
        ) : (
          <>
            {groups.live.map((group) => (
              <DayGroup key={group.dayKey} group={group} nowMs={nowMs} reminderIds={reminderIds} onToggleReminder={onToggleReminder} />
            ))}
            {groups.earlier.length > 0 ? (
              <>
                <div className="border-b border-line bg-surface-2/60 px-3 py-1.5 text-[10.5px] font-semibold uppercase tracking-wide text-faint">
                  Earlier this week
                </div>
                {groups.earlier.map((group) => (
                  <DayGroup key={group.dayKey} group={group} nowMs={nowMs} reminderIds={reminderIds} onToggleReminder={onToggleReminder} />
                ))}
              </>
            ) : null}
          </>
        )}
      </div>

      <footer className="flex shrink-0 items-center justify-between gap-2 border-t border-line px-3 py-2">
        <p className="text-[10.5px] leading-4 text-faint">Calendar from Forex Factory. Times are in UTC.</p>
        <button
          type="button"
          onClick={() => void query.refetch()}
          title="Refresh calendar"
          aria-label="Refresh calendar"
          className="focus-ring flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-faint transition-colors hover:bg-surface-2 hover:text-ink"
        >
          <RefreshCw size={12} className={query.isFetching ? "animate-spin" : undefined} />
        </button>
      </footer>
    </div>
  );
}
