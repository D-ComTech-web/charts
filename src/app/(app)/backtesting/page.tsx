"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  CircleAlert,
  FlaskConical,
  Gauge,
  Layers,
  Percent,
  Play,
  RotateCcw,
  Search,
  Target,
  TrendingUp,
  TriangleAlert,
} from "lucide-react";
import { InstrumentPickerModal } from "@/components/instrument-picker";
import { EquityCurveChart } from "@/components/equity-chart";
import {
  Badge,
  Button,
  Callout,
  Card,
  CardHeader,
  EmptyState,
  Field,
  Input,
  PageHeader,
  Select,
  Skeleton,
  StatCard,
  StatusPill,
} from "@/components/ui";
import { fetchCandles, type CandleResponse } from "@/lib/client/api";
import { cls, fmtDateTime, fmtMoney, fmtPct, fmtPrice } from "@/lib/format";
import {
  BACKTEST_DISCLAIMER,
  DEFAULT_BACKTEST_CONFIG,
  normalizeBacktestConfig,
  runBacktest,
  type BacktestConfig,
  type BacktestResult,
  type BacktestStrategy,
  type ExitReason,
} from "@/lib/backtest";
import { findInstrument, instrumentLabel } from "@/lib/market/instruments";
import {
  isProvider,
  isTimeframe,
  providerInfo,
  TIMEFRAMES,
  timeframeLabel,
  type ProviderId,
  type Timeframe,
} from "@/lib/types";
import { usePreferences } from "@/store/preferences";

interface BtSlot {
  provider: ProviderId;
  symbol: string;
  timeframe: Timeframe;
}

interface ConfigForm {
  strategy: BacktestStrategy;
  fastPeriod: string;
  slowPeriod: string;
  rsiPeriod: string;
  rsiBuyBelow: string;
  rsiSellAbove: string;
  breakoutLookback: string;
  stopLossPct: string;
  takeProfitPct: string;
  initialCapital: string;
  positionSizePct: string;
  feeBps: string;
  slippageBps: string;
}

function formFromConfig(c: BacktestConfig): ConfigForm {
  return {
    strategy: c.strategy,
    fastPeriod: String(c.fastPeriod),
    slowPeriod: String(c.slowPeriod),
    rsiPeriod: String(c.rsiPeriod),
    rsiBuyBelow: String(c.rsiBuyBelow),
    rsiSellAbove: String(c.rsiSellAbove),
    breakoutLookback: String(c.breakoutLookback),
    stopLossPct: c.stopLossPct !== null ? String(c.stopLossPct) : "",
    takeProfitPct: c.takeProfitPct !== null ? String(c.takeProfitPct) : "",
    initialCapital: String(c.initialCapital),
    positionSizePct: String(c.positionSizePct),
    feeBps: String(c.feeBps),
    slippageBps: String(c.slippageBps),
  };
}

const STRATEGY_INFO: Record<BacktestStrategy, { label: string; description: string }> = {
  ma_cross: {
    label: "MA crossover",
    description: "Buys when the fast SMA crosses above the slow SMA on a completed close. Exits on the opposite cross, or a stop / target if enabled.",
  },
  rsi_reversion: {
    label: "RSI mean reversion",
    description: "Buys when RSI crosses down through the buy level, i.e. momentum has cooled. Exits when RSI reaches the sell level, or a stop / target if enabled.",
  },
  breakout: {
    label: "Breakout",
    description: "Buys when a completed close is above the prior N-bar high. Exits when a close falls below the slow SMA, or a stop / target if enabled.",
  },
};

const EXIT_LABEL: Record<ExitReason, string> = {
  signal: "Signal",
  stop_loss: "Stop loss",
  take_profit: "Take profit",
  end_of_data: "End of data",
};

const EXIT_TONE: Record<ExitReason, "neutral" | "down" | "up" | "warn"> = {
  signal: "neutral",
  stop_loss: "down",
  take_profit: "up",
  end_of_data: "warn",
};

function numOrNaN(s: string): number {
  if (s.trim() === "") return Number.NaN;
  return Number(s);
}

function parseConfig(form: ConfigForm): { config: BacktestConfig; issues: string[] } {
  const issues: string[] = [];
  const fast = numOrNaN(form.fastPeriod);
  const slow = numOrNaN(form.slowPeriod);
  const rsiPeriod = numOrNaN(form.rsiPeriod);
  const rsiBuy = numOrNaN(form.rsiBuyBelow);
  const rsiSell = numOrNaN(form.rsiSellAbove);
  const lookback = numOrNaN(form.breakoutLookback);
  const stopRaw = form.stopLossPct.trim();
  const targetRaw = form.takeProfitPct.trim();
  const stop = stopRaw === "" ? null : numOrNaN(stopRaw);
  const target = targetRaw === "" ? null : numOrNaN(targetRaw);
  const capital = numOrNaN(form.initialCapital);
  const sizePct = numOrNaN(form.positionSizePct);
  const feeBps = numOrNaN(form.feeBps);
  const slipBps = numOrNaN(form.slippageBps);

  if (form.strategy === "ma_cross") {
    if (!Number.isFinite(fast) || fast < 2) issues.push("Fast SMA period must be a whole number ≥ 2.");
    if (!Number.isFinite(slow) || slow < 3) issues.push("Slow SMA period must be a whole number ≥ 3.");
    if (Number.isFinite(fast) && Number.isFinite(slow) && slow <= fast) issues.push("Slow SMA period must be larger than the fast period.");
  }
  if (form.strategy === "rsi_reversion") {
    if (!Number.isFinite(rsiPeriod) || rsiPeriod < 2) issues.push("RSI period must be ≥ 2.");
    if (!Number.isFinite(rsiBuy) || rsiBuy < 0 || rsiBuy > 100) issues.push("RSI buy level must be between 0 and 100.");
    if (!Number.isFinite(rsiSell) || rsiSell < 0 || rsiSell > 100) issues.push("RSI sell level must be between 0 and 100.");
    if (Number.isFinite(rsiBuy) && Number.isFinite(rsiSell) && rsiSell <= rsiBuy) issues.push("RSI sell level must be above the buy level.");
  }
  if (form.strategy === "breakout") {
    if (!Number.isFinite(lookback) || lookback < 2) issues.push("Breakout lookback must be ≥ 2 bars.");
    if (!Number.isFinite(slow) || slow < 2) issues.push("Exit SMA period must be ≥ 2.");
  }
  if (stop !== null && (!Number.isFinite(stop) || stop <= 0)) issues.push("Stop loss % must be greater than 0, or blank to disable.");
  if (target !== null && (!Number.isFinite(target) || target <= 0)) issues.push("Take profit % must be greater than 0, or blank to disable.");
  if (!Number.isFinite(capital) || capital <= 0) issues.push("Initial capital must be greater than 0.");
  if (!Number.isFinite(sizePct) || sizePct <= 0 || sizePct > 100) issues.push("Position size must be between 1% and 100% of equity.");
  if (!Number.isFinite(feeBps) || feeBps < 0) issues.push("Fees (bps) must be 0 or positive.");
  if (!Number.isFinite(slipBps) || slipBps < 0) issues.push("Slippage (bps) must be 0 or positive.");

  const fallback = (v: number, f: number) => (Number.isFinite(v) ? v : f);
  const d = DEFAULT_BACKTEST_CONFIG;
  const config = normalizeBacktestConfig({
    strategy: form.strategy,
    fastPeriod: fallback(fast, d.fastPeriod),
    slowPeriod: fallback(slow, d.slowPeriod),
    rsiPeriod: fallback(rsiPeriod, d.rsiPeriod),
    rsiBuyBelow: fallback(rsiBuy, d.rsiBuyBelow),
    rsiSellAbove: fallback(rsiSell, d.rsiSellAbove),
    breakoutLookback: fallback(lookback, d.breakoutLookback),
    stopLossPct: stop !== null && Number.isFinite(stop) ? stop : null,
    takeProfitPct: target !== null && Number.isFinite(target) ? target : null,
    initialCapital: fallback(capital, d.initialCapital),
    positionSizePct: fallback(sizePct, d.positionSizePct),
    feeBps: fallback(feeBps, d.feeBps),
    slippageBps: fallback(slipBps, d.slippageBps),
  });
  return { config, issues };
}

export default function BacktestingPage() {
  const prefs = usePreferences();
  const [slot, setSlot] = useState<BtSlot>(() => {
    const provider = prefs.defaultProvider;
    const symbol = findInstrument(provider, prefs.defaultSymbol)?.symbol ?? "BTCUSDT";
    return { provider, symbol, timeframe: prefs.defaultTimeframe };
  });
  const [limit, setLimit] = useState(500);
  const [form, setForm] = useState<ConfigForm>(() => formFromConfig(DEFAULT_BACKTEST_CONFIG));
  const [runNonce, setRunNonce] = useState(0);
  const [pickerOpen, setPickerOpen] = useState(false);

  // Any change of market inputs invalidates the displayed simulation until Run is pressed again.
  useEffect(() => {
    setRunNonce(0);
  }, [slot.provider, slot.symbol, slot.timeframe, limit]);

  const { config, issues } = useMemo(() => parseConfig(form), [form]);

  const query = useQuery<CandleResponse>({
    queryKey: ["backtest-candles", slot.provider, slot.symbol, slot.timeframe, limit, runNonce],
    queryFn: ({ signal }) => fetchCandles(slot.provider, slot.symbol, slot.timeframe, limit, signal),
    enabled: runNonce > 0,
    staleTime: 60_000,
    retry: 1,
  });

  const result: BacktestResult | null = useMemo(() => {
    if (runNonce === 0 || !query.data || query.data.candles.length < 2) return null;
    return runBacktest(query.data.candles, config);
  }, [runNonce, query.data, config]);

  const display = instrumentLabel(slot.provider, slot.symbol);
  const meta = providerInfo(slot.provider);
  const data = runNonce > 0 ? query.data : undefined;
  const candles = data?.candles ?? [];

  function set<K extends keyof ConfigForm>(key: K, value: ConfigForm[K]) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  function run() {
    if (issues.length > 0) return;
    setRunNonce((n) => n + 1);
  }

  const running = runNonce > 0 && query.isFetching;
  const exitCounts = useMemo(() => {
    const m: Record<ExitReason, number> = { signal: 0, stop_loss: 0, take_profit: 0, end_of_data: 0 };
    if (result) for (const t of result.trades) m[t.exitReason]++;
    return m;
  }, [result]);

  return (
    <div>
      <PageHeader
        eyebrow="Research lab"
        title="Backtesting,"
        accent="test it on real history."
        description="Simulate a transparent long-only strategy on real historical candles with fees, slippage and optional stop-loss / take-profit. Signals use completed bars and fill at the next bar's open — no look-ahead, no hidden optimiser."
      />

      {/* Context / run bar */}
      <Card className="mb-4">
        <div className="flex flex-wrap items-center gap-2 p-3">
          <button
            type="button"
            onClick={() => setPickerOpen(true)}
            title="Change instrument"
            className="focus-ring flex h-10 min-w-0 max-w-[280px] items-center gap-2 rounded-lg border border-line bg-surface-2 px-2.5 text-left transition hover:border-line-strong hover:bg-surface-3"
          >
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-accent/12 text-accent">
              <Search size={14} />
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold leading-tight text-ink">{display}</span>
              <span className="block truncate text-[10px] leading-tight text-faint">
                {meta.label} · {slot.symbol}
              </span>
            </span>
          </button>
          <Select
            aria-label="Timeframe"
            value={slot.timeframe}
            onChange={(e) => setSlot((s) => ({ ...s, timeframe: e.target.value as Timeframe }))}
            className="h-10 w-[96px] text-sm font-medium"
          >
            {TIMEFRAMES.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </Select>
          <Select
            aria-label="Candle limit"
            value={limit}
            onChange={(e) => setLimit(Number(e.target.value))}
            className="h-10 w-[132px] text-sm"
          >
            <option value={300}>300 candles</option>
            <option value={500}>500 candles</option>
            <option value={750}>750 candles</option>
            <option value={1000}>1000 candles</option>
          </Select>
          <StatusPill status={data?.status ?? meta.status} />
          <span className="hidden text-[11px] text-faint lg:inline">{meta.note}</span>
          <div className="min-w-0 flex-1" />
          {data ? (
            <span className="text-[11px] text-faint">
              {data.candles.length} bars · {data.source} · fetched {fmtDateTime(data.fetchedAt)}
            </span>
          ) : null}
          <Button variant="primary" icon={<Play size={14} />} onClick={run} loading={running} disabled={issues.length > 0 || running}>
            {runNonce > 0 ? "Run again" : "Run backtest"}
          </Button>
        </div>
      </Card>

      <div className="grid gap-4 xl:grid-cols-4">
        {/* Strategy configuration */}
        <Card className="h-fit xl:sticky xl:top-4">
          <CardHeader
            title="Strategy & risk"
            subtitle="Edits re-run instantly once candles are loaded."
            icon={<FlaskConical size={16} />}
            action={
              <Button
                variant="ghost"
                size="sm"
                icon={<RotateCcw size={13} />}
                title="Reset to defaults"
                onClick={() => setForm(formFromConfig(DEFAULT_BACKTEST_CONFIG))}
              >
                Reset
              </Button>
            }
          />
          <div className="space-y-3 p-4">
            <Field label="Strategy">
              <Select aria-label="Strategy" value={form.strategy} onChange={(e) => set("strategy", e.target.value as BacktestStrategy)}>
                {(Object.keys(STRATEGY_INFO) as BacktestStrategy[]).map((s) => (
                  <option key={s} value={s}>
                    {STRATEGY_INFO[s].label}
                  </option>
                ))}
              </Select>
            </Field>
            <p className="rounded-lg border border-line bg-surface-2/50 px-2.5 py-2 text-[11px] leading-relaxed text-muted">{STRATEGY_INFO[form.strategy].description}</p>

            {form.strategy === "ma_cross" ? (
              <div className="grid grid-cols-2 gap-2.5">
                <Field label="Fast SMA">
                  <Input type="number" min={2} max={400} value={form.fastPeriod} onChange={(e) => set("fastPeriod", e.target.value)} />
                </Field>
                <Field label="Slow SMA">
                  <Input type="number" min={3} max={600} value={form.slowPeriod} onChange={(e) => set("slowPeriod", e.target.value)} />
                </Field>
              </div>
            ) : null}

            {form.strategy === "rsi_reversion" ? (
              <>
                <div className="grid grid-cols-3 gap-2">
                  <Field label="RSI len">
                    <Input type="number" min={2} max={100} value={form.rsiPeriod} onChange={(e) => set("rsiPeriod", e.target.value)} />
                  </Field>
                  <Field label="Buy below">
                    <Input type="number" min={0} max={100} value={form.rsiBuyBelow} onChange={(e) => set("rsiBuyBelow", e.target.value)} />
                  </Field>
                  <Field label="Sell above">
                    <Input type="number" min={0} max={100} value={form.rsiSellAbove} onChange={(e) => set("rsiSellAbove", e.target.value)} />
                  </Field>
                </div>
                <p className="text-[10.5px] leading-relaxed text-faint">Enter when RSI crosses down through “Buy below”; exit when RSI reaches “Sell above”.</p>
              </>
            ) : null}

            {form.strategy === "breakout" ? (
              <div className="grid grid-cols-2 gap-2.5">
                <Field label="Breakout lookback" hint="Prior N-bar high.">
                  <Input type="number" min={2} max={300} value={form.breakoutLookback} onChange={(e) => set("breakoutLookback", e.target.value)} />
                </Field>
                <Field label="Exit SMA" hint="Close below exits.">
                  <Input type="number" min={2} max={400} value={form.slowPeriod} onChange={(e) => set("slowPeriod", e.target.value)} />
                </Field>
              </div>
            ) : null}

            <div className="grid grid-cols-2 gap-2.5 border-t border-line pt-3">
              <Field label="Stop loss %" hint="Blank = none.">
                <Input type="number" step="any" min={0} value={form.stopLossPct} onChange={(e) => set("stopLossPct", e.target.value)} placeholder="Off" />
              </Field>
              <Field label="Take profit %" hint="Blank = none.">
                <Input type="number" step="any" min={0} value={form.takeProfitPct} onChange={(e) => set("takeProfitPct", e.target.value)} placeholder="Off" />
              </Field>
            </div>

            <div className="grid grid-cols-2 gap-2.5 border-t border-line pt-3">
              <Field label="Initial capital">
                <Input type="number" step="any" min={1} value={form.initialCapital} onChange={(e) => set("initialCapital", e.target.value)} />
              </Field>
              <Field label="Position size %" hint="Of equity at entry.">
                <Input type="number" step="any" min={1} max={100} value={form.positionSizePct} onChange={(e) => set("positionSizePct", e.target.value)} />
              </Field>
              <Field label="Fees (bps)" hint="Per side. 10 bps = 0.10%.">
                <Input type="number" step="any" min={0} value={form.feeBps} onChange={(e) => set("feeBps", e.target.value)} />
              </Field>
              <Field label="Slippage (bps)" hint="Applied to every fill.">
                <Input type="number" step="any" min={0} value={form.slippageBps} onChange={(e) => set("slippageBps", e.target.value)} />
              </Field>
            </div>

            {issues.length > 0 ? (
              <Callout tone="warn" title="Fix these inputs to run" icon={<TriangleAlert size={15} />}>
                <ul className="list-disc space-y-0.5 pl-4">
                  {issues.map((m) => (
                    <li key={m}>{m}</li>
                  ))}
                </ul>
              </Callout>
            ) : null}

            <div className="rounded-xl border border-line bg-surface-2/50 p-3 text-[11px] leading-relaxed text-muted">
              <p className="font-semibold text-ink">Execution model</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-4">
                <li>Long-only, one position at a time, all-in per position size %.</li>
                <li>Signals evaluated on the close; filled at the next bar&apos;s open ± slippage.</li>
                <li>Stops / targets are intrabar; if both are touched in one bar the stop is assumed first.</li>
                <li>Any open position is closed at the final bar&apos;s close.</li>
              </ul>
            </div>
          </div>
        </Card>

        {/* Results */}
        <div className="min-w-0 space-y-4 xl:col-span-3">
          {runNonce === 0 ? (
            <Card>
              <EmptyState
                icon={<FlaskConical size={22} />}
                title="Set up a strategy, then run the simulation"
                description={`Choose an instrument, timeframe and up to 1,000 candles above, adjust the rules on the left, and press Run backtest. Nothing is simulated or shown until you run it on candles that actually loaded from ${meta.label.toLowerCase()}.${
                  slot.provider === "demo" ? " Sample data is synthetic and only useful for checking the engine." : ""
                }`}
                action={
                  <Button variant="primary" icon={<Play size={14} />} onClick={run} disabled={issues.length > 0}>
                    Run backtest
                  </Button>
                }
              />
            </Card>
          ) : query.isPending ? (
            <div className="space-y-4">
              <Skeleton className="h-28 w-full rounded-2xl" />
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {Array.from({ length: 4 }).map((_, i) => (
                  <Skeleton key={i} className="h-[108px] rounded-2xl" />
                ))}
              </div>
              <Skeleton className="h-[380px] w-full rounded-2xl" />
            </div>
          ) : query.isError ? (
            <Callout tone="warn" title="Could not load candles for the simulation" icon={<TriangleAlert size={15} />}>
              {query.error instanceof Error ? query.error.message : "The candle request failed."}{" "}
              <button type="button" onClick={() => void query.refetch()} className="font-semibold text-accent underline-offset-2 hover:underline">
                Retry
              </button>
            </Callout>
          ) : !result ? (
            <Callout tone="warn" title="Not enough candles" icon={<TriangleAlert size={15} />}>
              Only {candles.length} candle{candles.length === 1 ? "" : "s"} were returned for {display} {timeframeLabel(slot.timeframe)}. A backtest needs at least 2 bars and realistically several
              times your longest indicator period. Try a larger candle limit or another timeframe.
            </Callout>
          ) : (
            <>
              {/* Disclaimer */}
              <Callout tone="warn" title={`Simulation on ${result.barsTested} historical ${timeframeLabel(slot.timeframe)} bars · ${display}`} icon={<CircleAlert size={15} />}>
                {result.disclaimer} {slot.provider === "demo" ? "Provider is sample data (synthetic) — results are meaningless for real markets." : ""}
              </Callout>

              {/* Headline metrics */}
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <StatCard
                  label="Net P&L"
                  value={fmtMoney(result.metrics.netPnl, 2, true)}
                  tone={result.metrics.netPnl > 0 ? "up" : result.metrics.netPnl < 0 ? "down" : "neutral"}
                  icon={<TrendingUp size={16} />}
                  sub={`${fmtMoney(config.initialCapital)} → ${fmtMoney(result.metrics.finalEquity)} · fees ${fmtMoney(result.metrics.totalFees)}`}
                />
                <StatCard
                  label="Total return"
                  value={fmtPct(result.metrics.totalReturnPct)}
                  tone={result.metrics.totalReturnPct > 0 ? "up" : result.metrics.totalReturnPct < 0 ? "down" : "neutral"}
                  icon={<Percent size={16} />}
                  sub={
                    result.metrics.buyAndHoldReturnPct !== null
                      ? `Buy & hold ${fmtPct(result.metrics.buyAndHoldReturnPct)} · ${result.metrics.totalReturnPct - result.metrics.buyAndHoldReturnPct >= 0 ? "ahead" : "behind"} by ${Math.abs(result.metrics.totalReturnPct - result.metrics.buyAndHoldReturnPct).toFixed(2)} pts`
                      : "Buy & hold unavailable"
                  }
                />
                <StatCard
                  label="Max drawdown"
                  value={`${result.metrics.maxDrawdownPct.toFixed(2)}%`}
                  tone={result.metrics.maxDrawdownPct > 0 ? "warn" : "neutral"}
                  icon={<Gauge size={16} />}
                  sub="Peak-to-trough mark-to-market equity, including unrealised moves"
                />
                <StatCard
                  label="Win rate"
                  value={result.metrics.winRate !== null ? `${result.metrics.winRate.toFixed(1)}%` : "—"}
                  tone={result.metrics.winRate !== null && result.metrics.winRate >= 50 ? "up" : "neutral"}
                  icon={<Target size={16} />}
                  sub={`${result.metrics.trades} trade${result.metrics.trades === 1 ? "" : "s"} · ${result.metrics.wins}W / ${result.metrics.losses}L · PF ${
                    result.metrics.profitFactor !== null ? result.metrics.profitFactor.toFixed(2) : result.metrics.netPnl > 0 ? "∞" : "—"
                  }`}
                />
              </div>

              {/* Equity curve */}
              <Card>
                <CardHeader
                  title="Simulated equity curve"
                  subtitle={`Mark-to-market account equity at the close of each of ${result.equityCurve.length} bars; baseline = ${fmtMoney(config.initialCapital)} initial capital.`}
                  icon={<Layers size={16} />}
                  action={<Badge tone={result.metrics.netPnl >= 0 ? "up" : "down"}>{fmtPct(result.metrics.totalReturnPct)}</Badge>}
                />
                <div className="p-3 sm:p-4">
                  <EquityChart result={result} />
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line px-4 py-2.5 text-[11px] text-faint sm:px-5">
                  <span>
                    <strong className="text-muted">Period:</strong>{" "}
                    {candles.length > 0 ? `${fmtDateTime(new Date(candles[0]!.time * 1000).toISOString())} → ${fmtDateTime(new Date(candles[candles.length - 1]!.time * 1000).toISOString())}` : "—"}
                  </span>
                  <span>
                    <strong className="text-muted">Avg trade:</strong> {result.metrics.avgTradePct !== null ? `${result.metrics.avgTradePct.toFixed(2)}%` : "—"}
                  </span>
                  <span>
                    <strong className="text-muted">Avg win / loss:</strong> {result.metrics.avgWinPct !== null ? `${result.metrics.avgWinPct.toFixed(2)}%` : "—"} /{" "}
                    {result.metrics.avgLossPct !== null ? `${result.metrics.avgLossPct.toFixed(2)}%` : "—"}
                  </span>
                  <span>
                    <strong className="text-muted">Exits:</strong> {exitCounts.signal} signal · {exitCounts.take_profit} target · {exitCounts.stop_loss} stop · {exitCounts.end_of_data} end-of-data
                  </span>
                </div>
              </Card>

              {/* Trades */}
              <Card>
                <CardHeader
                  title="Simulated trades"
                  subtitle="Every fill is included — winners and losers — with entry and exit basis. No trades are hidden or cherry-picked."
                  icon={<FlaskConical size={16} />}
                  action={<Badge tone="neutral">{result.trades.length} trade{result.trades.length === 1 ? "" : "s"}</Badge>}
                />
                {result.trades.length === 0 ? (
                  <EmptyState
                    icon={<FlaskConical size={20} />}
                    title="The strategy produced no trades"
                    description={`No entry signal fired on these ${result.barsTested} bars with the current settings${
                      form.strategy === "ma_cross" ? " — try shorter SMA periods or a longer candle history" : form.strategy === "rsi_reversion" ? " — try less extreme RSI levels" : " — try a shorter breakout lookback or longer history"
                    }.`}
                  />
                ) : (
                  <div className="max-h-[520px] overflow-auto">
                    <table className="w-full min-w-[820px] text-left text-xs">
                      <thead className="sticky top-0 z-10 bg-surface">
                        <tr className="border-b border-line text-[10.5px] uppercase tracking-wide text-faint">
                          <th className="px-4 py-2.5 font-medium sm:px-5">#</th>
                          <th className="px-3 py-2.5 font-medium">Entry</th>
                          <th className="px-3 py-2.5 font-medium">Exit</th>
                          <th className="px-3 py-2.5 text-right font-medium">Bars</th>
                          <th className="px-3 py-2.5 font-medium">Exit reason</th>
                          <th className="px-3 py-2.5 text-right font-medium">Fees</th>
                          <th className="px-3 py-2.5 text-right font-medium">P&amp;L</th>
                          <th className="px-4 py-2.5 text-right font-medium sm:px-5">P&amp;L %</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line">
                        {result.trades.map((t, i) => (
                          <tr key={`${t.entryIndex}-${t.exitIndex}-${i}`} className="transition-colors hover:bg-surface-2/50">
                            <td className="tabular px-4 py-2 text-faint sm:px-5">{i + 1}</td>
                            <td className="px-3 py-2">
                              <p className="tabular font-semibold text-ink">{fmtPrice(t.entryPrice)}</p>
                              <p className="text-[10.5px] text-faint">{fmtDateTime(new Date(t.entryTime * 1000).toISOString())}</p>
                            </td>
                            <td className="px-3 py-2">
                              <p className="tabular font-semibold text-ink">{fmtPrice(t.exitPrice)}</p>
                              <p className="text-[10.5px] text-faint">{fmtDateTime(new Date(t.exitTime * 1000).toISOString())}</p>
                            </td>
                            <td className="tabular px-3 py-2 text-right text-muted">{t.barsHeld}</td>
                            <td className="px-3 py-2">
                              <Badge tone={EXIT_TONE[t.exitReason]}>{EXIT_LABEL[t.exitReason]}</Badge>
                            </td>
                            <td className="tabular px-3 py-2 text-right text-muted">{fmtMoney(t.fees)}</td>
                            <td className={cls("tabular px-3 py-2 text-right font-semibold", t.pnl > 0 ? "text-up" : t.pnl < 0 ? "text-down" : "text-muted")}>
                              {fmtMoney(t.pnl, 2, true)}
                            </td>
                            <td className={cls("tabular px-4 py-2 text-right font-medium sm:px-5", t.pnlPct > 0 ? "text-up" : t.pnlPct < 0 ? "text-down" : "text-muted")}>
                              {fmtPct(t.pnlPct)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                <p className="border-t border-line px-4 py-2.5 text-[11px] leading-relaxed text-faint sm:px-5">
                  P&amp;L % is relative to the position&apos;s entry notional. Intra-bar sequence is unknown from OHLC data, so stop-first is assumed when stop and target both fall inside one candle. No
                  taxes, funding or borrow costs are modelled. {BACKTEST_DISCLAIMER}
                </p>
              </Card>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-faint">
                <span>
                  Want the live read instead of a simulation?{" "}
                  <Link
                    href={`/intelligence?provider=${slot.provider}&symbol=${encodeURIComponent(slot.symbol)}&timeframe=${slot.timeframe}`}
                    className="font-medium text-accent hover:underline"
                  >
                    Open the deterministic intelligence report
                  </Link>
                  .
                </span>
                <span>Disabled inputs don&apos;t affect the simulation — stop/target blanks mean those exits are off.</span>
              </div>
            </>
          )}
        </div>
      </div>

      <InstrumentPickerModal
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        current={slot}
        title="Choose a market to test"
        subtitle="Pick any instrument and a timeframe above. The current simulation clears until you press Run."
        onSelect={(provider, symbol) => {
          setSlot((s) => ({ ...s, provider, symbol }));
          setPickerOpen(false);
        }}
      />
    </div>
  );
}

/** Equity curve rendered with the project's Lightweight Charts fork, baseline = starting capital. */
function EquityChart({ result }: { result: BacktestResult }) {
  return <EquityCurveChart points={result.equityCurve} height={330} baseline={result.config.initialCapital} />;
}
