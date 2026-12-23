import type { ProviderId } from "./types";

export type TradeDirection = "long" | "short";
export type TradeStatus = "open" | "closed";

export interface JournalTrade {
  id: string;
  symbol: string;
  provider?: ProviderId;
  direction: TradeDirection;
  entryPrice: number;
  exitPrice: number | null;
  stopLoss: number | null;
  takeProfit: number | null;
  size: number;
  fees?: number;
  riskAmount?: number | null;
  timeframe?: string;
  strategy?: string;
  setup?: string;
  openedAt: string;
  closedAt?: string | null;
  status: TradeStatus;
  pnl?: number | null;
  rrPlanned?: number | null;
  rrRealized?: number | null;
  notes?: string;
  executionNotes?: string;
  emotions?: string;
  tags?: string[];
  screenshotUrl?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface TradeMetrics {
  totalTrades: number;
  closedTrades: number;
  openTrades: number;
  wins: number;
  losses: number;
  breakeven: number;
  winRate: number | null;
  netPnl: number;
  grossProfit: number;
  grossLoss: number;
  profitFactor: number | null;
  avgWin: number | null;
  avgLoss: number | null;
  avgRr: number | null;
  expectancy: number | null;
  totalFees: number;
  maxDrawdown: number;
  maxDrawdownPct: number | null;
  bestTrade: number | null;
  worstTrade: number | null;
}

export function computeTradePnl(t: Pick<JournalTrade, "direction" | "entryPrice" | "exitPrice" | "size" | "fees">): number | null {
  if (t.exitPrice === null || t.exitPrice === undefined || !Number.isFinite(t.exitPrice)) return null;
  const sign = t.direction === "long" ? 1 : -1;
  return sign * (t.exitPrice - t.entryPrice) * t.size - (t.fees ?? 0);
}

export function computeRiskAmount(t: Pick<JournalTrade, "direction" | "entryPrice" | "stopLoss" | "size">): number | null {
  if (t.stopLoss === null || t.stopLoss === undefined) return null;
  const dist = Math.abs(t.entryPrice - t.stopLoss);
  return dist > 0 ? dist * t.size : null;
}

export function computePlannedRR(t: Pick<JournalTrade, "entryPrice" | "stopLoss" | "takeProfit">): number | null {
  if (t.takeProfit === null || t.stopLoss === null) return null;
  const risk = Math.abs(t.entryPrice - t.stopLoss);
  const reward = Math.abs(t.takeProfit - t.entryPrice);
  if (risk <= 0) return null;
  return reward / risk;
}

export function computeRealizedRR(
  t: Pick<JournalTrade, "direction" | "entryPrice" | "exitPrice" | "stopLoss" | "size" | "fees">,
): number | null {
  const risk = computeRiskAmount(t);
  const pnl = computeTradePnl(t);
  if (risk === null || risk <= 0 || pnl === null) return null;
  return pnl / risk;
}

/** Returns a copy with derived P&L and R:R fields filled from prices. */
export function deriveTrade(trade: JournalTrade): JournalTrade {
  const pnl = trade.status === "closed" ? computeTradePnl(trade) : null;
  const risk = computeRiskAmount(trade);
  const realized = trade.status === "closed" ? computeRealizedRR(trade) : null;
  return {
    ...trade,
    pnl,
    rrPlanned: trade.rrPlanned ?? computePlannedRR(trade),
    rrRealized: trade.rrRealized ?? realized,
    riskAmount: risk ?? undefined,
  } as JournalTrade;
}

function sortClosed(trades: JournalTrade[]): JournalTrade[] {
  return trades
    .filter((t) => t.status === "closed" && computeTradePnl(t) !== null)
    .slice()
    .sort((a, b) => {
      const ta = new Date(a.closedAt ?? a.openedAt).getTime();
      const tb = new Date(b.closedAt ?? b.openedAt).getTime();
      return ta - tb;
    });
}

export function computeMetrics(trades: JournalTrade[]): TradeMetrics {
  const closed = sortClosed(trades);
  const openTrades = trades.filter((t) => t.status === "open").length;
  let grossProfit = 0;
  let grossLoss = 0;
  let wins = 0;
  let losses = 0;
  let breakeven = 0;
  let rrSum = 0;
  let rrCount = 0;
  let fees = 0;
  let best: number | null = null;
  let worst: number | null = null;
  let cumulative = 0;
  let peak = 0;
  let maxDd = 0;
  let maxDdPct: number | null = null;
  for (const t of closed) {
    const pnl = computeTradePnl(t) ?? 0;
    fees += t.fees ?? 0;
    if (pnl > 0) {
      wins++;
      grossProfit += pnl;
    } else if (pnl < 0) {
      losses++;
      grossLoss += Math.abs(pnl);
    } else breakeven++;
    best = best === null ? pnl : Math.max(best, pnl);
    worst = worst === null ? pnl : Math.min(worst, pnl);
    const rr = computeRealizedRR(t);
    if (rr !== null && Number.isFinite(rr)) {
      rrSum += rr;
      rrCount++;
    }
    cumulative += pnl;
    if (cumulative > peak) peak = cumulative;
    const dd = peak - cumulative;
    if (dd > maxDd) {
      maxDd = dd;
      maxDdPct = peak > 0 ? (dd / peak) * 100 : null;
    }
  }
  const netPnl = grossProfit - grossLoss;
  return {
    totalTrades: trades.length,
    closedTrades: closed.length,
    openTrades,
    wins,
    losses,
    breakeven,
    winRate: closed.length > 0 ? (wins / closed.length) * 100 : null,
    netPnl,
    grossProfit,
    grossLoss,
    profitFactor: grossLoss > 0 ? grossProfit / grossLoss : null,
    avgWin: wins > 0 ? grossProfit / wins : null,
    avgLoss: losses > 0 ? grossLoss / losses : null,
    avgRr: rrCount > 0 ? rrSum / rrCount : null,
    expectancy: closed.length > 0 ? netPnl / closed.length : null,
    totalFees: fees,
    maxDrawdown: maxDd,
    maxDrawdownPct: maxDdPct,
    bestTrade: best,
    worstTrade: worst,
  };
}

export interface EquityPoint {
  time: number;
  equity: number;
  drawdownPct: number;
}

/** Cumulative realized P&L curve. Starts at zero and only uses closed trades. */
export function buildEquityCurve(trades: JournalTrade[]): EquityPoint[] {
  const closed = sortClosed(trades);
  let equity = 0;
  let peak = 0;
  const points: EquityPoint[] = [];
  for (const t of closed) {
    equity += computeTradePnl(t) ?? 0;
    peak = Math.max(peak, equity);
    points.push({
      time: new Date(t.closedAt ?? t.openedAt).getTime(),
      equity,
      drawdownPct: peak > 0 ? ((peak - equity) / peak) * 100 : 0,
    });
  }
  return points;
}

export interface BreakdownRow {
  key: string;
  trades: number;
  netPnl: number;
  winRate: number | null;
  profitFactor: number | null;
  avgRr: number | null;
}

export function breakdown(trades: JournalTrade[], keyFn: (t: JournalTrade) => string): BreakdownRow[] {
  const groups = new Map<string, JournalTrade[]>();
  for (const t of trades) {
    const key = keyFn(t) || "Unspecified";
    const list = groups.get(key) ?? [];
    list.push(t);
    groups.set(key, list);
  }
  const rows: BreakdownRow[] = [];
  for (const [key, list] of groups) {
    const m = computeMetrics(list);
    rows.push({ key, trades: m.closedTrades + m.openTrades, netPnl: m.netPnl, winRate: m.winRate, profitFactor: m.profitFactor, avgRr: m.avgRr });
  }
  return rows.sort((a, b) => b.netPnl - a.netPnl);
}

export function tradesByDay(trades: JournalTrade[]): Map<string, { pnl: number; count: number; wins: number }> {
  const map = new Map<string, { pnl: number; count: number; wins: number }>();
  for (const t of trades) {
    if (t.status !== "closed") continue;
    const pnl = computeTradePnl(t);
    if (pnl === null) continue;
    const d = new Date(t.closedAt ?? t.openedAt);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const cur = map.get(key) ?? { pnl: 0, count: 0, wins: 0 };
    cur.pnl += pnl;
    cur.count += 1;
    if (pnl > 0) cur.wins += 1;
    map.set(key, cur);
  }
  return map;
}

export function hourOfDay(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Unknown";
  const h = d.getHours();
  const end = (h + 1) % 24;
  return `${String(h).padStart(2, "0")}:00–${String(end).padStart(2, "0")}:00`;
}
