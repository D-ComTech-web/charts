"use client";

import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ApiError, type CandleResponse, type QuotesResponse } from "./api";
import { candleQueryKey, quotesQueryKey } from "./queries";
import type { Candle, ConnectionState, ProviderId, Quote, Timeframe } from "@/lib/types";
import { timeframeSeconds } from "@/lib/types";
import { MarketStreamConnection, socketToConnectionState, type ConnectionSnapshot, type ConnectionTransport } from "@/lib/market/connection";
import { applyTickToCandles, mergeLiveCandle } from "@/lib/market/quality";
import { parseBinanceKlineMessage, parseBinanceMiniTickerMessage, parseSseChunk } from "@/lib/market/stream-parse";
import { binanceKlineStreamUrl, binanceMiniTickerStreamUrl } from "@/lib/market/adapters/binance";
import { useMarketStatusStore, type FeedTransport, type MarketStatusEntry } from "@/store/market-status";
import type { ChartSlot } from "@/store/chart";

interface QuerySnapshot {
  data?: CandleResponse;
  isError: boolean;
  error: unknown;
  isPending?: boolean;
  dataUpdatedAt?: number;
}

function errorText(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  return "Market data request failed.";
}

function errorCode(error: unknown): string | undefined {
  if (error instanceof ApiError) return error.code;
  if (error && typeof error === "object" && "code" in error) return (error as { code?: string }).code;
  return undefined;
}

function browserSocketTransport(
  url: string,
  handlers: { onOpen(): void; onMessage(data: unknown): void; onError(error: unknown): void; onClose(info?: { code?: number; reason?: string }): void },
): ConnectionTransport {
  if (typeof WebSocket === "undefined") {
    handlers.onError(new Error("WebSocket is not available in this browser."));
    return { close: () => {} };
  }
  let socket: WebSocket;
  try {
    socket = new WebSocket(url);
  } catch (e) {
    handlers.onError(e);
    return { close: () => {} };
  }
  let closed = false;
  socket.onopen = () => {
    if (!closed) handlers.onOpen();
  };
  socket.onmessage = (event) => {
    if (closed) return;
    let data: unknown = event.data;
    if (typeof data === "string") {
      try {
        data = JSON.parse(data);
      } catch {
        return;
      }
    }
    handlers.onMessage(data);
  };
  socket.onerror = () => {
    if (!closed) handlers.onError(new Error("WebSocket connection error."));
  };
  socket.onclose = (event) => {
    if (closed) return;
    closed = true;
    handlers.onClose({ code: event.code, reason: event.reason || "WebSocket closed" });
  };
  return {
    send(data: string) {
      if (!closed && socket.readyState === WebSocket.OPEN) socket.send(data);
    },
    close() {
      if (closed) return;
      closed = true;
      socket.onopen = null;
      socket.onmessage = null;
      socket.onerror = null;
      socket.onclose = null;
      try {
        socket.close();
      } catch {
        /* ignore */
      }
    },
  };
}

function sseStreamTransport(
  url: string,
  handlers: { onOpen(): void; onMessage(data: unknown): void; onError(error: unknown): void; onClose(info?: { code?: number; reason?: string }): void },
): ConnectionTransport {
  const controller = new AbortController();
  let closed = false;
  fetch(url, { signal: controller.signal, headers: { Accept: "text/event-stream" }, cache: "no-store" })
    .then(async (res) => {
      if (closed) return;
      if (!res.ok || !res.body) {
        let message = `Market stream failed (HTTP ${res.status}).`;
        let code: string | undefined;
        try {
          const body = (await res.json()) as { error?: string; code?: string };
          if (body?.error) message = body.error;
          code = body?.code;
        } catch {
          /* non-JSON error */
        }
        const err = new Error(message) as Error & { code?: string };
        err.code = code;
        handlers.onError(err);
        handlers.onClose({ reason: message });
        return;
      }
      handlers.onOpen();
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      try {
        while (!closed) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const parsed = parseSseChunk(buffer);
          buffer = parsed.rest;
          for (const ev of parsed.events) {
            let payload: unknown = null;
            try {
              payload = ev.data ? (JSON.parse(ev.data) as unknown) : null;
            } catch {
              payload = null;
            }
            handlers.onMessage({ event: ev.event, payload });
          }
        }
        if (!closed) handlers.onClose({ reason: "Market stream ended" });
      } catch (e) {
        if (!closed) {
          handlers.onError(e);
          handlers.onClose({ reason: "Market stream interrupted" });
        }
      }
    })
    .catch((e) => {
      if (closed || controller.signal.aborted) return;
      handlers.onError(e);
      handlers.onClose({ reason: "Market stream connection failed" });
    });
  return {
    close() {
      if (closed) return;
      closed = true;
      controller.abort();
    },
  };
}

function baseEntry(slot: ChartSlot, provider: ProviderId, symbol: string, patch: Partial<MarketStatusEntry>): MarketStatusEntry {
  return {
    key: `${slot.provider}:${slot.symbol}:${slot.timeframe}`,
    requestedProvider: slot.provider,
    provider,
    symbol,
    timeframe: slot.timeframe,
    state: "connecting",
    transport: "none",
    attempt: 0,
    lastUpdate: null,
    lastMessageAt: null,
    error: null,
    fallback: false,
    routingReason: null,
    updatedAt: Date.now(),
    ...patch,
  };
}

function mapServerState(state: string): ConnectionState {
  if (state === "connected") return "live";
  if (state === "idle") return "connecting";
  if (state === "authentication_error") return "auth_error";
  if (state === "subscription_error") return "subscription_error";
  if (state === "rate_limited") return "rate_limited";
  if (state === "connecting" || state === "reconnecting" || state === "degraded" || state === "stale" || state === "offline") {
    return state;
  }
  return "connecting";
}

function errorCodeToState(code: string | undefined): ConnectionState {
  if (code === "authentication_error") return "auth_error";
  if (code === "rate_limited") return "rate_limited";
  if (code === "subscription_error") return "subscription_error";
  if (code === "not_configured") return "not_configured";
  return "offline";
}

/**
 * Opens the live market subscription for a chart slot when the resolved provider supports streaming.
 * Binance streams directly over its public WebSocket; Twelve Data and Deriv stream through the
 * same-origin SSE proxy so API credentials stay server-side. Polling providers never report LIVE.
 */
export function useMarketStream(slot: ChartSlot, query: QuerySnapshot): void {
  const qc = useQueryClient();
  const slotKey = `${slot.provider}:${slot.symbol}:${slot.timeframe}`;
  const data = query.data;
  const resolvedProvider = data?.provider;
  const resolvedSymbol = data?.symbol;
  const streamingAvailable = data?.streaming?.available ?? false;
  const errorSig = !data && query.isError ? `${errorCode(query.error) ?? "error"}:${errorText(query.error)}` : "";
  const descriptor = `${slotKey}|${resolvedProvider ?? ""}|${resolvedSymbol ?? ""}|${streamingAvailable ? "1" : "0"}|${errorSig}`;

  useEffect(() => {
    const store = useMarketStatusStore.getState();
    if (!data || !resolvedProvider || !resolvedSymbol) {
      if (query.isError) {
        const code = errorCode(query.error);
        store.setEntry(
          slotKey,
          baseEntry(slot, slot.provider, slot.symbol, {
            state: errorCodeToState(code),
            error: errorText(query.error),
            transport: "none",
          }),
        );
      } else {
        store.setEntry(slotKey, baseEntry(slot, slot.provider, slot.symbol, { state: "connecting", transport: "none" }));
      }
      return () => {
        useMarketStatusStore.getState().removeEntry(slotKey);
      };
    }

    const provider = data.provider;
    const nativeSymbol = data.symbol;
    const routingReason = data.routing?.reason ?? null;
    const fallback = Boolean(data.routing?.fallback);
    const fetchedMs = Date.parse(data.fetchedAt);
    const basePatch: Partial<MarketStatusEntry> = {
      provider,
      symbol: nativeSymbol,
      lastUpdate: Number.isFinite(fetchedMs) ? fetchedMs : Date.now(),
      fallback,
      routingReason,
      marketOpen: data.marketStatus?.open ?? null,
      sessionNote: data.marketStatus?.session ?? null,
    };

    if (provider === "demo") {
      store.setEntry(slotKey, baseEntry(slot, provider, nativeSymbol, { ...basePatch, state: "demo", transport: "polling" }));
      return () => {
        useMarketStatusStore.getState().removeEntry(slotKey);
      };
    }

    if (provider === "yahoo") {
      store.setEntry(slotKey, baseEntry(slot, provider, nativeSymbol, { ...basePatch, state: "delayed", transport: "polling" }));
      return () => {
        useMarketStatusStore.getState().removeEntry(slotKey);
      };
    }

    if (!streamingAvailable) {
      // Delayed providers (FXCM archive, Yahoo) are never labelled LIVE or plain polling.
      const state: ConnectionState = data.delayed || provider === "fxcm" ? "delayed" : "polling";
      store.setEntry(slotKey, baseEntry(slot, provider, nativeSymbol, { ...basePatch, state, transport: "polling" }));
      return () => {
        useMarketStatusStore.getState().removeEntry(slotKey);
      };
    }

    const transportKind: FeedTransport = provider === "binance" ? "websocket" : "sse";
    store.setEntry(
      slotKey,
      baseEntry(slot, provider, nativeSymbol, { ...basePatch, state: "connecting", transport: transportKind }),
    );

    const applyCandles = (updater: (candles: Candle[]) => Candle[]): void => {
      const cacheKey = candleQueryKey(slot.provider, slot.symbol, slot.timeframe);
      qc.setQueryData<CandleResponse>(cacheKey, (prev) => {
        if (!prev) return prev;
        const next = updater(prev.candles);
        if (next === prev.candles) return prev;
        const last = next[next.length - 1];
        return {
          ...prev,
          candles: next,
          lastUpdate: last ? new Date(last.time * 1000).toISOString() : prev.lastUpdate,
        };
      });
    };

    let connection: MarketStreamConnection | null = null;

    const patchStatus = (patch: Partial<MarketStatusEntry>) => {
      useMarketStatusStore.getState().patchEntry(slotKey, patch);
    };

    const onSnapshot = (snapshot: ConnectionSnapshot) => {
      patchStatus({
        state: socketToConnectionState(snapshot.state),
        attempt: snapshot.attempts,
        error: snapshot.lastError,
        lastMessageAt: snapshot.lastMessageAt,
      });
    };

    if (provider === "binance") {
      let hostIndex = 0;
      connection = new MarketStreamConnection({
        connect: (h) =>
          browserSocketTransport(binanceKlineStreamUrl(nativeSymbol, slot.timeframe, hostIndex++), {
            onOpen: h.onOpen,
            onMessage: h.onMessage,
            onError: h.onError,
            onClose: h.onClose,
          }),
        onMessage: (raw) => {
          const parsed = parseBinanceKlineMessage(raw);
          if (parsed?.kind !== "candle") return;
          const receivedAt = Date.now();
          applyCandles((prev) => {
            const merged = mergeLiveCandle(prev, parsed.candle, { mode: "snapshot", now: receivedAt });
            return merged.action === "ignore" ? prev : merged.candles;
          });
          patchStatus({ lastUpdate: receivedAt, lastMessageAt: receivedAt, error: null });
        },
        onStateChange: onSnapshot,
        heartbeatMs: 5000,
        staleAfterMs: 20_000,
        baseDelayMs: 1000,
        maxDelayMs: 30_000,
        maxAttempts: 6,
        initialPollingOk: true,
      });
    } else {
      const url = `/api/market/stream?provider=${encodeURIComponent(provider)}&symbol=${encodeURIComponent(nativeSymbol)}&timeframe=${encodeURIComponent(slot.timeframe)}`;
      connection = new MarketStreamConnection({
        connect: (h) =>
          sseStreamTransport(url, {
            onOpen: h.onOpen,
            onMessage: h.onMessage,
            onError: h.onError,
            onClose: h.onClose,
          }),
        onMessage: (raw) => {
          if (!raw || typeof raw !== "object") return;
          const msg = raw as { event?: string; payload?: unknown };
          if (msg.event === "status" && msg.payload && typeof msg.payload === "object") {
            const status = msg.payload as Partial<ConnectionSnapshot>;
            if (status.state) {
              patchStatus({
                state: mapServerState(status.state),
                attempt: status.attempts ?? 0,
                error: status.lastError ?? null,
              });
            }
            return;
          }
          const receivedAt = Date.now();
          if (msg.event === "candle" && msg.payload && typeof msg.payload === "object") {
            const payload = msg.payload as { candle?: Candle; closed?: boolean };
            if (!payload.candle) return;
            const incoming: Candle = { ...payload.candle, closed: payload.closed ?? payload.candle.closed };
            applyCandles((prev) => {
              const merged = mergeLiveCandle(prev, incoming, { mode: "snapshot", now: receivedAt });
              return merged.action === "ignore" ? prev : merged.candles;
            });
            patchStatus({
              lastUpdate: receivedAt,
              lastMessageAt: receivedAt,
              lastTickAt: incoming.time * 1000,
              error: null,
              ...(incoming.precision !== undefined ? { precision: incoming.precision } : {}),
              ...(incoming.basis ? { priceBasis: incoming.basis } : {}),
            });
          } else if (msg.event === "tick" && msg.payload && typeof msg.payload === "object") {
            const payload = msg.payload as { price?: number; time?: number; bid?: number; ask?: number; mid?: number; spread?: number; precision?: number; basis?: "bid" | "ask" | "mid" };
            if (typeof payload.price !== "number" || typeof payload.time !== "number") return;
            const step = timeframeSeconds(slot.timeframe);
            applyCandles((prev) => {
              const merged = applyTickToCandles(prev, { price: payload.price!, time: payload.time! }, step, { now: receivedAt });
              return merged.action === "ignore" ? prev : merged.candles;
            });
            patchStatus({
              lastUpdate: receivedAt,
              lastMessageAt: receivedAt,
              lastTickAt: payload.time * 1000,
              error: null,
              ...(typeof payload.bid === "number" ? { bid: payload.bid } : {}),
              ...(typeof payload.ask === "number" ? { ask: payload.ask } : {}),
              ...(typeof payload.spread === "number" ? { spread: payload.spread } : {}),
              ...(typeof payload.precision === "number" ? { precision: payload.precision } : {}),
              ...(payload.basis ? { priceBasis: payload.basis } : {}),
            });
          }
        },
        onStateChange: onSnapshot,
        heartbeatMs: 5000,
        staleAfterMs: 25_000,
        baseDelayMs: 1000,
        maxDelayMs: 30_000,
        maxAttempts: 6,
        initialPollingOk: true,
      });
    }

    connectionRefs.set(slotKey, connection);
    connection.start();

    return () => {
      connectionRefs.delete(slotKey);
      connection?.stop();
      const state = useMarketStatusStore.getState();
      state.removeEntry(slotKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [descriptor, qc, slotKey, slot.provider, slot.symbol, slot.timeframe]);

  // Polling sanity check: update the timestamp, surface honest polling errors and
  // tell the connection state machine whether REST polling is still healthy.
  useEffect(() => {
    if (!data) return;
    const store = useMarketStatusStore.getState();
    const entry = store.entries[slotKey];
    const connection = connectionRefs.get(slotKey);
    if (query.isError) {
      connection?.setPolling(false);
      if (!entry) return;
      const live = entry.state === "live" || entry.state === "reconnecting" || entry.state === "degraded" || entry.state === "stale";
      store.patchEntry(slotKey, {
        error: errorText(query.error),
        ...(live ? {} : { state: errorCode(query.error) === "not_configured" ? "not_configured" : "offline" }),
      });
    } else {
      connection?.setPolling(true);
      if (!entry) return;
      store.patchEntry(slotKey, {
        lastUpdate: query.dataUpdatedAt ? Math.max(entry.lastUpdate ?? 0, query.dataUpdatedAt) : Date.now(),
        error: entry.state === "live" ? entry.error : null,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query.dataUpdatedAt, query.isError, slotKey]);
}

// Keeps a reference to the active connection per slot for the polling-health effect.
const connectionRefs = new Map<string, MarketStreamConnection>();

/** Subscribe to Binance miniTicker streams for a watchlist and merge live quotes into the query cache. */
export function useBinanceMiniTickers(symbols: string[]): void {
  const qc = useQueryClient();
  const key = symbols.join(",");
  useEffect(() => {
    if (symbols.length === 0) return;
    const statusKey = "watchlist:tickers:binance";
    const store = useMarketStatusStore.getState();
    store.setEntry(statusKey, {
      key: statusKey,
      requestedProvider: "binance",
      provider: "binance",
      symbol: symbols.join(","),
      state: "connecting",
      transport: "websocket",
      attempt: 0,
      lastUpdate: null,
      lastMessageAt: null,
      error: null,
      fallback: false,
      routingReason: null,
      updatedAt: Date.now(),
    });
    let hostIndex = 0;
    const connection = new MarketStreamConnection({
      connect: (h) => {
        const url = binanceMiniTickerStreamUrl(symbols, hostIndex++);
        if (!url) {
          h.onError(new Error("No symbols to stream."));
          return { close: () => {} };
        }
        return browserSocketTransport(url, { onOpen: h.onOpen, onMessage: h.onMessage, onError: h.onError, onClose: h.onClose });
      },
      onMessage: (raw) => {
        const parsed = parseBinanceMiniTickerMessage(raw);
        if (parsed?.kind !== "ticker") return;
        const receivedAt = Date.now();
        qc.setQueryData<QuotesResponse>(quotesQueryKey("binance", symbols), (prev) => {
          if (!prev) return prev;
          const change = parsed.price - parsed.open;
          const changePercent = parsed.open > 0 ? (change / parsed.open) * 100 : 0;
          const existing = prev.quotes.find((q) => q.symbol === parsed.symbol);
          const quote: Quote = existing
            ? { ...existing, price: parsed.price, change, changePercent, high: parsed.high, low: parsed.low, volume: parsed.volume, time: parsed.time, changeAvailable: true }
            : {
                symbol: parsed.symbol,
                provider: "binance",
                price: parsed.price,
                change,
                changePercent,
                changeAvailable: true,
                high: parsed.high,
                low: parsed.low,
                volume: parsed.volume,
                time: parsed.time,
                status: "live",
              };
          const quotes = existing ? prev.quotes.map((q) => (q.symbol === parsed.symbol ? quote : q)) : [...prev.quotes, quote];
          return { ...prev, quotes, fetchedAt: new Date(receivedAt).toISOString() };
        });
        const current = useMarketStatusStore.getState().entries[statusKey];
        if (current) {
          useMarketStatusStore.getState().patchEntry(statusKey, { lastUpdate: receivedAt, lastMessageAt: receivedAt, error: null });
        }
      },
      onStateChange: (snapshot) => {
        useMarketStatusStore.getState().patchEntry(statusKey, {
          state: socketToConnectionState(snapshot.state),
          attempt: snapshot.attempts,
          error: snapshot.lastError,
          lastMessageAt: snapshot.lastMessageAt,
        });
      },
      heartbeatMs: 5000,
      staleAfterMs: 25_000,
      baseDelayMs: 1000,
      maxDelayMs: 30_000,
      maxAttempts: 6,
      initialPollingOk: true,
    });
    connection.start();
    return () => {
      connection.stop();
      useMarketStatusStore.getState().removeEntry(statusKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, qc]);
}
