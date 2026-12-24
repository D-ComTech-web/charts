export type Timeframe =
  | "1m"
  | "2m"
  | "3m"
  | "5m"
  | "10m"
  | "15m"
  | "30m"
  | "45m"
  | "1h"
  | "2h"
  | "3h"
  | "4h"
  | "6h"
  | "8h"
  | "12h"
  | "1d"
  | "2d"
  | "3d"
  | "1w"
  | "1M";

export type TimeframeGroup = "Minutes" | "Hours" | "Days" | "Weeks & months";

export interface TimeframeDef {
  id: Timeframe;
  label: string;
  seconds: number;
  group: TimeframeGroup;
}

export const TIMEFRAMES: TimeframeDef[] = [
  { id: "1m", label: "1m", seconds: 60, group: "Minutes" },
  { id: "2m", label: "2m", seconds: 120, group: "Minutes" },
  { id: "3m", label: "3m", seconds: 180, group: "Minutes" },
  { id: "5m", label: "5m", seconds: 300, group: "Minutes" },
  { id: "10m", label: "10m", seconds: 600, group: "Minutes" },
  { id: "15m", label: "15m", seconds: 900, group: "Minutes" },
  { id: "30m", label: "30m", seconds: 1800, group: "Minutes" },
  { id: "45m", label: "45m", seconds: 2700, group: "Minutes" },
  { id: "1h", label: "1H", seconds: 3600, group: "Hours" },
  { id: "2h", label: "2H", seconds: 7200, group: "Hours" },
  { id: "3h", label: "3H", seconds: 10800, group: "Hours" },
  { id: "4h", label: "4H", seconds: 14400, group: "Hours" },
  { id: "6h", label: "6H", seconds: 21600, group: "Hours" },
  { id: "8h", label: "8H", seconds: 28800, group: "Hours" },
  { id: "12h", label: "12H", seconds: 43200, group: "Hours" },
  { id: "1d", label: "1D", seconds: 86400, group: "Days" },
  { id: "2d", label: "2D", seconds: 172800, group: "Days" },
  { id: "3d", label: "3D", seconds: 259200, group: "Days" },
  { id: "1w", label: "1W", seconds: 604800, group: "Weeks & months" },
  { id: "1M", label: "1M", seconds: 2592000, group: "Weeks & months" },
];

/** Ordered groups for the "All timeframes" pickers. */
export const TIMEFRAME_GROUPS: Array<{ label: TimeframeGroup; items: TimeframeDef[] }> = (
  ["Minutes", "Hours", "Days", "Weeks & months"] as TimeframeGroup[]
).map((label) => ({ label, items: TIMEFRAMES.filter((t) => t.group === label) }));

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

export interface BookQuote {
  symbol: string;
  provider: ProviderId;
  bid: number | null;
  ask: number | null;
  bidQty: number | null;
  askQty: number | null;
  /** Unix epoch seconds of the book snapshot (or null when the feed has no live book). */
  time: number | null;
  status: DataStatus;
}

export function isTimeframe(value: unknown): value is Timeframe {
  return typeof value === "string" && TIMEFRAMES.some((t) => t.id === value);
}

export function isProvider(value: unknown): value is ProviderId {
  return value === "binance" || value === "yahoo" || value === "demo";
}
