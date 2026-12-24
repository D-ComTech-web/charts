import type { Candle, PriceBasis, ProviderId, Timeframe } from "../types";

/**
 * Shared normalization helpers for every market-data adapter.
 * Guarantees: timestamps are UTC epoch, bid/ask/mid are never conflated, missing values stay
 * missing (undefined) instead of being fabricated, and precision is applied only when known.
 */

function clampPrecision(precision: number | undefined): number | undefined {
  if (precision === undefined || !Number.isFinite(precision)) return undefined;
  return Math.min(10, Math.max(0, Math.round(precision)));
}

export function roundToPrecision(value: number, precision: number | undefined): number {
  if (!Number.isFinite(value)) return value;
  const p = clampPrecision(precision);
  if (p === undefined) return value;
  return Number(value.toFixed(p));
}

export function isValidPrice(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

/** Midpoint of a two-sided quote. Returns undefined unless BOTH sides are valid prices. */
export function midPrice(bid: number | undefined, ask: number | undefined): number | undefined {
  if (!isValidPrice(bid) || !isValidPrice(ask)) return undefined;
  return (bid + ask) / 2;
}

/** Ask minus bid. Returns undefined unless both sides are valid and the spread is non-negative. */
export function spreadOf(bid: number | undefined, ask: number | undefined): number | undefined {
  if (!isValidPrice(bid) || !isValidPrice(ask)) return undefined;
  const spread = ask - bid;
  return spread >= 0 ? spread : undefined;
}

export interface BookFields {
  bid?: number;
  ask?: number;
  mid?: number;
  spread?: number;
  precision?: number;
  basis: PriceBasis;
}

/**
 * Normalize a two-sided quote. `published` is the provider's own price field when it has one
 * (e.g. Deriv's `quote`); it is only used as `mid` when the provider itself defines it as the
 * midpoint. Bid/ask are never synthesized from mid.
 */
export function normalizeBook(
  input: { bid?: number; ask?: number; publishedMid?: number; precision?: number },
): BookFields | null {
  const precision = clampPrecision(input.precision);
  const bid = isValidPrice(input.bid) ? roundToPrecision(input.bid, precision) : undefined;
  const ask = isValidPrice(input.ask) ? roundToPrecision(input.ask, precision) : undefined;
  const derivedMid = midPrice(bid, ask);
  const mid = derivedMid !== undefined ? roundToPrecision(derivedMid, precision) : isValidPrice(input.publishedMid) ? roundToPrecision(input.publishedMid, precision) : undefined;
  if (mid === undefined && bid === undefined && ask === undefined) return null;
  const spread = spreadOf(bid, ask);
  return {
    ...(bid !== undefined ? { bid } : {}),
    ...(ask !== undefined ? { ask } : {}),
    ...(mid !== undefined ? { mid } : {}),
    ...(spread !== undefined ? { spread: precision !== undefined ? roundToPrecision(spread, precision) : spread } : {}),
    ...(precision !== undefined ? { precision } : {}),
    basis: mid !== undefined ? "mid" : bid !== undefined ? "bid" : "ask",
  };
}

/** Parse a provider timestamp (ISO string, epoch seconds or epoch milliseconds) into UTC epoch ms. */
export function toUtcEpochMs(value: unknown): number | null {
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return null;
    if (/^\d+(\.\d+)?$/.test(trimmed)) return toUtcEpochMs(Number(trimmed));
    const normalized = /^\d{4}-\d{2}-\d{2}$/.test(trimmed)
      ? `${trimmed}T00:00:00Z`
      : /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2})?/.test(trimmed) && !/[zZ]|[+-]\d{2}:?\d{2}$/.test(trimmed)
        ? `${trimmed.replace(" ", "T")}Z`
        : trimmed;
    const ms = Date.parse(normalized);
    return Number.isFinite(ms) ? ms : null;
  }
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    return value > 1e12 ? Math.round(value) : Math.round(value * 1000);
  }
  return null;
}

/** Provider timestamp → UTC epoch seconds (bar open times are whole seconds). */
export function toUtcEpochSeconds(value: unknown): number | null {
  const ms = toUtcEpochMs(value);
  return ms === null ? null : Math.floor(ms / 1000);
}

export interface NormalizedTickInput {
  provider: ProviderId;
  symbol: string;
  /** Provider timestamp: ISO string, epoch seconds or epoch milliseconds. */
  time: unknown;
  bid?: number;
  ask?: number;
  /** Provider-published quote/mid price (e.g. Deriv `tick.quote`). */
  quote?: number;
  last?: number;
  precision?: number;
  /** Server receive time (epoch ms). Defaults to Date.now(). */
  receivedAt?: number;
}

export interface NormalizedTick {
  time: number;
  price: number;
  provider: ProviderId;
  symbol: string;
  bid?: number;
  ask?: number;
  mid?: number;
  last?: number;
  spread?: number;
  precision?: number;
  providerTimestampMs: number;
  receivedAt: number;
  basis: PriceBasis;
}

/**
 * Build the unified tick shape from any provider payload.
 * Chart `price` prefers the provider's published quote (mid/last), then mid, then last.
 * Returns null when no valid price can be derived — no placeholder values.
 */
export function createNormalizedTick(input: NormalizedTickInput): NormalizedTick | null {
  const tsMs = toUtcEpochMs(input.time);
  if (tsMs === null) return null;
  const publish = isValidPrice(input.quote) ? input.quote : isValidPrice(input.last) ? input.last : undefined;
  const book = normalizeBook({ bid: input.bid, ask: input.ask, publishedMid: publish, precision: input.precision });
  if (!book) return null;
  const price = publish ?? book.mid ?? book.bid ?? book.ask;
  if (!isValidPrice(price)) return null;
  const basis: PriceBasis = publish !== undefined ? book.basis : "mid";
  return {
    time: Math.floor(tsMs / 1000),
    price: roundToPrecision(price, book.precision),
    provider: input.provider,
    symbol: input.symbol,
    ...(book.bid !== undefined ? { bid: book.bid } : {}),
    ...(book.ask !== undefined ? { ask: book.ask } : {}),
    ...(book.mid !== undefined ? { mid: book.mid } : {}),
    ...(isValidPrice(input.last) ? { last: roundToPrecision(input.last, book.precision) } : {}),
    ...(book.spread !== undefined ? { spread: book.spread } : {}),
    ...(book.precision !== undefined ? { precision: book.precision } : {}),
    providerTimestampMs: tsMs,
    receivedAt: input.receivedAt ?? Date.now(),
    basis,
  };
}

export interface CandleMeta {
  provider: ProviderId;
  symbol: string;
  timeframe: Timeframe;
  basis: PriceBasis;
  precision?: number;
  spreadAtClose?: number;
  receivedAt?: number;
}

/** Attach the normalized provider/timeframe/basis metadata to a candle. */
export function annotateCandle(candle: Candle, meta: CandleMeta): Candle {
  return {
    ...candle,
    source: meta.provider,
    provider: meta.provider,
    symbol: meta.symbol,
    timeframe: meta.timeframe,
    basis: meta.basis,
    ...(meta.precision !== undefined ? { precision: meta.precision } : {}),
    ...(meta.spreadAtClose !== undefined ? { spreadAtClose: meta.spreadAtClose } : {}),
    ...(meta.receivedAt !== undefined ? { receivedAt: meta.receivedAt } : {}),
  };
}

export interface MidBar {
  open: number;
  high: number;
  low: number;
  close: number;
}

/** Build a mid-price OHLC bar from bid and ask OHLC bars. Both sides must be complete. */
export function midBar(bid: MidBar | undefined, ask: MidBar | undefined): { bar: MidBar; spreadAtClose: number } | null {
  if (!bid || !ask) return null;
  const fields = ["open", "high", "low", "close"] as const;
  if (!fields.every((f) => isValidPrice(bid[f]) && isValidPrice(ask[f]))) return null;
  const spreadAtClose = ask.close - bid.close;
  if (spreadAtClose < 0) return null;
  return {
    bar: {
      open: (bid.open + ask.open) / 2,
      high: (bid.high + ask.high) / 2,
      low: (bid.low + ask.low) / 2,
      close: (bid.close + ask.close) / 2,
    },
    spreadAtClose,
  };
}
