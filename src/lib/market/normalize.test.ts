import { describe, expect, it } from "vitest";
import { createNormalizedTick, midBar, midPrice, normalizeBook, roundToPrecision, spreadOf, toUtcEpochMs, toUtcEpochSeconds } from "./normalize";

describe("normalize helpers", () => {
  it("computes mid only when both bid and ask are valid prices", () => {
    expect(midPrice(1.1, 1.1004)).toBeCloseTo(1.1002, 10);
    expect(midPrice(1.1, undefined)).toBeUndefined();
    expect(midPrice(undefined, 1.1004)).toBeUndefined();
    expect(midPrice(0, 1.1)).toBeUndefined();
    expect(midPrice(1.1004, 1.1)).toBeCloseTo(1.1002, 10);
  });

  it("computes spread and rejects inverted quotes", () => {
    expect(spreadOf(1.1, 1.1004)).toBeCloseTo(0.0004, 10);
    expect(spreadOf(1.1004, 1.1)).toBeUndefined();
    expect(spreadOf(1.1, undefined)).toBeUndefined();
  });

  it("keeps bid, ask and mid distinct when normalizing a book", () => {
    const book = normalizeBook({ bid: 1.101, ask: 1.1013, precision: 5 });
    expect(book).toEqual({ bid: 1.101, ask: 1.1013, mid: 1.10115, spread: 0.0003, precision: 5, basis: "mid" });
  });

  it("does not invent bid or ask from a published mid", () => {
    const book = normalizeBook({ publishedMid: 341.38, precision: 2 });
    expect(book).toEqual({ mid: 341.38, precision: 2, basis: "mid" });
    expect(book?.bid).toBeUndefined();
    expect(book?.ask).toBeUndefined();
    expect(book?.spread).toBeUndefined();
  });

  it("uses a published mid only when bid/ask are missing", () => {
    const book = normalizeBook({ bid: 341.34, ask: 341.42, publishedMid: 999, precision: 2 });
    expect(book?.mid).toBe(341.38);
    expect(book).not.toHaveProperty("bid", undefined);
  });

  it("rounds with provider precision without losing whole numbers", () => {
    expect(roundToPrecision(1.101149, 5)).toBe(1.10115);
    expect(roundToPrecision(341.384999, 2)).toBe(341.38);
    expect(roundToPrecision(1.1, undefined)).toBe(1.1);
  });

  it("normalizes ISO strings, epoch seconds and epoch milliseconds to UTC", () => {
    expect(toUtcEpochMs("2023-11-14T22:00:00.000000000Z")).toBe(1699999200000);
    expect(toUtcEpochMs("2023-11-14T22:00:00Z")).toBe(1699999200000);
    expect(toUtcEpochMs("2023-11-14 22:00:00")).toBe(1699999200000);
    expect(toUtcEpochMs(1699999200)).toBe(1699999200000);
    expect(toUtcEpochMs(1699999200000)).toBe(1699999200000);
    expect(toUtcEpochSeconds("2023-11-14T22:00:00Z")).toBe(1699999200);
    expect(toUtcEpochMs("not a date")).toBeNull();
    expect(toUtcEpochSeconds(undefined)).toBeNull();
  });

  it("builds a normalized tick keeping bid/ask/mid/spread/precision/basis", () => {
    const tick = createNormalizedTick({
      provider: "oanda",
      symbol: "EUR_USD",
      time: "2023-11-14T22:00:00.000000000Z",
      bid: 1.101,
      ask: 1.1013,
      precision: 5,
      receivedAt: 1699999200000,
    });
    expect(tick).toEqual({
      time: 1699999200,
      price: 1.10115,
      provider: "oanda",
      symbol: "EUR_USD",
      bid: 1.101,
      ask: 1.1013,
      mid: 1.10115,
      spread: 0.0003,
      precision: 5,
      providerTimestampMs: 1699999200000,
      receivedAt: 1699999200000,
      basis: "mid",
    });
  });

  it("returns null for ticks with no valid price or timestamp", () => {
    expect(createNormalizedTick({ provider: "oanda", symbol: "EUR_USD", time: "2023-11-14T22:00:00Z" })).toBeNull();
    expect(createNormalizedTick({ provider: "oanda", symbol: "EUR_USD", time: "bad", bid: 1.1, ask: 1.2 })).toBeNull();
    expect(createNormalizedTick({ provider: "deriv", symbol: "R_100", time: 1699999200, quote: 341.38, bid: 341.34, ask: 341.42, precision: 2 })?.price).toBe(341.38);
  });

  it("builds a mid bar from bid and ask OHLC bars with spread at close", () => {
    const mixed = midBar(
      { open: 1.1, high: 1.101, low: 1.099, close: 1.1005 },
      { open: 1.1002, high: 1.1012, low: 1.0992, close: 1.1009 },
    );
    expect(mixed).not.toBeNull();
    expect(mixed!.bar.open).toBeCloseTo(1.1001, 10);
    expect(mixed!.bar.high).toBeCloseTo(1.1011, 10);
    expect(mixed!.bar.low).toBeCloseTo(1.0991, 10);
    expect(mixed!.bar.close).toBeCloseTo(1.1007, 10);
    expect(mixed!.spreadAtClose).toBeCloseTo(0.0004, 10);
    expect(midBar(undefined, { open: 1, high: 1, low: 1, close: 1 })).toBeNull();
    expect(midBar({ open: 1, high: 1.2, low: 1, close: 1.1 }, { open: 1, high: 1.2, low: 0.9, close: 1 })).toBeNull();
  });
});
