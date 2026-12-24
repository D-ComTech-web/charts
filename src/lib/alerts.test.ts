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

describe("SLK alert triggers: crossing, rejection and confirmation patterns", () => {
  function bar(time: number, open: number, high: number, low: number, close: number): Candle {
    return { time, open, high, low, close, volume: 1000 };
  }

  it("Triggers crossing up/down only on the bar that trades through the level from the other side", () => {
    const bars = [bar(START, 99, 100.5, 98.5, 100), bar(START + STEP, 100, 106, 99.5, 105)];
    const up = run({ conditionType: "price_cross_above", candles: bars, threshold: 105 });
    expect(up.triggered).toBe(true);
    // Next bar starts above the level, so it is no longer a crossing even though it trades higher.
    const stillUp = run({
      conditionType: "price_cross_above",
      candles: [...bars, bar(START + 2 * STEP, 105, 108, 104, 107)],
      threshold: 105,
    });
    expect(stillUp.triggered).toBe(false);
    // Not touched at all.
    const miss = run({ conditionType: "price_cross_above", candles: bars, threshold: 120 });
    expect(miss.triggered).toBe(false);
  });

  it("Triggers rejection above and below only when the wick breaks the level and the close returns", () => {
    const rejection = [bar(START, 99, 100.5, 98.5, 100), bar(START + STEP, 104.8, 106.4, 104.2, 104.6)];
    expect(run({ conditionType: "rejection_above", candles: rejection, threshold: 106 }).triggered).toBe(true);
    expect(run({ conditionType: "rejection_below", candles: rejection, threshold: 106 }).triggered).toBe(false);

    const support = [bar(START, 101, 101.5, 99.5, 100), bar(START + STEP, 100.2, 100.9, 97.6, 100.4)];
    expect(run({ conditionType: "rejection_below", candles: support, threshold: 98 }).triggered).toBe(true);
    expect(run({ conditionType: "rejection_above", candles: support, threshold: 98 }).triggered).toBe(false);
  });

  it("Detects 4th's pin bars and gates repeat notifications through the edge state", () => {
    const bullPin = [bar(START, 101, 101.5, 99.5, 100), bar(START + STEP, 100.2, 100.6, 96, 100.3)];
    const res = run({ conditionType: "pin_bar_bullish", candles: bullPin });
    expect(res.triggered).toBe(true);
    expect(run({ conditionType: "pin_bar_bearish", candles: bullPin }).triggered).toBe(false);
    expect(run({ conditionType: "pin_bar_bullish", candles: bullPin, state: { conditionMet: true } }).triggered).toBe(false);

    const bearPin = [bar(START, 100, 101.5, 99.5, 100.8), bar(START + STEP, 101.2, 105.5, 100.9, 101.4)];
    expect(run({ conditionType: "pin_bar_bearish", candles: bearPin }).triggered).toBe(true);
    expect(run({ conditionType: "pin_bar_bullish", candles: bearPin }).triggered).toBe(false);
  });

  it("Detects CISD when the latest candle closes through the prior opposite-colour candle's open", () => {
    const bearishThenReclaim = [bar(START, 101, 101.5, 99.5, 100), bar(START + STEP, 100, 100.1, 97.8, 98), bar(START + 2 * STEP, 98.2, 100.8, 98.1, 100.6)];
    expect(run({ conditionType: "cisd_bullish", candles: bearishThenReclaim }).triggered).toBe(true);
    expect(run({ conditionType: "cisd_bearish", candles: bearishThenReclaim }).triggered).toBe(false);

    const noReclaim = [bar(START, 101, 101.5, 99.5, 100), bar(START + STEP, 100, 100.1, 97.8, 98), bar(START + 2 * STEP, 98.2, 99.6, 98.1, 99.4)];
    expect(run({ conditionType: "cisd_bullish", candles: noReclaim }).triggered).toBe(false);

    const bullishThenBreak = [bar(START, 99, 100.5, 98.5, 100), bar(START + STEP, 100, 102.1, 99.9, 101.8), bar(START + 2 * STEP, 101.6, 101.7, 99.2, 99.4)];
    expect(run({ conditionType: "cisd_bearish", candles: bullishThenBreak }).triggered).toBe(true);
  });
});
