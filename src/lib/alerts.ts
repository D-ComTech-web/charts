import { analyzeStructure } from "./structure";
import { rsi, sma } from "./indicators";
import type { Candle, Quote, Timeframe } from "./types";
import { timeframeSeconds } from "./types";

export type AlertConditionType =
  | "price_above"
  | "price_below"
  | "pct_change_above"
  | "pct_change_below"
  | "candle_close_above"
  | "candle_close_below"
  | "rsi_above"
  | "rsi_below"
  | "ma_cross_above"
  | "ma_cross_below"
  | "bos_bullish"
  | "bos_bearish"
  | "choch_bullish"
  | "choch_bearish";

export interface AlertConditionDef {
  type: AlertConditionType;
  label: string;
  group: "Price" | "Momentum" | "Moving averages" | "Market structure";
  /** What the threshold number means (null = no number needed). */
  thresholdLabel: string | null;
  defaultThreshold: number | null;
  needsCandles: boolean;
}

export const ALERT_CONDITIONS: AlertConditionDef[] = [
  { type: "price_above", label: "Price above", group: "Price", thresholdLabel: "Price", defaultThreshold: null, needsCandles: false },
  { type: "price_below", label: "Price below", group: "Price", thresholdLabel: "Price", defaultThreshold: null, needsCandles: false },
  { type: "candle_close_above", label: "Candle closes above", group: "Price", thresholdLabel: "Price", defaultThreshold: null, needsCandles: true },
  { type: "candle_close_below", label: "Candle closes below", group: "Price", thresholdLabel: "Price", defaultThreshold: null, needsCandles: true },
  { type: "pct_change_above", label: "24h change above", group: "Price", thresholdLabel: "Change %", defaultThreshold: 2, needsCandles: true },
  { type: "pct_change_below", label: "24h change below", group: "Price", thresholdLabel: "Change %", defaultThreshold: -2, needsCandles: true },
  { type: "rsi_above", label: "RSI above", group: "Momentum", thresholdLabel: "RSI level", defaultThreshold: 70, needsCandles: true },
  { type: "rsi_below", label: "RSI below", group: "Momentum", thresholdLabel: "RSI level", defaultThreshold: 30, needsCandles: true },
  { type: "ma_cross_above", label: "SMA fast crosses above slow", group: "Moving averages", thresholdLabel: null, defaultThreshold: null, needsCandles: true },
  { type: "ma_cross_below", label: "SMA fast crosses below slow", group: "Moving averages", thresholdLabel: null, defaultThreshold: null, needsCandles: true },
  { type: "bos_bullish", label: "Bullish BOS", group: "Market structure", thresholdLabel: null, defaultThreshold: null, needsCandles: true },
  { type: "bos_bearish", label: "Bearish BOS", group: "Market structure", thresholdLabel: null, defaultThreshold: null, needsCandles: true },
  { type: "choch_bullish", label: "Bullish CHoCH", group: "Market structure", thresholdLabel: null, defaultThreshold: null, needsCandles: true },
  { type: "choch_bearish", label: "Bearish CHoCH", group: "Market structure", thresholdLabel: null, defaultThreshold: null, needsCandles: true },
];

export function alertConditionDef(type: AlertConditionType): AlertConditionDef {
  return ALERT_CONDITIONS.find((c) => c.type === type) ?? ALERT_CONDITIONS[0]!;
}

export function isAlertConditionType(value: unknown): value is AlertConditionType {
  return typeof value === "string" && ALERT_CONDITIONS.some((c) => c.type === value);
}

export interface AlertParams {
  rsiPeriod?: number;
  fastPeriod?: number;
  slowPeriod?: number;
  swingLength?: number;
}

export interface AlertState {
  lastEventTime?: number | null;
  lastTriggeredPrice?: number | null;
  /** Edge-trigger gate for level conditions: true while the condition is already satisfied. */
  conditionMet?: boolean;
}

export interface AlertEvaluationInput {
  conditionType: AlertConditionType;
  threshold?: number | null;
  params?: AlertParams;
  timeframe: Timeframe;
  candles: Candle[];
  quote?: Quote | null;
  state?: AlertState | null;
}

export interface AlertEvaluationResult {
  triggered: boolean;
  observed: number | null;
  message: string;
  nextState: AlertState;
}

function noData(message: string, state: AlertState): AlertEvaluationResult {
  return { triggered: false, observed: null, message, nextState: state };
}

function evaluateAlertRaw(input: AlertEvaluationInput): AlertEvaluationResult {
  const { conditionType, threshold, params = {}, candles, quote, timeframe } = input;
  const state: AlertState = { ...(input.state ?? {}) };
  const n = candles.length;
  const last = n > 0 ? candles[n - 1]! : null;

  const price = quote?.price ?? last?.close ?? null;
  const changePct = (() => {
    if (quote && Number.isFinite(quote.changePercent)) return quote.changePercent;
    if (n < 2) return null;
    const secs = timeframeSeconds(timeframe);
    const lastTime = last!.time;
    const targetTime = lastTime - Math.max(secs * 24, 86400);
    if (targetTime < candles[0]!.time) {
      const first = candles[0]!;
      return first.close > 0 ? ((last!.close - first.close) / first.close) * 100 : null;
    }
    let ref = candles[0]!;
    for (let i = n - 1; i >= 0; i--) {
      if (candles[i]!.time <= targetTime) {
        ref = candles[i]!;
        break;
      }
    }
    return ref.close > 0 ? ((last!.close - ref.close) / ref.close) * 100 : null;
  })();

  switch (conditionType) {
    case "price_above":
    case "price_below": {
      if (price === null || threshold === null || threshold === undefined) return noData("Price or threshold unavailable.", state);
      const triggered = conditionType === "price_above" ? price > threshold : price < threshold;
      return {
        triggered,
        observed: price,
        message: `${price} ${triggered ? (conditionType === "price_above" ? "is above" : "is below") : conditionType === "price_above" ? "is not above" : "is not below"} ${threshold}`,
        nextState: state,
      };
    }
    case "candle_close_above":
    case "candle_close_below": {
      if (!last || threshold === null || threshold === undefined) return noData("Candles or threshold unavailable.", state);
      const triggered = conditionType === "candle_close_above" ? last.close > threshold : last.close < threshold;
      return {
        triggered,
        observed: last.close,
        message: `Last ${timeframe} close ${last.close} is ${triggered ? "beyond" : "not beyond"} ${threshold}`,
        nextState: state,
      };
    }
    case "pct_change_above":
    case "pct_change_below": {
      if (changePct === null || threshold === null || threshold === undefined) return noData("24h change unavailable.", state);
      const triggered = conditionType === "pct_change_above" ? changePct > threshold : changePct < threshold;
      return { triggered, observed: changePct, message: `24h change ${changePct.toFixed(2)}% vs ${threshold}%`, nextState: state };
    }
    case "rsi_above":
    case "rsi_below": {
      if (n < 2 || threshold === null || threshold === undefined) return noData(`Need at least 2 ${timeframe} candles for RSI.`, state);
      const period = Math.max(2, Math.round(params.rsiPeriod ?? 14));
      const values = rsi(candles.map((c) => c.close), period);
      const value = values[values.length - 1];
      if (value === null || value === undefined) return noData(`Need at least ${period + 1} candles for RSI(${period}).`, state);
      const triggered = conditionType === "rsi_above" ? value > threshold : value < threshold;
      return { triggered, observed: value, message: `RSI(${period}) is ${value.toFixed(2)} vs ${threshold}`, nextState: state };
    }
    case "ma_cross_above":
    case "ma_cross_below": {
      const fast = Math.max(2, Math.round(params.fastPeriod ?? 20));
      const slow = Math.max(fast + 1, Math.round(params.slowPeriod ?? 50));
      if (n < slow + 1) return noData(`Need at least ${slow + 1} candles for SMA ${fast}/${slow} cross.`, state);
      const closes = candles.map((c) => c.close);
      const f = sma(closes, fast);
      const s = sma(closes, slow);
      const f2 = f[n - 2];
      const s2 = s[n - 2];
      const f1 = f[n - 1];
      const s1 = s[n - 1];
      if (f1 === null || f1 === undefined || s1 === null || s1 === undefined || f2 === null || f2 === undefined || s2 === null || s2 === undefined) {
        return noData("Moving averages not ready.", state);
      }
      const bullCross = f2 <= s2 && f1 > s1;
      const bearCross = f2 >= s2 && f1 < s1;
      const triggered = conditionType === "ma_cross_above" ? bullCross : bearCross;
      return {
        triggered,
        observed: f1 - s1,
        message: `SMA${fast} ${f1.toFixed(4)} vs SMA${slow} ${s1.toFixed(4)} (${triggered ? "cross confirmed" : "no fresh cross"})`,
        nextState: state,
      };
    }
    case "bos_bullish":
    case "bos_bearish":
    case "choch_bullish":
    case "choch_bearish": {
      if (n < 20) return noData("Not enough candles for structure analysis.", state);
      const result = analyzeStructure(candles, { swingLength: params.swingLength ?? 3 });
      const wantKind = conditionType.startsWith("bos") ? "BOS" : "CHoCH";
      const wantDirection = conditionType.endsWith("bullish") ? "bullish" : "bearish";
      const matches = result.events.filter((e) => e.kind === wantKind && e.direction === wantDirection);
      const latest = matches[matches.length - 1];
      if (!latest) return noData(`No ${wantKind} ${wantDirection} detected in the supplied history.`, state);
      const prev = state.lastEventTime ?? 0;
      const triggered = latest.time > prev;
      const nextState: AlertState = triggered ? { ...state, lastEventTime: latest.time, lastTriggeredPrice: latest.price } : state;
      return {
        triggered,
        observed: latest.price,
        message: `${wantKind} ${wantDirection} at ${latest.time} — close ${latest.price} beyond ${latest.level}`,
        nextState,
      };
    }
    default:
      return noData("Unsupported alert condition.", state);
  }
}

/**
 * Public evaluator. All conditions are edge-triggered so a user is notified once when a
 * level is crossed / condition becomes true, not on every poll while it remains true.
 * Structure events (BOS/CHoCH) trigger once per new event timestamp.
 */
export function evaluateAlert(input: AlertEvaluationInput): AlertEvaluationResult {
  const base = evaluateAlertRaw(input);
  if (input.conditionType.startsWith("bos_") || input.conditionType.startsWith("choch_")) return base;
  const wasMet = input.state?.conditionMet === true;
  const triggered = base.triggered && !wasMet;
  return {
    ...base,
    triggered,
    nextState: { ...base.nextState, conditionMet: base.triggered },
  };
}

