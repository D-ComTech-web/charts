"use client";

import { useEffect, useState } from "react";
import type { ProviderId } from "@/lib/types";
import { initialLiveState, parseBinanceStreamMessage, type LiveMarketState } from "@/lib/live";

const WS_ENDPOINTS = ["wss://stream.binance.com:9443", "wss://data-stream.binance.vision"];
const PUBLISH_THROTTLE_MS = 500;

/**
 * Real-time last trade for Binance instruments, used to extend the current candle.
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
    const seed = (): LiveMarketState => ({ ...initialLiveState("binance"), status: "connecting" });
    let latest = seed();
    setState({ ...latest });

    let disposed = false;
    let socket: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let flushTimer: number | null = null;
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
        socket = new WebSocket(`${base}/ws/${lower}@trade`);
      } catch {
        latest = { ...latest, status: "reconnecting" };
        publish(true);
        scheduleReconnect();
        return;
      }
      socket.onopen = () => {
        if (disposed) return;
        attempts = 0;
        endpointIndex = 0;
        latest = { ...latest, status: "live", updatedAt: Date.now() };
        publish(true);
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
        if (disposed) return;
        latest = { ...latest, status: "reconnecting" };
        publish(true);
        scheduleReconnect();
      };
    }

    connect();

    return () => {
      disposed = true;
      if (flushTimer !== null) window.clearTimeout(flushTimer);
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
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
