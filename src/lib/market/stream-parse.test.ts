import { describe, expect, it } from "vitest";
import {
  parseBinanceKlineMessage,
  parseBinanceMiniTickerMessage,
  parseDerivCandlesResponse,
  parseDerivMessage,
  parseDerivTickHistoryResponse,
  parseSseChunk,
  parseTwelveDataMessage,
} from "./stream-parse";

describe("Binance stream parsers", () => {
  it("parses kline frames including finalization", () => {
    const msg = parseBinanceKlineMessage({
      e: "kline",
      k: { t: 1700000000000, o: "100", h: "110", l: "90", c: "105", v: "42", x: true },
    });
    expect(msg).toEqual({
      kind: "candle",
      closed: true,
      candle: { time: 1700000000, open: 100, high: 110, low: 90, close: 105, volume: 42, volumeAvailable: true, closed: true, source: "binance" },
    });
    expect(parseBinanceKlineMessage({ result: null, id: 1 })).toBeNull();
    expect(parseBinanceKlineMessage({ e: "kline", k: { t: 1, o: "x" } })).toBeNull();
  });

  it("parses miniTicker frames, raw and combined", () => {
    const ticker = { e: "24hrMiniTicker", E: 1700000000000, s: "btcusdt", c: "65000", o: "64000", h: "66000", l: "63000", q: "123456" };
    const raw = parseBinanceMiniTickerMessage(ticker);
    expect(raw).toMatchObject({ kind: "ticker", symbol: "BTCUSDT", price: 65000, open: 64000, volume: 123456 });
    const combined = parseBinanceMiniTickerMessage({ stream: "btcusdt@miniTicker", data: ticker });
    expect(combined).toMatchObject({ kind: "ticker", symbol: "BTCUSDT" });
    expect(parseBinanceMiniTickerMessage({ e: "kline" })).toBeNull();
  });
});

describe("Twelve Data stream parser", () => {
  it("parses price ticks and errors", () => {
    expect(parseTwelveDataMessage({ event: "price", symbol: "EUR/USD", price: 1.105, timestamp: 1700000000 })).toEqual({
      kind: "tick",
      price: 1.105,
      time: 1700000000,
      symbol: "EUR/USD",
    });
    expect(parseTwelveDataMessage({ event: "price", price: "1.2", timestamp: 1700000000000 })).toMatchObject({ time: 1700000000 });
    expect(parseTwelveDataMessage({ status: "error", code: 401, message: "bad key" })).toMatchObject({ kind: "error", code: "401" });
    expect(parseTwelveDataMessage({ event: "heartbeat" })).toBeNull();
    expect(parseTwelveDataMessage({ event: "price", price: "NaN" })).toBeNull();
  });
});

describe("Deriv stream parser", () => {
  it("parses ohlc, tick and error frames", () => {
    expect(parseDerivMessage({ ohlc: { open: 1, high: 2, low: 0.5, close: 1.5, open_time: 1700000000, epoch: 1700000010 } })).toMatchObject({
      kind: "candle",
      closed: false,
      candle: { time: 1700000000, open: 1, close: 1.5, volume: 0, volumeAvailable: false, source: "deriv" },
    });
    expect(parseDerivMessage({ ohlc: { open: 1, high: 2, low: 0.5, close: 1.5, open_time: 1700000000, closed: 1 } })).toMatchObject({
      kind: "candle",
      closed: true,
    });
    expect(parseDerivMessage({ tick: { quote: 100.5, epoch: 1700000000, symbol: "R_100" } })).toMatchObject({ kind: "tick", price: 100.5 });
    expect(parseDerivMessage({ error: { code: "InvalidSymbol", message: "Symbol is invalid" } })).toMatchObject({ kind: "error", code: "InvalidSymbol" });
    expect(parseDerivMessage({ msg_type: "candles", candles: [] })).toBeNull();
  });

  it("parses candles and tick history responses sorted ascending", () => {
    const candles = parseDerivCandlesResponse({
      candles: [
        { epoch: 200, open: 2, high: 3, low: 1, close: 2.5 },
        { epoch: 100, open: 1, high: 2, low: 0.5, close: 1.5 },
        { epoch: "bad" },
      ],
    });
    expect(candles.map((c) => c.time)).toEqual([100, 200]);
    expect(candles.every((c) => c.volumeAvailable === false)).toBe(true);
    const ticks = parseDerivTickHistoryResponse({ history: { prices: [2, 1], times: [200, 100] } });
    expect(ticks).toEqual([
      { time: 100, price: 1 },
      { time: 200, price: 2 },
    ]);
    expect(parseDerivTickHistoryResponse({})).toEqual([]);
  });
});

describe("parseSseChunk", () => {
  it("parses complete events and keeps the trailing partial block", () => {
    const input = 'event: status\ndata: {"state":"live"}\n\n: ping\n\nevent: candle\ndata: {"a":1}\n\ndata: partial';
    const { events, rest } = parseSseChunk(input);
    expect(events).toEqual([
      { event: "status", data: '{"state":"live"}' },
      { event: "candle", data: '{"a":1}' },
    ]);
    expect(rest).toBe("data: partial");
    const next = parseSseChunk(`${rest}ed\n\n`);
    expect(next.events).toEqual([{ event: "message", data: "partialed" }]);
    expect(next.rest).toBe("");
  });

  it("handles CRLF line endings", () => {
    const { events } = parseSseChunk("event: tick\r\ndata: 1\r\n\r\n");
    expect(events).toEqual([{ event: "tick", data: "1" }]);
  });
});
