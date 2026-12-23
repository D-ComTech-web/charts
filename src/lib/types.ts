export type Timeframe = "1m" | "5m" | "15m" | "30m" | "1h" | "2h" | "4h" | "1d" | "1w" | "1M";

export interface TimeframeDef {
  id: Timeframe;
  label: string;
  seconds: number;
}

export const TIMEFRAMES: TimeframeDef[] = [
  { id: "1m", label: "1m", seconds: 60 },
  { id: "5m", label: "5m", seconds: 300 },
  { id: "15m", label: "15m", seconds: 900 },
  { id: "30m", label: "30m", seconds: 1800 },
  { id: "1h", label: "1H", seconds: 3600 },
  { id: "2h", label: "2H", seconds: 7200 },
  { id: "4h", label: "4H", seconds: 14400 },
  { id: "1d", label: "1D", seconds: 86400 },
  { id: "1w", label: "1W", seconds: 604800 },
  { id: "1M", label: "1M", seconds: 2592000 },
];

export function timeframeSeconds(tf: Timeframe): number {
  return TIMEFRAMES.find((t) => t.id === tf)?.seconds ?? 3600;
}

export function timeframeLabel(tf: Timeframe): string {
  return TIMEFRAMES.find((t) => t.id === tf)?.label ?? tf;
}

export type ProviderId = "binance" | "yahoo" | "demo";
export type DataStatus = "live" | "delayed" | "sample";
export type AssetClass = "crypto" | "forex" | "stocks" | "indices" | "commodities";

export const PROVIDERS: { id: ProviderId; label: string; status: DataStatus; note: string }[] = [
  { id: "binance", label: "Binance", status: "live", note: "Spot crypto · REST history + live WebSocket candles" },
  { id: "yahoo", label: "Yahoo Finance", status: "delayed", note: "Forex, stocks, indices & commodities · delayed / unofficial" },
  { id: "demo", label: "Sample data", status: "sample", note: "Deterministic synthetic series for development only" },
];

export function providerInfo(id: ProviderId) {
  return PROVIDERS.find((p) => p.id === id) ?? PROVIDERS[0]!;
}

export function statusLabel(status: DataStatus): string {
  if (status === "live") return "Live";
  if (status === "delayed") return "Delayed";
  return "Sample data";
}

export interface Candle {
  /** Unix epoch seconds (UTC). */
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface Instrument {
  /** Provider-native symbol used in API requests (e.g. BTCUSDT, EURUSD=X, AAPL, DEMO-BTC). */
  symbol: string;
  /** Short label shown in UI. */
  display: string;
  name: string;
  provider: ProviderId;
  assetClass: AssetClass;
  status: DataStatus;
  exchange?: string;
}

export interface Quote {
  symbol: string;
  provider: ProviderId;
  price: number;
  changePercent: number;
  change?: number;
  high?: number;
  low?: number;
  volume?: number;
  time: number;
  status: DataStatus;
}

export function isTimeframe(value: unknown): value is Timeframe {
  return typeof value === "string" && TIMEFRAMES.some((t) => t.id === value);
}

export function isProvider(value: unknown): value is ProviderId {
  return value === "binance" || value === "yahoo" || value === "demo";
}
