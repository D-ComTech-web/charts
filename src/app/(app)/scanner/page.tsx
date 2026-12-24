"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  ArrowUpRight,
  BellPlus,
  Brain,
  ChartCandlestick,
  Minus,
  Plus,
  Radar,
  RefreshCw,
  Save,
  Trash2,
  TrendingDown,
  TrendingUp,
  TriangleAlert,
} from "lucide-react";
import { InstrumentIcon } from "@/components/instrument-icon";
import { Badge, Button, Callout, Card, CardHeader, EmptyState, Field, Input, Modal, PageHeader, Select, Skeleton, StatusPill } from "@/components/ui";
import { useScanner } from "@/lib/client/queries";
import { toast } from "@/lib/client/toast";
import { cls, fmtDateTime, fmtPct, fmtPrice } from "@/lib/format";
import { BIAS_LABEL, type ScanBias, type ScanResult } from "@/lib/scanner";
import { providerInfo, TIMEFRAMES, timeframeLabel, type ProviderId, type Timeframe } from "@/lib/types";
import { useScannerPresets } from "@/store/scanner";

type BiasFilter = "all" | "bullish" | "bearish" | "neutral";
type SortMode = "conviction" | "bullish" | "bearish" | "change" | "symbol";

const BIAS_TONE: Record<ScanBias, "up" | "down" | "neutral"> = {
  strong_bullish: "up",
  bullish: "up",
  neutral: "neutral",
  bearish: "down",
  strong_bearish: "down",
};

const TIMEFRAME_CHOICES: Timeframe[] = ["5m", "15m", "30m", "1h", "2h", "4h", "1d", "1w"];

const SORT_OPTIONS: Array<{ value: SortMode; label: string }> = [
  { value: "conviction", label: "Highest conviction" },
  { value: "bullish", label: "Most bullish score" },
  { value: "bearish", label: "Most bearish score" },
  { value: "change", label: "24h change" },
  { value: "symbol", label: "Symbol A–Z" },
];

export default function ScannerPage() {
  const presets = useScannerPresets((s) => s.presets);
  const activePresetId = useScannerPresets((s) => s.activePresetId);
  const activePreset = presets.find((p) => p.id === activePresetId);

  const [provider, setProvider] = useState<ProviderId>(activePreset?.provider ?? "binance");
  const [timeframe, setTimeframe] = useState<Timeframe>(activePreset?.timeframe ?? "1h");
  const [bias, setBias] = useState<BiasFilter>((activePreset?.bias as BiasFilter | undefined) ?? "all");
  const [minScore, setMinScore] = useState<number>(activePreset?.minScore ?? 0);
  const [sortMode, setSortMode] = useState<SortMode>("conviction");
  const [saveOpen, setSaveOpen] = useState(false);
  const [presetName, setPresetName] = useState("");

  const query = useScanner({ provider, timeframe, bias, minScore });
  const meta = providerInfo(provider);
  const data = query.data;

  const sorted = useMemo(() => {
    const list = (data?.results ?? []).slice();
    switch (sortMode) {
      case "bullish":
        return list.sort((a, b) => b.score - a.score || a.symbol.localeCompare(b.symbol));
      case "bearish":
        return list.sort((a, b) => a.score - b.score || a.symbol.localeCompare(b.symbol));
      case "change":
        return list.sort((a, b) => (b.changePercent ?? -Infinity) - (a.changePercent ?? -Infinity));
      case "symbol":
        return list.sort((a, b) => a.display.localeCompare(b.display));
      default:
        return list.sort((a, b) => Math.abs(b.score) - Math.abs(a.score) || b.score - a.score || a.symbol.localeCompare(b.symbol));
    }
  }, [data, sortMode]);

  function applyPreset(id: string) {
    const p = presets.find((x) => x.id === id);
    if (!p) return;
    useScannerPresets.getState().setActive(id);
    setProvider(p.provider);
    setTimeframe(p.timeframe);
    setBias(p.bias);
    setMinScore(p.minScore);
  }

  function savePreset() {
    const name = presetName.trim();
    if (!name) return;
    useScannerPresets.getState().savePreset({ name, provider, timeframe, bias, minScore });
    setPresetName("");
    setSaveOpen(false);
    toast("Scanner preset saved", { kind: "success", message: `“${name}” — ${meta.label} ${timeframeLabel(timeframe)}, ${bias === "all" ? "any bias" : bias}, min |score| ${minScore}.` });
  }

  function resetFilters() {
    setBias("all");
    setMinScore(0);
    setSortMode("conviction");
  }

  return (
    <div>
      <PageHeader
        eyebrow="Market screener"
        title="Structure Scanner"
        description="Rank a provider's catalog with a transparent, additive checklist computed from real OHLCV candles: structure events, trend, moving averages, RSI, fair value gaps, premium/discount and liquidity sweeps. Every row explains its own score."
        actions={
          <>
            <Button variant="secondary" icon={<Save size={15} />} onClick={() => setSaveOpen(true)}>
              Save preset
            </Button>
            <Button variant="primary" icon={<RefreshCw size={15} className={query.isFetching ? "animate-spin" : undefined} />} onClick={() => void query.refetch()} loading={query.isFetching && !query.isPending}>
              Rescan
            </Button>
          </>
        }
      />

      {/* Saved presets */}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-faint">Presets</span>
        {presets.length === 0 ? <span className="text-xs text-muted">No presets yet — configure a scan and press “Save preset”.</span> : null}
        {presets.map((p) => {
          const active = p.id === activePresetId;
          return (
            <span
              key={p.id}
              className={cls(
                "inline-flex items-center overflow-hidden rounded-xl border text-xs transition",
                active ? "border-accent/40 bg-accent/10" : "border-line bg-surface hover:border-line-strong",
              )}
            >
              <button type="button" onClick={() => applyPreset(p.id)} className={cls("focus-ring px-3 py-1.5 text-left font-medium", active ? "text-accent" : "text-muted hover:text-ink")}>
                {p.name}
              </button>
              <button
                type="button"
                title={`Delete preset ${p.name}`}
                aria-label={`Delete preset ${p.name}`}
                onClick={() => {
                  if (window.confirm(`Delete scanner preset “${p.name}”?`)) {
                    useScannerPresets.getState().removePreset(p.id);
                    toast("Preset removed", { kind: "info" });
                  }
                }}
                className="focus-ring border-l border-line/70 px-2 py-1.5 text-faint transition hover:bg-down/10 hover:text-down"
              >
                <Trash2 size={12} />
              </button>
            </span>
          );
        })}
      </div>

      {/* Filters */}
      <Card className="mb-4">
        <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-12 lg:items-end">
          <Field label="Market universe" className="lg:col-span-3">
            <Select value={provider} onChange={(e) => setProvider(e.target.value as ProviderId)}>
              <option value="binance">Binance · crypto · real-time REST scan</option>
              <option value="twelvedata">Twelve Data · forex, stocks & indices · keys required</option>
              <option value="deriv">Deriv · synthetic indices · key required</option>
              <option value="yahoo">Yahoo Finance · macro & stocks · delayed</option>
              <option value="demo">DEMO · synthetic sample</option>
            </Select>
          </Field>
          <Field label="Timeframe" className="lg:col-span-2">
            <Select value={timeframe} onChange={(e) => setTimeframe(e.target.value as Timeframe)}>
              {TIMEFRAMES.filter((t) => TIMEFRAME_CHOICES.includes(t.id)).map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Bias filter" className="lg:col-span-2">
            <Select value={bias} onChange={(e) => setBias(e.target.value as BiasFilter)}>
              <option value="all">Any bias</option>
              <option value="bullish">Bullish only (score &gt; 0)</option>
              <option value="bearish">Bearish only (score &lt; 0)</option>
              <option value="neutral">Neutral only (score = 0)</option>
            </Select>
          </Field>
          <Field label={`Minimum |score| · ${minScore}`} className="lg:col-span-3">
            <input
              type="range"
              min={0}
              max={10}
              step={1}
              value={minScore}
              onChange={(e) => setMinScore(Number(e.target.value))}
              className="h-9 w-full cursor-pointer accent-[var(--c-accent)]"
              aria-label="Minimum absolute score"
            />
          </Field>
          <Field label="Sort results" className="lg:col-span-2">
            <Select value={sortMode} onChange={(e) => setSortMode(e.target.value as SortMode)}>
              {SORT_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-2.5 text-[11px] leading-relaxed text-faint">
          <span>
            Served by <span className="font-mono">/api/scanner</span> · universe: {meta.label} {timeframeLabel(timeframe)} · {meta.note}
          </span>
          <button type="button" onClick={resetFilters} className="focus-ring font-medium text-accent hover:underline">
            Reset filters
          </button>
        </div>
      </Card>

      {query.isError ? (
        <Callout tone="warn" title="Scan failed" icon={<TriangleAlert size={15} />}>
          {query.error instanceof Error ? query.error.message : "The scanner request failed."}{" "}
          <button type="button" onClick={() => void query.refetch()} className="font-semibold text-accent underline-offset-2 hover:underline">
            Try again
          </button>
        </Callout>
      ) : null}

      <Card>
        <CardHeader
          title={
            <span className="flex flex-wrap items-center gap-2">
              <Radar size={15} className="text-accent" />
              Scan results
              {data ? (
                <span className="text-xs font-normal text-faint">
                  {sorted.length} match{sorted.length === 1 ? "" : "es"} from {data.scanned} scanned
                </span>
              ) : null}
            </span>
          }
          subtitle={
            data ? (
              <>
                {data.source} · {timeframeLabel(data.timeframe)} · generated {fmtDateTime(data.generatedAt)} · {data.methodology}
              </>
            ) : (
              "Fetching candles for each symbol and computing the deterministic checklist…"
            )
          }
          action={data ? <StatusPill status={data.status} /> : null}
        />

        {query.isPending ? (
          <div className="space-y-2 p-4 sm:p-5">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="flex items-center gap-4">
                <Skeleton className="h-9 w-9 rounded-lg" />
                <div className="flex-1 space-y-1.5">
                  <Skeleton className="h-3.5 w-32" />
                  <Skeleton className="h-3 w-48" />
                </div>
                <Skeleton className="h-6 w-20 rounded-full" />
                <Skeleton className="hidden h-3.5 w-24 sm:block" />
              </div>
            ))}
            <p className="pt-2 text-center text-[11px] text-faint">Scanning the universe — this can take a few seconds on the first run; results are cached briefly.</p>
          </div>
        ) : sorted.length === 0 ? (
          <EmptyState
            icon={<Radar size={20} />}
            title="No markets match these filters"
            description="Raise the universe or relax the bias and minimum score, or wait for the next candle close."
            action={
              <Button variant="secondary" onClick={resetFilters}>
                Reset filters
              </Button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1000px] text-left text-sm">
              <thead>
                <tr className="border-b border-line text-[11px] uppercase tracking-wide text-faint">
                  <th className="w-10 px-4 py-2.5 text-center font-medium sm:px-5">#</th>
                  <th className="px-3 py-2.5 font-medium">Instrument</th>
                  <th className="px-3 py-2.5 text-right font-medium">Last / 24h</th>
                  <th className="px-3 py-2.5 font-medium">Checklist bias</th>
                  <th className="px-3 py-2.5 font-medium">Structure</th>
                  <th className="px-3 py-2.5 font-medium">Signals</th>
                  <th className="px-4 py-2.5 text-right font-medium sm:px-5">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {sorted.map((r, idx) => (
                  <ScannerRow key={r.symbol} row={r} rank={idx + 1} />
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="border-t border-line px-4 py-2.5 text-[11px] leading-relaxed text-faint sm:px-5">
          Scores are an additive checklist from −10 to +10, not a probability or recommendation. Rows with provider errors are omitted from matches. This is a technical screen for education — not financial advice.
        </div>
      </Card>

      {/* Save preset modal */}
      <Modal
        open={saveOpen}
        onClose={() => setSaveOpen(false)}
        title="Save scanner preset"
        subtitle="Presets store the universe, timeframe, bias filter and minimum score. They live in this browser and sync when signed in."
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setSaveOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" icon={<Plus size={15} />} onClick={savePreset} disabled={!presetName.trim()}>
              Save preset
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Field label="Preset name">
            <Input
              autoFocus
              value={presetName}
              maxLength={48}
              onChange={(e) => setPresetName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") savePreset();
              }}
              placeholder="e.g. Altcoins reversing at discount · 4H"
            />
          </Field>
          <div className="rounded-xl border border-line bg-surface-2/60 p-3 text-[11px] leading-relaxed text-muted">
            <span className="font-semibold text-ink">Configuration:</span> {meta.label} ({meta.status}) · {timeframeLabel(timeframe)} · bias{" "}
            {bias === "all" ? "any" : bias} · minimum |score| {minScore} · sort {SORT_OPTIONS.find((o) => o.value === sortMode)?.label}
          </div>
        </div>
      </Modal>
    </div>
  );
}

function ScannerRow({ row, rank }: { row: ScanResult; rank: number }) {
  const up = (row.changePercent ?? 0) >= 0;
  const sym = row.symbol;
  const provider = row.provider;
  const tf = row.timeframe;
  return (
    <tr className="align-top transition-colors hover:bg-surface-2/50">
      <td className="px-4 py-3.5 text-center text-[11px] text-faint sm:px-5">{rank}</td>
      <td className="px-3 py-3.5">
        <div className="flex items-center gap-2.5">
          <InstrumentIcon provider={row.provider} symbol={row.symbol} display={row.display} size={30} />
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-ink">{row.display}</p>
            <p className="flex items-center gap-1.5 text-[10.5px] text-faint">
              <span className="font-mono">{sym}</span> · {row.bars} bars
            </p>
          </div>
        </div>
      </td>
      <td className="tabular px-3 py-3.5 text-right">
        <span className="block text-sm font-semibold text-ink">{Number.isFinite(row.price) ? fmtPrice(row.price) : "—"}</span>
        {row.changePercent !== null ? (
          <span className={cls("mt-0.5 inline-flex items-center gap-1 text-xs font-semibold", up ? "text-up" : "text-down")}>
            {up ? <TrendingUp size={12} /> : <TrendingDown size={12} />} {fmtPct(row.changePercent)}
          </span>
        ) : (
          <span className="text-xs text-faint">24h n/a</span>
        )}
      </td>
      <td className="px-3 py-3.5">
        <Badge tone={BIAS_TONE[row.bias]}>{BIAS_LABEL[row.bias]}</Badge>
        <p className="tabular mt-1 text-[11px] text-muted">
          Score <span className={cls("font-semibold", row.score > 0 ? "text-up" : row.score < 0 ? "text-down" : "text-ink")}>{row.score > 0 ? `+${row.score}` : row.score}</span> / ±10
        </p>
        <div className="mt-1 flex h-1.5 w-24 items-center gap-0.5" aria-hidden="true">
          {Array.from({ length: 10 }).map((_, i) => {
            const filled = Math.abs(row.score) > i;
            const fillClass = row.score > 0 ? "bg-up" : row.score < 0 ? "bg-down" : "bg-faint";
            return <span key={i} className={cls("h-full flex-1 rounded-sm", filled ? fillClass : "bg-surface-3")} />;
          })}
        </div>
      </td>
      <td className="px-3 py-3.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone={row.trend === "bullish" ? "up" : row.trend === "bearish" ? "down" : "neutral"}>
            {row.trend === "bullish" ? "Bullish trend" : row.trend === "bearish" ? "Bearish trend" : "Ranging"}
          </Badge>
          <Badge tone={row.premiumDiscount === "discount" ? "up" : row.premiumDiscount === "premium" ? "warn" : "neutral"}>{row.premiumDiscount}</Badge>
        </div>
        <p className="mt-1.5 text-[11px] leading-relaxed text-muted">
          {row.lastEvent ?? "No close-based BOS/CHoCH yet"} · {row.activeFvgs} FVG{row.activeFvgs === 1 ? "" : "s"} · {row.activeOrderBlocks} OB{row.activeOrderBlocks === 1 ? "" : "s"}
        </p>
        <p className="tabular mt-0.5 text-[11px] text-muted">
          RSI {row.rsi !== null ? row.rsi.toFixed(1) : "—"} · range position {row.positionPct.toFixed(0)}%
        </p>
      </td>
      <td className="max-w-[280px] px-3 py-3.5">
        {row.signals.length === 0 ? (
          <span className="text-[11px] text-faint">No checklist conditions met</span>
        ) : (
          <ul className="space-y-0.5 text-[11px] leading-snug text-muted" title={row.signals.join(" · ")}>
            {row.signals.slice(0, 4).map((s, i) => (
              <li key={i} className="flex items-start gap-1.5">
                <Minus size={11} className="mt-0.75 shrink-0 text-accent" />
                <span className="line-clamp-1">{s}</span>
              </li>
            ))}
            {row.signals.length > 4 ? <li className="pl-4 text-faint">+{row.signals.length - 4} more</li> : null}
          </ul>
        )}
      </td>
      <td className="px-4 py-3.5 sm:px-5">
        <div className="flex items-center justify-end gap-1">
          <Link
            href={`/charts?provider=${provider}&symbol=${encodeURIComponent(sym)}&timeframe=${tf}`}
            title="Open chart"
            aria-label={`Open ${sym} chart`}
            className="focus-ring rounded-lg p-1.5 text-muted transition hover:bg-surface-2 hover:text-accent"
          >
            <ChartCandlestick size={15} />
          </Link>
          <Link
            href={`/intelligence?provider=${provider}&symbol=${encodeURIComponent(sym)}&timeframe=${tf}`}
            title="Intelligence report"
            aria-label={`Open ${sym} intelligence report`}
            className="focus-ring rounded-lg p-1.5 text-muted transition hover:bg-surface-2 hover:text-accent"
          >
            <Brain size={15} />
          </Link>
          <Link
            href={`/alerts?new=1&provider=${provider}&symbol=${encodeURIComponent(sym)}&timeframe=${tf}`}
            title="Create alert"
            aria-label={`Create alert for ${sym}`}
            className="focus-ring rounded-lg p-1.5 text-muted transition hover:bg-surface-2 hover:text-accent"
          >
            <BellPlus size={15} />
          </Link>
          <Link
            href={`/assistant?provider=${provider}&symbol=${encodeURIComponent(sym)}&timeframe=${tf}`}
            title="Ask AI about this setup"
            aria-label={`Ask AI about ${sym}`}
            className="focus-ring inline-flex items-center gap-1 rounded-lg border border-line bg-surface-2 px-2 py-1.5 text-[11px] font-medium text-ink transition hover:border-accent/40 hover:text-accent"
          >
            AI <ArrowUpRight size={12} />
          </Link>
        </div>
      </td>
    </tr>
  );
}
