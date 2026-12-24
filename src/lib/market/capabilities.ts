import { PROVIDER_IDS, type AssetClass, type DataStatus, type ProviderId, type Timeframe } from "../types";

export type VolumeCapability = "native" | "partial" | "unavailable" | "synthetic";

export interface ProviderCapabilities {
  id: ProviderId;
  label: string;
  /** Real-time capability class of the provider (actual connection state is tracked separately). */
  dataStatus: DataStatus;
  assetClasses: AssetClass[];
  timeframes: Timeframe[];
  historicalCandles: { available: boolean; note: string };
  liveStreaming: { available: boolean; note: string; timeframes?: Timeframe[] };
  quotes: { available: boolean; note: string };
  historicalTicks: { available: boolean; note: string };
  volume: VolumeCapability;
  marketHours: string;
  rateLimit: { requestsPerMinute: number; note: string };
  subscriptionLimit: { symbols: number; note: string };
  /** Server-only environment variable names required to activate the provider. */
  requiresCredentials: string[];
  licensing: string;
  aggregation?: string;
}

const ALL_TIMEFRAMES: Timeframe[] = [
  "1m",
  "2m",
  "3m",
  "5m",
  "10m",
  "15m",
  "30m",
  "45m",
  "1h",
  "2h",
  "3h",
  "4h",
  "6h",
  "8h",
  "12h",
  "1d",
  "2d",
  "3d",
  "1w",
  "1M",
];

export const PROVIDER_CAPABILITIES: Record<ProviderId, ProviderCapabilities> = {
  binance: {
    id: "binance",
    label: "Binance",
    dataStatus: "live",
    assetClasses: ["crypto"],
    timeframes: ALL_TIMEFRAMES,
    historicalCandles: { available: true, note: "REST /api/v3/klines with host fallback (max 1000 bars per request)." },
    liveStreaming: { available: true, note: "Public WebSocket kline streams (no API key).", timeframes: ALL_TIMEFRAMES },
    quotes: { available: true, note: "REST 24h ticker, single or batched symbols." },
    historicalTicks: { available: false, note: "Not exposed by this adapter." },
    volume: "native",
    marketHours: "Crypto spot trades 24/7 (UTC).",
    rateLimit: {
      requestsPerMinute: 1200,
      note: "Binance public REST weight limit is 1200/min per IP; this app also applies a per-IP client rate limit and short TTL cache.",
    },
    subscriptionLimit: { symbols: 1024, note: "Up to 1024 streams per WebSocket connection; this app opens one kline stream per chart." },
    requiresCredentials: [],
    licensing: "Public market data under Binance API terms; redistribution requires Binance approval.",
  },
  twelvedata: {
    id: "twelvedata",
    label: "Twelve Data",
    dataStatus: "live",
    assetClasses: ["forex", "commodities", "stocks", "indices"],
    timeframes: ALL_TIMEFRAMES,
    historicalCandles: { available: true, note: "REST /time_series (UTC, outputsize capped at 5000; request limit enforced client-side)." },
    liveStreaming: {
      available: true,
      note: "WebSocket /v1/quotes/price price stream (server-side SSE proxy; requires a plan that permits real-time streaming).",
      timeframes: ALL_TIMEFRAMES,
    },
    quotes: { available: true, note: "REST /quote single or comma-separated batch." },
    historicalTicks: { available: false, note: "Historical tick data is not available on the public API." },
    volume: "partial",
    marketHours: "Forex 24/5; equities and indices follow their exchange session; metals/commodities follow futures market hours.",
    rateLimit: {
      requestsPerMinute: 8,
      note: "Default 8 requests/min (Twelve Data free plan). Override with TWELVE_DATA_RPM for paid plans; requests are queued server-side.",
    },
    subscriptionLimit: { symbols: 120, note: "Symbols per WebSocket connection depend on your Twelve Data plan." },
    requiresCredentials: ["TWELVE_DATA_API_KEY"],
    licensing:
      "Twelve Data terms apply. Real-time and redistribution rights depend on your Twelve Data plan; credentials stay server-side.",
  },
  deriv: {
    id: "deriv",
    label: "Deriv",
    dataStatus: "live",
    assetClasses: ["synthetic"],
    timeframes: ALL_TIMEFRAMES,
    historicalCandles: {
      available: true,
      note: "WebSocket ticks_history (style=candles, granularity up to 1 day). 1W/1M are aggregated from daily candles.",
    },
    liveStreaming: {
      available: true,
      note: "WebSocket candle and tick subscriptions via a server-side proxy.",
      timeframes: ["1m", "5m", "15m", "30m", "1h", "2h", "4h", "1d"],
    },
    quotes: { available: true, note: "Latest tick plus previous daily close for change." },
    historicalTicks: { available: true, note: "WebSocket ticks_history (style=ticks)." },
    volume: "unavailable",
    marketHours: "Deriv synthetic indices quote continuously 24/7.",
    rateLimit: {
      requestsPerMinute: 60,
      note: "Deriv does not publish a fixed REST quota; this adapter rate-limits WebSocket calls and caches responses.",
    },
    subscriptionLimit: { symbols: 100, note: "One active stream per symbol/timeframe; concurrent subscriptions are capped per server instance." },
    requiresCredentials: ["DERIV_APP_ID"],
    licensing: "Deriv API terms apply. Synthetic index quotes are provided by Deriv; credentials stay server-side.",
    aggregation: "1W/1M candles are aggregated from Deriv daily candles (calendar-aligned UTC).",
  },
  yahoo: {
    id: "yahoo",
    label: "Yahoo Finance",
    dataStatus: "delayed",
    assetClasses: ["forex", "commodities", "stocks", "indices"],
    timeframes: ALL_TIMEFRAMES,
    historicalCandles: { available: true, note: "Unofficial chart endpoint with host fallback; 2H/4H aggregated from 1H bars." },
    liveStreaming: { available: false, note: "No streaming. Quotes/candles are polled and clearly labelled DELAYED." },
    quotes: { available: true, note: "Unofficial chart metadata; delayed and not guaranteed." },
    historicalTicks: { available: false, note: "Not available." },
    volume: "partial",
    marketHours: "Follows the underlying exchange session; quotes may be delayed or carry the last session close.",
    rateLimit: {
      requestsPerMinute: 30,
      note: "Unofficial endpoint with no SLA. Requests are cached and polled conservatively (90s candles, 60s quotes).",
    },
    subscriptionLimit: { symbols: 0, note: "No live subscriptions." },
    requiresCredentials: [],
    licensing:
      "Yahoo Finance is an unofficial, delayed source. Not licensed for redistribution or trading decisions — use Twelve Data or a licensed feed for production.",
    aggregation: "2H/4H candles are UTC epoch-aligned aggregates of 1H bars.",
  },
  demo: {
    id: "demo",
    label: "DEMO (sample data)",
    dataStatus: "sample",
    assetClasses: ["crypto", "forex", "commodities"],
    timeframes: ALL_TIMEFRAMES,
    historicalCandles: { available: true, note: "Deterministic synthetic generator. Never real market data." },
    liveStreaming: { available: false, note: "No streaming. Polled and labelled DEMO." },
    quotes: { available: true, note: "Synthetic sample quotes." },
    historicalTicks: { available: false, note: "Not available." },
    volume: "synthetic",
    marketHours: "Synthetic — available any time.",
    rateLimit: { requestsPerMinute: 600, note: "Local generator; still subject to per-IP route limits." },
    subscriptionLimit: { symbols: 0, note: "No live subscriptions." },
    requiresCredentials: [],
    licensing: "Synthetic sample data for development and UI testing only. Must always be labelled DEMO and is never used as a fallback.",
  },
};

export function providerCapabilities(id: ProviderId): ProviderCapabilities {
  return PROVIDER_CAPABILITIES[id];
}

export function allProviderCapabilities(): ProviderCapabilities[] {
  return PROVIDER_IDS.map((id) => PROVIDER_CAPABILITIES[id]);
}

export function providerSupportsTimeframe(id: ProviderId, timeframe: Timeframe): boolean {
  return PROVIDER_CAPABILITIES[id].timeframes.includes(timeframe);
}

export function providerSupportsStreaming(id: ProviderId, timeframe?: Timeframe): boolean {
  const live = PROVIDER_CAPABILITIES[id].liveStreaming;
  if (!live.available) return false;
  if (!timeframe) return true;
  return (live.timeframes ?? PROVIDER_CAPABILITIES[id].timeframes).includes(timeframe);
}
