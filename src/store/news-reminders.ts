"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

export interface NewsReminder {
  eventId: string;
  title: string;
  currency: string;
  /** Event time in Unix epoch milliseconds. */
  time: number;
  /** True once the 60-minute heads-up has been delivered. */
  fired: boolean;
}

interface NewsRemindersState {
  reminders: NewsReminder[];
  toggle: (reminder: Omit<NewsReminder, "fired">) => void;
  remove: (eventId: string) => void;
  markFired: (eventId: string) => void;
  reset: () => void;
}

export const useNewsReminders = create<NewsRemindersState>()(
  persist(
    (set, get) => ({
      reminders: [],
      toggle: (reminder) => {
        const existing = get().reminders;
        set({
          reminders: existing.some((r) => r.eventId === reminder.eventId)
            ? existing.filter((r) => r.eventId !== reminder.eventId)
            : [...existing, { ...reminder, fired: false }].slice(-60),
        });
      },
      remove: (eventId) => set({ reminders: get().reminders.filter((r) => r.eventId !== eventId) }),
      markFired: (eventId) => set({ reminders: get().reminders.map((r) => (r.eventId === eventId ? { ...r, fired: true } : r)) }),
      reset: () => set({ reminders: [] }),
    }),
    { name: "vantick.news-reminders.v1", version: 1 },
  ),
);
