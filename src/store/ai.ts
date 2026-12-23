"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { uid } from "@/lib/format";
import type { ProviderId, Timeframe } from "@/lib/types";

export interface AiMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
  error?: boolean;
}

export interface AiConversation {
  id: string;
  title: string;
  provider: ProviderId;
  symbol: string;
  timeframe: Timeframe;
  messages: AiMessage[];
  createdAt: string;
  updatedAt: string;
}

export interface AiState {
  conversations: AiConversation[];
  activeId: string | null;
  createConversation: (meta: { provider: ProviderId; symbol: string; timeframe: Timeframe; title?: string }) => string;
  removeConversation: (id: string) => void;
  setActive: (id: string | null) => void;
  addMessage: (conversationId: string, role: AiMessage["role"], content: string, error?: boolean) => string;
  appendToMessage: (conversationId: string, messageId: string, chunk: string) => void;
  /** Replaces a message's content (used to surface stream errors and abort states cleanly). */
  setMessage: (conversationId: string, messageId: string, content: string, error?: boolean) => void;
  setTitle: (conversationId: string, title: string) => void;
  updateMeta: (conversationId: string, patch: Partial<Pick<AiConversation, "provider" | "symbol" | "timeframe">>) => void;
  replaceConversations: (conversations: AiConversation[]) => void;
}

const MAX_CONVERSATIONS = 30;
const MAX_MESSAGES = 80;

export const useAi = create<AiState>()(
  persist(
    (set, get) => ({
      conversations: [],
      activeId: null,
      createConversation: ({ provider, symbol, timeframe, title }) => {
        const ts = new Date().toISOString();
        const conv: AiConversation = {
          id: uid("conv"),
          title: title ?? `${symbol} · ${timeframe}`,
          provider,
          symbol,
          timeframe,
          messages: [],
          createdAt: ts,
          updatedAt: ts,
        };
        set({ conversations: [conv, ...get().conversations].slice(0, MAX_CONVERSATIONS), activeId: conv.id });
        return conv.id;
      },
      removeConversation: (id) => {
        const remaining = get().conversations.filter((c) => c.id !== id);
        set({ conversations: remaining, activeId: get().activeId === id ? (remaining[0]?.id ?? null) : get().activeId });
      },
      setActive: (id) => set({ activeId: id }),
      addMessage: (conversationId, role, content, error) => {
        const id = uid("msg");
        const ts = new Date().toISOString();
        set({
          conversations: get().conversations.map((c) =>
            c.id === conversationId
              ? { ...c, messages: [...c.messages, { id, role, content, createdAt: ts, ...(error ? { error: true } : {}) }].slice(-MAX_MESSAGES), updatedAt: ts }
              : c,
          ),
        });
        return id;
      },
      appendToMessage: (conversationId, messageId, chunk) =>
        set({
          conversations: get().conversations.map((c) =>
            c.id === conversationId
              ? { ...c, messages: c.messages.map((m) => (m.id === messageId ? { ...m, content: m.content + chunk } : m)), updatedAt: new Date().toISOString() }
              : c,
          ),
        }),
      setMessage: (conversationId, messageId, content, error) => {
        const ts = new Date().toISOString();
        set({
          conversations: get().conversations.map((c) =>
            c.id === conversationId
              ? {
                  ...c,
                  updatedAt: ts,
                  messages: c.messages.map((m) => (m.id === messageId ? { ...m, content, error: error ? true : undefined, createdAt: m.createdAt } : m)),
                }
              : c,
          ),
        });
      },
      setTitle: (conversationId, title) =>
        set({ conversations: get().conversations.map((c) => (c.id === conversationId ? { ...c, title: title.slice(0, 80) || c.title } : c)) }),
      updateMeta: (conversationId, patch) =>
        set({ conversations: get().conversations.map((c) => (c.id === conversationId ? { ...c, ...patch } : c)) }),
      replaceConversations: (conversations) => set({ conversations, activeId: conversations[0]?.id ?? null }),
    }),
    { name: "vantick.ai.v1", version: 1 },
  ),
);
