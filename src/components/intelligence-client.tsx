"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueries } from "@tanstack/react-query";
import {
  ArrowDownRight,
  ArrowUpRight,
  BellPlus,
  Bot,
  Brain,
  ChartCandlestick,
  ChevronRight,
  Layers,
  RefreshCw,
  Search,
  Sparkles,
  Target,
  TrendingDown,
  TrendingUp,
  TriangleAlert,
} from "lucide-react";
import { InstrumentPickerModal } from "@/components/instrument-picker";
import { Badge, Button, Callout, Card, CardHeader, EmptyState, PageHeader, Select, Skeleton, StatCard, StatusPill } from "@/components/ui";
import { fetchAiStatus, fetchCandles, type CandleResponse } from "@/lib/client/api";
import { useCandles, useQuotes } from "@/lib/client/queries";
import { cls, fmtCompact, fmtDateTime, fmtPct, fmtPrice, fmtTime } from "@/lib/format";
import { atr, bollinger, macd, rsi, sma, vwap } from "@/lib/indicators";
import { findInstrument, instrumentLabel } from "@/lib/market/instruments";
import { BIAS_LABEL, evaluateScan, type ScanBias } from "@/lib/scanner";
import { analyzeMultiTimeframe, analyzeStructure } from "@/lib/structure";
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

export interface IntelligenceSlot {
  provider: ProviderId;
  symbol: string;
  timeframe: Timeframe;
}

function higherFrames(tf: Timeframe): Timeframe[] {
  switch (tf) {
    case "1m":
    case "5m":
    case "15m":
      return ["1h", "4h"];
    case "30m":
    case "1h":
    case "2h":
      return ["4h", "1d"];
    case "4h":
    case "1d":
      return ["1w"];
    default:
      return [];
  }
}

function distPct(from: number, to: number): number | null {
  if (!Number.isFinite(from) || !Number.isFinite(to) || from === 0) return null;
  return ((to - from) / from) * 100;
}

const BIAS_TONE: Record<ScanBias, "up" | "down" | "neutral"> = {
  strong_bullish: "up",
  bullish: "up",
  neutral: "neutral",
  bearish: "down",
  strong_bearish: "down",
};

export function IntelligenceClient() {
  const searchParams = useSearchParams();
  const appliedRef = useRef(false);
  const prefs = usePreferences();

  const initialSlot = useMemo<IntelligenceSlot>(() => {
    const p = searchParams.get("provider");
    const s = searchParams.get("symbol");
    const tf = searchParams.get("timeframe");
    if (isProvider(p) && s && findInstrument(p, s)) {
      return { provider: p, symbol: findInstrument(p, s)!.symbol, timeframe: isTimeframe(tf) ? tf : "1h" };
    }
    return { provider: prefs.defaultProvider, symbol: prefs.defaultSymbol, timeframe: prefs.defaultTimeframe };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [slot, setSlot] = useState<IntelligenceSlot>(initialSlot);
  const [pickerOpen, setPickerOpen] = useState(false);

  // React to later query-string changes (client-side navigation to /intelligence?...)
  const queryKey = searchParams.toString();
  useEffect(() => {
    if (!appliedRef.current) {
      appliedRef.current = true;
      return;
    }
    const p = searchParams.get("provider");
    const s = searchParams.get("symbol");
    const tf = searchParams.get("timeframe");
    if (isProvider(p) && s && findInstrument(p, s)) {
      setSlot({ provider: p, symbol: findInstrument(p, s)!.symbol, timeframe: isTimeframe(tf) ? tf : "1h" });
    }
  }, [queryKey, searchParams]);

  const candlesQuery = useCandles(slot, prefs.quotesPollMs);
  const data = candlesQuery.data;
  const candles = data?.candles ?? [];
  const quoteQuery = useQuotes(slot.provider, [slot.symbol], prefs.quotesPollMs);
  const quote = quoteQuery.data?.quotes.find((q) => q.symbol === slot.symbol) ?? null;

  const highs = useMemo(() => higherFrames(slot.timeframe), [slot.timeframe]);
  const higherQueries = useQueries({
    queries: highs.map((tf) => ({
      queryKey: ["candles-mtf", slot.provider, slot.symbol, tf, 300] as const,
      queryFn: ({ signal }: { signal: AbortSignal }): Promise<CandleResponse> => fetchCandles(slot.provider, slot.symbol, tf, 300, signal),
      staleTime: 45_000,
      refetchInterval: slot.provider === "yahoo" ? 180_000 : 90_000,
      refetchIntervalInBackground: false,
      retry: 1,
    })),
  });

  const higherData = useMemo(
    () =>
      highs
        .map((tf, i) => ({ timeframe: tf, candles: higherQueries[i]?.data?.candles ?? [] }))
        .filter((f) => f.candles.length >= 20),
    [highs, higherQueries],
  );
  const higherLoading = higherQueries.some((q) => q.isPending);

  const structure = useMemo(() => analyzeStructure(candles), [candles]);
  const scan = useMemo(
    () => (candles.length >= 30 ? evaluateScan(slot.symbol, slot.provider, slot.timeframe, candles, quote?.changePercent ?? null) : null),
    [candles, slot, quote],
  );
  const mtf = useMemo(() => {
    if (candles.length < 30) return null;
    return analyzeMultiTimeframe([{ timeframe: slot.timeframe, candles }, ...higherData]);
  }, [candles, higherData, slot.timeframe]);

  const indicators = useMemo(() => {
    const n = candles.length;
    if (n === 0) return null;
    const closes = candles.map((c) => c.close);
    const last = closes[n - 1]!;
    const rsi14 = rsi(closes, 14)[n - 1] ?? null;
    const rsi7 = rsi(closes, 7)[n - 1] ?? null;
    const s20 = sma(closes, 20)[n - 1] ?? null;
    const s50 = sma(closes, 50)[n - 1] ?? null;
    const s200 = sma(closes, 200)[n - 1] ?? null;
    const bb = bollinger(closes, 20, 2);
    const m = macd(closes, 12, 26, 9);
    const a = atr(candles, 14)[n - 1] ?? null;
    const vw = vwap(candles)[n - 1] ?? null;
    const avgVol = candles.slice(-21, -1).reduce((s, c) => s + c.volume, 0) / Math.max(1, Math.min(20, n - 1));
    const lastVol = candles[n - 1]!.volume;
    return {
      last,
      rsi14,
      rsi7,
      s20,
      s50,
      s200,
      bbU: bb.upper[n - 1] ?? null,
      bbM: bb.middle[n - 1] ?? null,
      bbL: bb.lower[n - 1] ?? null,
      macd: m.macd[n - 1] ?? null,
      macdSignal: m.signal[n - 1] ?? null,
      macdHist: m.histogram[n - 1] ?? null,
      atr: a,
      atrPct: a !== null && last > 0 ? (a / last) * 100 : null,
      vwap: vw,
      volRatio: avgVol > 0 ? lastVol / avgVol : null,
    };
  }, [candles]);

  const ai = useQuery({ queryKey: ["ai-status"], queryFn: ({ signal }) => fetchAiStatus(signal), staleTime: 120_000, retry: 0 });

  const display = instrumentLabel(slot.provider, slot.symbol);
  const meta = providerInfo(slot.provider);
  const status = data?.status ?? meta.status;
  const last = candles[candles.length - 1];
  const range = structure.dealingRange;
  const activeFvgs = structure.fvgs.filter((z) => !z.mitigated);
  const activeObs = structure.orderBlocks.filter((o) => !o.mitigated);
  const latestSwingHigh = [...structure.swings].reverse().find((s) => s.kind === "high") ?? null;
  const latestSwingLow = [...structure.swings].reverse().find((s) => s.kind === "low") ?? null;
  const recentEvents = structure.events.slice(-5).reverse();
  const queryStr = `provider=${slot.provider}&symbol=${encodeURIComponent(slot.symbol)}&timeframe=${slot.timeframe}`;
  const lastUpdated = data?.fetchedAt ?? null;

  function applySlot(provider: ProviderId, symbol: string) {
    setSlot((s) => ({ ...s, provider, symbol }));
  }

  return (
    <div>
      <PageHeader
        eyebrow="Deterministic research"
        title="Intelligence report,"
        accent="structure, computed."
        description="A structured, reproducible read of one market: trend, dealing range, break-of-structure events, fair value gaps, order blocks and multi-timeframe alignment — every number computed from real OHLCV candles. No AI is involved in this report."
        actions={
          <>
            <Link
              href={`/charts?${queryStr}`}
              className="focus-ring inline-flex h-9 items-center gap-2 rounded-lg border border-line bg-surface-2 px-3.5 text-sm font-medium text-ink transition hover:bg-surface-3"
            >
              <ChartCandlestick size={15} /> Open chart
            </Link>
            <Link
              href={`/assistant?${queryStr}`}
              className="focus-ring inline-flex h-9 items-center gap-2 rounded-lg bg-accent px-3.5 text-sm font-semibold text-accent-ink shadow-sm transition hover:bg-accent-strong"
            >
              <Sparkles size={15} /> Ask the AI analyst
            </Link>
          </>
        }
      />

      {/* Context bar */}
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
              <span className="block truncate text-[10px] leading-tight text-faint">{meta.label} · {slot.symbol}</span>
            </span>
          </button>
          <Select
            aria-label="Timeframe"
            value={slot.timeframe}
            onChange={(e) => setSlot((s) => ({ ...s, timeframe: e.target.value as Timeframe }))}
            className="h-10 w-[92px] text-sm font-medium"
          >
            {TIMEFRAMES.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </Select>
          <StatusPill status={status} />
          {quote ? (
            <div className="flex items-baseline gap-2 px-1">
              <span className="tabular text-base font-semibold text-ink">{fmtPrice(quote.price)}</span>
              <span className={cls("tabular text-xs font-semibold", quote.changePercent >= 0 ? "text-up" : "text-down")}>{fmtPct(quote.changePercent)}</span>
              <span className="text-[11px] text-faint">24h</span>
            </div>
          ) : null}
          <div className="min-w-0 flex-1" />
          <span className="text-[11px] text-faint">
            {data ? `${data.source} · ${data.candles.length} bars · updated ${fmtDateTime(lastUpdated)}` : meta.note}
          </span>
          <Button
            variant="ghost"
            size="icon-sm"
            title="Refresh candles"
            aria-label="Refresh candles"
            onClick={() => void candlesQuery.refetch()}
          >
            <RefreshCw size={14} className={candlesQuery.isFetching ? "animate-spin" : undefined} />
          </Button>
        </div>
      </Card>

      {candlesQuery.isPending ? (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-[108px] rounded-2xl" />
            ))}
          </div>
          <div className="grid gap-4 xl:grid-cols-3">
            <Skeleton className="h-[420px] rounded-2xl xl:col-span-2" />
            <Skeleton className="h-[420px] rounded-2xl" />
          </div>
        </div>
      ) : candlesQuery.isError ? (
        <Callout tone="warn" title="Candles could not be loaded" icon={<TriangleAlert size={15} />}>
          {candlesQuery.error instanceof Error ? candlesQuery.error.message : "The candle request failed."}{" "}
          <button type="button" onClick={() => void candlesQuery.refetch()} className="font-semibold text-accent underline-offset-2 hover:underline">
            Retry
          </button>
        </Callout>
      ) : candles.length < 30 || !scan || !indicators ? (
        <Card>
          <EmptyState
            icon={<Brain size={20} />}
            title="Not enough history for a structure read"
            description={`Only ${candles.length} candle${candles.length === 1 ? "" : "s"} were returned for ${display} ${timeframeLabel(slot.timeframe)}. The structure engine needs at least 30 bars. Try a lower timeframe or a different instrument.`}
            action={
              <Button variant="primary" onClick={() => setPickerOpen(true)}>
                Change instrument
              </Button>
            }
          />
        </Card>
      ) : (
        <>
          {/* Summary stats */}
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Checklist bias"
              value={
                <span className="flex items-baseline gap-2">
                  {BIAS_LABEL[scan.bias]}
                  <span className={cls("text-sm font-semibold", scan.score > 0 ? "text-up" : scan.score < 0 ? "text-down" : "text-muted")}>
                    {scan.score > 0 ? `+${scan.score}` : scan.score}/±10
                  </span>
                </span>
              }
              tone={BIAS_TONE[scan.bias] === "up" ? "up" : BIAS_TONE[scan.bias] === "down" ? "down" : "neutral"}
              icon={<Target size={16} />}
              sub={`${scan.signals.length} checklist signal${scan.signals.length === 1 ? "" : "s"} · additive score, not a probability`}
            />
            <StatCard
              label="Trend (causal structure)"
              value={structure.trend === "bullish" ? "Bullish" : structure.trend === "bearish" ? "Bearish" : "Ranging"}
              tone={structure.trend === "bullish" ? "up" : structure.trend === "bearish" ? "down" : "neutral"}
              icon={structure.trend === "bearish" ? <TrendingDown size={16} /> : <TrendingUp size={16} />}
              sub={`${structure.totals.events} BOS/CHoCH · ${structure.totals.swings} confirmed swings`}
            />
            <StatCard
              label="Last structure event"
              value={structure.lastEvent ? `${structure.lastEvent.kind} ${structure.lastEvent.direction}` : "None yet"}
              tone={structure.lastEvent ? (structure.lastEvent.direction === "bullish" ? "up" : "down") : "neutral"}
              icon={<Layers size={16} />}
              sub={
                structure.lastEvent
                  ? `Close ${fmtPrice(structure.lastEvent.price)} vs level ${fmtPrice(structure.lastEvent.level)} · ${fmtTime(structure.lastEvent.time)}`
                  : "No close-based break recorded in this history"
              }
            />
            <StatCard
              label="Dealing range position"
              value={`${range.positionPct.toFixed(0)}% · ${range.zone}`}
              tone={range.zone === "discount" ? "up" : range.zone === "premium" ? "warn" : "neutral"}
              icon={<ArrowUpRight size={16} />}
              sub={`${fmtPrice(range.low)} — ${fmtPrice(range.high)} · equilibrium ${fmtPrice(range.equilibrium)}`}
            />
          </div>

          <div className="mt-4 grid gap-4 xl:grid-cols-3">
            {/* Left column */}
            <div className="space-y-4 xl:col-span-2">
              {/* Deterministic read */}
              <Card>
                <CardHeader
                  title="Deterministic read"
                  subtitle="Additive checklist computed live from the loaded candles. Nothing here is personalised advice or a prediction."
                  icon={<Target size={16} />}
                  action={<StatusPill status={status} />}
                />
                <div className="p-4 sm:p-5">
                  {scan.signals.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-line px-3 py-4 text-center text-xs text-muted">
                      No checklist conditions are currently met — the market is not offering a clean technical edge on this timeframe.
                    </p>
                  ) : (
                    <ul className="grid gap-1.5 sm:grid-cols-2">
                      {scan.signals.map((s, i) => (
                        <li key={i} className="flex items-start gap-2 rounded-lg border border-line bg-surface-2/50 px-2.5 py-1.5 text-xs leading-relaxed text-ink">
                          <span className={cls("mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full", scan.score >= 0 ? "bg-up" : "bg-down")} />
                          <span>{s}</span>
                        </li>
                      ))}
                    </ul>
                  )}

                  <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2.5 border-t border-line pt-4 text-xs sm:grid-cols-3 lg:grid-cols-4">
                    <Metric label="Last close" value={fmtPrice(indicators.last)} />
                    <Metric label="24h change" value={quote ? fmtPct(quote.changePercent) : "—"} tone={quote ? (quote.changePercent >= 0 ? "up" : "down") : undefined} />
                    <Metric label="RSI(14)" value={indicators.rsi14 !== null ? indicators.rsi14.toFixed(1) : "—"} hint={indicators.rsi14 !== null && indicators.rsi14 >= 70 ? "Overbought zone" : indicators.rsi14 !== null && indicators.rsi14 <= 30 ? "Oversold zone" : undefined} />
                    <Metric label="RSI(7)" value={indicators.rsi7 !== null ? indicators.rsi7.toFixed(1) : "—"} />
                    <Metric label="SMA 20" value={fmtPrice(indicators.s20)} hint={indicators.s20 ? `Price ${pctStr(distPct(indicators.s20, indicators.last))}` : undefined} />
                    <Metric label="SMA 50" value={fmtPrice(indicators.s50)} hint={indicators.s50 ? `Price ${pctStr(distPct(indicators.s50, indicators.last))}` : undefined} />
                    <Metric label="SMA 200" value={fmtPrice(indicators.s200)} hint={indicators.s200 ? `Price ${pctStr(distPct(indicators.s200, indicators.last))}` : undefined} />
                    <Metric label="VWAP (session)" value={fmtPrice(indicators.vwap)} hint={indicators.vwap ? `Price ${pctStr(distPct(indicators.vwap, indicators.last))}` : undefined} />
                    <Metric label="ATR(14)" value={fmtPrice(indicators.atr)} hint={indicators.atrPct !== null ? `${indicators.atrPct.toFixed(2)}% of price` : undefined} />
                    <Metric label="Bollinger upper" value={fmtPrice(indicators.bbU)} />
                    <Metric label="Bollinger lower" value={fmtPrice(indicators.bbL)} />
                    <Metric label="MACD hist." value={indicators.macdHist !== null ? indicators.macdHist.toFixed(4) : "—"} hint={indicators.macd !== null && indicators.macdSignal !== null ? `Line ${indicators.macd.toFixed(2)} / signal ${indicators.macdSignal.toFixed(2)}` : undefined} />
                    <Metric label="Volume vs 20-avg" value={indicators.volRatio !== null ? `${indicators.volRatio.toFixed(2)}×` : "—"} />
                    <Metric label="Latest volume" value={fmtCompact(last?.volume, prefs.compactNumbers)} />
                    <Metric label="Last bar time" value={last ? fmtTime(last.time) : "—"} />
                    <Metric label="History bars" value={String(candles.length)} />
                  </dl>
                </div>
              </Card>

              {/* Multi-timeframe alignment */}
              <Card>
                <CardHeader
                  title="Multi-timeframe alignment"
                  subtitle="Each timeframe is analysed independently from its own candles; no resampling or borrowing values from another frame."
                  icon={<Layers size={16} />}
                  action={
                    mtf ? (
                      <Badge
                        tone={
                          mtf.alignment === "aligned_bullish"
                            ? "up"
                            : mtf.alignment === "aligned_bearish"
                              ? "down"
                              : mtf.alignment === "mixed"
                                ? "warn"
                                : "neutral"
                        }
                      >
                        {mtf.alignment === "aligned_bullish"
                          ? "Aligned bullish"
                          : mtf.alignment === "aligned_bearish"
                            ? "Aligned bearish"
                            : mtf.alignment === "mixed"
                              ? "Mixed alignment"
                              : "Insufficient structure"}
                      </Badge>
                    ) : null
                  }
                />
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[640px] text-left text-xs">
                    <thead>
                      <tr className="border-b border-line text-[11px] uppercase tracking-wide text-faint">
                        <th className="px-4 py-2.5 font-medium sm:px-5">Timeframe</th>
                        <th className="px-3 py-2.5 font-medium">Trend</th>
                        <th className="px-3 py-2.5 font-medium">Last event</th>
                        <th className="px-3 py-2.5 text-right font-medium">Range position</th>
                        <th className="px-3 py-2.5 text-right font-medium">Active FVGs</th>
                        <th className="px-4 py-2.5 text-right font-medium sm:px-5">Bars</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {(mtf?.frames ?? []).map((f) => {
                        const ev = f.result.lastEvent;
                        return (
                          <tr key={f.timeframe} className={cls("transition-colors hover:bg-surface-2/50", f.timeframe === slot.timeframe && "bg-accent/[0.04]")}>
                            <td className="px-4 py-2.5 sm:px-5">
                              <span className="flex items-center gap-2 font-semibold text-ink">
                                {timeframeLabel(f.timeframe)}
                                {f.timeframe === slot.timeframe ? <Badge tone="accent">Active</Badge> : null}
                              </span>
                            </td>
                            <td className="px-3 py-2.5">
                              <Badge tone={f.result.trend === "bullish" ? "up" : f.result.trend === "bearish" ? "down" : "neutral"}>{f.result.trend}</Badge>
                            </td>
                            <td className="px-3 py-2.5 text-muted">
                              {ev ? (
                                <span className="flex items-center gap-1.5">
                                  <Badge tone={ev.direction === "bullish" ? "up" : "down"}>
                                    {ev.kind} {ev.direction}
                                  </Badge>
                                  <span className="tabular text-[11px]">@ {fmtPrice(ev.price)}</span>
                                </span>
                              ) : (
                                "None in history"
                              )}
                            </td>
                            <td className="tabular px-3 py-2.5 text-right text-muted">
                              {f.result.dealingRange.positionPct.toFixed(0)}%{" "}
                              <span className={cls("text-[11px]", f.result.dealingRange.zone === "premium" ? "text-warn" : f.result.dealingRange.zone === "discount" ? "text-up" : "text-faint")}>
                                ({f.result.dealingRange.zone})
                              </span>
                            </td>
                            <td className="tabular px-3 py-2.5 text-right text-muted">{f.result.fvgs.filter((z) => !z.mitigated).length}</td>
                            <td className="tabular px-4 py-2.5 text-right text-faint sm:px-5">{f.candles}</td>
                          </tr>
                        );
                      })}
                      {highs
                        .filter((tf) => !higherData.some((h) => h.timeframe === tf))
                        .map((tf) => (
                          <tr key={`load-${tf}`}>
                            <td className="px-4 py-2.5 font-semibold text-ink sm:px-5">{timeframeLabel(tf)}</td>
                            <td colSpan={5} className="px-3 py-2.5 text-[11px] text-faint">
                              {higherLoading ? "Loading higher-timeframe candles…" : "Higher-timeframe data unavailable — alignment excludes this frame."}
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
                <p className="border-t border-line px-4 py-2.5 text-[11px] leading-relaxed text-faint sm:px-5">
                  {mtf?.detail ?? "Not enough structure events to judge alignment."} Alignment is a descriptive summary of the last close-based event per frame — not a trade signal.
                </p>
              </Card>

              {/* Structure map & key levels */}
              <Card>
                <CardHeader
                  title="Structure map & key levels"
                  subtitle={`Causal swings (pivot confirmed ${structure.options.swingLength} bars later), close-based events and unmitigated zones from ${structure.options.rangeLookback}-bar dealing range logic.`}
                  icon={<Layers size={16} />}
                />

                {/* Dealing range visual */}
                <div className="border-b border-line p-4 sm:p-5">
                  <div className="mb-2 flex items-center justify-between text-[11px] text-faint">
                    <span className="tabular">Range low {fmtPrice(range.low)}</span>
                    <span className="font-semibold uppercase tracking-wide text-muted">Dealing range</span>
                    <span className="tabular">Range high {fmtPrice(range.high)}</span>
                  </div>
                  <div className="relative h-3 overflow-hidden rounded-full border border-line">
                    <div className="absolute inset-0 bg-gradient-to-r from-up/35 via-surface-3 to-down/35" />
                    <div className="absolute inset-y-0 left-1/2 w-px bg-line-strong" />
                    <div
                      className="absolute top-1/2 h-5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent shadow ring-2 ring-bg"
                      style={{ left: `${Math.min(100, Math.max(0, range.positionPct))}%` }}
                      title={`Current close position: ${range.positionPct.toFixed(1)}%`}
                    />
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-[11px]">
                    <span className={cls(range.zone === "discount" ? "font-semibold text-up" : "text-faint")}>Discount · longs favoured by location</span>
                    <span className="tabular text-muted">Equilibrium {fmtPrice(range.equilibrium)}</span>
                    <span className={cls(range.zone === "premium" ? "font-semibold text-warn" : "text-faint")}>Premium · shorts favoured by location</span>
                  </div>
                </div>

                <div className="grid gap-0 lg:grid-cols-2 lg:divide-x lg:divide-line">
                  {/* Levels table */}
                  <div className="p-4 sm:p-5">
                    <h3 className="mb-2 text-xs font-semibold text-ink">Reference levels</h3>
                    <ul className="divide-y divide-line text-xs">
                      <LevelRow label="Dealing range high" price={range.high} last={indicators.last} hint="Top of the active range — breakout above needs a close to confirm." />
                      <LevelRow label="Equilibrium (50%)" price={range.equilibrium} last={indicators.last} hint="Fair value midpoint of the range." />
                      <LevelRow label="Dealing range low" price={range.low} last={indicators.last} hint="Bottom of the active range — close below weakens the range." />
                      <LevelRow label="Latest swing high" price={latestSwingHigh?.price ?? null} last={indicators.last} hint={latestSwingHigh ? `${latestSwingHigh.label} · ${fmtTime(latestSwingHigh.time)}` : "No confirmed swing high"} />
                      <LevelRow label="Latest swing low" price={latestSwingLow?.price ?? null} last={indicators.last} hint={latestSwingLow ? `${latestSwingLow.label} · ${fmtTime(latestSwingLow.time)}` : "No confirmed swing low"} />
                    </ul>
                    <div className="mt-4 rounded-xl border border-line bg-surface-2/50 p-3 text-[11px] leading-relaxed text-muted">
                      <span className="font-semibold text-ink">Counts in history:</span> {structure.totals.swings} swings · {structure.totals.events} events ({structure.totals.fvgs} FVG, {structure.totals.inverseFvgs} iFVG) ·{" "}
                      {structure.totals.orderBlocks} OB / {structure.totals.breakers} breakers · {structure.totals.liquidityPools} liquidity pools · {structure.totals.sweeps} sweeps
                    </div>
                  </div>

                  {/* Zones & events */}
                  <div className="space-y-4 p-4 sm:p-5">
                    <div>
                      <h3 className="mb-2 flex items-center justify-between text-xs font-semibold text-ink">
                        Active fair value gaps <Badge tone="neutral">{activeFvgs.length} open</Badge>
                      </h3>
                      {activeFvgs.length === 0 ? (
                        <p className="text-[11px] text-faint">All detected imbalances in this history have been traded through.</p>
                      ) : (
                        <ul className="space-y-1.5">
                          {activeFvgs.slice(-4).reverse().map((z) => (
                            <li key={z.id} className="flex items-center justify-between gap-2 rounded-lg border border-line bg-surface-2/50 px-2.5 py-1.5 text-[11px]">
                              <span className="flex items-center gap-1.5">
                                <Badge tone={z.direction === "bullish" ? "up" : "down"}>
                                  {z.kind} {z.direction}
                                </Badge>
                                <span className="tabular text-ink">
                                  {fmtPrice(z.bottom)} – {fmtPrice(z.top)}
                                </span>
                              </span>
                              <span className="tabular shrink-0 text-faint">{pctStr(distPct(indicators.last, (z.top + z.bottom) / 2))}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                    <div>
                      <h3 className="mb-2 flex items-center justify-between text-xs font-semibold text-ink">
                        Active order blocks <Badge tone="neutral">{activeObs.length} open</Badge>
                      </h3>
                      {activeObs.length === 0 ? (
                        <p className="text-[11px] text-faint">No unmitigated order blocks or breakers remain.</p>
                      ) : (
                        <ul className="space-y-1.5">
                          {activeObs.slice(-4).reverse().map((o) => (
                            <li key={o.id} className="flex items-center justify-between gap-2 rounded-lg border border-line bg-surface-2/50 px-2.5 py-1.5 text-[11px]">
                              <span className="flex items-center gap-1.5">
                                <Badge tone={o.direction === "bullish" ? "up" : "down"}>
                                  {o.kind} {o.direction}
                                </Badge>
                                <span className="tabular text-ink">
                                  {fmtPrice(o.bottom)} – {fmtPrice(o.top)}
                                </span>
                              </span>
                              <span className="tabular shrink-0 text-faint">{pctStr(distPct(indicators.last, (o.top + o.bottom) / 2))}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                    <div>
                      <h3 className="mb-2 text-xs font-semibold text-ink">Latest events</h3>
                      {recentEvents.length === 0 ? (
                        <p className="text-[11px] text-faint">No close-based BOS or CHoCH in this lookback.</p>
                      ) : (
                        <ul className="space-y-1">
                          {recentEvents.map((e, i) => (
                            <li key={`${e.time}-${e.kind}-${i}`} className="flex items-center justify-between gap-2 text-[11px]">
                              <span className="flex items-center gap-1.5">
                                <Badge tone={e.direction === "bullish" ? "up" : "down"}>
                                  {e.kind} {e.direction}
                                </Badge>
                                <span className="text-muted">level {fmtPrice(e.level)} → close {fmtPrice(e.price)}</span>
                              </span>
                              <span className="shrink-0 text-faint">{fmtTime(e.time)}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                </div>
              </Card>
            </div>

            {/* Right column */}
            <div className="space-y-4">
              <Card>
                <CardHeader title="Grounded AI read" subtitle="Let the assistant interpret this exact context" icon={<Bot size={16} />} />
                <div className="space-y-3 p-4 sm:p-5">
                  <p className="text-xs leading-relaxed text-muted">
                    The AI analyst receives only a compact JSON package computed here: the latest {candles.length} candles compressed into indicators, structure zones, multi-timeframe reads and
                    your drawings. It is explicitly told the data status ({status}) and forbidden from inventing prices, news or events.
                  </p>
                  {ai.data ? (
                    ai.data.configured ? (
                      <Callout tone="up" title={`Groq connected · ${ai.data.model}`} icon={<Sparkles size={15} />}>
                        Streaming AI analysis is enabled on the server. The model never fetches its own prices.
                      </Callout>
                    ) : (
                      <Callout tone="warn" title="AI responses are not configured" icon={<TriangleAlert size={15} />}>
                        Add <code className="rounded bg-surface-3 px-1 text-[10.5px]">GROQ_API_KEY</code> to <code className="rounded bg-surface-3 px-1 text-[10.5px]">.env.local</code> and restart the server to
                        enable the assistant. Everything on this page is deterministic and works without it.
                      </Callout>
                    )
                  ) : (
                    <Skeleton className="h-14 rounded-xl" />
                  )}
                  <div className="flex flex-col gap-2">
                    <Link
                      href={`/assistant?${queryStr}`}
                      className="focus-ring inline-flex h-9 items-center justify-center gap-2 rounded-lg bg-accent px-3.5 text-sm font-semibold text-accent-ink shadow-sm transition hover:bg-accent-strong"
                    >
                      <Sparkles size={15} /> Ask AI about this setup
                    </Link>
                    <Link
                      href={`/alerts?new=1&${queryStr}`}
                      className="focus-ring inline-flex h-9 items-center justify-center gap-2 rounded-lg border border-line bg-surface-2 px-3.5 text-sm font-medium text-ink transition hover:bg-surface-3"
                    >
                      <BellPlus size={15} /> Alert me at a key level
                    </Link>
                  </div>
                  <ul className="space-y-1 border-t border-line pt-3 text-[11px] leading-relaxed text-muted">
                    <li className="flex items-start gap-1.5"><ChevronRight size={12} className="mt-0.5 shrink-0 text-accent" /> {candles.length} candles → last candle OHLC, 20-bar volume stats, 100-bar range</li>
                    <li className="flex items-start gap-1.5"><ChevronRight size={12} className="mt-0.5 shrink-0 text-accent" /> RSI, SMA 20/50/200, Bollinger(20,2), MACD(12,26,9), ATR(14)</li>
                    <li className="flex items-start gap-1.5"><ChevronRight size={12} className="mt-0.5 shrink-0 text-accent" /> {activeFvgs.length} active FVGs, {activeObs.length} active OBs, latest events & swings, dealing range</li>
                    <li className="flex items-start gap-1.5"><ChevronRight size={12} className="mt-0.5 shrink-0 text-accent" /> {higherData.length} higher timeframe{higherData.length === 1 ? "" : "s"} · data quality labelled “{status}”</li>
                  </ul>
                </div>
              </Card>

              <Card>
                <CardHeader title="Hypothetical scenario map" subtitle="What would change the current read — not predictions or advice" icon={<Target size={16} />} />
                <ul className="divide-y divide-line text-xs">
                  <Scenario
                    icon={<ArrowUpRight size={14} />}
                    tone="up"
                    title="Upside confirmation"
                    body={
                      <>
                        A decisive <strong className="text-ink">{timeframeLabel(slot.timeframe)} close above the dealing-range high at {fmtPrice(range.high)}</strong>{" "}
                        ({pctStr(distPct(indicators.last, range.high))} from last) would break the top of the current range on a closing basis. Whether that becomes a BOS depends on{" "}
                        {latestSwingHigh ? `the last swing high at ${fmtPrice(latestSwingHigh.price)}` : "the next confirmed swing high"}.
                      </>
                    }
                  />
                  <Scenario
                    icon={<ArrowDownRight size={14} />}
                    tone="down"
                    title="Downside confirmation"
                    body={
                      <>
                        A decisive close below the dealing-range low at <strong className="text-ink">{fmtPrice(range.low)}</strong> ({pctStr(distPct(indicators.last, range.low))} from last) would break the
                        bottom of the range. A close-through also flips any bullish fair value gaps it trades through into inverse FVGs on the chart engine.
                      </>
                    }
                  />
                  <Scenario
                    icon={<Target size={14} />}
                    tone="neutral"
                    title="Location & invalidation"
                    body={
                      <>
                        Price is currently in the <strong className="text-ink">{range.zone}</strong> zone at {range.positionPct.toFixed(0)}% of the range. The midpoint at{" "}
                        <strong className="text-ink">{fmtPrice(range.equilibrium)}</strong> is the natural invalidation of the current premium/discount read: losing it shifts location to the{" "}
                        {range.zone === "premium" ? "discount" : "premium"} half.
                      </>
                    }
                  />
                </ul>
                <p className="border-t border-line px-4 py-2.5 text-[11px] leading-relaxed text-faint sm:px-5">
                  Hypothetical levels derived only from listed structure values. Markets gap, wick and change regime; always define risk before acting and treat this as education, not advice.
                </p>
              </Card>

              <Card>
                <CardHeader title="Data provenance" subtitle="Quality and source of everything on this page" icon={<Layers size={16} />} />
                <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 p-4 text-xs sm:p-5">
                  <Metric label="Provider" value={meta.label} />
                  <Metric label="Status" value={status === "live" ? "Live" : status === "delayed" ? "Delayed" : "Sample data"} />
                  <Metric label="Source" value={data?.source ?? meta.label} />
                  <Metric label="Timeframe" value={timeframeLabel(slot.timeframe)} />
                  <Metric label="Bars loaded" value={String(candles.length)} />
                  <Metric label="Last candle" value={last ? fmtTime(last.time) : "—"} />
                </dl>
                <p className="border-t border-line px-4 py-2.5 text-[11px] leading-relaxed text-faint sm:px-5">
                  {meta.note} · {data?.name ?? display}
                </p>
              </Card>
            </div>
          </div>

          <p className="mt-4 text-[11px] leading-relaxed text-faint">
            Vantick Intelligence is a deterministic technical-analysis report for education. It does not execute trades, manage positions or provide financial advice. Past structure does not guarantee
            future behaviour.
          </p>
        </>
      )}

      <InstrumentPickerModal
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        current={slot}
        title="Analyse another instrument"
        subtitle="Choose any instrument and then a timeframe above. The report recomputes from that market's own candles."
        onSelect={(provider, symbol) => {
          applySlot(provider, symbol);
          setPickerOpen(false);
        }}
      />
    </div>
  );
}

function pctStr(value: number | null): string {
  if (value === null) return "—";
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(2)}%`;
}

function Metric({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: "up" | "down" }) {
  return (
    <div className="min-w-0">
      <dt className="text-[10.5px] uppercase tracking-wide text-faint">{label}</dt>
      <dd className={cls("tabular mt-0.5 truncate text-xs font-semibold", tone === "up" ? "text-up" : tone === "down" ? "text-down" : "text-ink")}>{value}</dd>
      {hint ? <p className="mt-0.5 truncate text-[10.5px] text-faint">{hint}</p> : null}
    </div>
  );
}

function LevelRow({ label, price, last, hint }: { label: string; price: number | null; last: number; hint: string }) {
  const d = price !== null ? distPct(last, price) : null;
  return (
    <li className="flex items-start justify-between gap-3 py-2">
      <div className="min-w-0">
        <p className="font-medium text-ink">{label}</p>
        <p className="mt-0.5 text-[10.5px] leading-snug text-faint">{hint}</p>
      </div>
      <div className="shrink-0 text-right">
        <p className="tabular font-semibold text-ink">{price !== null ? fmtPrice(price) : "—"}</p>
        <p className={cls("tabular text-[10.5px]", d === null ? "text-faint" : d > 0 ? "text-up" : d < 0 ? "text-down" : "text-faint")}>
          {d === null ? "not confirmed" : `${d > 0 ? "+" : ""}${d.toFixed(2)}% from close`}
        </p>
      </div>
    </li>
  );
}

function Scenario({ icon, tone, title, body }: { icon: React.ReactNode; tone: "up" | "down" | "neutral"; title: string; body: React.ReactNode }) {
  return (
    <li className="flex items-start gap-3 px-4 py-3 sm:px-5">
      <span
        className={cls(
          "mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border",
          tone === "up" ? "border-up/30 bg-up/10 text-up" : tone === "down" ? "border-down/30 bg-down/10 text-down" : "border-line bg-surface-2 text-muted",
        )}
      >
        {icon}
      </span>
      <div className="min-w-0">
        <p className="text-xs font-semibold text-ink">{title}</p>
        <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted">{body}</p>
      </div>
    </li>
  );
}
