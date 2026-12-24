import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Candle } from "../types";
import { providerCapabilities } from "./capabilities";
import type { ConnectionSnapshot } from "./connection";
import { StreamHub, type StreamEvent, type StreamListener } from "./stream-hub";
import type { MarketProvider, ProviderStreamHandlers } from "./provider-types";

const candle: Candle = { time: 1700000000, open: 1, high: 2, low: 0.5, close: 1.5, volume: 10 };

function createFakeDeriv(overrides: Partial<MarketProvider> = {}) {
  const subs: Array<{ symbol: string; timeframe: string; handlers: ProviderStreamHandlers; close: ReturnType<typeof vi.fn> }> = [];
  const provider: MarketProvider = {
    id: "deriv",
    label: "Deriv",
    dataStatus: "live",
    capabilities: { ...providerCapabilities("deriv"), subscriptionLimit: { symbols: 10, note: "test" } },
    isConfigured: () => true,
    missingEnv: () => [],
    normalizeSymbol: (s) => s,
    getCandles: async () => [],
    getQuote: async () => {
      throw new Error("not used");
    },
    getQuotes: async () => [],
    searchSymbols: async () => [],
    subscribe: (symbol, timeframe, handlers) => {
      const close = vi.fn();
      subs.push({ symbol, timeframe, handlers, close });
      return { close };
    },
    ...overrides,
  };
  return { provider, subs };
}

function listener() {
  const events: StreamEvent[] = [];
  const states: ConnectionSnapshot[] = [];
  const l: StreamListener = { onEvent: (e) => events.push(e), onState: (s) => states.push(s) };
  return { l, events, states };
}

const originalEnv = { ...process.env };
beforeEach(() => {
  delete process.env.DERIV_APP_ID;
});
afterEach(() => {
  process.env = { ...originalEnv };
});

describe("StreamHub", () => {
  it("opens one upstream subscription per channel, fans out events and broadcasts state", () => {
    const { provider, subs } = createFakeDeriv();
    const hub = new StreamHub({ providerOverrides: { deriv: provider } });
    const a = listener();
    const b = listener();

    const subA = hub.subscribe("deriv", "R_100", "1m", a.l);
    expect(subs).toHaveLength(1);
    expect(subs[0]!.symbol).toBe("R_100");
    expect(subs[0]!.timeframe).toBe("1m");
    expect(a.states[0]!.state).toBe("connecting");
    expect(hub.activeChannelCount("deriv")).toBe(1);

    const subB = hub.subscribe("deriv", "R_100", "1m", b.l);
    expect(subs).toHaveLength(1); // deduplicated
    expect(b.states[0]!.state).toBe("connecting");

    subs[0]!.handlers.onCandle?.(candle, { closed: false });
    expect(a.events).toHaveLength(1);
    expect(b.events).toHaveLength(1);
    expect(a.events[0]).toMatchObject({ type: "candle", candle, closed: false });

    subs[0]!.handlers.onTick?.({ time: 1700000001, price: 1.6 });
    expect(a.events[1]).toEqual({ type: "tick", tick: { time: 1700000001, price: 1.6 } });

    subs[0]!.handlers.onStateChange?.({ state: "connected", attempts: 0, lastMessageAt: 5, lastError: null, openedAt: 1, pollingOk: false });
    expect(a.states.at(-1)!.state).toBe("connected");
    expect(b.states.at(-1)!.state).toBe("connected");

    subA.close();
    expect(subs[0]!.close).not.toHaveBeenCalled();
    expect(hub.activeChannelCount("deriv")).toBe(1);
    subB.close();
    expect(subs[0]!.close).toHaveBeenCalledTimes(1);
    expect(hub.activeChannelCount("deriv")).toBe(0);

    // Re-subscribing after cleanup opens a new upstream subscription.
    const c = listener();
    hub.subscribe("deriv", "R_100", "1m", c.l);
    expect(subs).toHaveLength(2);
    hub.closeAll();
    expect(subs[1]!.close).toHaveBeenCalledTimes(1);
    expect(hub.activeChannelCount()).toBe(0);
  });

  it("keeps separate channels per timeframe and enforces subscription limits", () => {
    const { provider, subs } = createFakeDeriv();
    const hub = new StreamHub({ providerOverrides: { deriv: provider }, maxPerProvider: 1 });
    const a = hub.subscribe("deriv", "R_100", "1m", listener().l);
    expect(() => hub.subscribe("deriv", "R_100", "5m", listener().l)).toThrowError(/limit reached/);
    a.close();
    expect(subs[0]!.close).toHaveBeenCalled();
  });

  it("rejects unconfigured providers without opening a stream", () => {
    const { provider, subs } = createFakeDeriv({ isConfigured: () => false });
    const hub = new StreamHub({ providerOverrides: { deriv: provider } });
    try {
      hub.subscribe("deriv", "R_100", "1m", listener().l);
      throw new Error("expected throw");
    } catch (e) {
      expect(e).toMatchObject({ code: "not_configured", provider: "deriv", missingEnv: ["DERIV_APP_ID"] });
    }
    expect(subs).toHaveLength(0);
  });

  it("rejects streaming for unsupported timeframes and non-streaming providers", () => {
    const { provider } = createFakeDeriv();
    const hub = new StreamHub({ providerOverrides: { deriv: provider } });
    expect(() => hub.subscribe("deriv", "R_100", "1w", listener().l)).toThrowError(/not available/);
    expect(() => hub.subscribe("yahoo", "EURUSD=X", "1h", listener().l)).toThrowError(/not available/);
  });

  it("isolates listener failures so other subscribers keep receiving updates", () => {
    const { provider, subs } = createFakeDeriv();
    const hub = new StreamHub({ providerOverrides: { deriv: provider } });
    const broken: StreamListener = {
      onEvent: () => {
        throw new Error("listener exploded");
      },
    };
    const good = listener();
    hub.subscribe("deriv", "R_100", "1m", broken);
    hub.subscribe("deriv", "R_100", "1m", good.l);
    expect(() => subs[0]!.handlers.onCandle?.(candle)).not.toThrow();
    expect(good.events).toHaveLength(1);
  });
});
