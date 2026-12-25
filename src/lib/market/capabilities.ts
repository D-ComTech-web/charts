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
  oanda: {
    id: "oanda",
    label: "OANDA",
    dataStatus: "live",
    assetClasses: ["forex", "commodities"],
    timeframes: ALL_TIMEFRAMES,
    historicalCandles: {
      available: true,
      note: "v20 REST /v3/accounts/{accountID}/instruments/{instrument}/candles with price=BA (bid+ask). Candles are normalized to mid OHLC; 3m/45m/2d/3d are aggregated from M1/M15/D.",
    },
    liveStreaming: {
      available: true,
      note: "v20 HTTP chunked pricing stream (/pricing/stream) proxied server-side over SSE. Ticks carry bid/ask/mid; candle bars are built client-side from ticks.",
      timeframes: ALL_TIMEFRAMES,
    },
    quotes: { available: true, note: "REST /pricing snapshot (bid/ask/spread) for up to 75 instruments per request." },
    historicalTicks: { available: false, note: "OANDA v20 exposes a live pricing stream only; no historical tick endpoint." },
    volume: "partial",
    marketHours: "Forex 24/5 (Sunday 22:00 UTC to Friday 22:00 UTC); metals follow OANDA's trading hours.",
    rateLimit: {
      requestsPerMinute: 120,
      note: "OANDA does not publish a fixed REST quota; this adapter enforces 120 requests/min and caches responses.",
    },
    subscriptionLimit: { symbols: 100, note: "One server-side pricing stream per account/connection; concurrent chart subscriptions are capped per server instance." },
    requiresCredentials: ["OANDA_API_TOKEN", "OANDA_ACCOUNT_ID", "OANDA_ENVIRONMENT"],
    licensing:
      "OANDA v20 API terms apply. Market data is licensed for the token holder's own use; redistributing live prices to third parties requires a separate agreement with OANDA. Credentials stay server-side.",
    aggregation: "3m ← 1m, 45m ← 15m, 2d/3d ← 1d (OANDA has no native granularity for these).",
  },
  fxcm: {
    id: "fxcm",
    label: "FXCM",
    dataStatus: "delayed",
    assetClasses: ["forex"],
    timeframes: ALL_TIMEFRAMES,
    historicalCandles: {
      available: true,
      note: "FXCM public weekly candle archive (candledata.fxcorporate.com): m1 and H1 CSV.gz per instrument/week with bid and ask OHLC. Bars are normalized to mid OHLC. The current week is published with a lag.",
    },
    liveStreaming: {
      available: false,
      note: "FXCM's streaming APIs (ForexConnect / Java API / FIX) require an account entitlement and a separate runtime. This adapter supports an operator-configured relay via FXCM_STREAM_WS_URL instead of fabricating a browser endpoint.",
    },
    quotes: { available: true, note: "Latest archived bid/ask close (delayed)." },
    historicalTicks: { available: false, note: "Not published by the archive." },
    volume: "unavailable",
    marketHours: "Forex 24/5; archive files are weekly (Sunday 22:00 UTC open to Friday 21:00 UTC close).",
    rateLimit: {
      requestsPerMinute: 60,
      note: "Public archive without an SLA; this adapter rate-limits requests and caches parsed week files.",
    },
    subscriptionLimit: { symbols: 0, note: "No streaming unless an operator-configured FXCM_STREAM_WS_URL relay is present." },
    requiresCredentials: [],
    licensing:
      "FXCM public historical candle data is provided for personal use only and must not be redistributed or used for commercial redistribution without FXCM's permission. Live data requires an FXCM account entitlement.",
    aggregation: "5m/15m/30m/1h/2h/4h ← from m1 or H1; 1d from H1; 1w/1M from calendar aggregation of daily bars.",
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
    aggregation:
      "Legacy forex source: removed from default forex routing in favour of OANDA (primary) and FXCM (secondary). Still selectable explicitly for stocks, indices and commodities.",
  },
  deriv: {
    id: "deriv",
    label: "Deriv",
    dataStatus: "live",
    assetClasses: ["synthetic"],
    timeframes: ALL_TIMEFRAMES,
    historicalCandles: {
      available: true,
      note: "Public market-data WebSocket (wss://api.derivws.com/trading/v1/options/ws/public) ticks_history style=candles, granularity up to 1 day. 1W/1M are aggregated from daily candles.",
    },
    liveStreaming: {
      available: true,
      note: "Public market-data WebSocket ohlc candle subscription and tick subscription via a server-side SSE proxy.",
      timeframes: ["1m", "5m", "15m", "30m", "1h", "2h", "4h", "1d"],
    },
    quotes: { available: true, note: "Latest tick (quote/bid/ask) plus previous daily close for change." },
    historicalTicks: { available: true, note: "Public WebSocket ticks_history (style=ticks)." },
    volume: "unavailable",
    marketHours: "Deriv synthetic indices quote continuously 24/7.",
    rateLimit: {
      requestsPerMinute: 60,
      note: "Deriv does not publish a fixed REST quota; this adapter rate-limits WebSocket calls and caches responses.",
    },
    subscriptionLimit: { symbols: 100, note: "One active stream per symbol/timeframe; concurrent subscriptions are capped per server instance." },
    requiresCredentials: [],
    licensing:
      "Deriv API terms apply. Synthetic index quotes are provided by Deriv and are Deriv's proprietary products; DERIV_APP_ID is optional on the public market-data endpoint and only used when DERIV_WS_URL points at a legacy app_id-based endpoint.",
    aggregation: "1W/1M candles are aggregated from Deriv daily candles (calendar-aligned UTC).",
  },
  yahoo: {
    id: "yahoo",
    label: "Yahoo Finance",
    dataStatus: "delayed",
    assetClasses: ["forex", "commodities", "stocks", "indices", "crypto"],
    timeframes: ALL_TIMEFRAMES,
    historicalCandles: { available: true, note: "Unofficial chart endpoint with host fallback; 2H/4H aggregated from 1H bars. Crypto is USD-composite and delayed." },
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

/**
 * Whether a provider can open a live subscription. FXCM's streaming APIs need a separate runtime,
 * so it is only streamable when the operator has configured the FXCM stream relay.
 */
export function providerSupportsStreaming(id: ProviderId, timeframe?: Timeframe, env?: Record<string, string | undefined>): boolean {
  const live = PROVIDER_CAPABILITIES[id].liveStreaming;
  const relayConfigured = id === "fxcm" && Boolean((env ?? process.env).FXCM_STREAM_WS_URL?.trim());
  if (!live.available && !relayConfigured) return false;
  if (!timeframe) return true;
  return (live.timeframes ?? PROVIDER_CAPABILITIES[id].timeframes).includes(timeframe);
}
