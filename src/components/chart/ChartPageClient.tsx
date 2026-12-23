"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ComponentType } from "react";
import {
  ArrowDown,
  ArrowLeftRight,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  Camera,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  ChevronsRight,
  Columns3,
  FolderOpen,
  GitBranch,
  History,
  Layers,
  Magnet,
  Maximize2,
  Minimize2,
  Minus,
  MousePointer2,
  PanelRight,
  Pause,
  Play,
  Plus,
  Redo2,
  RotateCcw,
  Ruler,
  Save,
  Search,
  Settings2,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Sparkles,
  Split,
  Square,
  Trash2,
  TrendingUp,
  Type,
  Undo2,
  X,
  type LucideIcon,
} from "lucide-react";
import { ChartPane } from "@/components/chart/ChartPane";
import { ChartSidePanel, IndicatorManager, type PanelTab } from "@/components/chart/ChartSidePanel";
import { InstrumentPickerModal } from "@/components/instrument-picker";
import { Button, Field, Input, Modal, PageHeader, Select, Toggle } from "@/components/ui";
import { takeChartSnapshot } from "@/lib/client/chart-registry";
import { useCandles, useQuotes } from "@/lib/client/queries";
import { toast } from "@/lib/client/toast";
import { cls, fmtCompact, fmtDateTime, fmtPct, fmtPrice } from "@/lib/format";
import { searchInstruments, instrumentLabel } from "@/lib/market/instruments";
import {
  isProvider,
  isTimeframe,
  providerInfo,
  statusLabel,
  TIMEFRAMES,
  timeframeLabel,
  type ProviderId,
} from "@/lib/types";
import {
  DRAWING_TOOLS,
  useChart,
  type ChartSlot,
  type ChartType,
  type DrawingTool,
  type LayoutCount,
} from "@/store/chart";
import { usePreferences } from "@/store/preferences";

const TOOL_ICONS: Record<DrawingTool, LucideIcon> = {
  cursor: MousePointer2,
  trend: TrendingUp,
  ray: ArrowUpRight,
  extended: ChevronsRight,
  horizontal: Minus,
  vertical: Columns3,
  arrow: ArrowRight,
  channel: Layers,
  rect: Square,
  fib: GitBranch,
  fibExt: Split,
  long: ArrowUp,
  short: ArrowDown,
  measure: Ruler,
  text: Type,
};

const SHORT_TOOL_LABEL: Record<DrawingTool, string> = {
  cursor: "Cursor",
  trend: "Trend line",
  ray: "Ray",
  extended: "Extended line",
  horizontal: "Horizontal line",
  vertical: "Vertical line",
  arrow: "Arrow",
  channel: "Parallel channel",
  rect: "Rectangle",
  fib: "Fib retracement",
  fibExt: "Fib extension",
  long: "Long position",
  short: "Short position",
  measure: "Measure",
  text: "Text note",
};

const CHART_TYPES: Array<{ value: ChartType; label: string }> = [
  { value: "candles", label: "Candlesticks" },
  { value: "bars", label: "OHLC bars" },
  { value: "line", label: "Line" },
  { value: "area", label: "Area" },
  { value: "baseline", label: "Baseline" },
];

const GRID_CLASS: Record<LayoutCount, string> = {
  1: "grid-cols-1 auto-rows-[minmax(0,1fr)]",
  2: "grid-cols-1 auto-rows-[minmax(280px,1fr)] xl:grid-cols-2 xl:auto-rows-[minmax(0,1fr)]",
  3: "grid-cols-1 auto-rows-[minmax(280px,1fr)] lg:grid-cols-3 lg:auto-rows-[minmax(0,1fr)]",
  4: "grid-cols-1 auto-rows-[minmax(280px,1fr)] sm:grid-cols-2 lg:grid-cols-2 lg:auto-rows-[minmax(0,1fr)]",
};

type ModalId = "symbols" | "indicators" | "smc" | "appearance" | "layouts" | null;

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

function StepButton({
  label,
  onClick,
  disabled,
  children,
  className,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
      className={cls(
        "focus-ring inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-line bg-surface-2 text-muted transition hover:border-line-strong hover:text-ink disabled:cursor-not-allowed disabled:opacity-40",
        className,
      )}
    >
      {children}
    </button>
  );
}

export function ChartPageClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const appliedQueryRef = useRef("");

  const layout = useChart((s) => s.layout);
  const slots = useChart((s) => s.slots);
  const activeSlot = useChart((s) => s.activeSlot);
  const chartType = useChart((s) => s.appearance.chartType);
  const activeTool = useChart((s) => s.activeTool);
  const magnet = useChart((s) => s.magnet);
  const keepDrawing = useChart((s) => s.keepDrawing);
  const canUndo = useChart((s) => s.past.length > 0);
  const canRedo = useChart((s) => s.future.length > 0);
  const indicators = useChart((s) => s.indicators);
  const savedLayoutsCount = useChart((s) => s.savedLayouts.length);

  const quotesPollMs = usePreferences((s) => s.quotesPollMs);
  const compactNumbers = usePreferences((s) => s.compactNumbers);

  const visibleSlots = useMemo(() => slots.slice(0, layout), [slots, layout]);
  const active: ChartSlot = slots[activeSlot] ?? slots[0] ?? { provider: "binance", symbol: "BTCUSDT", timeframe: "1h" };
  const slotKey = `${active.provider}:${active.symbol}:${active.timeframe}`;

  const [selectedDrawingId, setSelectedDrawingId] = useState<string | null>(null);
  const [modal, setModal] = useState<ModalId>(null);
  const [panelOpen, setPanelOpen] = useState(true);
  const [panelTab, setPanelTab] = useState<PanelTab>("objects");

  const [replayOn, setReplayOn] = useState(false);
  const [replayIdx, setReplayIdx] = useState(0);
  const [replaySpeed, setReplaySpeed] = useState(1);
  const [playing, setPlaying] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const workspaceRef = useRef<HTMLDivElement>(null);

  // Deep-link support: /charts?provider=binance&symbol=ETHUSDT&timeframe=4h
  useEffect(() => {
    const key = searchParams.toString();
    if (!key || appliedQueryRef.current === key) return;
    const provider = searchParams.get("provider");
    const symbol = searchParams.get("symbol");
    const tf = searchParams.get("timeframe");
    if (!isProvider(provider) || !symbol) return;
    const inst = searchInstruments(provider, symbol, 5).find((i) => i.symbol.toLowerCase() === symbol.toLowerCase());
    if (!inst) return;
    const store = useChart.getState();
    store.setSlotInstrument(store.activeSlot, provider, inst.symbol);
    if (tf && isTimeframe(tf)) store.setSlotTimeframe(store.activeSlot, tf);
    appliedQueryRef.current = key;
  }, [searchParams]);

  // Reset per-chart transient state when the active chart changes
  useEffect(() => {
    setSelectedDrawingId(null);
    setReplayOn(false);
    setPlaying(false);
  }, [activeSlot, slotKey]);

  // Active chart candles (same query key as the pane → TanStack dedupes the request)
  const activeQuery = useCandles(active, quotesPollMs);
  const allActive = activeQuery.data?.candles ?? [];
  const visibleCandles = useMemo(
    () => (replayOn ? allActive.slice(0, Math.max(1, Math.min(replayIdx, allActive.length || 1))) : allActive),
    [allActive, replayOn, replayIdx],
  );

  // Quote ticker for the active chart
  const quoteQuery = useQuotes(active.provider, [active.symbol], quotesPollMs);
  const quote = quoteQuery.data?.quotes.find((q) => q.symbol === active.symbol);
  const quoteStatus = quoteQuery.data?.status ?? providerInfo(active.provider).status;

  // Replay playback
  useEffect(() => {
    if (!playing || !replayOn) return;
    const n = allActive.length;
    if (n < 2) {
      setPlaying(false);
      return;
    }
    const tickMs = Math.max(70, Math.round(650 / replaySpeed));
    const id = window.setInterval(() => {
      setReplayIdx((prev) => Math.min(n, Math.max(1, prev) + 1));
    }, tickMs);
    return () => window.clearInterval(id);
  }, [playing, replayOn, replaySpeed, allActive.length]);

  useEffect(() => {
    if (replayOn && playing && allActive.length > 0 && replayIdx >= allActive.length) setPlaying(false);
  }, [replayIdx, playing, replayOn, allActive.length]);

  // Fullscreen tracking
  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  // Undo / redo keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;
      const k = e.key.toLowerCase();
      if (k === "z" && !e.shiftKey) {
        e.preventDefault();
        useChart.getState().undoDrawings();
      } else if (k === "y" || (k === "z" && e.shiftKey)) {
        e.preventDefault();
        useChart.getState().redoDrawings();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function selectInstrument(provider: ProviderId, symbol: string) {
    useChart.getState().setSlotInstrument(activeSlot, provider, symbol);
    setModal(null);
  }

  function startReplay() {
    const n = allActive.length;
    if (n < 20) {
      toast("Not enough candles yet", { kind: "warning", message: "Wait for history to load before starting replay." });
      return;
    }
    const store = useChart.getState();
    store.setActiveTool("cursor");
    setSelectedDrawingId(null);
    setReplayIdx(Math.max(2, n - 90));
    setReplayOn(true);
    setPlaying(false);
  }

  function togglePlay() {
    const n = allActive.length;
    if (n < 2) return;
    if (playing) {
      setPlaying(false);
      return;
    }
    if (replayIdx >= n || replayIdx < 2) setReplayIdx(Math.max(1, Math.min(n - 1, replayIdx < 2 ? 1 : replayIdx)));
    setPlaying(true);
  }

  function stepReplay(delta: number) {
    const n = allActive.length;
    if (n === 0) return;
    setPlaying(false);
    setReplayIdx((i) => clamp((i || 1) + delta, 1, n));
  }

  function exitReplay() {
    setPlaying(false);
    setReplayOn(false);
    setReplayIdx(0);
  }

  function toggleFullscreen() {
    try {
      if (document.fullscreenElement) {
        void document.exitFullscreen();
      } else if (workspaceRef.current && typeof workspaceRef.current.requestFullscreen === "function") {
        void workspaceRef.current.requestFullscreen().catch(() => {
          toast("Fullscreen unavailable", { kind: "warning", message: "Your browser blocked the fullscreen request." });
        });
      }
    } catch {
      toast("Fullscreen unavailable", { kind: "warning", message: "Your browser does not support fullscreen mode." });
    }
  }

  async function handleSnapshot() {
    const blob = await takeChartSnapshot(activeSlot);
    if (!blob) {
      toast("Snapshot unavailable", { kind: "error", message: "The active chart is still initialising — try again in a moment." });
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `vantick_${active.symbol.replace(/[^A-Za-z0-9_-]/g, "")}_${active.timeframe}_${Date.now()}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast("Chart snapshot saved", { kind: "success", message: "PNG downloaded with indicators, structure overlays and drawings." });
  }

  const aiHref = `/assistant?provider=${active.provider}&symbol=${encodeURIComponent(active.symbol)}&timeframe=${active.timeframe}`;
  const quoteUp = quote ? quote.changePercent >= 0 : true;
  const nActive = allActive.length;
  const rIdx = clamp(replayIdx, 1, Math.max(1, nActive));
  const rBar = replayOn ? allActive[rIdx - 1] : undefined;

  const iconBtn = "focus-ring inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-line bg-surface-2 px-2 text-xs font-medium text-muted transition hover:border-line-strong hover:bg-surface-3 hover:text-ink";

  return (
    <div>
      {!isFullscreen ? (
        <PageHeader
          eyebrow="Workspace"
          title="Chart Terminal"
          description="Multi-timeframe charting on the local Dcom-Tech lightweight-charts fork — drawings, indicators, deterministic SMC overlays and split layouts."
          actions={
            <>
              <Button variant="secondary" icon={<Camera size={15} />} onClick={() => void handleSnapshot()}>
                Snapshot
              </Button>
              <Link
                href={aiHref}
                className="focus-ring inline-flex h-9 items-center justify-center gap-2 rounded-lg bg-accent px-3.5 text-sm font-semibold text-accent-ink shadow-sm transition-colors hover:bg-accent-strong"
              >
                <Sparkles size={15} /> Ask AI about chart
              </Link>
            </>
          }
        />
      ) : null}

      <div
        ref={workspaceRef}
        className={cls("flex flex-col gap-2", isFullscreen ? "h-screen overflow-hidden bg-bg p-3" : "h-[calc(100vh-196px)] min-h-[580px]")}
      >
        {/* ------------------------------------------------------------------ */}
        {/* Toolbar                                                             */}
        {/* ------------------------------------------------------------------ */}
        <div className="shrink-0 rounded-xl border border-line bg-surface px-2.5 py-2">
          <div className="flex flex-wrap items-center gap-2">
            {/* Instrument picker trigger */}
            <button
              type="button"
              onClick={() => setModal("symbols")}
              title="Change instrument"
              className="focus-ring flex h-10 min-w-0 max-w-[270px] items-center gap-2 rounded-lg border border-line bg-surface-2 px-2.5 text-left transition hover:border-line-strong hover:bg-surface-3"
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-accent/12 text-accent">
                <Search size={14} />
              </span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold leading-tight text-ink">{instrumentLabel(active.provider, active.symbol)}</span>
                <span className="block truncate text-[10px] leading-tight text-faint">
                  {activeQuery.data?.name ?? providerInfo(active.provider).label}
                </span>
              </span>
            </button>

            {/* Quote ticker */}
            <div className="flex h-10 min-w-[124px] flex-col justify-center px-1">
              {quote ? (
                <>
                  <div className="flex items-baseline gap-1.5">
                    <span className="tabular text-base font-semibold leading-none text-ink">{fmtPrice(quote.price)}</span>
                    <span className={cls("tabular text-[11px] font-semibold", quoteUp ? "text-up" : "text-down")}>{fmtPct(quote.changePercent)}</span>
                  </div>
                  <div className="mt-1 flex items-center gap-1.5 text-[10px] leading-none text-faint">
                    <span className={cls("inline-block h-1.5 w-1.5 rounded-full", quoteStatus === "live" ? "bg-up animate-dot" : quoteStatus === "delayed" ? "bg-warn" : "bg-purple")} />
                    <span>{statusLabel(quoteStatus)}</span>
                    {quote.volume !== undefined ? <span className="hidden sm:inline">· Vol {fmtCompact(quote.volume, compactNumbers)}</span> : null}
                  </div>
                </>
              ) : (
                <span className="text-[11px] text-faint">{quoteQuery.isError ? "Quote unavailable" : "Loading quote…"}</span>
              )}
            </div>

            <div className="min-w-0 flex-1" />

            {/* Primary actions */}
            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                title={replayOn ? "Exit replay mode" : "Bar-by-bar replay on loaded history"}
                onClick={() => (replayOn ? exitReplay() : startReplay())}
                className={cls(iconBtn, replayOn && "border-warn/40 bg-warn/10 text-warn hover:border-warn/50 hover:bg-warn/15 hover:text-warn")}
              >
                <History size={14} />
                <span className="hidden md:inline">{replayOn ? "Exit replay" : "Replay"}</span>
              </button>
              <button type="button" title="Chart snapshot (PNG download)" onClick={() => void handleSnapshot()} className={iconBtn}>
                <Camera size={14} />
                <span className="hidden 2xl:inline">Snapshot</span>
              </button>
              <button
                type="button"
                title={`Save or restore layouts (${savedLayoutsCount} saved)`}
                onClick={() => setModal("layouts")}
                className={cls(iconBtn, savedLayoutsCount > 0 && "text-ink")}
              >
                {savedLayoutsCount > 0 ? <FolderOpen size={14} /> : <Save size={14} />}
                <span className="hidden md:inline">Layouts</span>
                {savedLayoutsCount > 0 ? (
                  <span className="rounded-full bg-accent/15 px-1.5 text-[10px] font-semibold text-accent">{savedLayoutsCount}</span>
                ) : null}
              </button>
              <button type="button" title="Indicators & parameters" onClick={() => setModal("indicators")} className={iconBtn}>
                <SlidersHorizontal size={14} />
                <span className="hidden md:inline">Indicators</span>
                <span className="rounded-full bg-accent/15 px-1.5 text-[10px] font-semibold text-accent">{indicators.filter((i) => i.visible).length}</span>
              </button>
              <button type="button" title="Smart-money structure overlays" onClick={() => setModal("smc")} className={iconBtn}>
                <Layers size={14} />
                <span className="hidden md:inline">SMC</span>
              </button>
              <button type="button" title="Chart appearance" onClick={() => setModal("appearance")} className={iconBtn}>
                <Settings2 size={14} />
              </button>
              <button
                type="button"
                title={panelOpen ? "Hide side panel" : "Show side panel"}
                onClick={() => setPanelOpen((v) => !v)}
                className={cls(iconBtn, panelOpen && "border-accent/35 bg-accent/10 text-accent hover:border-accent/50 hover:bg-accent/15 hover:text-accent")}
              >
                <PanelRight size={14} />
              </button>
              <button type="button" title={isFullscreen ? "Exit fullscreen" : "Fullscreen"} onClick={toggleFullscreen} className={iconBtn}>
                {isFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
              </button>
              {isFullscreen ? (
                <Button variant="secondary" size="sm" icon={<Sparkles size={14} />} onClick={() => router.push(aiHref)} className="h-8">
                  <span className="hidden md:inline">Ask AI</span>
                </Button>
              ) : null}
            </div>
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1.5 border-t border-line pt-2">
            {/* Timeframes */}
            <div className="flex max-w-full items-center gap-0.5 overflow-x-auto rounded-lg border border-line bg-surface-2 p-0.5" role="tablist" aria-label="Timeframe">
              {TIMEFRAMES.map((tf) => (
                <button
                  key={tf.id}
                  type="button"
                  role="tab"
                  aria-selected={active.timeframe === tf.id}
                  onClick={() => useChart.getState().setSlotTimeframe(activeSlot, tf.id)}
                  className={cls(
                    "focus-ring shrink-0 cursor-pointer rounded-md px-2 py-1 text-[11px] font-semibold transition-colors",
                    active.timeframe === tf.id ? "bg-surface text-ink shadow-sm ring-1 ring-line" : "text-muted hover:text-ink",
                  )}
                >
                  {tf.label}
                </button>
              ))}
            </div>

            {/* Chart type */}
            <Select
              aria-label="Chart type"
              value={chartType}
              onChange={(e) => useChart.getState().updateAppearance({ chartType: e.target.value as ChartType })}
              className="h-8 w-[112px] px-2 text-xs"
            >
              {CHART_TYPES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </Select>

            {/* Slot chips */}
            {layout > 1 ? (
              <div className="flex items-center gap-1 rounded-lg border border-line bg-surface-2 p-0.5" aria-label="Chart slots">
                {visibleSlots.map((s, i) => (
                  <button
                    key={i}
                    type="button"
                    title={`Chart ${i + 1}: ${instrumentLabel(s.provider, s.symbol)} · ${timeframeLabel(s.timeframe)}`}
                    onClick={() => useChart.getState().setActiveSlot(i)}
                    className={cls(
                      "focus-ring max-w-[150px] cursor-pointer truncate rounded-md px-2 py-1 text-[11px] font-medium transition-colors",
                      i === activeSlot ? "bg-accent/15 text-accent ring-1 ring-accent/30" : "text-muted hover:text-ink",
                    )}
                  >
                    {i + 1} · {s.symbol} <span className="text-faint">{timeframeLabel(s.timeframe)}</span>
                  </button>
                ))}
              </div>
            ) : null}

            <div className="min-w-0 flex-1" />

            {/* Drawing history + helpers */}
            <div className="flex items-center gap-1">
              <button
                type="button"
                title="Undo drawing change (Ctrl+Z)"
                aria-label="Undo drawing change"
                disabled={!canUndo}
                onClick={() => useChart.getState().undoDrawings()}
                className={cls(iconBtn, "w-8 px-0 disabled:cursor-not-allowed disabled:opacity-40")}
              >
                <Undo2 size={14} />
              </button>
              <button
                type="button"
                title="Redo drawing change (Ctrl+Y)"
                aria-label="Redo drawing change"
                disabled={!canRedo}
                onClick={() => useChart.getState().redoDrawings()}
                className={cls(iconBtn, "w-8 px-0 disabled:cursor-not-allowed disabled:opacity-40")}
              >
                <Redo2 size={14} />
              </button>
              <button
                type="button"
                title="Magnet: snap points to nearest OHLC"
                aria-label="Toggle magnet mode"
                aria-pressed={magnet}
                onClick={() => useChart.getState().setMagnet(!magnet)}
                className={cls(iconBtn, "w-8 px-0", magnet && "border-accent/40 bg-accent/10 text-accent hover:border-accent/50 hover:bg-accent/15 hover:text-accent")}
              >
                <Magnet size={14} />
              </button>
              <button
                type="button"
                title="Keep drawing tool active after placing a drawing"
                aria-label="Toggle keep drawing mode"
                aria-pressed={keepDrawing}
                onClick={() => useChart.getState().setKeepDrawing(!keepDrawing)}
                className={cls(iconBtn, "w-8 px-0", keepDrawing && "border-accent/40 bg-accent/10 text-accent hover:border-accent/50 hover:bg-accent/15 hover:text-accent")}
              >
                <CheckCheck size={14} />
              </button>
            </div>
          </div>

          {/* Replay strip */}
          {replayOn ? (
            <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-warn/25 bg-warn/[0.06] px-2 py-1.5">
              <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-warn">
                <History size={13} /> Replay
              </span>
              <div className="flex items-center gap-1">
                <StepButton
                  label="Restart replay window"
                  onClick={() => {
                    setPlaying(false);
                    setReplayIdx(Math.max(2, nActive - 90));
                  }}
                >
                  <SkipBack size={13} />
                </StepButton>
                <StepButton label="Step back one bar" disabled={rIdx <= 1} onClick={() => stepReplay(-1)}>
                  <ChevronLeft size={14} />
                </StepButton>
                <button
                  type="button"
                  title={playing ? "Pause replay" : "Play replay"}
                  aria-label={playing ? "Pause replay" : "Play replay"}
                  disabled={nActive < 2}
                  onClick={togglePlay}
                  className="focus-ring inline-flex h-8 w-9 items-center justify-center rounded-lg bg-accent text-accent-ink transition hover:bg-accent-strong disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {playing ? <Pause size={14} /> : <Play size={14} />}
                </button>
                <StepButton label="Step forward one bar" disabled={rIdx >= nActive} onClick={() => stepReplay(1)}>
                  <ChevronRight size={14} />
                </StepButton>
                <StepButton
                  label="Jump to latest bar"
                  disabled={rIdx >= nActive}
                  onClick={() => {
                    setPlaying(false);
                    setReplayIdx(nActive);
                  }}
                >
                  <SkipForward size={13} />
                </StepButton>
              </div>
              <Select
                aria-label="Replay speed"
                value={String(replaySpeed)}
                onChange={(e) => setReplaySpeed(Number(e.target.value))}
                className="h-7 w-[70px] px-2 text-[11px]"
              >
                <option value="0.5">0.5×</option>
                <option value="1">1×</option>
                <option value="2">2×</option>
                <option value="4">4×</option>
                <option value="8">8×</option>
              </Select>
              <span className="tabular text-[11px] text-muted">
                Bar <span className="font-semibold text-ink">{nActive > 0 ? rIdx : 0}</span> / {nActive}
                {rBar ? <> · {fmtDateTime(rBar.time * 1000)} · close {fmtPrice(rBar.close)}</> : null}
              </span>
              <div className="min-w-0 flex-1" />
              <button
                type="button"
                onClick={exitReplay}
                className="focus-ring inline-flex h-7 items-center gap-1 rounded-lg border border-line bg-surface px-2 text-[11px] font-medium text-muted transition hover:text-ink"
              >
                <X size={12} /> Exit replay
              </button>
            </div>
          ) : null}
        </div>

        {/* ------------------------------------------------------------------ */}
        {/* Drawing rail + charts + side panel                                  */}
        {/* ------------------------------------------------------------------ */}
        <div className="flex min-h-0 flex-1 gap-2">
          {/* Drawing tools rail */}
          <div className="flex w-[74px] shrink-0 flex-col gap-1 overflow-y-auto rounded-xl border border-line bg-surface p-1.5" role="toolbar" aria-label="Drawing tools" aria-orientation="vertical">
            <div className="grid grid-cols-2 gap-1">
              {(["cursor", ...DRAWING_TOOLS.map((t) => t.kind)] as DrawingTool[]).map((tool) => {
                const Icon: ComponentType<{ size?: number | string; className?: string }> = TOOL_ICONS[tool];
                const meta = tool === "cursor" ? null : DRAWING_TOOLS.find((t) => t.kind === tool);
                const active = activeTool === tool;
                const label = SHORT_TOOL_LABEL[tool];
                return (
                  <button
                    key={tool}
                    type="button"
                    title={meta ? `${label} — ${meta.hint}` : "Cursor / select and edit drawings"}
                    aria-label={label}
                    aria-pressed={active}
                    onClick={() => {
                      useChart.getState().setActiveTool(tool);
                      if (tool === "cursor") setSelectedDrawingId(null);
                    }}
                    className={cls(
                      "focus-ring flex h-[30px] cursor-pointer items-center justify-center rounded-lg border transition-colors",
                      active
                        ? "border-accent/50 bg-accent/15 text-accent shadow-sm"
                        : "border-transparent text-muted hover:border-line hover:bg-surface-2 hover:text-ink",
                    )}
                  >
                    <Icon size={15} />
                  </button>
                );
              })}
            </div>
            <div className="mt-1 border-t border-line pt-1.5">
              <p className="mb-1 text-center text-[9px] font-semibold uppercase tracking-wider text-faint">Snap</p>
              <div className="grid grid-cols-2 gap-1">
                <button
                  type="button"
                  title="Magnet: snap drawing points to the nearest open/high/low/close"
                  aria-label="Toggle magnet mode"
                  aria-pressed={magnet}
                  onClick={() => useChart.getState().setMagnet(!magnet)}
                  className={cls(
                    "focus-ring flex h-[30px] cursor-pointer items-center justify-center rounded-lg border transition-colors",
                    magnet ? "border-accent/50 bg-accent/15 text-accent" : "border-transparent text-muted hover:border-line hover:bg-surface-2 hover:text-ink",
                  )}
                >
                  <Magnet size={15} />
                </button>
                <button
                  type="button"
                  title="Keep drawing: stay on the selected tool after placing a drawing"
                  aria-label="Toggle keep drawing mode"
                  aria-pressed={keepDrawing}
                  onClick={() => useChart.getState().setKeepDrawing(!keepDrawing)}
                  className={cls(
                    "focus-ring flex h-[30px] cursor-pointer items-center justify-center rounded-lg border transition-colors",
                    keepDrawing ? "border-accent/50 bg-accent/15 text-accent" : "border-transparent text-muted hover:border-line hover:bg-surface-2 hover:text-ink",
                  )}
                >
                  <CheckCheck size={15} />
                </button>
              </div>
            </div>
            <div className="mt-auto pt-1 text-center text-[9px] leading-tight text-faint">
              {activeTool === "cursor" ? "Select" : SHORT_TOOL_LABEL[activeTool]}
            </div>
          </div>

          {/* Chart grid */}
          <div className="relative min-h-0 min-w-0 flex-1 overflow-y-auto rounded-xl">
            <div className={cls("grid h-full gap-2", GRID_CLASS[layout])}>
              {visibleSlots.map((slot, i) => {
                const key = `${i}-${slot.provider}-${slot.symbol}-${slot.timeframe}`;
                return (
                  <div key={key} className="min-h-0 min-w-0">
                    <ChartPane
                      slot={slot}
                      paneIndex={i}
                      isActive={i === activeSlot}
                      onActivate={() => {
                        if (i !== activeSlot) useChart.getState().setActiveSlot(i);
                      }}
                      selectedDrawingId={selectedDrawingId}
                      onSelectDrawing={(id) => {
                        setSelectedDrawingId(id);
                        if (id) setPanelTab("objects");
                      }}
                      replayIndex={replayOn && i === activeSlot ? replayIdx : 0}
                    />
                  </div>
                );
              })}
            </div>
          </div>

          {/* Mobile panel backdrop */}
          {panelOpen ? <div className="fixed inset-0 z-30 bg-black/55 backdrop-blur-[1px] lg:hidden" onClick={() => setPanelOpen(false)} aria-hidden="true" /> : null}

          {/* Side panel: overlay drawer on small screens, docked column on desktop */}
          {panelOpen ? (
            <ChartSidePanel
              slot={active}
              candles={visibleCandles}
              selectedDrawingId={selectedDrawingId}
              onSelectDrawing={setSelectedDrawingId}
              tab={panelTab}
              onTab={setPanelTab}
              onClose={() => setPanelOpen(false)}
              className="fixed inset-y-0 right-0 z-40 w-[min(90vw,330px)] rounded-l-2xl shadow-2xl lg:static lg:z-auto lg:w-[318px] lg:shrink-0 lg:rounded-xl lg:shadow-none"
            />
          ) : null}
        </div>
      </div>

      {!isFullscreen ? (
        <p className="mt-2 text-[11px] leading-relaxed text-faint">
          Chart engine: <span className="font-medium text-muted">lightweight-charts v5.4.0</span> — local <span className="font-mono text-[10.5px]">Dcom-Tech</span> fork
          (<span className="font-mono text-[10.5px]">./lightweight-charts</span>) · {providerInfo(active.provider).note} · Analysis and education only, not financial advice.
        </p>
      ) : null}

      {/* ------------------------------------------------------------------ */}
      {/* Modals                                                              */}
      {/* ------------------------------------------------------------------ */}
      <InstrumentPickerModal open={modal === "symbols"} onClose={() => setModal(null)} current={active} onSelect={selectInstrument} />
      <Modal open={modal === "indicators"} onClose={() => setModal(null)} title="Indicators" subtitle="Overlays draw on the price pane; oscillators get their own pane below." size="lg">
        <IndicatorManager />
      </Modal>
      <SmcModal open={modal === "smc"} onClose={() => setModal(null)} />
      <AppearanceModal open={modal === "appearance"} onClose={() => setModal(null)} />
      <LayoutsModal open={modal === "layouts"} onClose={() => setModal(null)} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// SMC overlay settings
// ---------------------------------------------------------------------------

function SmcModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const smc = useChart((s) => s.smc);
  const update = useChart((s) => s.updateSmc);
  const items: Array<{ key: keyof typeof smc; label: string; description: string }> = [
    { key: "swings", label: "Swing points", description: "Causal confirmed pivots (fractal swing length 3), drawn as HH / HL / LH / LL markers." },
    { key: "labels", label: "Swing labels", description: "Text labels next to swing markers, including EQH / EQL for equal highs and lows." },
    { key: "events", label: "BOS & CHoCH", description: "Close-based Break of Structure and Change of Character against confirmed swing levels." },
    { key: "fvg", label: "Fair value gaps", description: "Unmitigated three-candle imbalances, including inverse FVGs after a close-through." },
    { key: "orderBlocks", label: "Order blocks & breakers", description: "Last opposing candle before a displacement break, plus failed blocks that become breakers." },
    { key: "liquidity", label: "Liquidity pools & sweeps", description: "Unswept swing/EQH/EQL liquidity and recent wick sweeps marked on the chart." },
    { key: "dealingRange", label: "Dealing range (premium / discount)", description: "Shaded premium and discount zones around equilibrium for the active dealing range." },
  ];
  return (
    <Modal open={open} onClose={onClose} title="Smart-money structure overlays" subtitle="Deterministic, causal calculations from the loaded candles — no AI involved. Toggles apply to every chart slot and persist in this browser." size="lg">
      <div className="space-y-3.5">
        {items.map((item) => (
          <Toggle key={item.key} checked={Boolean(smc[item.key])} onChange={(v) => update({ [item.key]: v })} label={item.label} description={item.description} />
        ))}
        <div className="rounded-xl border border-line bg-surface-2/60 px-3 py-2.5 text-[11px] leading-relaxed text-muted">
          Structure is computed independently for each chart slot. The same engine feeds the Scanner, Intelligence page and AI context. Swing detection needs at least
          swingLength bars after a pivot, and events only count on candle closes — historical zones can still be revisited, so treat overlays as context rather than signals.
        </div>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Appearance
// ---------------------------------------------------------------------------

function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <Field label={label}>
      <div className="flex items-center gap-2">
        <input type="color" value={value} onChange={(e) => onChange(e.target.value)} className="h-8 w-10 cursor-pointer rounded-lg border border-line bg-surface-2 p-1" aria-label={`${label} colour`} />
        <Input value={value} onChange={(e) => onChange(e.target.value)} className="h-8 font-mono text-xs" aria-label={`${label} value`} />
      </div>
    </Field>
  );
}

function AppearanceModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const appearance = useChart((s) => s.appearance);
  const update = useChart((s) => s.updateAppearance);
  const reset = useChart((s) => s.resetAppearance);
  const showCandleColors = appearance.chartType === "candles" || appearance.chartType === "bars" || appearance.chartType === "baseline";
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Chart appearance"
      subtitle="Global chart styling. Colours are stored as hex so exported snapshots render identically."
      size="lg"
      footer={
        <>
          <Button variant="ghost" icon={<RotateCcw size={14} />} onClick={reset}>
            Reset defaults
          </Button>
          <Button variant="primary" onClick={onClose}>
            Done
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Chart type" className="sm:col-span-2">
          <Select value={appearance.chartType} onChange={(e) => update({ chartType: e.target.value as ChartType })}>
            {CHART_TYPES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </Select>
        </Field>
        {showCandleColors ? (
          <div className="grid grid-cols-2 gap-3 sm:col-span-2">
            <ColorField label="Up candles" value={appearance.upColor} onChange={(v) => update({ upColor: v })} />
            <ColorField label="Down candles" value={appearance.downColor} onChange={(v) => update({ downColor: v })} />
            <ColorField label="Up wicks" value={appearance.wickUpColor} onChange={(v) => update({ wickUpColor: v })} />
            <ColorField label="Down wicks" value={appearance.wickDownColor} onChange={(v) => update({ wickDownColor: v })} />
          </div>
        ) : null}
        {appearance.chartType === "line" || appearance.chartType === "area" || appearance.chartType === "baseline" ? (
          <div className="grid grid-cols-2 gap-3 sm:col-span-2">
            <ColorField label="Line colour" value={appearance.lineColor} onChange={(v) => update({ lineColor: v })} />
          </div>
        ) : null}
        {appearance.chartType === "area" || appearance.chartType === "baseline" ? (
          <div className="grid grid-cols-2 gap-3 sm:col-span-2">
            <Field label="Area top / fill">
              <Input value={appearance.areaTopColor} onChange={(e) => update({ areaTopColor: e.target.value })} className="h-8 font-mono text-xs" />
            </Field>
            <Field label="Area bottom / fade">
              <Input value={appearance.areaBottomColor} onChange={(e) => update({ areaBottomColor: e.target.value })} className="h-8 font-mono text-xs" />
            </Field>
          </div>
        ) : null}
        <div className="space-y-3 sm:col-span-2">
          <Toggle checked={appearance.showVolume} onChange={(v) => update({ showVolume: v })} label="Volume histogram" description="Shown as an overlay at the bottom of the price pane when candles or bars are selected." />
          <Toggle checked={appearance.grid} onChange={(v) => update({ grid: v })} label="Grid lines" description="Horizontal and vertical guide lines." />
          <Toggle checked={appearance.crosshair} onChange={(v) => update({ crosshair: v })} label="Crosshair" description="Dashed crosshair with price and time labels, mirrored across layout slots." />
          <Toggle checked={appearance.watermark} onChange={(v) => update({ watermark: v })} label="Instrument watermark" description="Large faded symbol and timeframe behind the chart." />
        </div>
      </div>
      <p className="mt-4 text-[11px] leading-relaxed text-faint">
        Theme (dark / light) follows the app theme toggle in the top bar and re-colours the chart engine to match.
      </p>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Saved layouts
// ---------------------------------------------------------------------------

function LayoutsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const savedLayouts = useChart((s) => s.savedLayouts);
  const layout = useChart((s) => s.layout);
  const slots = useChart((s) => s.slots);
  const indicators = useChart((s) => s.indicators);
  const [name, setName] = useState("");

  const summary = slots
    .slice(0, layout)
    .map((s) => `${instrumentLabel(s.provider, s.symbol)} ${timeframeLabel(s.timeframe)}`)
    .join(" · ");

  function handleSave() {
    const store = useChart.getState();
    const finalName = name.trim() || `Layout ${store.savedLayouts.length + 1}`;
    store.saveLayout(finalName);
    setName("");
    toast("Layout saved", { kind: "success", message: `“${finalName}” stores chart slots, timeframes, indicators, SMC toggles and appearance.` });
  }

  return (
    <Modal open={open} onClose={onClose} title="Layouts" subtitle="Save the whole chart workspace — up to four slots, timeframes, chart type, indicator settings, appearance and SMC overlays. Drawings stay attached to each chart context." size="lg">
      <div className="space-y-5">
        <div className="rounded-xl border border-line bg-surface-2/60 p-3">
          <p className="text-xs font-semibold text-ink">Save current workspace</p>
          <p className="mt-1 text-[11px] leading-relaxed text-muted">
            {layout} slot{layout === 1 ? "" : "s"} · {summary} · {indicators.filter((i) => i.visible).length} indicators
          </p>
          <div className="mt-2.5 flex flex-col gap-2 sm:flex-row">
            <Input
              value={name}
              maxLength={60}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleSave();
              }}
              placeholder={`Layout ${savedLayouts.length + 1} — e.g. BTC 1H + 4H swing`}
              aria-label="Layout name"
              className="flex-1"
            />
            <Button variant="primary" icon={<Plus size={15} />} onClick={handleSave}>
              Save current
            </Button>
          </div>
        </div>

        {savedLayouts.length === 0 ? (
          <div className="rounded-xl border border-dashed border-line px-4 py-8 text-center">
            <p className="text-sm font-medium text-ink">No saved layouts yet</p>
            <p className="mt-1 text-xs text-muted">Save your current multi-chart setup to switch between strategies quickly. Layouts sync to your account when Supabase is connected.</p>
          </div>
        ) : (
          <ul className="space-y-2">
            {savedLayouts.map((l) => (
              <li key={l.id} className="flex flex-col gap-2 rounded-xl border border-line bg-surface p-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="flex items-center gap-2 text-sm font-semibold text-ink">
                    <FolderOpen size={14} className="text-accent" /> {l.name}
                  </p>
                  <p className="mt-0.5 truncate text-[11px] text-muted">
                    {l.config.layout} slot{l.config.layout === 1 ? "" : "s"} ·{" "}
                    {l.config.slots
                      .slice(0, l.config.layout)
                      .map((s) => `${instrumentLabel(s.provider, s.symbol)} ${timeframeLabel(s.timeframe)}`)
                      .join(" · ")}
                  </p>
                  <p className="mt-0.5 text-[10.5px] text-faint">Saved {fmtDateTime(l.savedAt)}</p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      useChart.getState().restoreLayout(l.id);
                      toast("Layout restored", { kind: "success", message: `“${l.name}” is now active.` });
                      onClose();
                    }}
                  >
                    Restore
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Delete layout ${l.name}`}
                    title="Delete layout"
                    onClick={() => {
                      if (window.confirm(`Delete saved layout “${l.name}”?`)) useChart.getState().deleteLayout(l.id);
                    }}
                  >
                    <Trash2 size={14} />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
        <p className="text-[11px] leading-relaxed text-faint">Up to 30 layouts are kept per user. Restoring a layout does not delete drawings — drawings remain keyed to their instrument, timeframe and provider.</p>
      </div>
    </Modal>
  );
}
