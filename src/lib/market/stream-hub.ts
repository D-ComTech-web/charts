import type { Candle, ProviderId, Quote, Tick, Timeframe } from "../types";
import { providerInfo } from "../types";
import { providerSupportsStreaming } from "./capabilities";
import { missingEnvForProvider, notConfiguredMessage } from "./config";
import { initialConnectionState, type ConnectionSnapshot } from "./connection";
import { normalizeInstrumentSymbol } from "./instruments";
import { recordProviderFailure, recordProviderStreamState, recordProviderSubscription, recordProviderTick } from "./health";
import { getProvider, MarketDataError } from "./providers";
import type { MarketProvider, ProviderSubscription } from "./provider-types";

export type StreamEvent =
  | { type: "candle"; candle: Candle; closed?: boolean }
  | { type: "tick"; tick: Tick }
  | { type: "quote"; quote: Quote };

export interface StreamListener {
  onEvent(event: StreamEvent): void;
  onState?(snapshot: ConnectionSnapshot): void;
}

export interface HubSubscription {
  close(): void;
}

interface Channel {
  key: string;
  providerId: ProviderId;
  listeners: Set<StreamListener>;
  subscription: ProviderSubscription | null;
  state: ConnectionSnapshot;
}

export interface StreamHubOptions {
  /** Hard cap on concurrent channels per provider (in addition to provider capabilities). */
  maxPerProvider?: number;
  /** Inject providers (used by tests). */
  providerOverrides?: Partial<Record<ProviderId, MarketProvider>>;
}

function normalizeSnapshot(snapshot: Partial<ConnectionSnapshot> | undefined, base: ConnectionSnapshot): ConnectionSnapshot {
  return {
    state: snapshot?.state ?? base.state,
    attempts: snapshot?.attempts ?? base.attempts,
    lastMessageAt: snapshot?.lastMessageAt ?? base.lastMessageAt,
    lastError: snapshot?.lastError ?? base.lastError,
    openedAt: snapshot?.openedAt ?? base.openedAt,
    pollingOk: snapshot?.pollingOk ?? base.pollingOk,
  };
}

/**
 * Deduplicates and manages live provider subscriptions for server-side streaming (SSE route).
 * A channel is opened on first listener and torn down when the last listener disconnects.
 */
export class StreamHub {
  private readonly channels = new Map<string, Channel>();
  private readonly options: StreamHubOptions;

  constructor(options: StreamHubOptions = {}) {
    this.options = options;
  }

  private providerFor(id: ProviderId): MarketProvider {
    return this.options.providerOverrides?.[id] ?? getProvider(id);
  }

  activeChannelCount(providerId?: ProviderId): number {
    if (!providerId) return this.channels.size;
    let count = 0;
    for (const ch of this.channels.values()) if (ch.providerId === providerId) count += 1;
    return count;
  }

  subscribe(providerId: ProviderId, rawSymbol: string, timeframe: Timeframe, listener: StreamListener): HubSubscription {
    const provider = this.providerFor(providerId);
    if (!provider.isConfigured()) {
      const missing = missingEnvForProvider(providerId);
      throw new MarketDataError(providerId, notConfiguredMessage(providerId, providerInfo(providerId).label, missing), {
        code: "not_configured",
        missingEnv: missing,
      });
    }
    if (!provider.subscribe || !providerSupportsStreaming(providerId, timeframe)) {
      throw new MarketDataError(providerId, `${provider.label} live streaming is not available for this instrument or timeframe.`, {
        code: "unsupported_operation",
      });
    }
    const symbol = provider.normalizeSymbol(normalizeInstrumentSymbol(providerId, rawSymbol));
    const key = `${providerId}:${symbol}:${timeframe}`;
    let channel = this.channels.get(key);

    if (!channel) {
      const cap = provider.capabilities.subscriptionLimit.symbols;
      const limits = [cap > 0 ? cap : Infinity, this.options.maxPerProvider ?? Infinity];
      const max = Math.min(...limits);
      if (this.activeChannelCount(providerId) >= max) {
        throw new MarketDataError(providerId, `${provider.label} subscription limit reached (${max} concurrent streams).`, {
          code: "provider_unavailable",
        });
      }
      const base = initialConnectionState(false);
      const created: Channel = {
        key,
        providerId,
        listeners: new Set(),
        subscription: null,
        state: { ...base, state: "connecting" },
      };
      const subscription = provider.subscribe(symbol, timeframe, {
        onCandle: (candle, meta) => {
          recordProviderTick(providerId, { tickAtMs: candle.time * 1000 });
          this.broadcast(created, { type: "candle", candle, closed: meta?.closed });
        },
        onTick: (tick) => {
          recordProviderTick(providerId, { tickAtMs: (tick.providerTimestampMs ?? tick.time * 1000) || undefined });
          this.broadcast(created, { type: "tick", tick });
        },
        onQuote: (quote) => {
          recordProviderTick(providerId, { tickAtMs: quote.time * 1000 });
          this.broadcast(created, { type: "quote", quote });
        },
        onStateChange: (snapshot) => {
          recordProviderStreamState(providerId, snapshot.state, { error: snapshot.lastError });
          created.state = normalizeSnapshot(snapshot, created.state);
          for (const l of created.listeners) {
            try {
              l.onState?.({ ...created.state });
            } catch {
              /* listener failures must not break other subscribers */
            }
          }
        },
      });
      recordProviderSubscription(providerId, 1);
      created.subscription = subscription;
      this.channels.set(key, created);
      channel = created;
    }

    channel.listeners.add(listener);
    try {
      listener.onState?.({ ...channel.state, state: channel.state.state === "idle" ? "connecting" : channel.state.state });
    } catch {
      /* ignore */
    }

    let closed = false;
    return {
      close: () => {
        if (closed) return;
        closed = true;
        const current = this.channels.get(key);
        if (!current) return;
        current.listeners.delete(listener);
        if (current.listeners.size === 0) {
          this.channels.delete(key);
          recordProviderSubscription(current.providerId, -1);
          try {
            current.subscription?.close();
          } catch {
            /* ignore cleanup errors */
          }
        }
      },
    };
  }

  private broadcast(channel: Channel, event: StreamEvent): void {
    for (const listener of channel.listeners) {
      try {
        listener.onEvent(event);
      } catch {
        /* ignore listener errors */
      }
    }
  }

  /** Close every active subscription (used by tests and shutdown hooks). */
  closeAll(): void {
    for (const [key, channel] of this.channels) {
      try {
        channel.subscription?.close();
      } catch {
        /* ignore */
      }
      recordProviderSubscription(channel.providerId, -1);
      this.channels.delete(key);
    }
  }
}

export const marketStreamHub = new StreamHub();
