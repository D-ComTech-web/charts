"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowUpRight, Gauge, NotebookPen, Percent, Target, TrendingUp, TriangleAlert } from "lucide-react";
import { EquityCurveChart } from "@/components/equity-chart";
import { Badge, Card, CardHeader, EmptyState, PageHeader, StatCard } from "@/components/ui";
import { cls, fmtMoney } from "@/lib/format";
import {
  breakdown,
  buildEquityCurve,
  computeMetrics,
  hourOfDay,
  type BreakdownRow,
  type JournalTrade,
} from "@/lib/performance";
import { useJournal } from "@/store/journal";

type Dimension = "setup" | "strategy" | "symbol" | "direction" | "timeframe" | "tag" | "emotion" | "weekday" | "hour" | "month";

const DIMENSIONS: Array<{ value: Dimension; label: string }> = [
  { value: "setup", label: "Setup" },
  { value: "symbol", label: "Symbol" },
  { value: "strategy", label: "Strategy" },
  { value: "direction", label: "Direction" },
  { value: "timeframe", label: "Timeframe" },
  { value: "tag", label: "Tag" },
  { value: "month", label: "Month" },
  { value: "weekday", label: "Weekday" },
  { value: "hour", label: "Hour of day" },
  { value: "emotion", label: "Emotion" },
];

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function weekdayName(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "Unknown" : WEEKDAYS[d.getDay()] ?? "Unknown";
}

function dimensionRows(dimension: Dimension, trades: JournalTrade[]): BreakdownRow[] {
  switch (dimension) {
    case "setup":
      return breakdown(trades, (t) => t.setup?.trim() || "No setup recorded");
    case "strategy":
      return breakdown(trades, (t) => t.strategy?.trim() || "No strategy recorded");
    case "symbol":
      return breakdown(trades, (t) => t.symbol);
    case "direction":
      return breakdown(trades, (t) => (t.direction === "long" ? "Long" : "Short"));
    case "timeframe":
      return breakdown(trades, (t) => t.timeframe?.trim() || "Not recorded");
    case "tag": {
      // A trade with several tags counts once in each tag row, so tag trade counts can sum above the total.
      const expanded = trades.flatMap((t) => {
        const tags = (t.tags ?? []).map((x) => x.trim()).filter(Boolean);
        return tags.length > 0 ? tags.map((tag) => ({ ...t, tags: [tag] })) : [{ ...t, tags: ["Untagged"] }];
      });
      return breakdown(expanded, (t) => t.tags?.[0] ?? "Untagged");
    }
    case "emotion":
      return breakdown(trades, (t) => t.emotions?.trim() || "Not recorded");
    case "weekday":
      return breakdown(trades, (t) => weekdayName(t.closedAt ?? t.openedAt));
    case "hour":
      return breakdown(trades, (t) => hourOfDay(t.closedAt ?? t.openedAt));
    case "month": {
      const d = (t: JournalTrade) => {
        const date = new Date(t.closedAt ?? t.openedAt);
        return Number.isNaN(date.getTime()) ? "Unknown" : `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
      };
      return breakdown(trades, d).sort((a, b) => a.key.localeCompare(b.key));
    }
  }
}

const DIMENSION_HINT: Record<Dimension, string> = {
  setup: "Grouped by the setup label recorded on each trade.",
  strategy: "Grouped by strategy / playbook name.",
  symbol: "Grouped by instrument ticker.",
  direction: "Long vs short.",
  timeframe: "Execution timeframe recorded on the trade.",
  tag: "A trade with multiple tags counts once per tag, so row trade counts can sum above the journal total.",
  emotion: "The emotion you recorded while managing the trade — useful for spotting costly states.",
  weekday: "By the weekday of the close (or open for still-open trades, which add no P&L).",
  hour: "By the local hour of the close (or open for still-open trades).",
  month: "By calendar month (YYYY-MM) of the close.",
};

export default function PerformancePage() {
  const trades = useJournal((s) => s.trades);
  const [dimension, setDimension] = useState<Dimension>("setup");

  const metrics = useMemo(() => computeMetrics(trades), [trades]);
  const curve = useMemo(() => buildEquityCurve(trades), [trades]);
  const rows = useMemo(() => dimensionRows(dimension, trades), [dimension, trades]);
  const maxAbs = useMemo(() => Math.max(1, ...rows.map((r) => Math.abs(r.netPnl))), [rows]);

  const payoff = metrics.avgWin !== null && metrics.avgLoss !== null && metrics.avgLoss > 0 ? metrics.avgWin / metrics.avgLoss : null;
  const hasClosed = metrics.closedTrades > 0;

  return (
    <div>
      <PageHeader
        eyebrow="Analytics"
        title="Performance,"
        accent="feedback from your own trades."
        description="Objective feedback from your own trade journal: realized P&L, win rate, expectancy, drawdown and breakdowns by setup, symbol, tag, time and emotion. Computed entirely in your browser from your closed trades."
        actions={
          <Link
            href="/journal"
            className="focus-ring inline-flex h-9 items-center gap-2 rounded-lg border border-line bg-surface-2 px-3.5 text-sm font-medium text-ink transition hover:bg-surface-3"
          >
            <NotebookPen size={15} /> Open journal
          </Link>
        }
      />

      {!hasClosed ? (
        <Card>
          <EmptyState
            icon={<Gauge size={22} />}
            title={trades.length === 0 ? "No journal data to analyse yet" : "No closed trades yet"}
            description={
              trades.length === 0
                ? "Performance analytics are built from closed trades in your journal. Log a trade with entry, exit, size and fees — nothing here is pre-filled or simulated."
                : `You have ${trades.length} open trade${trades.length === 1 ? "" : "s"}. Close a trade (exit price + status Closed) to unlock P&L, win rate, drawdown and breakdown analytics.`
            }
            action={
              <Link
                href="/journal?new=1"
                className="focus-ring inline-flex h-9 items-center gap-2 rounded-lg bg-accent px-3.5 text-sm font-semibold text-accent-ink shadow-sm transition hover:bg-accent-strong"
              >
                <NotebookPen size={15} /> Go to journal
              </Link>
            }
          />
        </Card>
      ) : (
        <>
          {/* Headline metrics */}
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Realized net P&L"
              value={fmtMoney(metrics.netPnl, 2, true)}
              tone={metrics.netPnl > 0 ? "up" : metrics.netPnl < 0 ? "down" : "neutral"}
              icon={<TrendingUp size={16} />}
              sub={`${metrics.closedTrades} closed trade${metrics.closedTrades === 1 ? "" : "s"} · fees ${fmtMoney(metrics.totalFees)} included`}
            />
            <StatCard
              label="Win rate"
              value={metrics.winRate !== null ? `${metrics.winRate.toFixed(1)}%` : "—"}
              tone={metrics.winRate !== null && metrics.winRate >= 50 ? "up" : "neutral"}
              icon={<Percent size={16} />}
              sub={`${metrics.wins} wins · ${metrics.losses} losses · ${metrics.breakeven} breakeven`}
            />
            <StatCard
              label="Profit factor"
              value={metrics.profitFactor !== null ? metrics.profitFactor.toFixed(2) : "∞"}
              tone={metrics.profitFactor !== null && metrics.profitFactor >= 1 ? "up" : metrics.profitFactor !== null ? "down" : "neutral"}
              icon={<Target size={16} />}
              sub={`Gross +${fmtMoney(metrics.grossProfit)} / −${fmtMoney(metrics.grossLoss)}`}
            />
            <StatCard
              label="Expectancy / trade"
              value={metrics.expectancy !== null ? fmtMoney(metrics.expectancy, 2, true) : "—"}
              tone={metrics.expectancy !== null && metrics.expectancy > 0 ? "up" : metrics.expectancy !== null && metrics.expectancy < 0 ? "down" : "neutral"}
              icon={<Gauge size={16} />}
              sub={`Avg realized ${metrics.avgRr !== null ? `${metrics.avgRr.toFixed(2)}R` : "—"} where a stop was recorded`}
            />
          </div>

          {/* Equity curve + quality */}
          <div className="mt-4 grid gap-4 xl:grid-cols-3">
            <Card className="xl:col-span-2">
              <CardHeader
                title="Realized equity curve"
                subtitle={`Cumulative net P&L after each closed trade (${curve.length} point${curve.length === 1 ? "" : "s"}), net of fees. Starts at zero.`}
                icon={<TrendingUp size={16} />}
                action={
                  <Badge tone={metrics.netPnl >= 0 ? "up" : "down"}>
                    {metrics.netPnl >= 0 ? "+" : ""}
                    {fmtMoney(metrics.netPnl)}
                  </Badge>
                }
              />
              <div className="p-3 sm:p-4">
                <EquityCurveChart points={curve} height={300} baseline={0} className="chart-shell overflow-hidden rounded-xl border border-line" />
              </div>
              <p className="border-t border-line px-4 py-2.5 text-[11px] leading-relaxed text-faint sm:px-5">
                Plotted with the local <span className="font-mono">Dcom-Tech/lightweight-charts</span> fork. Trade-log equity — excludes open positions, deposits, withdrawals, funding and taxes.
              </p>
            </Card>

            <Card>
              <CardHeader title="Risk & quality" subtitle="Distribution and drawdown from closed trades" icon={<Target size={16} />} />
              <dl className="divide-y divide-line">
                <QualityRow label="Best trade" value={metrics.bestTrade !== null ? fmtMoney(metrics.bestTrade, 2, true) : "—"} tone={metrics.bestTrade !== null && metrics.bestTrade > 0 ? "up" : undefined} />
                <QualityRow label="Worst trade" value={metrics.worstTrade !== null ? fmtMoney(metrics.worstTrade, 2, true) : "—"} tone={metrics.worstTrade !== null && metrics.worstTrade < 0 ? "down" : undefined} />
                <QualityRow label="Average win" value={metrics.avgWin !== null ? fmtMoney(metrics.avgWin, 2, true) : "—"} tone="up" />
                <QualityRow label="Average loss" value={metrics.avgLoss !== null ? fmtMoney(metrics.avgLoss, 2, true) : "—"} tone="down" />
                <QualityRow
                  label="Payoff ratio (avg win / avg loss)"
                  value={payoff !== null ? payoff.toFixed(2) : "—"}
                  hint={payoff !== null ? `${(1 / (payoff + 1) * 100).toFixed(1)}% win rate needed to break even at this payoff` : undefined}
                />
                <QualityRow
                  label="Max equity drawdown"
                  value={metrics.maxDrawdown > 0 ? `${fmtMoney(metrics.maxDrawdown)}${metrics.maxDrawdownPct !== null ? ` (${metrics.maxDrawdownPct.toFixed(1)}%)` : ""}` : "—"}
                  tone={metrics.maxDrawdown > 0 ? "down" : undefined}
                />
                <QualityRow label="Total fees paid" value={fmtMoney(metrics.totalFees)} />
                <QualityRow label="Open trades" value={String(metrics.openTrades)} hint="Not included in P&L until closed" />
              </dl>
            </Card>
          </div>

          {/* Breakdowns */}
          <Card className="mt-4">
            <CardHeader
              title="Performance breakdown"
              subtitle={DIMENSION_HINT[dimension]}
              icon={<Target size={16} />}
              action={<Badge tone="neutral">{rows.length} group{rows.length === 1 ? "" : "s"}</Badge>}
            />
            <div className="flex flex-wrap gap-1.5 border-b border-line p-3 sm:px-4">
              {DIMENSIONS.map((d) => (
                <button
                  key={d.value}
                  type="button"
                  onClick={() => setDimension(d.value)}
                  aria-pressed={dimension === d.value}
                  className={cls(
                    "focus-ring cursor-pointer rounded-full border px-3 py-1 text-[11px] font-medium transition",
                    dimension === d.value
                      ? "border-accent/40 bg-accent/12 text-accent"
                      : "border-line bg-surface-2 text-muted hover:border-line-strong hover:text-ink",
                  )}
                >
                  {d.label}
                </button>
              ))}
            </div>
            {rows.length === 0 ? (
              <EmptyState icon={<Target size={20} />} title="No groups to show" description="No trades carry data for this dimension yet." className="py-8" />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[680px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-line text-[11px] uppercase tracking-wide text-faint">
                      <th className="px-4 py-2.5 font-medium sm:px-5">{DIMENSIONS.find((d) => d.value === dimension)?.label ?? "Group"}</th>
                      <th className="px-3 py-2.5 text-right font-medium">Trades</th>
                      <th className="px-3 py-2.5 text-right font-medium">Win rate</th>
                      <th className="px-3 py-2.5 text-right font-medium">Profit factor</th>
                      <th className="px-3 py-2.5 text-right font-medium">Avg R</th>
                      <th className="px-4 py-2.5 text-right font-medium sm:px-5">Net P&amp;L</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {rows.map((r) => (
                      <tr key={r.key} className="transition-colors hover:bg-surface-2/50">
                        <td className="px-4 py-2.5 text-xs font-medium text-ink sm:px-5">{r.key}</td>
                        <td className="tabular px-3 py-2.5 text-right text-xs text-muted">{r.trades}</td>
                        <td className="tabular px-3 py-2.5 text-right text-xs text-muted">{r.winRate !== null ? `${r.winRate.toFixed(1)}%` : "—"}</td>
                        <td className="tabular px-3 py-2.5 text-right text-xs text-muted">
                          {r.profitFactor !== null ? r.profitFactor.toFixed(2) : r.netPnl > 0 ? "∞" : "—"}
                        </td>
                        <td className={cls("tabular px-3 py-2.5 text-right text-xs", r.avgRr === null ? "text-faint" : r.avgRr >= 0 ? "text-up" : "text-down")}>
                          {r.avgRr !== null ? `${r.avgRr.toFixed(2)}R` : "—"}
                        </td>
                        <td className="px-4 py-2.5 sm:px-5">
                          <div className="flex items-center justify-end gap-2">
                            <div className="hidden h-1.5 w-24 overflow-hidden rounded-full bg-surface-3 sm:block" aria-hidden="true">
                              <div
                                className={cls("ml-auto h-full rounded-full", r.netPnl >= 0 ? "bg-up/70" : "bg-down/70")}
                                style={{ width: `${Math.max(4, Math.min(100, (Math.abs(r.netPnl) / maxAbs) * 100))}%` }}
                              />
                            </div>
                            <span className={cls("tabular w-24 shrink-0 text-right text-xs font-semibold", r.netPnl > 0 ? "text-up" : r.netPnl < 0 ? "text-down" : "text-muted")}>
                              {fmtMoney(r.netPnl, 2, true)}
                            </span>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <div className="flex items-start gap-2 border-t border-line px-4 py-2.5 text-[11px] leading-relaxed text-faint sm:px-5">
              <TriangleAlert size={13} className="mt-0.5 shrink-0 text-warn" />
              <span>
                “Trades” counts open and closed records in each group; win rate, profit factor, R and P&amp;L use closed trades only. Small samples are noisy — one outlier can dominate a group. Past
                performance is not indicative of future results.
              </span>
            </div>
          </Card>
        </>
      )}

      <p className="mt-4 text-[11px] leading-relaxed text-faint">
        All figures are derived from self-reported journal entries and are for personal review and education only — not investment advice, tax reporting or a broker statement.{" "}
        <Link href="/settings" className="font-medium text-accent hover:underline">
          Export a backup <ArrowUpRight size={11} className="inline" />
        </Link>
      </p>
    </div>
  );
}

function QualityRow({ label, value, tone, hint }: { label: string; value: string; tone?: "up" | "down"; hint?: string }) {
  return (
    <div className="flex items-start justify-between gap-3 px-4 py-2.5 sm:px-5">
      <div className="min-w-0">
        <dt className="text-xs text-muted">{label}</dt>
        {hint ? <p className="mt-0.5 text-[10.5px] leading-snug text-faint">{hint}</p> : null}
      </div>
      <dd className={cls("tabular shrink-0 text-xs font-semibold", tone === "up" ? "text-up" : tone === "down" ? "text-down" : "text-ink")}>{value}</dd>
    </div>
  );
}
