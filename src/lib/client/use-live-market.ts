"use client";

import { useEffect, useState } from "react";
import type { BookQuote, ProviderId } from "@/lib/types";
import { initialLiveState, parseBinanceStreamMessage, type LiveMarketState } from "@/lib/live";

const WS_ENDPOINTS = ["wss://stream.binance.com:9443", "wss://data-stream.binance.vision"];
const PUBLISH_THROTTLE_MS = 500;
const FALLBACK_POLL_MS = 4000;

/**
 * Real-time best bid/ask (bookTicker) and last trade for Binance instruments.
 * Falls back to the server `/api/market/book` snapshot when the socket is unavailable.
 * Delayed/sample feeds return an explicit unavailable state instead of fabricated values.
 */
export function useLiveMarket(provider: ProviderId, symbol: string, enabled = true): LiveMarketState {
  const [state, setState] = useState<LiveMarketState>(() => initialLiveState(provider));

  useEffect(() => {
    if (!enabled || provider !== "binance") {
      setState(initialLiveState(provider));
      return;
    }
    const lower = symbol.toLowerCase();
    const seed = (): LiveMarketState => ({
      ...initialLiveState("binance"),
      status: "connecting",
      bid: null,
      ask: null,
      bidQty: null,
      askQty: null,
      last: null,
      lastTime: null,
      bookTime: null,
      updatedAt: null,
    });
    let latest = seed();
    setState({ ...latest });

    let disposed = false;
    let socket: WebSocket | null = null;
    let socketOpen = false;
    let reconnectTimer: number | null = null;
    let fallbackTimer: number | null = null;
    let flushTimer: number | null = null;
    let fallbackInFlight = false;
    let attempts = 0;
    let endpointIndex = 0;
    let lastPublish = 0;

    function publish(force = false) {
      if (disposed) return;
      const wait = Math.max(0, PUBLISH_THROTTLE_MS - (Date.now() - lastPublish));
      if (!force && wait > 0) {
        if (flushTimer === null) {
          flushTimer = window.setTimeout(() => {
            flushTimer = null;
            publish(true);
          }, wait);
        }
        return;
      }
      if (flushTimer !== null) {
        window.clearTimeout(flushTimer);
        flushTimer = null;
      }
      lastPublish = Date.now();
      setState({ ...latest });
    }

    function stopFallback() {
      if (fallbackTimer !== null) {
        window.clearInterval(fallbackTimer);
        fallbackTimer = null;
      }
    }

    async function pollBook() {
      if (disposed || socketOpen || fallbackInFlight) return;
      fallbackInFlight = true;
      try {
        const res = await fetch(`/api/market/book?provider=binance&symbol=${encodeURIComponent(symbol)}`, { cache: "no-store" });
        if (!res.ok) throw new Error(`book request failed (${res.status})`);
        const data = (await res.json()) as Partial<BookQuote>;
        if (disposed || socketOpen) return;
        if (typeof data.bid === "number" && typeof data.ask === "number") {
          latest = {
            ...latest,
            bid: data.bid,
            ask: data.ask,
            bidQty: typeof data.bidQty === "number" ? data.bidQty : latest.bidQty,
            askQty: typeof data.askQty === "number" ? data.askQty : latest.askQty,
            bookTime: typeof data.time === "number" ? data.time : Math.floor(Date.now() / 1000),
            updatedAt: Date.now(),
            status: "live",
          };
          publish(true);
        }
      } catch {
        if (!socketOpen && !disposed) {
          latest = { ...latest, status: latest.bid !== null || latest.last !== null ? "live" : "reconnecting" };
          publish(true);
        }
      } finally {
        fallbackInFlight = false;
      }
    }

    function startFallback() {
      if (fallbackTimer !== null || disposed) return;
      void pollBook();
      fallbackTimer = window.setInterval(() => void pollBook(), FALLBACK_POLL_MS);
    }

    function scheduleReconnect() {
      if (disposed || reconnectTimer !== null) return;
      attempts += 1;
      endpointIndex += 1;
      const delay = Math.min(15_000, 800 * 2 ** Math.min(attempts - 1, 4));
      reconnectTimer = window.setTimeout(() => {
        reconnectTimer = null;
        connect();
      }, delay);
    }

    function connect() {
      if (disposed) return;
      const base = WS_ENDPOINTS[endpointIndex % WS_ENDPOINTS.length]!;
      try {
        socket = new WebSocket(`${base}/stream?streams=${lower}@bookTicker/${lower}@trade`);
      } catch {
        latest = { ...latest, status: "reconnecting" };
        publish(true);
        startFallback();
        scheduleReconnect();
        return;
      }
      socket.onopen = () => {
        if (disposed) return;
        socketOpen = true;
        attempts = 0;
        endpointIndex = 0;
        latest = { ...latest, status: "live", updatedAt: Date.now() };
        publish(true);
        stopFallback();
      };
      socket.onmessage = (event) => {
        let raw: unknown;
        try {
          raw = JSON.parse(String(event.data));
        } catch {
          return;
        }
        const update = parseBinanceStreamMessage(raw);
        if (!update) return;
        latest = {
          ...latest,
          ...(update.bid !== undefined ? { bid: update.bid, bookTime: Math.floor(Date.now() / 1000) } : {}),
          ...(update.ask !== undefined ? { ask: update.ask } : {}),
          ...(update.bidQty !== undefined ? { bidQty: update.bidQty } : {}),
          ...(update.askQty !== undefined ? { askQty: update.askQty } : {}),
          ...(update.last !== undefined ? { last: update.last, lastTime: update.lastTime ?? Math.floor(Date.now() / 1000) } : {}),
          updatedAt: Date.now(),
          status: "live",
        };
        publish();
      };
      socket.onerror = () => {
        try {
          socket?.close();
        } catch {
          /* closing is best-effort */
        }
      };
      socket.onclose = () => {
        socket = null;
        socketOpen = false;
        if (disposed) return;
        latest = { ...latest, status: "reconnecting" };
        publish(true);
        startFallback();
        scheduleReconnect();
      };
    }

    connect();
    startFallback();

    return () => {
      disposed = true;
      if (flushTimer !== null) window.clearTimeout(flushTimer);
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      stopFallback();
      if (socket) {
        socket.onopen = null;
        socket.onmessage = null;
        socket.onerror = null;
        socket.onclose = null;
        try {
          socket.close();
        } catch {
          /* ignore */
        }
      }
    };
  }, [provider, symbol, enabled]);

  return state;
}
