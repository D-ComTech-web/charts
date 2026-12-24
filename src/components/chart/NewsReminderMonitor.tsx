"use client";

import { useEffect } from "react";
import { toast } from "@/lib/client/toast";
import { NEWS_REMINDER_LEAD_MS } from "@/lib/market/economic-calendar";
import { useNewsReminders } from "@/store/news-reminders";
import { usePreferences } from "@/store/preferences";

/**
 * SLK Radar "News reminders": fire one heads-up 60 minutes before a starred
 * calendar release. Mounted once in the app providers so it keeps working
 * after the News panel is closed.
 */
export function NewsReminderMonitor() {
  const notifications = usePreferences((s) => s.alertNotifications);

  useEffect(() => {
    const check = () => {
      const now = Date.now();
      const store = useNewsReminders.getState();
      for (const reminder of store.reminders) {
        if (reminder.fired) continue;
        const until = reminder.time - now;
        if (until > NEWS_REMINDER_LEAD_MS) continue;
        if (until < -5 * 60_000) {
          store.markFired(reminder.eventId);
          continue;
        }
        store.markFired(reminder.eventId);
        const minutes = Math.max(0, Math.round(until / 60_000));
        const when = minutes > 0 ? `in ${minutes} min` : "now";
        const title = `News reminder · ${reminder.currency} ${reminder.title}`;
        const message = `Economic release ${when} (${new Date(reminder.time).toISOString().slice(11, 16)} UTC).`;
        toast(title, { kind: "warning", message });
        if (notifications && typeof Notification !== "undefined" && Notification.permission === "granted") {
          try {
            new Notification(title, { body: message });
          } catch {
            /* browser denied or blocked notification delivery — the toast already fired */
          }
        }
      }
    };
    check();
    const id = window.setInterval(check, 30_000);
    return () => window.clearInterval(id);
  }, [notifications]);

  return null;
}
