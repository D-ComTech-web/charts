import { rsi, sma } from "./indicators";
import type { Candle } from "./types";

export type BacktestStrategy = "ma_cross" | "rsi_reversion" | "breakout";

export interface BacktestConfig {
  strategy: BacktestStrategy;
  /** MA cross */
  fastPeriod: number;
  slowPeriod: number;
  /** RSI reversion */
  rsiPeriod: number;
  rsiBuyBelow: number;
  rsiSellAbove: number;
  /** Breakout */
  breakoutLookback: number;
  /** Risk management */
  stopLossPct: number | null;
  takeProfitPct: number | null;
  initialCapital: number;
  positionSizePct: number;
  feeBps: number;
  slippageBps: number;
}

export const DEFAULT_BACKTEST_CONFIG: BacktestConfig = {
  strategy: "ma_cross",
  fastPeriod: 20,
  slowPeriod: 50,
  rsiPeriod: 14,
  rsiBuyBelow: 30,
  rsiSellAbove: 70,
  breakoutLookback: 20,
  stopLossPct: 2,
  takeProfitPct: 4,
  initialCapital: 10000,
  positionSizePct: 100,
  feeBps: 10,
  slippageBps: 5,
};

export type ExitReason = "signal" | "stop_loss" | "take_profit" | "end_of_data";

export interface BacktestTrade {
  side: "long";
  entryIndex: number;
  exitIndex: number;
  entryTime: number;
  exitTime: number;
  entryPrice: number;
  exitPrice: number;
  quantity: number;
  grossPnl: number;
  fees: number;
  pnl: number;
  pnlPct: number;
  barsHeld: number;
  exitReason: ExitReason;
}

export interface BacktestMetrics {
  trades: number;
  wins: number;
  losses: number;
  winRate: number | null;
  profitFactor: number | null;
  netPnl: number;
  totalReturnPct: number;
  finalEquity: number;
  maxDrawdownPct: number;
  avgTradePct: number | null;
  avgWinPct: number | null;
  avgLossPct: number | null;
  totalFees: number;
  buyAndHoldReturnPct: number | null;
}

export interface BacktestResult {
  config: BacktestConfig;
  trades: BacktestTrade[];
  equityCurve: { time: number; equity: number; drawdownPct: number }[];
  metrics: BacktestMetrics;
  barsTested: number;
  disclaimer: string;
}

export const BACKTEST_DISCLAIMER =
  "Simulated results on historical candles. Fees and slippage are applied per the configured basis points; fills use next-bar opens for signals and intrabar stops/targets (stop assumed first when both are touched in one bar). This is not a prediction, recommendation or guarantee of future performance, and it excludes funding, borrow costs, taxes and market impact.";

export function normalizeBacktestConfig(partial: Partial<BacktestConfig>): BacktestConfig {
  const c = { ...DEFAULT_BACKTEST_CONFIG, ...partial };
  return {
    ...c,
    fastPeriod: Math.max(2, Math.round(c.fastPeriod)),
    slowPeriod: Math.max(3, Math.round(c.slowPeriod)),
    rsiPeriod: Math.max(2, Math.round(c.rsiPeriod)),
    breakoutLookback: Math.max(2, Math.round(c.breakoutLookback)),
    initialCapital: Math.max(1, c.initialCapital),
    positionSizePct: Math.min(100, Math.max(1, c.positionSizePct)),
    feeBps: Math.max(0, c.feeBps),
    slippageBps: Math.max(0, c.slippageBps),
    stopLossPct: c.stopLossPct !== null && c.stopLossPct > 0 ? c.stopLossPct : null,
    takeProfitPct: c.takeProfitPct !== null && c.takeProfitPct > 0 ? c.takeProfitPct : null,
  };
}

/**
 * Long-only, single-position bar-by-bar backtester.
 * Signals are evaluated on a completed bar's close and filled at the next bar's open,
 * so no signal uses information that was not available at that moment.
 */
export function runBacktest(candlesInput: Candle[], partialConfig: Partial<BacktestConfig>): BacktestResult {
  const config = normalizeBacktestConfig(partialConfig);
  const candles = candlesInput.slice().sort((a, b) => a.time - b.time);
  const n = candles.length;
  const closes = candles.map((c) => c.close);
  const feeRate = config.feeBps / 10000;
  const slip = config.slippageBps / 10000;

  // Precompute indicator arrays once (all causal: value at index i only uses bars <= i).
  const fastSma = config.strategy === "ma_cross" ? sma(closes, config.fastPeriod) : [];
  const slowSma = config.strategy === "ma_cross" || config.strategy === "breakout" ? sma(closes, config.slowPeriod) : [];
  const rsiVals = config.strategy === "rsi_reversion" ? rsi(closes, config.rsiPeriod) : [];
  const look = config.breakoutLookback;
  const priorHigh: Array<number | null> = new Array(n).fill(null);
  if (config.strategy === "breakout") {
    for (let i = 1; i < n; i++) {
      if (i < look) continue;
      let hh = -Infinity;
      for (let j = i - look; j < i; j++) hh = Math.max(hh, candles[j]!.high);
      priorHigh[i] = hh;
    }
  }

  function entrySignal(i: number): boolean {
    if (i < 1) return false;
    if (config.strategy === "ma_cross") {
      const f1 = fastSma[i], s1 = slowSma[i], f0 = fastSma[i - 1], s0 = slowSma[i - 1];
      if (f1 == null || s1 == null || f0 == null || s0 == null) return false;
      return f0 <= s0 && f1 > s1;
    }
    if (config.strategy === "rsi_reversion") {
      const r1 = rsiVals[i], r0 = rsiVals[i - 1];
      if (r1 == null || r0 == null) return false;
      return r0 >= config.rsiBuyBelow && r1 < config.rsiBuyBelow;
    }
    const ph = priorHigh[i];
    return ph != null && candles[i]!.close > ph;
  }

  function exitSignal(i: number): boolean {
    if (config.strategy === "ma_cross") {
      const f1 = fastSma[i], s1 = slowSma[i], f0 = fastSma[i - 1], s0 = slowSma[i - 1];
      if (f1 == null || s1 == null || f0 == null || s0 == null) return false;
      return f0 >= s0 && f1 < s1;
    }
    if (config.strategy === "rsi_reversion") {
      const r1 = rsiVals[i];
      return r1 != null && r1 >= config.rsiSellAbove;
    }
    const s1 = slowSma[i];
    return s1 != null && candles[i]!.close < s1;
  }

  let cash = config.initialCapital;
  let qty = 0;
  let entryPrice = 0;
  let entryFee = 0;
  let entryIndex = -1;
  let entryTime = 0;
  let pendingEntry = false;
  let pendingExit = false;
  const trades: BacktestTrade[] = [];
  const equityCurve: BacktestResult["equityCurve"] = [];
  let peakEquity = config.initialCapital;
  let maxDdPct = 0;

  function closePosition(exitIndex: number, rawExitPrice: number, reason: ExitReason) {
    const exitPrice = Math.max(0, rawExitPrice);
    const proceeds = qty * exitPrice;
    const exitFee = proceeds * feeRate;
    const gross = (exitPrice - entryPrice) * qty;
    const fees = entryFee + exitFee;
    const pnl = gross - fees;
    const notionalAtEntry = entryPrice * qty;
    cash += proceeds - exitFee;
    trades.push({
      side: "long",
      entryIndex,
      exitIndex,
      entryTime,
      exitTime: candles[exitIndex]!.time,
      entryPrice,
      exitPrice,
      quantity: qty,
      grossPnl: gross,
      fees,
      pnl,
      pnlPct: notionalAtEntry > 0 ? (pnl / notionalAtEntry) * 100 : 0,
      barsHeld: exitIndex - entryIndex,
      exitReason: reason,
    });
    qty = 0;
    entryIndex = -1;
    entryPrice = 0;
    entryFee = 0;
    pendingExit = false;
  }

  for (let i = 0; i < n; i++) {
    const bar = candles[i]!;

    // 1) Execute orders queued on the previous close at this bar's open.
    if (pendingExit && qty > 0) {
      closePosition(i, bar.open * (1 - slip), "signal");
    }
    if (pendingEntry && qty === 0) {
      const notional = cash * (config.positionSizePct / 100);
      const fill = bar.open * (1 + slip);
      const units = fill > 0 ? (notional - notional * feeRate) / fill : 0;
      if (units > 0) {
        entryFee = notional * feeRate;
        cash -= notional;
        qty = units;
        entryPrice = fill;
        entryIndex = i;
        entryTime = bar.time;
      }
      pendingEntry = false;
    }

    // 2) Intrabar protective exits (conservative: stop-loss is assumed first if both are hit).
    if (qty > 0) {
      const stopPrice = config.stopLossPct !== null ? entryPrice * (1 - config.stopLossPct / 100) : null;
      const targetPrice = config.takeProfitPct !== null ? entryPrice * (1 + config.takeProfitPct / 100) : null;
      if (stopPrice !== null && bar.low <= stopPrice) {
        const fill = bar.open <= stopPrice ? bar.open * (1 - slip) : stopPrice * (1 - slip);
        closePosition(i, fill, "stop_loss");
      } else if (targetPrice !== null && bar.high >= targetPrice) {
        const fill = bar.open >= targetPrice ? bar.open * (1 - slip) : targetPrice * (1 - slip);
        closePosition(i, fill, "take_profit");
      }
    }

    // 3) Mark to market at the close.
    const equity = cash + qty * bar.close;
    peakEquity = Math.max(peakEquity, equity);
    const ddPct = peakEquity > 0 ? ((peakEquity - equity) / peakEquity) * 100 : 0;
    maxDdPct = Math.max(maxDdPct, ddPct);
    equityCurve.push({ time: bar.time, equity, drawdownPct: ddPct });

    // 4) Evaluate signals on this close (never the same bar it was computed on).
    if (qty === 0) {
      if (entrySignal(i)) pendingEntry = true;
    } else if (exitSignal(i)) {
      pendingExit = true;
    }
  }

  // Close any open position at the final close so results are fully realized.
  if (qty > 0 && n > 0) {
    const last = candles[n - 1]!;
    closePosition(n - 1, last.close * (1 - slip), "end_of_data");
    const finalEquity = cash;
    peakEquity = Math.max(peakEquity, finalEquity);
    const lastPoint = equityCurve[equityCurve.length - 1];
    if (lastPoint) {
      lastPoint.equity = finalEquity;
      lastPoint.drawdownPct = peakEquity > 0 ? ((peakEquity - finalEquity) / peakEquity) * 100 : 0;
    }
  }

  const finalEquity = cash;
  const wins = trades.filter((t) => t.pnl > 0);
  const losses = trades.filter((t) => t.pnl < 0);
  const grossProfit = wins.reduce((s, t) => s + t.pnl, 0);
  const grossLoss = Math.abs(losses.reduce((s, t) => s + t.pnl, 0));
  const totalFees = trades.reduce((s, t) => s + t.fees, 0);
  const buyHold = n > 1 && candles[0]!.close > 0 ? ((candles[n - 1]!.close - candles[0]!.close) / candles[0]!.close) * 100 : null;

  const metrics: BacktestMetrics = {
    trades: trades.length,
    wins: wins.length,
    losses: losses.length,
    winRate: trades.length > 0 ? (wins.length / trades.length) * 100 : null,
    profitFactor: grossLoss > 0 ? grossProfit / grossLoss : null,
    netPnl: finalEquity - config.initialCapital,
    totalReturnPct: ((finalEquity - config.initialCapital) / config.initialCapital) * 100,
    finalEquity,
    maxDrawdownPct: maxDdPct,
    avgTradePct: trades.length > 0 ? trades.reduce((s, t) => s + t.pnlPct, 0) / trades.length : null,
    avgWinPct: wins.length > 0 ? wins.reduce((s, t) => s + t.pnlPct, 0) / wins.length : null,
    avgLossPct: losses.length > 0 ? losses.reduce((s, t) => s + t.pnlPct, 0) / losses.length : null,
    totalFees,
    buyAndHoldReturnPct: buyHold,
  };

  return { config, trades, equityCurve, metrics, barsTested: n, disclaimer: BACKTEST_DISCLAIMER };
}
