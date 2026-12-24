import type { Candle, DataStatus, Instrument, ProviderId, Quote, Tick, Timeframe } from "../types";
import type { ProviderCapabilities } from "./capabilities";
import type { ConnectionSnapshot } from "./connection";

export type MarketErrorCode =
  | "provider_error"
  | "not_configured"
  | "unsupported_timeframe"
  | "unsupported_symbol"
  | "unknown_symbol"
  | "unsupported_operation"
  | "rate_limited"
  | "no_data"
  | "network_error"
  | "provider_unavailable"
  | "authentication_error"
  | "subscription_error";

export interface MarketDataErrorOptions {
  code?: MarketErrorCode;
  missingEnv?: string[];
  cause?: unknown;
  retryAfterSec?: number;
}

export class MarketDataError extends Error {
  provider: ProviderId;
  code: MarketErrorCode;
  missingEnv?: string[];
  retryAfterSec?: number;
  constructor(provider: ProviderId, message: string, options: MarketDataErrorOptions = {}) {
    super(message);
    this.name = "MarketDataError";
    this.provider = provider;
    this.code = options.code ?? "provider_error";
    this.missingEnv = options.missingEnv;
    this.retryAfterSec = options.retryAfterSec;
    if (options.cause !== undefined) {
      (this as { cause?: unknown }).cause = options.cause;
    }
  }
}

export interface WebSocketLike {
  onopen: ((event: unknown) => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onerror: ((event: unknown) => void) | null;
  onclose: ((event: { code?: number; reason?: string }) => void) | null;
  send(data: string): void;
  close(): void;
  readyState?: number;
}

export type WebSocketFactory = (url: string) => WebSocketLike;

export interface ProviderStreamHandlers {
  onCandle?: (candle: Candle, meta?: { closed?: boolean }) => void;
  onTick?: (tick: Tick) => void;
  onQuote?: (quote: Quote) => void;
  onStateChange?: (snapshot: ConnectionSnapshot) => void;
  socketFactory?: WebSocketFactory;
}

export interface ProviderSubscription {
  close(): void;
}

export interface MarketProvider {
  id: ProviderId;
  label: string;
  dataStatus: DataStatus;
  capabilities: ProviderCapabilities;
  isConfigured(env?: Record<string, string | undefined>): boolean;
  missingEnv(env?: Record<string, string | undefined>): string[];
  normalizeSymbol(symbol: string): string;
  getCandles(symbol: string, timeframe: Timeframe, limit: number): Promise<Candle[]>;
  getQuote(symbol: string): Promise<Quote>;
  getQuotes(symbols: string[]): Promise<Quote[]>;
  searchSymbols(query: string, limit?: number): Promise<Instrument[]>;
  subscribe?(symbol: string, timeframe: Timeframe, handlers: ProviderStreamHandlers): ProviderSubscription;
  getTickHistory?(symbol: string, count: number): Promise<Tick[]>;
}
