"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";
import {
  ArrowUpRight,
  Bot,
  ChartCandlestick,
  Check,
  Copy,
  Info,
  Layers,
  MessageSquare,
  Plus,
  Search,
  Send,
  Sparkles,
  StopCircle,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import { InstrumentPickerModal } from "@/components/instrument-picker";
import {
  Badge,
  Button,
  Callout,
  Card,
  CardHeader,
  Select,
  Skeleton,
  StatusPill,
} from "@/components/ui";
import { fetchAiStatus, fetchCandles, streamAi, type CandleResponse } from "@/lib/client/api";
import { useCandles, useQuotes } from "@/lib/client/queries";
import { toast } from "@/lib/client/toast";
import { buildAnalysisContext } from "@/lib/ai-context";
import { cls, fmtDateTime, fmtPct, fmtPrice } from "@/lib/format";
import { rsi } from "@/lib/indicators";
import { findInstrument, instrumentLabel } from "@/lib/market/instruments";
import { analyzeStructure } from "@/lib/structure";
import {
  isProvider,
  isTimeframe,
  providerInfo,
  TIMEFRAMES,
  timeframeLabel,
  type ProviderId,
  type Timeframe,
} from "@/lib/types";
import { useAi, type AiConversation, type AiMessage } from "@/store/ai";
import { drawingContextKey, useChart } from "@/store/chart";
import { usePreferences } from "@/store/preferences";

interface AssistantSlot {
  provider: ProviderId;
  symbol: string;
  timeframe: Timeframe;
}

const SUGGESTIONS = [
  "Summarise the current structure, trend and momentum for this chart.",
  "Where are the key invalidation levels inside the dealing range?",
  "What would confirm a bullish continuation versus a bearish breakdown?",
  "List the active fair value gaps and order blocks closest to price.",
  "How does the higher-timeframe alignment change how I should read this?",
  "What are the main risks and limitations of this data and read?",
];

function higherFrames(tf: Timeframe): Timeframe[] {
  switch (tf) {
    case "1m":
    case "5m":
    case "15m":
      return ["1h", "4h"];
    case "30m":
    case "1h":
    case "2h":
      return ["4h", "1d"];
    case "4h":
    case "1d":
      return ["1w"];
    default:
      return [];
  }
}

/* ------------------------------------------------------------------ */
/* Safe markdown-lite renderer (no HTML injection)                     */
/* ------------------------------------------------------------------ */

type MdBlock =
  | { type: "p"; text: string }
  | { type: "h"; level: number; text: string }
  | { type: "ul"; items: string[] }
  | { type: "ol"; items: string[] }
  | { type: "code"; text: string }
  | { type: "quote"; text: string }
  | { type: "hr" }
  | { type: "table"; header: string[]; rows: string[][] };

function parseMarkdown(src: string): MdBlock[] {
  const lines = src.replace(/\r\n/g, "\n").split("\n");
  const blocks: MdBlock[] = [];
  let i = 0;
  while (i < lines.length) {
    const raw = lines[i]!;
    const trimmed = raw.trim();
    if (!trimmed) {
      i++;
      continue;
    }
    if (trimmed.startsWith("```")) {
      const buf: string[] = [];
      i++;
      while (i < lines.length && !lines[i]!.trim().startsWith("```")) {
        buf.push(lines[i]!);
        i++;
      }
      if (i < lines.length) i++;
      blocks.push({ type: "code", text: buf.join("\n") });
      continue;
    }
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push({ type: "hr" });
      i++;
      continue;
    }
    const heading = /^(#{1,4})\s+(.*)$/.exec(trimmed);
    if (heading) {
      blocks.push({ type: "h", level: heading[1]!.length, text: heading[2]!.replace(/#+\s*$/, "").trim() });
      i++;
      continue;
    }
    if (
      trimmed.startsWith("|") &&
      i + 1 < lines.length &&
      /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?\s*$/.test(lines[i + 1]!)
    ) {
      const splitRow = (r: string) =>
        r
          .trim()
          .replace(/^\|/, "")
          .replace(/\|$/, "")
          .split("|")
          .map((c) => c.trim());
      const header = splitRow(trimmed);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i]!.trim().startsWith("|")) {
        rows.push(splitRow(lines[i]!));
        i++;
      }
      blocks.push({ type: "table", header, rows });
      continue;
    }
    if (/^[-*•]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i]!)) {
        items.push(lines[i]!.trim().replace(/^[-*•]\s+/, ""));
        i++;
      }
      blocks.push({ type: "ul", items });
      continue;
    }
    if (/^\d+[.)]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i]!)) {
        items.push(lines[i]!.trim().replace(/^\d+[.)]\s+/, ""));
        i++;
      }
      blocks.push({ type: "ol", items });
      continue;
    }
    if (trimmed.startsWith(">")) {
      const buf: string[] = [];
      while (i < lines.length && lines[i]!.trim().startsWith(">")) {
        buf.push(lines[i]!.trim().replace(/^>\s?/, ""));
        i++;
      }
      blocks.push({ type: "quote", text: buf.join(" ") });
      continue;
    }
    const buf: string[] = [raw];
    i++;
    while (
      i < lines.length &&
      lines[i]!.trim() !== "" &&
      !/^(#{1,4}\s|[-*•]\s+|\d+[.)]\s+|>\s?|```)/.test(lines[i]!.trim()) &&
      !/^(-{3,}|\*{3,}|_{3,})$/.test(lines[i]!.trim()) &&
      !lines[i]!.trim().startsWith("|")
    ) {
      buf.push(lines[i]!);
      i++;
    }
    blocks.push({ type: "p", text: buf.join("\n") });
  }
  return blocks;
}

function Inline({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*\n]+\*\*|`[^`\n]+`|\*[^*\n]+\*)/g);
  return (
    <>
      {parts.map((p, i) => {
        if (p.startsWith("**") && p.endsWith("**") && p.length > 4) {
          return (
            <strong key={i} className="font-semibold text-ink">
              {p.slice(2, -2)}
            </strong>
          );
        }
        if (p.startsWith("`") && p.endsWith("`") && p.length > 2) {
          return (
            <code key={i} className="rounded bg-surface-3 px-1 py-0.5 font-mono text-[11.5px] text-ink">
              {p.slice(1, -1)}
            </code>
          );
        }
        if (p.startsWith("*") && p.endsWith("*") && p.length > 2) {
          return <em key={i}>{p.slice(1, -1)}</em>;
        }
        return <span key={i}>{p}</span>;
      })}
    </>
  );
}

function MarkdownLite({ text }: { text: string }) {
  const blocks = useMemo(() => parseMarkdown(text), [text]);
  return (
    <div className="space-y-2 text-[13px] leading-relaxed text-ink/90">
      {blocks.map((b, i) => {
        switch (b.type) {
          case "h":
            return (
              <p key={i} className={cls("font-semibold text-ink", b.level <= 2 ? "text-sm" : "text-[13px]")}>
                <Inline text={b.text} />
              </p>
            );
          case "hr":
            return <hr key={i} className="border-line" />;
          case "code":
            return (
              <pre key={i} className="overflow-x-auto rounded-lg border border-line bg-surface-3 p-2.5 font-mono text-[11px] leading-relaxed text-ink">
                <code>{b.text}</code>
              </pre>
            );
          case "quote":
            return (
              <blockquote key={i} className="border-l-2 border-accent/50 pl-3 text-muted">
                <Inline text={b.text} />
              </blockquote>
            );
          case "ul":
            return (
              <ul key={i} className="space-y-1 pl-1">
                {b.items.map((it, j) => (
                  <li key={j} className="flex items-start gap-2">
                    <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-accent/70" />
                    <span className="min-w-0">
                      <Inline text={it} />
                    </span>
                  </li>
                ))}
              </ul>
            );
          case "ol":
            return (
              <ol key={i} className="space-y-1 pl-1">
                {b.items.map((it, j) => (
                  <li key={j} className="flex items-start gap-2">
                    <span className="tabular mt-0.5 w-4 shrink-0 text-right text-[11px] font-semibold text-accent">{j + 1}.</span>
                    <span className="min-w-0">
                      <Inline text={it} />
                    </span>
                  </li>
                ))}
              </ol>
            );
          case "table":
            return (
              <div key={i} className="overflow-x-auto rounded-lg border border-line">
                <table className="w-full text-left text-[11.5px]">
                  <thead className="bg-surface-2 text-[10.5px] uppercase tracking-wide text-faint">
                    <tr>
                      {b.header.map((h, j) => (
                        <th key={j} className="whitespace-nowrap px-2.5 py-1.5 font-medium">
                          <Inline text={h} />
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {b.rows.map((r, j) => (
                      <tr key={j}>
                        {r.map((c, k) => (
                          <td key={k} className="px-2.5 py-1.5 align-top text-muted">
                            <Inline text={c} />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          default:
            return (
              <p key={i} className="whitespace-pre-line">
                <Inline text={b.text} />
              </p>
            );
        }
      })}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Message bubble                                                      */
/* ------------------------------------------------------------------ */

function MessageBubble({
  message: m,
  isStreaming,
  copied,
  onCopy,
}: {
  message: AiMessage;
  isStreaming: boolean;
  copied: boolean;
  onCopy: (text: string) => void;
}) {
  if (m.role === "user") {
    return (
      <div className="flex justify-end">
        <div className="max-w-[90%] rounded-2xl rounded-br-md border border-accent/25 bg-accent/10 px-3.5 py-2.5 sm:max-w-[82%]">
          <p className="mb-0.5 text-[10px] font-semibold uppercase tracking-wide text-accent">You</p>
          <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-ink">{m.content}</p>
        </div>
      </div>
    );
  }
  return (
    <div className="flex items-start gap-2.5">
      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-accent/25 bg-accent/10 text-accent">
        <Bot size={14} />
      </span>
      <div
        className={cls(
          "min-w-0 flex-1 rounded-2xl rounded-tl-md border px-3.5 py-2.5",
          m.error ? "border-warn/30 bg-warn/5" : "border-line bg-surface-2/60",
        )}
      >
        <div className="mb-1 flex items-center gap-2">
          <span className="text-[10px] font-semibold uppercase tracking-wide text-faint">Vantick AI</span>
          <span className="text-[10px] text-faint">· {fmtDateTime(m.createdAt)}</span>
        </div>
        {m.error ? (
          <div className="flex items-start gap-2 text-[12.5px] leading-relaxed text-muted">
            <TriangleAlert size={14} className="mt-0.5 shrink-0 text-warn" />
            <p className="whitespace-pre-wrap">{m.content}</p>
          </div>
        ) : m.content ? (
          <MarkdownLite text={m.content} />
        ) : isStreaming ? (
          <p className="flex items-center gap-2 text-xs text-muted">
            <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-accent [animation-delay:-0.2s]" />
            <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-accent [animation-delay:-0.1s]" />
            <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-accent" />
            <span className="ml-1">Reading your computed context…</span>
          </p>
        ) : (
          <p className="text-xs text-faint">Empty response.</p>
        )}
        {isStreaming && m.content ? (
          <span className="ml-0.5 inline-block h-3.5 w-1.5 animate-pulse rounded-full bg-accent align-middle" aria-hidden="true" />
        ) : null}
        {!isStreaming && m.content && !m.error ? (
          <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-line/70 pt-1.5">
            <button
              type="button"
              onClick={() => onCopy(m.content)}
              className="focus-ring inline-flex cursor-pointer items-center gap-1 rounded px-1 py-0.5 text-[10.5px] text-faint transition hover:text-ink"
            >
              {copied ? <Check size={11} className="text-up" /> : <Copy size={11} />}
              {copied ? "Copied" : "Copy"}
            </button>
            <span className="text-[10px] text-faint">Grounded in the context sent with this message · educational analysis, not financial advice</span>
          </div>
        ) : null}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Main client                                                         */
/* ------------------------------------------------------------------ */

export function AssistantClient() {
  const searchParams = useSearchParams();
  const prefs = usePreferences();
  const conversations = useAi((s) => s.conversations);
  const activeId = useAi((s) => s.activeId);
  const active = conversations.find((c) => c.id === activeId) ?? null;

  const [slot, setSlot] = useState<AssistantSlot>(() => {
    const p = searchParams.get("provider");
    const s = searchParams.get("symbol");
    const tf = searchParams.get("timeframe");
    if (isProvider(p) && s) {
      const inst = findInstrument(p, s);
      if (inst) return { provider: p, symbol: inst.symbol, timeframe: isTimeframe(tf) ? tf : "1h" };
    }
    return {
      provider: prefs.defaultProvider,
      symbol: findInstrument(prefs.defaultProvider, prefs.defaultSymbol)?.symbol ?? prefs.defaultSymbol,
      timeframe: prefs.defaultTimeframe,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  });

  const [pickerOpen, setPickerOpen] = useState(false);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState<{ conversationId: string; messageId: string } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [lastSent, setLastSent] = useState<{
    label: string;
    timeframe: Timeframe;
    at: string;
    context: Record<string, unknown>;
  } | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const appliedRef = useRef<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const busy = streaming !== null;

  // Apply deep links (?provider=&symbol=&timeframe=) and restore the active thread's market on first mount.
  const queryKey = searchParams.toString();
  useEffect(() => {
    if (appliedRef.current === queryKey) return;
    appliedRef.current = queryKey;
    const p = searchParams.get("provider");
    const s = searchParams.get("symbol");
    const tf = searchParams.get("timeframe");
    if (isProvider(p) && s) {
      const inst = findInstrument(p, s);
      if (inst) {
        const next: AssistantSlot = { provider: p, symbol: inst.symbol, timeframe: isTimeframe(tf) ? tf : "1h" };
        setSlot(next);
        const st = useAi.getState();
        if (st.activeId) st.updateMeta(st.activeId, next);
        return;
      }
    }
    const st = useAi.getState();
    const conv = st.conversations.find((c) => c.id === st.activeId);
    if (conv && isProvider(conv.provider) && isTimeframe(conv.timeframe)) {
      const inst = findInstrument(conv.provider, conv.symbol);
      setSlot({ provider: conv.provider, symbol: inst?.symbol ?? conv.symbol, timeframe: conv.timeframe });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryKey]);

  // Abort an in-flight stream if the page unmounts.
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const candlesQuery = useCandles(slot, prefs.quotesPollMs);
  const data = candlesQuery.data;
  const candles = useMemo(() => data?.candles ?? [], [data]);
  const quotesQuery = useQuotes(slot.provider, [slot.symbol], prefs.quotesPollMs);
  const quote = quotesQuery.data?.quotes.find((q) => q.symbol === slot.symbol) ?? null;

  const highs = useMemo(() => higherFrames(slot.timeframe), [slot.timeframe]);
  const higherQueries = useQueries({
    queries: highs.map((tf) => ({
      queryKey: ["candles-mtf", slot.provider, slot.symbol, tf, 300] as const,
      queryFn: ({ signal }: { signal: AbortSignal }): Promise<CandleResponse> => fetchCandles(slot.provider, slot.symbol, tf, 300, signal),
      staleTime: 45_000,
      refetchInterval: slot.provider === "yahoo" ? 180_000 : 90_000,
      refetchIntervalInBackground: false,
      retry: 1,
    })),
  });
  const higherData = useMemo(
    () =>
      highs
        .map((tf, i) => ({ timeframe: tf, candles: higherQueries[i]?.data?.candles ?? [] }))
        .filter((f) => f.candles.length >= 20),
    [highs, higherQueries],
  );
  const higherPending = higherQueries.some((q) => q.isPending);

  const aiStatus = useQuery({ queryKey: ["ai-status"], queryFn: ({ signal }) => fetchAiStatus(signal), staleTime: 120_000, retry: 0 });

  const inst = findInstrument(slot.provider, slot.symbol);
  const display = instrumentLabel(slot.provider, slot.symbol);
  const meta = providerInfo(slot.provider);
  const dataStatus = data?.status ?? meta.status;

  const drawingCount = useChart((s) => (s.drawings[drawingContextKey(slot)] ?? []).filter((d) => !d.hidden).length);

  const snapshot = useMemo(() => {
    if (candles.length < 30) return null;
    const result = analyzeStructure(candles);
    const closes = candles.map((c) => c.close);
    return {
      trend: result.trend,
      lastEvent: result.lastEvent,
      range: result.dealingRange,
      rsi14: rsi(closes, 14)[candles.length - 1] ?? null,
      activeFvgs: result.fvgs.filter((z) => !z.mitigated).length,
      activeObs: result.orderBlocks.filter((o) => !o.mitigated).length,
      bars: candles.length,
    };
  }, [candles]);

  const orderedConversations = useMemo(
    () => conversations.slice().sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()),
    [conversations],
  );

  // Scroll to the newest message / streamed chunk.
  const lastMsg = active?.messages[active.messages.length - 1];
  const scrollSig = `${active?.id ?? "none"}:${active?.messages.length ?? 0}:${lastMsg?.content.length ?? 0}:${streaming ? "s" : "i"}`;
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [scrollSig]);

  const lastContextText = useMemo(() => (lastSent ? JSON.stringify(lastSent.context, null, 2) : ""), [lastSent]);

  function applySlot(next: Partial<AssistantSlot>) {
    if (busy) return;
    const merged: AssistantSlot = { ...slot, ...next };
    const found = findInstrument(merged.provider, merged.symbol);
    if (!found) return;
    const clean: AssistantSlot = { provider: merged.provider, symbol: found.symbol, timeframe: merged.timeframe };
    setSlot(clean);
    const id = useAi.getState().activeId;
    if (id) useAi.getState().updateMeta(id, clean);
  }

  function newChat() {
    if (busy) return;
    const st = useAi.getState();
    const current = st.conversations.find((c) => c.id === st.activeId);
    if (current && current.messages.length === 0) st.removeConversation(current.id);
    st.setActive(null);
    setInput("");
    setCopiedId(null);
    toast("New conversation", { kind: "info", message: "Your next question starts a fresh thread using the currently selected market." });
  }

  function selectConversation(c: AiConversation) {
    if (busy) return;
    useAi.getState().setActive(c.id);
    setCopiedId(null);
    const found = findInstrument(c.provider, c.symbol);
    if (isProvider(c.provider) && isTimeframe(c.timeframe)) {
      setSlot({ provider: c.provider, symbol: found?.symbol ?? c.symbol, timeframe: c.timeframe });
    }
  }

  function removeConversation(c: AiConversation) {
    if (busy) return;
    if (prefs.confirmDelete && !window.confirm(`Delete the conversation “${c.title}” and all its messages? This cannot be undone.`)) return;
    const store = useAi.getState();
    const wasActive = store.activeId === c.id;
    store.removeConversation(c.id);
    if (wasActive) {
      store.setActive(null);
      setCopiedId(null);
    }
    toast("Conversation deleted", { kind: "info" });
  }

  function stop() {
    abortRef.current?.abort();
  }

  async function copyMessage(id: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1600);
    } catch {
      toast("Could not copy", { kind: "error", message: "Your browser blocked clipboard access." });
    }
  }

  async function send() {
    if (busy) return;
    const text = input.trim();
    if (!text) return;

    if (candlesQuery.isPending) {
      toast("Candles still loading", { kind: "info", message: "Wait a moment for market data to finish loading, then send again." });
      return;
    }
    if (candlesQuery.isError) {
      toast("Market data unavailable", {
        kind: "error",
        message: `Candles for ${display} could not be loaded, so there is no computed context to analyse. Try again or pick another instrument.`,
      });
      return;
    }
    if (candles.length < 30 || !data) {
      toast("Not enough candles for context", {
        kind: "error",
        message: `Only ${candles.length} candle${candles.length === 1 ? "" : "s"} loaded for ${display} ${timeframeLabel(slot.timeframe)}. At least 30 are needed to compute indicators and structure — the AI is never asked to analyse missing data.`,
      });
      return;
    }

    const store = useAi.getState();
    let conversationId: string | null = store.activeId && store.conversations.some((c) => c.id === store.activeId) ? store.activeId : null;
    if (!conversationId) {
      conversationId = store.createConversation({ provider: slot.provider, symbol: slot.symbol, timeframe: slot.timeframe });
    } else {
      store.updateMeta(conversationId, { provider: slot.provider, symbol: slot.symbol, timeframe: slot.timeframe });
    }
    const cid: string = conversationId;

    const conv = useAi.getState().conversations.find((c) => c.id === cid);
    const hadUserMessage = Boolean(conv?.messages.some((m) => m.role === "user"));
    const history = (conv?.messages ?? [])
      .filter((m) => m.content.trim().length > 0 && !m.error)
      .slice(-12)
      .map((m) => ({ role: m.role, content: m.content.slice(0, 6000) }));

    store.addMessage(cid, "user", text);
    if (!hadUserMessage) store.setTitle(cid, text.replace(/\s+/g, " ").slice(0, 60));
    history.push({ role: "user", content: text });

    // Placeholder assistant message that streamed chunks append to.
    const assistantId = store.addMessage(cid, "assistant", "");
    setInput("");
    setCopiedId(null);

    const controller = new AbortController();
    abortRef.current = controller;
    setStreaming({ conversationId: cid, messageId: assistantId });

    // Build the computed context package for this exact market snapshot.
    const savedDrawings = useChart.getState().drawings[drawingContextKey(slot)] ?? [];
    const drawingsPayload = savedDrawings
      .filter((d) => !d.hidden)
      .map((d) => ({
        type: d.kind,
        label: d.text || undefined,
        points: d.points.map((p) => ({ time: p.time, price: p.price })),
      }));
    const higherPayload = higherData.map((h) => ({ timeframe: h.timeframe, candles: h.candles }));
    const context = buildAnalysisContext({
      symbol: slot.symbol,
      display,
      name: inst?.name,
      provider: slot.provider,
      dataStatus,
      timeframe: slot.timeframe,
      candles,
      quote: quote
        ? {
            price: quote.price,
            changePercent: quote.changePercent,
            high: quote.high,
            low: quote.low,
            volume: quote.volume,
            time: quote.time,
          }
        : null,
      higherTimeframes: higherPayload,
      drawings: drawingsPayload,
      extras: {
        source: data.source ?? meta.label,
        candlesLoaded: candles.length,
        higherTimeframesLoaded: higherPayload.map((h) => h.timeframe),
        higherTimeframesPending: higherPending,
        chartDrawingsAttached: drawingsPayload.length,
        note: "Computed by the Vantick app immediately before this question from the selected market and saved chart drawings for this exact instrument+timeframe. No other market data, news or fundamentals are supplied.",
      },
    });
    setLastSent({ label: display, timeframe: slot.timeframe, at: new Date().toISOString(), context });

    let received = "";
    try {
      const res = await streamAi(
        { messages: history, context },
        (chunk) => {
          received += chunk;
          useAi.getState().appendToMessage(cid, assistantId, chunk);
        },
        controller.signal,
      );
      if (!res.ok) {
        const hint =
          res.code === "ai_not_configured"
            ? " Add GROQ_API_KEY to .env.local and restart the app to enable live responses — every deterministic page still works without it."
            : "";
        const failure = received.trim() ? `${received}\n\n⚠ ${res.error}${hint}` : `${res.error}${hint}`;
        useAi.getState().setMessage(cid, assistantId, failure, true);
      } else if (!res.text.trim()) {
        useAi.getState().setMessage(cid, assistantId, "The model returned an empty response. Try rephrasing your question or asking about a specific level from the context.", true);
      }
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") {
        if (received.trim()) useAi.getState().setMessage(cid, assistantId, `${received}\n\n_(Generation stopped.)_`);
        else useAi.getState().setMessage(cid, assistantId, "Generation stopped before any text was returned.", true);
      } else {
        const msg = e instanceof Error ? e.message : "Unexpected error";
        useAi.getState().setMessage(cid, assistantId, received.trim() ? `${received}\n\n⚠ ${msg}` : `Something went wrong while streaming: ${msg}`, true);
      }
    } finally {
      abortRef.current = null;
      setStreaming((cur) => (cur && cur.messageId === assistantId ? null : cur));
    }
  }

  const queryStr = `provider=${slot.provider}&symbol=${encodeURIComponent(slot.symbol)}&timeframe=${slot.timeframe}`;
  const lastUpdated = data?.fetchedAt ?? null;

  return (
    <div>
      {/* Page header */}
      <div className="mb-8 flex flex-wrap items-end justify-between gap-5 border-b border-line pb-8">
        <div className="min-w-0">
          <p className="mb-4 inline-flex items-center gap-1.5 rounded-full border border-accent/40 bg-accent/10 px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-info">
            <span className="h-1.5 w-1.5 rounded-full bg-info" aria-hidden="true" />
            Chart-aware assistant
          </p>
          <h1 className="text-balance text-[34px] font-semibold leading-[0.98] tracking-[-0.045em] text-ink sm:text-[46px] lg:text-[52px]">
            AI assistant,
            <span className="block text-info">grounded in your chart.</span>
          </h1>
          <p className="mt-4 max-w-[620px] text-pretty text-[14.5px] leading-[1.65] text-muted sm:text-[15.5px]">
            Ask questions about the market on screen. Every answer is grounded in a computed context snapshot built in your browser from real candles and your chart drawings — the model never fetches
            prices, news or signals on its own, and it is told the data quality label.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/charts?${queryStr}`}
            className="focus-ring inline-flex h-9 items-center gap-2 rounded-lg border border-line bg-surface-2 px-3.5 text-sm font-medium text-ink transition hover:bg-surface-3"
          >
            <ChartCandlestick size={15} /> Chart
          </Link>
          <Link
            href={`/intelligence?${queryStr}`}
            className="focus-ring inline-flex h-9 items-center gap-2 rounded-lg border border-line bg-surface-2 px-3.5 text-sm font-medium text-ink transition hover:bg-surface-3"
          >
            <Layers size={15} /> Intelligence
          </Link>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[280px_minmax(0,1fr)]">
        {/* Chat column (first on mobile) */}
        <div className="order-1 min-w-0 space-y-4 xl:order-2">
          {aiStatus.isError ? (
            <Callout tone="warn" title="Could not verify AI server status" icon={<TriangleAlert size={15} />}>
              The status request failed ({aiStatus.error instanceof Error ? aiStatus.error.message : "network error"}). You can still try sending a question; errors from the AI endpoint will appear in the
              conversation.
            </Callout>
          ) : aiStatus.data && !aiStatus.data.configured ? (
            <Callout tone="warn" title="AI responses are not configured on this server" icon={<TriangleAlert size={15} />}>
              {aiStatus.data.note} You can still browse deterministic structure, scanner, alerts, journal and backtesting pages. Deep links and saved threads below keep working.{" "}
              <Link href="/settings" className="font-semibold text-accent hover:underline">
                Check Settings
              </Link>
            </Callout>
          ) : null}

          <Card className="flex flex-col overflow-hidden">
            <CardHeader
              title={
                <span className="flex items-center gap-2">
                  <span className="truncate">{active ? active.title : "New conversation"}</span>
                  {active && active.messages.length > 0 ? <Badge tone="neutral">{active.messages.length} msg</Badge> : null}
                </span>
              }
              subtitle={
                active
                  ? `Thread saved on this device${active.messages.length === 0 ? " · first question will generate a title" : ""}. Context is rebuilt for each message from the market selected below.`
                  : "Ask about the market selected below. Your first question creates a saved thread automatically."
              }
              icon={<Sparkles size={16} />}
              action={
                <div className="flex items-center gap-1.5">
                  {aiStatus.data ? (
                    <Badge tone={aiStatus.data.configured ? "up" : "warn"} className="hidden sm:inline-flex">
                      {aiStatus.data.configured ? `${aiStatus.data.provider} · ${aiStatus.data.model}` : "AI not configured"}
                    </Badge>
                  ) : aiStatus.isPending ? (
                    <Skeleton className="h-5 w-24 rounded-md" />
                  ) : null}
                  <Button variant="secondary" size="sm" icon={<Plus size={14} />} onClick={newChat} disabled={busy}>
                    New chat
                  </Button>
                </div>
              }
            />

            {/* Context selector bar */}
            <div className="flex flex-wrap items-center gap-2 border-b border-line bg-surface-2/30 px-3 py-2.5 sm:px-4">
              <button
                type="button"
                disabled={busy}
                onClick={() => setPickerOpen(true)}
                title={busy ? "Wait for the response to finish" : "Change instrument"}
                className="focus-ring flex h-9 min-w-0 max-w-[250px] items-center gap-2 rounded-lg border border-line bg-surface px-2.5 text-left transition hover:border-line-strong disabled:cursor-not-allowed disabled:opacity-60"
              >
                <Search size={13} className="shrink-0 text-accent" />
                <span className="min-w-0">
                  <span className="block truncate text-xs font-semibold leading-tight text-ink">{display}</span>
                  <span className="block truncate text-[10px] leading-tight text-faint">
                    {slot.symbol} · {meta.label}
                  </span>
                </span>
              </button>
              <Select
                aria-label="Assistant timeframe"
                value={slot.timeframe}
                disabled={busy}
                onChange={(e) => applySlot({ timeframe: e.target.value as Timeframe })}
                className="h-9 w-[88px] text-xs font-medium"
              >
                {TIMEFRAMES.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </Select>
              <StatusPill status={dataStatus} />
              {quote ? (
                <span className="flex items-baseline gap-1.5 pl-1">
                  <span className="tabular text-sm font-semibold text-ink">{fmtPrice(quote.price)}</span>
                  <span className={cls("tabular text-[11px] font-semibold", quote.changePercent >= 0 ? "text-up" : "text-down")}>{fmtPct(quote.changePercent)}</span>
                </span>
              ) : null}
              <div className="min-w-0 flex-1" />
              <span className="text-[10.5px] text-faint">
                {candlesQuery.isPending
                  ? "Loading candles…"
                  : candlesQuery.isError
                    ? "Candles failed to load"
                    : `${candles.length} bars available for context${lastUpdated ? ` · updated ${fmtDateTime(lastUpdated)}` : ""}`}
              </span>
            </div>

            {/* Messages */}
            <div className="h-[min(60vh,560px)] min-h-[360px] overflow-y-auto px-3 py-4 sm:px-4">
              {!active || active.messages.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center px-2 text-center">
                  <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-accent/25 bg-accent/10 text-accent">
                    <Bot size={20} />
                  </span>
                  <h2 className="mt-3 text-sm font-semibold text-ink">
                    Ask about {display} · {timeframeLabel(slot.timeframe)}
                  </h2>
                  <p className="mt-1 max-w-md text-xs leading-relaxed text-muted">
                    The first message builds a fresh context package:{" "}
                    {candles.length > 0 ? `${candles.length} candles` : "candles"} compressed into indicators, structure events, dealing range, active FVGs and order blocks
                    {higherData.length > 0 ? `, plus ${higherData.length} higher-timeframe read${higherData.length === 1 ? "" : "s"}` : ""}
                    {quote ? ", the current quote" : ""}
                    {drawingCount > 0 ? `, and ${drawingCount} saved chart drawing${drawingCount === 1 ? "" : "s"}` : ""}.
                  </p>
                  <div className="mt-4 grid w-full max-w-xl gap-1.5 text-left sm:grid-cols-2">
                    {SUGGESTIONS.map((s) => (
                      <button
                        key={s}
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setInput(s);
                          inputRef.current?.focus();
                        }}
                        className="focus-ring cursor-pointer rounded-xl border border-line bg-surface-2/50 px-3 py-2 text-left text-[11.5px] leading-snug text-muted transition hover:border-accent/40 hover:bg-accent/[0.06] hover:text-ink disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  {active.messages.map((m) => (
                    <MessageBubble
                      key={m.id}
                      message={m}
                      isStreaming={Boolean(streaming && streaming.messageId === m.id)}
                      copied={copiedId === m.id}
                      onCopy={(text) => void copyMessage(m.id, text)}
                    />
                  ))}
                  <div ref={endRef} />
                </div>
              )}
            </div>

            {/* Composer */}
            <div className="border-t border-line bg-surface p-3 sm:p-4">
              <div className="relative">
                <textarea
                  ref={inputRef}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      if (!busy) void send();
                    }
                  }}
                  rows={2}
                  maxLength={2000}
                  disabled={busy}
                  aria-label="Message the AI assistant"
                  placeholder={busy ? "Streaming response… press Stop to cancel." : `Ask about ${display} ${timeframeLabel(slot.timeframe)} — e.g. “What invalidates this structure?”`}
                  className="focus-ring w-full resize-none rounded-xl border border-line bg-surface-2/60 px-3.5 py-2.5 pr-3 text-[13px] leading-relaxed text-ink placeholder:text-faint transition disabled:opacity-60"
                />
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <p className="text-[10.5px] leading-relaxed text-faint">
                  Enter sends · Shift+Enter adds a line · {input.length}/2000 · Context is computed locally; the model only sees that context and this thread.
                </p>
                <div className="flex items-center gap-1.5">
                  {busy ? (
                    <>
                      <Button variant="secondary" size="sm" icon={<StopCircle size={14} />} onClick={stop}>
                        Stop
                      </Button>
                      <Button variant="primary" size="sm" icon={<Send size={14} />} disabled>
                        Sending
                      </Button>
                    </>
                  ) : (
                    <Button variant="primary" size="sm" icon={<Send size={14} />} onClick={() => void send()} disabled={!input.trim()}>
                      Send
                    </Button>
                  )}
                </div>
              </div>
            </div>
          </Card>

          {/* Grounded context snapshot */}
          <Card>
            <CardHeader
              title="Grounded context snapshot"
              subtitle="What the AI can see right now for the selected market. It is rebuilt before every question."
              icon={<Layers size={16} />}
              action={<StatusPill status={dataStatus} />}
            />
            <div className="space-y-3 p-4">
              {snapshot ? (
                <>
                  <div className="flex flex-wrap gap-1.5 text-[11px]">
                    <CtxChip label="Bars" value={`${snapshot.bars} × ${timeframeLabel(slot.timeframe)}`} />
                    <CtxChip label="Last close" value={fmtPrice(candles[candles.length - 1]?.close ?? null)} />
                    <CtxChip label="Trend" value={snapshot.trend} tone={snapshot.trend === "bullish" ? "up" : snapshot.trend === "bearish" ? "down" : undefined} />
                    <CtxChip label="RSI(14)" value={snapshot.rsi14 !== null ? snapshot.rsi14.toFixed(1) : "—"} />
                    <CtxChip
                      label="Range"
                      value={`${snapshot.range.zone} ${snapshot.range.positionPct.toFixed(0)}%`}
                      tone={snapshot.range.zone === "discount" ? "up" : snapshot.range.zone === "premium" ? "warn" : undefined}
                    />
                    <CtxChip
                      label="Last event"
                      value={snapshot.lastEvent ? `${snapshot.lastEvent.kind} ${snapshot.lastEvent.direction}` : "none"}
                      tone={snapshot.lastEvent ? (snapshot.lastEvent.direction === "bullish" ? "up" : "down") : undefined}
                    />
                    <CtxChip label="Active FVGs" value={String(snapshot.activeFvgs)} />
                    <CtxChip label="Active OBs" value={String(snapshot.activeObs)} />
                    <CtxChip label="Higher TFs" value={higherPending ? "loading…" : higherData.length > 0 ? higherData.map((h) => h.timeframe).join(", ") : "none"} />
                    <CtxChip label="Drawings" value={String(drawingCount)} />
                    <CtxChip label="Quote" value={quote ? `${fmtPrice(quote.price)} (${fmtPct(quote.changePercent)})` : "unavailable"} />
                  </div>
                  <p className="text-[11px] leading-relaxed text-faint">
                    Context is built from {meta.label} data labelled <strong className="text-muted">{dataStatus}</strong>
                    {data ? ` (source: ${data.source})` : ""}. {dataStatus === "sample" ? "This is synthetic sample data, not a real market." : dataStatus === "delayed" ? "This source is delayed/unofficial." : "This is live public market data."}{" "}
                    If candles are missing or fewer than 30, sending is blocked rather than letting the model speculate.
                  </p>
                </>
              ) : candlesQuery.isPending ? (
                <div className="space-y-2">
                  <Skeleton className="h-6 w-2/3 rounded-lg" />
                  <Skeleton className="h-6 w-1/2 rounded-lg" />
                </div>
              ) : (
                <p className="text-xs leading-relaxed text-muted">
                  {candlesQuery.isError
                    ? "Candles could not be loaded for this market, so no context can be built yet."
                    : `Only ${candles.length} candle${candles.length === 1 ? "" : "s"} loaded for ${display} ${timeframeLabel(slot.timeframe)}. At least 30 are required before the assistant can be used on this market.`}
                </p>
              )}

              {lastSent ? (
                <details className="group rounded-xl border border-line bg-surface-2/40">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2.5 text-xs font-medium text-muted transition hover:text-ink">
                    <span className="flex min-w-0 items-center gap-2">
                      <Info size={13} className="shrink-0 text-accent" />
                      <span className="truncate">
                        Last sent context · {lastSent.label} {timeframeLabel(lastSent.timeframe)} · {fmtDateTime(lastSent.at)} · {lastContextText.length.toLocaleString()} chars
                      </span>
                    </span>
                    <span className="shrink-0 text-[10.5px] text-faint group-open:hidden">Show JSON</span>
                    <span className="hidden shrink-0 text-[10.5px] text-faint group-open:inline">Hide</span>
                  </summary>
                  <pre className="max-h-72 overflow-auto border-t border-line px-3 py-2.5 font-mono text-[10.5px] leading-relaxed text-muted">
                    {lastContextText.slice(0, 12000)}
                    {lastContextText.length > 12000 ? "\n… (truncated for display; the full context was sent)" : ""}
                  </pre>
                </details>
              ) : null}
            </div>
          </Card>
        </div>

        {/* Sidebar: conversations + how it works */}
        <div className="order-2 min-w-0 space-y-4 xl:order-1">
          <Card>
            <CardHeader
              title="Conversations"
              subtitle={`${conversations.length} saved thread${conversations.length === 1 ? "" : "s"} on this device`}
              icon={<MessageSquare size={16} />}
              action={
                <Button variant="secondary" size="sm" icon={<Plus size={14} />} onClick={newChat} disabled={busy}>
                  New
                </Button>
              }
            />
            {orderedConversations.length === 0 ? (
              <p className="px-4 py-4 text-xs leading-relaxed text-muted">
                No conversations yet. Ask a question and a thread will be saved here automatically with its instrument and timeframe.
              </p>
            ) : (
              <ul className="max-h-[260px] divide-y divide-line overflow-y-auto xl:max-h-[420px]">
                {orderedConversations.map((c) => {
                  const isActive = c.id === activeId;
                  return (
                    <li key={c.id} className={cls("group relative flex items-start gap-2 px-3 py-2.5 transition-colors", isActive ? "bg-accent/[0.07]" : "hover:bg-surface-2/50")}>
                      <button
                        type="button"
                        onClick={() => selectConversation(c)}
                        disabled={busy}
                        className="focus-ring min-w-0 flex-1 cursor-pointer rounded-lg text-left disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        <p className={cls("truncate text-xs font-semibold", isActive ? "text-accent" : "text-ink")}>{c.title}</p>
                        <p className="mt-0.5 truncate text-[10.5px] text-faint">
                          {c.symbol} · {timeframeLabel(c.timeframe)} · {c.messages.length} message{c.messages.length === 1 ? "" : "s"}
                        </p>
                        <p className="mt-0.5 text-[10px] text-faint">{fmtDateTime(c.updatedAt)}</p>
                      </button>
                      <button
                        type="button"
                        title="Delete conversation"
                        aria-label={`Delete conversation ${c.title}`}
                        disabled={busy}
                        onClick={() => removeConversation(c)}
                        className="focus-ring mt-0.5 shrink-0 cursor-pointer rounded-lg p-1.5 text-faint transition hover:bg-down/10 hover:text-down disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <Trash2 size={13} />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            <p className="border-t border-line px-4 py-2.5 text-[10.5px] leading-relaxed text-faint">
              Threads persist in your browser and sync to Supabase when you are signed in. Clicking a thread restores the instrument and timeframe it was created on.
            </p>
          </Card>

          <Card>
            <CardHeader title="How it stays grounded" subtitle="Guardrails in the prompt and the pipeline" icon={<Bot size={16} />} />
            <ul className="space-y-2.5 p-4 text-[11px] leading-relaxed text-muted">
              <li className="flex items-start gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
                <span>
                  <strong className="text-ink">Computed data only.</strong> The model receives a JSON snapshot produced by Vantick&apos;s own indicator and structure engines, not raw web access.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
                <span>
                  <strong className="text-ink">Told the truth about data.</strong> Every context carries a data-quality status (live, delayed or sample) and the model is instructed to state it.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
                <span>
                  <strong className="text-ink">Cannot invent levels.</strong> System rules forbid fabricating prices, events, news or fundamentals; missing values must be reported as unavailable.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
                <span>
                  <strong className="text-ink">Your drawings are included.</strong> Lines, zones and annotations saved on the matching chart (same provider, symbol and timeframe) are attached to the context.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
                <span>
                  <strong className="text-ink">No advice, no orders.</strong> Output is educational technical commentary. Vantick never places trades or connects to a broker.
                </span>
              </li>
            </ul>
            <div className="border-t border-line px-4 py-2.5 text-[10.5px] leading-relaxed text-faint">
              <p>
                Current server model: <span className="font-medium text-muted">{aiStatus.data?.configured ? aiStatus.data.model : aiStatus.data ? "not configured" : "checking…"}</span>. API keys stay on the server and are never
                sent to your browser.
              </p>
              <Link href="/settings" className="focus-ring mt-1 inline-flex items-center gap-1 font-medium text-accent hover:underline">
                AI &amp; data settings <ArrowUpRight size={11} />
              </Link>
            </div>
          </Card>
        </div>
      </div>

      <p className="mt-4 text-[11px] leading-relaxed text-faint">
        AI responses can be wrong even when grounded. They are technical commentary for education only — not financial advice, a recommendation, or a guarantee. Verify every level on the chart and manage
        risk yourself. Past performance and hypothetical scenarios do not predict future results.
      </p>

      <InstrumentPickerModal
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        current={slot}
        title="Analyse another instrument"
        subtitle="Pick an instrument for the assistant. The context snapshot reloads from that market's own candles and higher timeframes."
        onSelect={(provider, symbol) => {
          applySlot({ provider, symbol });
          setPickerOpen(false);
        }}
      />
    </div>
  );
}

function CtxChip({ label, value, tone }: { label: string; value: string; tone?: "up" | "down" | "warn" }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface-2/60 px-2 py-1">
      <span className="text-[10px] uppercase tracking-wide text-faint">{label}</span>
      <span className={cls("font-semibold", tone === "up" ? "text-up" : tone === "down" ? "text-down" : tone === "warn" ? "text-warn" : "text-ink")}>{value}</span>
    </span>
  );
}
