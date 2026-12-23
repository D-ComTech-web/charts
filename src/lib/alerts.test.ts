import { describe, expect, it } from "vitest";
import {
  ALERT_CONDITIONS,
  alertConditionDef,
  evaluateAlert,
  isAlertConditionType,
  type AlertConditionType,
  type AlertEvaluationInput,
} from "./alerts";
import type { Candle, Quote } from "./types";

const START = 1_700_000_000;
const STEP = 3600;

function mk(prices: number[], spread = 0.4): Candle[] {
  return prices.map((p, i) => ({
    time: START + i * STEP,
    open: i === 0 ? p : prices[i - 1]!,
    high: p + spread,
    low: p - spread,
    close: p,
    volume: 1000,
  }));
}

function quote(price: number, changePercent = 0): Quote {
  return {
    symbol: "BTCUSDT",
    provider: "binance",
    price,
    change: 0,
    changePercent,
    high: price,
    low: price,
    volume: 1000,
    time: START,
    status: "live",
  };
}

const REVERSAL_PRICES = [10, 11, 12, 11.5, 10.8, 10.2, 11, 12, 13, 14, 15, 14.5, 13.5, 12.5, 11.5, 10.5, 9.5, 9, 8.5, 8, 7.5];
const candles = mk(REVERSAL_PRICES);

function run(partial: Partial<AlertEvaluationInput> & { conditionType: AlertConditionType }) {
  return evaluateAlert({
    timeframe: "1h",
    candles,
    quote: null,
    threshold: null,
    ...partial,
  });
}

describe("alert condition registry", () => {
  it("recognises exactly the advertised condition types", () => {
    for (const c of ALERT_CONDITIONS) {
      expect(isAlertConditionType(c.type)).toBe(true);
      expect(alertConditionDef(c.type).type).toBe(c.type);
    }
    expect(isAlertConditionType("not_a_condition")).toBe(false);
    expect(isAlertConditionType(null)).toBe(false);
    expect(alertConditionDef("nonsense" as AlertConditionType).type).toBe(ALERT_CONDITIONS[0]!.type);
  });
});

describe("price level conditions are edge-triggered", () => {
  it("triggers once when price crosses above the threshold and not while it stays above", () => {
    const first = run({ conditionType: "price_above", threshold: 100, quote: quote(101) });
    expect(first.triggered).toBe(true);
    expect(first.observed).toBe(101);
    expect(first.nextState.conditionMet).toBe(true);
    expect(first.message).toContain("is above 100");

    // Next poll, still above → suppressed because the condition was already met.
    const second = run({ conditionType: "price_above", threshold: 100, quote: quote(102), state: first.nextState });
    expect(second.triggered).toBe(false);
    expect(second.observed).toBe(102);
    expect(second.nextState.conditionMet).toBe(true);

    // Falls back below → not triggered and the edge gate resets.
    const back = run({ conditionType: "price_above", threshold: 100, quote: quote(99), state: second.nextState });
    expect(back.triggered).toBe(false);
    expect(back.nextState.conditionMet).toBe(false);
    expect(back.message).toContain("is not above 100");

    // Crosses above again → fresh trigger.
    const again = run({ conditionType: "price_above", threshold: 100, quote: quote(101), state: back.nextState });
    expect(again.triggered).toBe(true);
    expect(again.nextState.conditionMet).toBe(true);
  });

  it("applies the same edge logic to price_below", () => {
    const first = run({ conditionType: "price_below", threshold: 100, quote: quote(99.5) });
    expect(first.triggered).toBe(true);
    const second = run({ conditionType: "price_below", threshold: 100, quote: quote(98), state: first.nextState });
    expect(second.triggered).toBe(false);
    const recovery = run({ conditionType: "price_below", threshold: 100, quote: quote(100), state: second.nextState });
    expect(recovery.triggered).toBe(false);
    expect(recovery.nextState.conditionMet).toBe(false);
  });

  it("falls back to the last candle close when no quote is supplied", () => {
    const res = run({ conditionType: "price_above", threshold: 7, quote: null });
    expect(res.observed).toBe(7.5);
    expect(res.triggered).toBe(true);
  });

  it("never triggers when price or threshold data is missing", () => {
    const noThreshold = run({ conditionType: "price_above", threshold: null, quote: quote(120) });
    expect(noThreshold).toMatchObject({ triggered: false, observed: null, message: "Price or threshold unavailable." });

    const noData = evaluateAlert({ conditionType: "price_above", threshold: 100, timeframe: "1h", candles: [], quote: null });
    expect(noData.triggered).toBe(false);
    expect(noData.observed).toBeNull();
    expect(noData.nextState.conditionMet).toBe(false);
  });
});

describe("percent change conditions", () => {
  it("uses the quote change percent and resets the edge gate once it pulls back", () => {
    const first = run({ conditionType: "pct_change_above", threshold: 2, quote: quote(100, 2.5) });
    expect(first.triggered).toBe(true);
    expect(first.observed).toBe(2.5);
    expect(first.message).toContain("24h change 2.50% vs 2%");

    const second = run({ conditionType: "pct_change_above", threshold: 2, quote: quote(100, 3), state: first.nextState });
    expect(second.triggered).toBe(false);

    const reset = run({ conditionType: "pct_change_above", threshold: 2, quote: quote(100, 1), state: second.nextState });
    expect(reset.triggered).toBe(false);
    expect(reset.nextState.conditionMet).toBe(false);

    const below = run({ conditionType: "pct_change_below", threshold: -2, quote: quote(100, -2.2) });
    expect(below.triggered).toBe(true);
    expect(below.observed).toBe(-2.2);
  });

  it("returns no data when neither a quote change nor sufficient candles are available", () => {
    const res = evaluateAlert({ conditionType: "pct_change_above", threshold: 2, timeframe: "1h", candles: [mk([10])[0]!], quote: null });
    expect(res).toMatchObject({ triggered: false, observed: null, message: "24h change unavailable." });
  });
});

describe("RSI conditions", () => {
  it("computes RSI from candles, reports it as observed and respects thresholds", () => {
    const rising = mk(Array.from({ length: 30 }, (_, i) => 100 + i));
    const res = run({ conditionType: "rsi_above", threshold: 70, candles: rising });
    expect(res.triggered).toBe(true);
    expect(res.observed).toBeCloseTo(100, 8);
    expect(res.message).toContain("RSI(14) is 100.00 vs 70");

    const suppressed = run({ conditionType: "rsi_above", threshold: 70, candles: rising, state: res.nextState });
    expect(suppressed.triggered).toBe(false);

    const falling = mk(Array.from({ length: 30 }, (_, i) => 200 - i));
    const below = run({ conditionType: "rsi_below", threshold: 30, candles: falling });
    expect(below.triggered).toBe(true);
    expect(below.observed).toBeCloseTo(0, 8);
  });

  it("reports why it cannot evaluate when history is too short", () => {
    const res = run({ conditionType: "rsi_above", threshold: 70, candles: mk([100, 101, 102]) });
    expect(res.triggered).toBe(false);
    expect(res.observed).toBeNull();
    expect(res.message).toContain("Need at least 15 candles for RSI(14)");
    expect(res.nextState.conditionMet).toBe(false);
  });
});

describe("moving average cross conditions", () => {
  // SMA(2) crosses above SMA(3) on the final bar of a 5-bar series.
  const crossUp = mk([10, 10, 10, 9, 12]);
  // ...and crosses below on the final bar of this one.
  const crossDown = mk([10, 10, 10, 11, 8]);

  it("detects a fresh SMA fast-over-slow cross only on the cross bar", () => {
    const hit = run({ conditionType: "ma_cross_above", candles: crossUp, params: { fastPeriod: 2, slowPeriod: 3 } });
    expect(hit.triggered).toBe(true);
    expect(hit.observed).toBeCloseTo(10.5 - 10.3333333333, 5);
    expect(hit.message).toContain("cross confirmed");

    const held = run({ conditionType: "ma_cross_above", candles: mk([10, 10, 10, 9, 12, 12.5]), params: { fastPeriod: 2, slowPeriod: 3 } });
    expect(held.triggered).toBe(false);
    expect(held.message).toContain("no fresh cross");
    expect(held.observed).toBeCloseTo(12.25 - 11.1666666667, 5);
  });

  it("detects a fresh bear cross and applies edge gating across polls", () => {
    const hit = run({ conditionType: "ma_cross_below", candles: crossDown, params: { fastPeriod: 2, slowPeriod: 3 } });
    expect(hit.triggered).toBe(true);
    expect(hit.nextState.conditionMet).toBe(true);
    const pollAgain = run({ conditionType: "ma_cross_below", candles: crossDown, params: { fastPeriod: 2, slowPeriod: 3 }, state: hit.nextState });
    expect(pollAgain.triggered).toBe(false);
  });

  it("clamps invalid slow periods above the fast period and reports insufficient history", () => {
    const short = run({ conditionType: "ma_cross_above", candles: crossUp, params: { fastPeriod: 2, slowPeriod: 2 } });
    // slow is coerced to fast + 1 = 3 → needs 4 candles, which crossUp has, so it still evaluates.
    expect(short.observed).not.toBeNull();

    const tooFew = run({ conditionType: "ma_cross_above", candles: mk([10, 10]), params: { fastPeriod: 2, slowPeriod: 3 } });
    expect(tooFew.triggered).toBe(false);
    expect(tooFew.message).toBe("Need at least 4 candles for SMA 2/3 cross.");
  });
});

describe("market structure alert conditions", () => {
  const params = { swingLength: 1 };

  it("triggers once per new structure event timestamp", () => {
    const first = run({ conditionType: "bos_bullish", candles, params });
    expect(first.triggered).toBe(true);
    expect(first.observed).toBe(13);
    expect(first.message).toContain("BOS bullish");
    expect(first.nextState.lastEventTime).toBe(START + 8 * STEP);
    expect(first.nextState.lastTriggeredPrice).toBe(13);
    expect(first.nextState.conditionMet).toBeUndefined();

    const second = run({ conditionType: "bos_bullish", candles, params, state: first.nextState });
    expect(second.triggered).toBe(false);
    expect(second.message).toContain("BOS bullish at");
    expect(second.nextState.lastEventTime).toBe(START + 8 * STEP);
  });

  it("tracks bullish BOS and bearish CHoCH independently via their own history", () => {
    const choch = run({ conditionType: "choch_bearish", candles, params });
    expect(choch.triggered).toBe(true);
    expect(choch.observed).toBe(9.5);
    expect(choch.nextState.lastEventTime).toBe(START + 16 * STEP);

    const chochRepeat = run({ conditionType: "choch_bearish", candles, params, state: choch.nextState });
    expect(chochRepeat.triggered).toBe(false);
  });

  it("does not trigger when the requested event direction or kind is absent", () => {
    const noEvent = run({ conditionType: "bos_bearish", candles, params });
    expect(noEvent.triggered).toBe(false);
    expect(noEvent.observed).toBeNull();
    expect(noEvent.message).toContain("No BOS bearish detected");
    expect(noEvent.nextState.lastEventTime).toBeUndefined();
  });

  it("requires at least 20 candles for structure evaluation", () => {
    const short = run({ conditionType: "bos_bullish", candles: mk(Array.from({ length: 19 }, (_, i) => 10 + i)), params });
    expect(short.triggered).toBe(false);
    expect(short.message).toBe("Not enough candles for structure analysis.");
  });
});
