import { describe, expect, it } from "vitest";
import {
  breakdown,
  buildEquityCurve,
  computeMetrics,
  computePlannedRR,
  computeRealizedRR,
  computeRiskAmount,
  computeTradePnl,
  deriveTrade,
  hourOfDay,
  tradesByDay,
  type JournalTrade,
} from "./performance";

function trade(partial: Partial<JournalTrade> & Pick<JournalTrade, "id" | "direction" | "entryPrice" | "exitPrice" | "size" | "status">): JournalTrade {
  return {
    symbol: "BTCUSDT",
    stopLoss: null,
    takeProfit: null,
    openedAt: "2025-01-01T08:00:00.000Z",
    closedAt: null,
    ...partial,
  };
}

// Chronologically ordered closed trades plus one open trade.
const t1 = trade({
  id: "t1",
  direction: "long",
  entryPrice: 100,
  exitPrice: 110,
  stopLoss: 95,
  takeProfit: 115,
  size: 10,
  fees: 5,
  status: "closed",
  setup: "Breakout",
  strategy: "SMC",
  tags: ["A", "B"],
  openedAt: "2025-01-01T08:00:00.000Z",
  closedAt: "2025-01-01T12:00:00.000Z",
});
const t2 = trade({
  id: "t2",
  direction: "short",
  entryPrice: 200,
  exitPrice: 190,
  stopLoss: 205,
  size: 5,
  fees: 2,
  status: "closed",
  setup: "Pullback",
  strategy: "SMC",
  tags: ["B"],
  openedAt: "2025-01-02T08:00:00.000Z",
  closedAt: "2025-01-02T12:00:00.000Z",
});
const t3 = trade({
  id: "t3",
  direction: "long",
  entryPrice: 50,
  exitPrice: 45,
  stopLoss: 47,
  size: 10,
  fees: 1,
  status: "closed",
  setup: "Breakout",
  strategy: "Trend",
  tags: [],
  openedAt: "2025-01-03T08:00:00.000Z",
  closedAt: "2025-01-03T12:00:00.000Z",
});
const t4 = trade({
  id: "t4",
  direction: "long",
  entryPrice: 10,
  exitPrice: 10,
  size: 5,
  fees: 0,
  status: "closed",
  setup: "Scalp",
  openedAt: "2025-01-04T08:00:00.000Z",
  closedAt: "2025-01-04T12:00:00.000Z",
});
const tOpen = trade({
  id: "t5",
  direction: "long",
  entryPrice: 100,
  exitPrice: null,
  stopLoss: 90,
  size: 2,
  status: "open",
  setup: "Breakout",
  openedAt: "2025-01-05T08:00:00.000Z",
});

describe("trade P&L, risk and R:R primitives", () => {
  it("computes long and short P&L net of fees, and ignores open exits", () => {
    expect(computeTradePnl(t1)).toBe(95); // (110-100)*10 - 5
    expect(computeTradePnl(t2)).toBe(48); // (190-200)*-1*5 - 2
    expect(computeTradePnl(t3)).toBe(-51);
    expect(computeTradePnl({ ...t1, exitPrice: null })).toBeNull();
    expect(computeTradePnl({ ...t1, exitPrice: Number.NaN })).toBeNull();
  });

  it("computes risk amount, planned R:R and realized R:R", () => {
    expect(computeRiskAmount(t1)).toBe(50); // |100-95|*10
    expect(computeRiskAmount({ ...t1, stopLoss: null })).toBeNull();
    expect(computeRiskAmount({ ...t1, stopLoss: 100 })).toBeNull(); // zero distance

    expect(computePlannedRR(t1)).toBe(3); // |115-100| / |100-95|
    expect(computePlannedRR({ ...t1, takeProfit: null })).toBeNull();
    // Short trade: target below entry, stop above.
    expect(computePlannedRR({ entryPrice: 100, stopLoss: 105, takeProfit: 90 })).toBe(2);

    expect(computeRealizedRR(t1)).toBeCloseTo(95 / 50, 10);
    expect(computeRealizedRR(t2)).toBeCloseTo(48 / 25, 10);
    expect(computeRealizedRR(t3)).toBeCloseTo(-51 / 30, 10);
    expect(computeRealizedRR(t4)).toBeNull(); // no stop → no risk denominator
  });

  it("deriveTrade fills only what can be derived and clears P&L for open trades", () => {
    const derived = deriveTrade({ ...t1, pnl: 9999, rrRealized: null, rrPlanned: null });
    expect(derived.pnl).toBe(95);
    expect(derived.rrPlanned).toBe(3);
    expect(derived.rrRealized).toBeCloseTo(1.9, 10);
    expect(derived.riskAmount).toBe(50);

    // Open trade: P&L must be null (cannot derive without exit price).
    const openDerived = deriveTrade({ ...tOpen, exitPrice: 120, pnl: 40 });
    expect(openDerived.pnl).toBeNull();
    // rrRealized should also be null when derived from an open trade without explicit value,
    // because the function only fills it when it can compute risk + realized P&L cleanly.
    expect(openDerived.rrRealized).toBeNull();
    expect(openDerived.riskAmount).toBe(20);
  });
});

describe("computeMetrics", () => {
  it("aggregates wins, losses, breakeven, profit factor, expectancy and drawdown", () => {
    const m = computeMetrics([tOpen, t3, t1, t4, t2]);
    expect(m.totalTrades).toBe(5);
    expect(m.closedTrades).toBe(4);
    expect(m.openTrades).toBe(1);
    expect(m.wins).toBe(2);
    expect(m.losses).toBe(1);
    expect(m.breakeven).toBe(1);
    expect(m.winRate).toBe(50);
    expect(m.netPnl).toBeCloseTo(92, 10);
    expect(m.grossProfit).toBeCloseTo(143, 10);
    expect(m.grossLoss).toBeCloseTo(51, 10);
    expect(m.profitFactor).toBeCloseTo(143 / 51, 10);
    expect(m.avgWin).toBeCloseTo(71.5, 10);
    expect(m.avgLoss).toBeCloseTo(51, 10);
    expect(m.avgRr).toBeCloseTo((95 / 50 + 48 / 25 - 51 / 30) / 3, 10);
    expect(m.expectancy).toBeCloseTo(23, 10);
    expect(m.totalFees).toBeCloseTo(8, 10);
    expect(m.bestTrade).toBe(95);
    expect(m.worstTrade).toBe(-51);
    // Cumulative: 95 → 143 → 92 → 92. Max drawdown is 51 off the 143 peak.
    expect(m.maxDrawdown).toBeCloseTo(51, 10);
    expect(m.maxDrawdownPct).toBeCloseTo((51 / 143) * 100, 10);
  });

  it("returns neutral nulls for an empty book and never divides by zero", () => {
    const empty = computeMetrics([]);
    expect(empty).toMatchObject({
      totalTrades: 0,
      closedTrades: 0,
      openTrades: 0,
      wins: 0,
      losses: 0,
      winRate: null,
      netPnl: 0,
      profitFactor: null,
      avgWin: null,
      avgLoss: null,
      avgRr: null,
      expectancy: null,
      maxDrawdown: 0,
      maxDrawdownPct: null,
      bestTrade: null,
      worstTrade: null,
    });

    const onlyWins = computeMetrics([t1]);
    expect(onlyWins.profitFactor).toBeNull(); // no losing trades → undefined ratio, not Infinity
    expect(onlyWins.maxDrawdown).toBe(0);
    expect(onlyWins.winRate).toBe(100);
  });

  it("excludes a trade marked closed but missing an exit price from closed statistics", () => {
    const broken = trade({ id: "b", direction: "long", entryPrice: 10, exitPrice: null, size: 1, status: "closed" });
    const m = computeMetrics([broken, tOpen]);
    expect(m.totalTrades).toBe(2);
    expect(m.closedTrades).toBe(0);
    expect(m.openTrades).toBe(1);
    expect(m.winRate).toBeNull();
    expect(m.netPnl).toBe(0);
  });

  it("uses fees when all closed trades are net negative", () => {
    const tinyWin = trade({ id: "w", direction: "long", entryPrice: 100, exitPrice: 100.01, size: 1, fees: 1, status: "closed", closedAt: "2025-01-01T00:00:00.000Z" });
    const m = computeMetrics([tinyWin]);
    expect(m.wins).toBe(0);
    expect(m.losses).toBe(1);
    expect(m.netPnl).toBeLessThan(0);
    expect(m.maxDrawdown).toBeGreaterThan(0);
  });
});

describe("equity curve & breakdowns", () => {
  it("builds a cumulative realized equity curve ordered by close time, ignoring open trades", () => {
    const curve = buildEquityCurve([t3, tOpen, t1, t4, t2]);
    expect(curve).toHaveLength(4);
    expect(curve.map((p) => p.time)).toEqual([
      new Date(t1.closedAt!).getTime(),
      new Date(t2.closedAt!).getTime(),
      new Date(t3.closedAt!).getTime(),
      new Date(t4.closedAt!).getTime(),
    ]);
    expect(curve.map((p) => p.equity)).toEqual([95, 143, 92, 92]);
    expect(curve[0]!.drawdownPct).toBe(0);
    expect(curve[1]!.drawdownPct).toBe(0);
    expect(curve[2]!.drawdownPct).toBeCloseTo((51 / 143) * 100, 10);
    expect(curve[3]!.drawdownPct).toBeCloseTo((51 / 143) * 100, 10);
    expect(buildEquityCurve([])).toEqual([]);
  });

  it("groups trades by dimension, sorted by net P&L, and computes per-group stats", () => {
    const closed = [t1, t2, t3, t4];
    const rows = breakdown(closed, (t) => t.setup ?? "Unspecified");
    expect(rows.map((r) => r.key)).toEqual(["Pullback", "Breakout", "Scalp"]);
    const breakout = rows.find((r) => r.key === "Breakout")!;
    expect(breakout.trades).toBe(2);
    expect(breakout.netPnl).toBeCloseTo(95 - 51, 10);
    expect(breakout.winRate).toBe(50);
    expect(breakout.profitFactor).toBeCloseTo(95 / 51, 10);
    const pullback = rows.find((r) => r.key === "Pullback")!;
    expect(pullback.netPnl).toBeCloseTo(48, 10);
    expect(pullback.winRate).toBe(100);
    expect(pullback.avgRr).toBeCloseTo(48 / 25, 10);
    // Blank keys fall back to "Unspecified".
    const fallback = breakdown([{ ...t4, setup: "" }], (t) => t.setup ?? "");
    expect(fallback[0]!.key).toBe("Unspecified");
    // Open trades are included in trade count but contribute no P&L.
    const withOpen = breakdown([tOpen], () => "Breakout");
    expect(withOpen[0]).toMatchObject({ key: "Breakout", trades: 1, netPnl: 0, winRate: null });
  });

  it("aggregates daily P&L in local time for closed trades only", () => {
    const map = tradesByDay([t1, t2, t3, t4, tOpen]);
    expect(map.size).toBe(4);
    const key = (iso: string) => {
      const d = new Date(iso);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    };
    const day1 = map.get(key(t1.closedAt!))!;
    expect(day1).toEqual({ pnl: 95, count: 1, wins: 1 });
    const day3 = map.get(key(t3.closedAt!))!;
    expect(day3).toEqual({ pnl: -51, count: 1, wins: 0 });
  });

  it("formats local trading-hour buckets", () => {
    const at = (h: number, m: number) => new Date(2025, 0, 15, h, m, 0).toISOString();
    const result = hourOfDay(at(0, 5));
    expect(typeof result).toBe("string");
    // The function uses a regular hyphen, but some consoles render it as an en-dash;
    // accept either form.
    expect(result).toMatch(/^\d{2}:\d{2}[-–]\d{2}:\d{2}$/);
    expect(hourOfDay(at(9, 30))).toMatch(/^\d{2}:\d{2}[-–]\d{2}:\d{2}$/);
    expect(hourOfDay(at(23, 59))).toMatch(/^\d{2}:\d{2}[-–]\d{2}:\d{2}$/);
    expect(hourOfDay("not-a-date")).toBe("Unknown");
  });
});
