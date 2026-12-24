"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  ArrowUpRight,
  BellRing,
  BrickWall,
  Camera,
  CandlestickChart,
  ChartArea,
  ChartCandlestick,
  ChartColumn,
  ChartLine,
  ChartNoAxesCombined,
  ChartSpline,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Columns3,
  Ellipsis,
  FolderOpen,
  History,
  Keyboard,
  Layers,
  LogOut,
  Maximize2,
  Minimize2,
  MousePointer2,
  PanelRight,
  PanelRightClose,
  Pause,
  Play,
  Plus,
  Redo2,
  RotateCcw,
  Save,
  Settings,
  Settings2,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Sparkles,
  Star,
  Sun,
  Trash2,
  TrendingUp,
  Undo2,
  UserRound,
  X,
  type LucideIcon,
} from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { BrandMark } from "@/components/brand";
import { ChartPane } from "@/components/chart/ChartPane";
import { ChartSidePanel, IndicatorManager, type PanelTab } from "@/components/chart/ChartSidePanel";
import { DrawingToolbar, MobileDrawingMenu, toolIconFor } from "@/components/chart/drawing-toolbar";
import { InstrumentIcon } from "@/components/instrument-icon";
import { InstrumentPickerModal } from "@/components/instrument-picker";
import { MarketStatusBadge } from "@/components/market-status-badge";
import { Button, Field, Input, Modal, Segmented, Select, Toggle } from "@/components/ui";
import { getChartControls, takeChartSnapshot } from "@/lib/client/chart-registry";
import { useCandles, useQuotes } from "@/lib/client/queries";
import { toast } from "@/lib/client/toast";
import { clamp, cls, fmtCompact, fmtDateTime, fmtPct, fmtPrice } from "@/lib/format";
import { instrumentLabel, searchInstruments } from "@/lib/market/instruments";
import { isProvider, isTimeframe, providerInfo, TIMEFRAMES, timeframeLabel, type ProviderId, type Timeframe } from "@/lib/types";
import { defaultConnectionState, slotStatusKey, useMarketStatusEntry } from "@/store/market-status";
import { useAlerts } from "@/store/alerts";
import {
  CHART_TIMEZONES,
  PRICE_PRECISION_OPTIONS,
  SMC_TIMEZONES,
  useChart,
  type ChartSlot,
  type ChartType,
  type LayoutCount,
} from "@/store/chart";
import { getChartPalette } from "./palette";
import { usePreferences } from "@/store/preferences";
import { useWatchlist } from "@/store/watchlist";

// ---------------------------------------------------------------------------
// Static maps
// ---------------------------------------------------------------------------

const CHART_TYPES: Array<{ value: ChartType; label: string; icon: LucideIcon }> = [
  { value: "candles", label: "Candlesticks", icon: ChartCandlestick },
  { value: "hollow", label: "Hollow candles", icon: CandlestickChart },
  { value: "heikinAshi", label: "Heikin Ashi", icon: ChartSpline },
  { value: "bars", label: "OHLC bars", icon: ChartColumn },
  { value: "line", label: "Line", icon: ChartLine },
  { value: "area", label: "Area", icon: ChartArea },
  { value: "baseline", label: "Baseline", icon: ChartNoAxesCombined },
  { value: "renko", label: "Renko bricks", icon: BrickWall },
];

const CHART_SHORTCUTS: Array<{ group: string; items: Array<{ keys: string; label: string }> }> = [
  {
    group: "Chart view",
    items: [
      { keys: "+ / -", label: "Zoom in / out" },
      { keys: "0", label: "Fit content (reset view)" },
      { keys: "End", label: "Go to latest bars" },
      { keys: "A", label: "Toggle auto scale" },
      { keys: "L", label: "Toggle price scale lock" },
      { keys: "C", label: "Toggle crosshair" },
    ],
  },
  {
    group: "Drawings",
    items: [
      { keys: "M", label: "Toggle magnet snap" },
      { keys: "Esc", label: "Cancel drawing / back to pointer" },
      { keys: "Enter", label: "Finish a polyline" },
      { keys: "Shift + Click", label: "Add to / remove from selection" },
      { keys: "Delete", label: "Remove selected drawings" },
      { keys: "Ctrl/⌘ + D", label: "Duplicate selected drawings" },
      { keys: "Double-click", label: "Edit text on a selected text drawing" },
      { keys: "Ctrl/⌘ + Z", label: "Undo drawing change" },
      { keys: "Ctrl/⌘ + Y", label: "Redo drawing change" },
    ],
  },
  {
    group: "Workspace",
    items: [
      { keys: "H", label: "Show / hide side panel" },
      { keys: "F", label: "Enter / exit fullscreen" },
      { keys: "?", label: "Open this shortcut help" },
    ],
  },
];

const INLINE_TIMEFRAMES: Timeframe[] = ["5m", "15m", "1h", "4h", "1d"];

const GRID_CLASS: Record<LayoutCount, string> = {
  1: "grid-cols-1 auto-rows-[minmax(0,1fr)]",
  2: "grid-cols-1 auto-rows-[minmax(280px,1fr)] xl:grid-cols-2 xl:auto-rows-[minmax(0,1fr)]",
  3: "grid-cols-1 auto-rows-[minmax(280px,1fr)] lg:grid-cols-3 lg:auto-rows-[minmax(0,1fr)]",
  4: "grid-cols-1 auto-rows-[minmax(280px,1fr)] sm:grid-cols-2 lg:grid-cols-2 lg:auto-rows-[minmax(0,1fr)]",
};

const PANEL_TABS: Array<{ id: PanelTab; label: string; icon: LucideIcon }> = [
  { id: "watchlist", label: "Watchlist", icon: Star },
  { id: "alerts", label: "Alerts", icon: BellRing },
  { id: "objects", label: "Object tree", icon: Layers },
  { id: "structure", label: "Structure", icon: TrendingUp },
  { id: "indicators", label: "Indicators", icon: SlidersHorizontal },
  { id: "data", label: "Data feed", icon: Activity },
  { id: "ai", label: "AI analyst", icon: Sparkles },
];

const FEED_ALIASES: Record<string, ProviderId> = {
  forexcom: "yahoo",
  forex: "yahoo",
  yahoo: "yahoo",
  binance: "binance",
  twelvedata: "twelvedata",
  td: "twelvedata",
  deriv: "deriv",
  synthetic: "deriv",
  demo: "demo",
  sample: "demo",
};

type ToolbarMenu = "timeframes" | "chartType" | "layout" | "user" | null;
type MobileMenu = "tf" | "tools" | "more" | null;
type ModalId = "symbols" | "indicators" | "smc" | "appearance" | "layouts" | "shortcuts" | null;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function useDismiss<T extends HTMLElement>(open: boolean, onClose: () => void) {
  const ref = useRef<T | null>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) closeRef.current();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeRef.current();
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  return ref;
}

function resolveProvider(raw: string | null): ProviderId | null {
  if (!raw) return null;
  const v = raw.toLowerCase();
  if (isProvider(v)) return v;
  return FEED_ALIASES[v] ?? null;
}

function resolveTimeframe(raw: string | null): Timeframe | null {
  if (!raw) return null;
  if (isTimeframe(raw)) return raw;
  const lower = raw.toLowerCase();
  return TIMEFRAMES.find((t) => t.id.toLowerCase() === lower || t.label.toLowerCase() === lower)?.id ?? null;
}

function findDeepLinkInstrument(provider: ProviderId | null, symbol: string) {
  const sym = symbol.toLowerCase();
  const match = (pool: ReturnType<typeof searchInstruments>) =>
    pool.find((i) => i.display.toLowerCase() === sym || i.symbol.toLowerCase() === sym);
  if (provider) {
    const found = match(searchInstruments(provider, symbol, 200));
    if (found) return found;
  }
  return match(searchInstruments("all", symbol, 200));
}

function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

function LayoutGlyph({ n }: { n: LayoutCount }) {
  const cols = n === 1 ? 1 : n === 2 ? 2 : n === 3 ? 3 : 2;
  return (
    <span className="grid h-3.5 w-[18px] gap-[2px]" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
      {Array.from({ length: n }).map((_, i) => (
        <span key={i} className="rounded-[1.5px] bg-current" />
      ))}
    </span>
  );
}

const ICON_BTN =
  "focus-ring inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted transition-colors hover:bg-surface-2 hover:text-ink disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:text-muted";
const TEXT_BTN =
  "focus-ring inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-[8px] px-2 text-[13px] font-normal text-muted transition-colors hover:bg-surface-2 hover:text-ink";
const POP_MENU = "absolute z-50 rounded-[10px] border border-line bg-surface p-1.5 shadow-[var(--c-shadow)] animate-fade-up";

// ---------------------------------------------------------------------------
// Chart workspace
// ---------------------------------------------------------------------------

export function ChartPageClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const appliedQueryRef = useRef("");
  const { configured, user, displayName, signOut } = useAuth();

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
  const savedLayouts = useChart((s) => s.savedLayouts);

  const theme = usePreferences((s) => s.theme);
  const setTheme = usePreferences((s) => s.setTheme);
  const quotesPollMs = usePreferences((s) => s.quotesPollMs);
  const compactNumbers = usePreferences((s) => s.compactNumbers);

  const alertEvents = useAlerts((s) => s.events);
  const recentAlerts = alertEvents.filter((e) => Date.now() - new Date(e.triggeredAt).getTime() < 24 * 3600 * 1000).length;

  const visibleSlots = useMemo(() => slots.slice(0, layout), [slots, layout]);
  const active: ChartSlot = slots[activeSlot] ?? slots[0] ?? { provider: "binance", symbol: "BTCUSDT", timeframe: "1h" };
  const slotKey = `${active.provider}:${active.symbol}:${active.timeframe}`;
  const display = instrumentLabel(active.provider, active.symbol);

  const [selectedDrawingIds, setSelectedDrawingIds] = useState<string[]>([]);
  const [modal, setModal] = useState<ModalId>(null);
  const [panelOpen, setPanelOpen] = useState(true);
  const [panelTab, setPanelTab] = useState<PanelTab>("watchlist");
  const [toolbarMenu, setToolbarMenu] = useState<ToolbarMenu>(null);
  const [mobileMenu, setMobileMenu] = useState<MobileMenu>(null);
  const [addOpen, setAddOpen] = useState(false);

  const tfMenuRef = useDismiss<HTMLDivElement>(toolbarMenu === "timeframes", () => setToolbarMenu(null));
  const typeMenuRef = useDismiss<HTMLDivElement>(toolbarMenu === "chartType", () => setToolbarMenu(null));
  const layoutMenuRef = useDismiss<HTMLDivElement>(toolbarMenu === "layout", () => setToolbarMenu(null));
  const userMenuRef = useDismiss<HTMLDivElement>(toolbarMenu === "user", () => setToolbarMenu(null));
  const mobileTfRef = useDismiss<HTMLDivElement>(mobileMenu === "tf", () => setMobileMenu(null));
  const mobileToolsRef = useDismiss<HTMLDivElement>(mobileMenu === "tools", () => setMobileMenu(null));
  const mobileMoreRef = useDismiss<HTMLDivElement>(mobileMenu === "more", () => setMobileMenu(null));

  const [replayOn, setReplayOn] = useState(false);
  const [replayIdx, setReplayIdx] = useState(0);
  const [replaySpeed, setReplaySpeed] = useState(1);
  const [playing, setPlaying] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const workspaceRef = useRef<HTMLDivElement>(null);

  // The dock starts open on wide desktops and is closed by default below 1280px
  // (matching the reference where the watchlist is hidden at 1024 until toggled).
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.innerWidth < 1280) setPanelOpen(false);
    // Crossing below 1280px returns the dock to its closed default (matching the reference).
    let wasWide = window.innerWidth >= 1280;
    const onResize = () => {
      const wide = window.innerWidth >= 1280;
      if (wasWide && !wide) setPanelOpen(false);
      wasWide = wide;
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // Deep-link support:
  //   legacy  /charts?provider=binance&symbol=ETHUSDT&timeframe=4h
  //   SLK     /charts?symbol=EURUSD&tf=1H&feed=forexcom
  useEffect(() => {
    const key = searchParams.toString();
    if (!key || appliedQueryRef.current === key) return;
    const symbol = searchParams.get("symbol");
    if (!symbol) return;
    const provider = resolveProvider(searchParams.get("provider") ?? searchParams.get("feed"));
    const inst = findDeepLinkInstrument(provider, symbol);
    if (!inst) return;
    const tf = resolveTimeframe(searchParams.get("timeframe") ?? searchParams.get("tf"));
    const store = useChart.getState();
    store.setSlotInstrument(store.activeSlot, inst.provider, inst.symbol);
    if (tf) store.setSlotTimeframe(store.activeSlot, tf);
    appliedQueryRef.current = key;
  }, [searchParams]);

  // Reset per-chart transient state when the active chart changes
  useEffect(() => {
    setSelectedDrawingIds([]);
    setReplayOn(false);
    setPlaying(false);
    setMobileMenu(null);
    setToolbarMenu(null);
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
  const feedStatus = useMarketStatusEntry(slotStatusKey(active));
  const feedState = feedStatus?.state ?? defaultConnectionState(active.provider);
  const quoteUp = quote ? quote.changePercent >= 0 : true;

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

  // Chart workspace shortcuts (ignored while typing or when a dialog is open).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable)) return;
      const key = e.key;
      if (key === "?") {
        if (modal) return;
        e.preventDefault();
        openModal("shortcuts");
        return;
      }
      if (modal) return;
      const state = useChart.getState();
      const controls = getChartControls(state.activeSlot);
      const toggle = (fn: () => void) => {
        if (e.repeat) return;
        e.preventDefault();
        fn();
      };
      switch (key) {
        case "+":
        case "=":
          e.preventDefault();
          controls?.zoomIn();
          break;
        case "-":
        case "_":
          e.preventDefault();
          controls?.zoomOut();
          break;
        case "0":
          e.preventDefault();
          controls?.fitContent();
          break;
        case "End":
          e.preventDefault();
          controls?.goToLatest();
          break;
        case "a":
        case "A":
          toggle(() => state.setAutoScale(!state.autoScale));
          break;
        case "l":
        case "L":
          toggle(() => state.setPriceScaleLocked(!state.priceScaleLocked));
          break;
        case "c":
        case "C":
          toggle(() => state.updateAppearance({ crosshair: !state.appearance.crosshair }));
          break;
        case "m":
        case "M":
          if (!replayOn) toggle(() => state.setMagnet(!state.magnet));
          break;
        case "h":
        case "H":
          toggle(() => setPanelOpen((v) => !v));
          break;
        case "f":
        case "F":
          toggle(() => toggleFullscreen());
          break;
        default:
          break;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modal, replayOn]);

  function selectInstrument(provider: ProviderId, symbol: string) {
    useChart.getState().setSlotInstrument(activeSlot, provider, symbol);
    setModal(null);
  }

  function addSymbolToWatchlist(provider: ProviderId, symbol: string) {
    const st = useWatchlist.getState();
    const list = st.lists.find((l) => l.id === st.activeListId) ?? st.lists[0];
    if (!list) {
      toast("No watchlist available", { kind: "warning", message: "Create a watchlist from the dock or the Watchlist page first." });
      setAddOpen(false);
      return;
    }
    const added = st.addItem(list.id, provider, symbol);
    if (added) {
      toast("Added to watchlist", { kind: "success", message: `${instrumentLabel(provider, symbol)} is now tracked in “${list.name}”.` });
    } else {
      toast("Already in watchlist", { kind: "info", message: `${instrumentLabel(provider, symbol)} is already in “${list.name}”.` });
    }
    setAddOpen(false);
  }

  function addTab() {
    if (layout >= 4) {
      toast("Four charts is the maximum", { kind: "info", message: "Switch between layouts 1–4 from the layout menu or restore a saved layout." });
      return;
    }
    const next = (layout + 1) as LayoutCount;
    const store = useChart.getState();
    store.setLayout(next);
    store.setActiveSlot(next - 1);
  }

  function setSlotTimeframe(tf: Timeframe) {
    useChart.getState().setSlotTimeframe(activeSlot, tf);
    setToolbarMenu(null);
    setMobileMenu(null);
  }

  function openModal(id: ModalId) {
    setToolbarMenu(null);
    setMobileMenu(null);
    setModal(id);
  }

  function startReplay() {
    const n = allActive.length;
    if (n < 20) {
      toast("Not enough candles yet", { kind: "warning", message: "Wait for history to load before starting replay." });
      return;
    }
    const store = useChart.getState();
    store.setActiveTool("pointer");
    setSelectedDrawingIds([]);
    setReplayIdx(Math.max(2, n - 90));
    setReplayOn(true);
    setPlaying(false);
    setMobileMenu(null);
    setToolbarMenu(null);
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
    setMobileMenu(null);
    setToolbarMenu(null);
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
    setMobileMenu(null);
    setToolbarMenu(null);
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

  async function handleSignOut() {
    setToolbarMenu(null);
    await signOut();
    toast("Signed out", { kind: "info", message: "Your local workspace data remains on this device." });
    router.push("/");
  }

  const nActive = allActive.length;
  const rIdx = clamp(replayIdx, 1, Math.max(1, nActive));
  const rBar = replayOn ? allActive[rIdx - 1] : undefined;

  const ChartTypeIcon = CHART_TYPES.find((c) => c.value === chartType)?.icon ?? ChartCandlestick;
  const activeToolIcon = toolIconFor(activeTool);
  const ActiveToolIcon = activeToolIcon ?? MousePointer2;
  const initials = initialsOf(displayName || user?.email || "V");

  function togglePanelTab(tab: PanelTab) {
    if (panelOpen && panelTab === tab) {
      setPanelOpen(false);
      return;
    }
    setPanelTab(tab);
    setPanelOpen(true);
  }

  return (
    <div ref={workspaceRef} className="flex h-[100dvh] w-full flex-col overflow-hidden bg-surface text-ink">
      {/* ------------------------------------------------------------------ */}
      {/* Top tab bar (36px)                                                  */}
      {/* ------------------------------------------------------------------ */}
      <div className="flex h-9 shrink-0 items-center gap-1.5 border-b border-line bg-[var(--chart-bar)] px-2">
        <Link
          href="/dashboard"
          title="Vantick dashboard"
          aria-label="Vantick dashboard"
          className="focus-ring flex h-7 w-7 shrink-0 items-center justify-center rounded-md"
        >
          <BrandMark size={20} />
        </Link>

        {/* Slot tabs — desktop / tablet */}
        <div className="hidden min-w-0 flex-1 items-center gap-1 overflow-x-auto [scrollbar-width:none] md:flex [&::-webkit-scrollbar]:hidden">
          {visibleSlots.map((slot, i) => {
            const isActive = i === activeSlot;
            return (
              <button
                key={i}
                type="button"
                role="tab"
                aria-selected={isActive}
                title={`Chart ${i + 1}: ${instrumentLabel(slot.provider, slot.symbol)} · ${timeframeLabel(slot.timeframe)} · ${providerInfo(slot.provider).label}`}
                onClick={() => useChart.getState().setActiveSlot(i)}
                className={cls(
                  "focus-ring flex h-[30px] shrink-0 cursor-pointer items-center gap-1.5 rounded-[7px] px-2.5 text-[13px] font-semibold transition-colors",
                  isActive ? "bg-surface text-ink shadow-[0_1px_2px_rgba(0,0,0,0.06)]" : "text-muted hover:bg-[var(--chart-active)] hover:text-ink",
                )}
              >
                <InstrumentIcon provider={slot.provider} symbol={slot.symbol} size={16} />
                <span className="max-w-[130px] truncate">{instrumentLabel(slot.provider, slot.symbol)}</span>
                <span className={cls("font-medium", isActive ? "text-muted" : "text-faint")}>{timeframeLabel(slot.timeframe)}</span>
              </button>
            );
          })}
          <button
            type="button"
            title={layout < 4 ? "Add chart tab (up to 4)" : "Maximum of 4 charts"}
            aria-label="Add chart tab"
            onClick={addTab}
            className="focus-ring flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-[7px] text-muted transition-colors hover:bg-[var(--chart-active)] hover:text-ink"
          >
            <Plus size={15} />
          </button>
        </div>

        {/* Spacer on mobile (tabs hidden) */}
        <div className="min-w-0 flex-1 md:hidden" />

        {/* Mobile auth actions (reference: only auth / account in the top bar at 390) */}
        <div className="flex shrink-0 items-center gap-1.5 md:hidden">
          {user ? (
            <Link
              href="/profile"
              aria-label="Account"
              title={displayName || user.email || "Account"}
              className="focus-ring flex h-7 w-7 items-center justify-center rounded-full bg-accent/15 text-[11px] font-semibold text-accent ring-1 ring-accent/30"
            >
              {initials || "V"}
            </Link>
          ) : (
            <>
              <Link href="/login" className="focus-ring inline-flex h-8 items-center rounded-lg px-2 text-[13px] font-medium text-muted transition-colors hover:text-ink">
                Sign in
              </Link>
              <Link
                href="/signup"
                className="focus-ring inline-flex h-7 items-center rounded-[7px] bg-ink px-2.5 text-[12px] font-semibold text-surface transition-opacity hover:opacity-90"
              >
                Create free account
              </Link>
            </>
          )}
        </div>
      </div>

      {/* ------------------------------------------------------------------ */}
      {/* Main toolbar (46px desktop; wraps at tablet; hidden on mobile)      */}
      {/* ------------------------------------------------------------------ */}
      <div className="hidden min-h-[46px] shrink-0 flex-wrap items-center gap-x-2 gap-y-1.5 border-b border-line bg-surface px-3 py-1.5 min-[1360px]:flex-nowrap md:flex">
        {/* Symbol picker */}
        <button
          type="button"
          onClick={() => openModal("symbols")}
          title={`Change instrument — currently ${display} (${activeQuery.data?.name ?? providerInfo(active.provider).label})`}
          className="focus-ring flex h-9 w-[132px] shrink-0 cursor-pointer items-center justify-between gap-2 rounded-[9px] border border-line bg-surface px-3 text-left text-[13.5px] font-semibold text-ink transition-colors hover:bg-surface-2"
        >
          <span className="truncate">{display}</span>
          <ChevronDown size={14} className="shrink-0 text-muted" />
        </button>

        {/* Add symbol to watchlist (compare / add) */}
        <button
          type="button"
          title="Add symbol to watchlist"
          aria-label="Add symbol to watchlist"
          onClick={() => setAddOpen(true)}
          className={cls(ICON_BTN, "rounded-[8px]")}
        >
          <span className="flex h-[18px] w-[18px] items-center justify-center rounded-full border border-current">
            <Plus size={11} strokeWidth={2.6} />
          </span>
        </button>

        {/* Bar replay */}
        <button
          type="button"
          title={replayOn ? "Exit bar replay mode" : "Bar-by-bar replay on loaded history"}
          aria-pressed={replayOn}
          onClick={() => (replayOn ? exitReplay() : startReplay())}
          className={cls(TEXT_BTN, replayOn && "bg-accent/10 text-accent hover:bg-accent/15 hover:text-accent")}
        >
          <History size={15} />
          <span>Bar replay</span>
        </button>

        {/* Indicators */}
        <button
          type="button"
          title={`Indicators & parameters (${indicators.filter((i) => i.visible).length} visible on this chart)`}
          onClick={() => openModal("indicators")}
          className={TEXT_BTN}
        >
          <SlidersHorizontal size={15} />
          <span>Indicators</span>
        </button>

        {/* Save layout */}
        <button
          type="button"
          title={`Save or restore layouts (${savedLayouts.length} saved)`}
          onClick={() => openModal("layouts")}
          className="focus-ring inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-[8px] border border-line bg-surface px-2.5 text-[13px] font-medium text-ink transition-colors hover:bg-surface-2"
        >
          <Save size={15} className="text-muted" />
          <span>Save layout</span>
          {savedLayouts.length > 0 ? (
            <span className="rounded-full bg-surface-2 px-1.5 text-[10px] font-semibold leading-4 text-muted">{savedLayouts.length}</span>
          ) : null}
        </button>

        {/* Auth (desktop) */}
        <div ref={userMenuRef} className="relative hidden shrink-0 md:block">
          {user ? (
            <>
              <button
                type="button"
                onClick={() => setToolbarMenu((m) => (m === "user" ? null : "user"))}
                aria-haspopup="menu"
                aria-expanded={toolbarMenu === "user"}
                aria-label="Account menu"
                className="focus-ring flex h-9 cursor-pointer items-center gap-1.5 rounded-[8px] px-1.5 transition-colors hover:bg-surface-2"
              >
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-accent/15 text-[11px] font-semibold text-accent ring-1 ring-accent/30">{initials || "V"}</span>
                <ChevronDown size={13} className="text-muted" />
              </button>
              {toolbarMenu === "user" ? (
                <div role="menu" className={cls(POP_MENU, "right-0 top-full mt-1.5 w-60")}>
                  <div className="border-b border-line px-2.5 py-2">
                    <p className="truncate text-[13px] font-semibold text-ink">{displayName || "Account"}</p>
                    <p className="truncate text-[11px] text-muted">{user.email}</p>
                    {configured ? <p className="mt-1 text-[10px] uppercase tracking-wider text-accent">Cloud account</p> : null}
                  </div>
                  <div className="pt-1">
                    <Link
                      href="/profile"
                      onClick={() => setToolbarMenu(null)}
                      role="menuitem"
                      className="flex items-center gap-2.5 rounded-md px-2.5 py-2 text-[13px] text-muted transition-colors hover:bg-surface-2 hover:text-ink"
                    >
                      <UserRound size={14} /> Profile
                    </Link>
                    <Link
                      href="/settings"
                      onClick={() => setToolbarMenu(null)}
                      role="menuitem"
                      className="flex items-center gap-2.5 rounded-md px-2.5 py-2 text-[13px] text-muted transition-colors hover:bg-surface-2 hover:text-ink"
                    >
                      <Settings size={14} /> Settings
                    </Link>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => void handleSignOut()}
                      className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-[13px] text-muted transition-colors hover:bg-down/10 hover:text-down"
                    >
                      <LogOut size={14} /> Sign out
                    </button>
                  </div>
                </div>
              ) : null}
            </>
          ) : (
            <div className="flex items-center gap-1.5">
              <Link href="/login" className="focus-ring inline-flex h-9 items-center rounded-[8px] px-2 text-[13px] text-muted transition-colors hover:bg-surface-2 hover:text-ink">
                Sign in
              </Link>
              <Link
                href="/signup"
                className="focus-ring inline-flex h-8 items-center whitespace-nowrap rounded-[7px] bg-ink px-3.5 text-[12.5px] font-semibold text-surface transition-opacity hover:opacity-90"
              >
                Create free account
              </Link>
            </div>
          )}
        </div>

        {/* Theme toggle */}
        <button
          type="button"
          onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
          aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
          title={theme === "dark" ? "Light theme" : "Dark theme"}
          className="focus-ring flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-[7px] border border-line bg-surface text-muted transition-colors hover:bg-surface-2 hover:text-ink"
        >
          {theme === "dark" ? <Sun size={16} /> : <MoonIcon />}
        </button>

        {/* Inline timeframes + All timeframes */}
        <div className="flex shrink-0 items-center gap-0.5">
          {INLINE_TIMEFRAMES.map((tf) => (
            <button
              key={tf}
              type="button"
              role="tab"
              aria-selected={active.timeframe === tf}
              onClick={() => setSlotTimeframe(tf)}
              className={cls(
                "focus-ring h-[34px] min-w-[33px] cursor-pointer rounded-[8px] px-1.5 text-[12.5px] font-semibold transition-colors",
                active.timeframe === tf ? "bg-[var(--chart-active)] text-ink" : "text-muted hover:bg-surface-2 hover:text-ink",
              )}
            >
              {timeframeLabel(tf)}
            </button>
          ))}
          <div ref={tfMenuRef} className="relative">
            <button
              type="button"
              title="All timeframes"
              aria-label="All timeframes"
              aria-haspopup="menu"
              aria-expanded={toolbarMenu === "timeframes"}
              onClick={() => setToolbarMenu((m) => (m === "timeframes" ? null : "timeframes"))}
              className={cls(
                "focus-ring flex h-[34px] w-8 cursor-pointer items-center justify-center rounded-[8px] text-muted transition-colors hover:bg-surface-2 hover:text-ink",
                toolbarMenu === "timeframes" && "bg-[var(--chart-active)] text-ink",
              )}
            >
              <ChevronDown size={15} />
            </button>
            {toolbarMenu === "timeframes" ? (
              <div role="menu" className={cls(POP_MENU, "right-0 top-full mt-1.5 w-[204px] p-2")}>
                <p className="px-1 pb-1.5 text-[10.5px] font-semibold uppercase tracking-wide text-faint">All timeframes</p>
                <div className="grid grid-cols-3 gap-1">
                  {TIMEFRAMES.map((tf) => (
                    <button
                      key={tf.id}
                      type="button"
                      role="menuitemradio"
                      aria-checked={active.timeframe === tf.id}
                      onClick={() => setSlotTimeframe(tf.id)}
                      className={cls(
                        "focus-ring h-8 cursor-pointer rounded-md text-[12.5px] font-semibold transition-colors",
                        active.timeframe === tf.id ? "bg-[var(--chart-active)] text-ink" : "text-muted hover:bg-surface-2 hover:text-ink",
                      )}
                    >
                      {tf.label}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </div>

        {/* Flexible spacer */}
        <div className="min-w-0 flex-1" />

        {/* Quote ticker (only when the single-row toolbar has room) */}
        <div className="hidden w-[108px] shrink-0 flex-col justify-center min-[1420px]:flex" title={providerInfo(active.provider).note}>
          {quote ? (
            <>
              <div className="flex items-baseline gap-1.5 leading-none">
                <span className="tabular truncate text-[13px] font-semibold text-ink">{fmtPrice(quote.price)}</span>
                <span className={cls("tabular text-[11px] font-semibold", quoteUp ? "text-up" : "text-down")}>{fmtPct(quote.changePercent)}</span>
              </div>
              <div className="mt-1 flex min-w-0 items-center gap-1 text-[10px] leading-none text-faint">
                <MarketStatusBadge
                  state={feedState}
                  provider={feedStatus?.provider ?? active.provider}
                  lastUpdate={feedStatus?.lastUpdate ?? (quote ? quote.time * 1000 : null)}
                  note={feedStatus?.routingReason ?? feedStatus?.error ?? null}
                  compact
                  showTime={false}
                />
                {quote.volume !== undefined ? <span className="truncate">· Vol {fmtCompact(quote.volume, compactNumbers)}</span> : null}
              </div>
            </>
          ) : (
            <span className="truncate text-[11px] text-faint">{quoteQuery.isError ? "Quote unavailable" : "Loading quote…"}</span>
          )}
        </div>

        {/* Utility icon cluster */}
        <div className="ml-auto flex shrink-0 items-center gap-0.5">
          <div ref={layoutMenuRef} className="relative">
            <button
              type="button"
              title="Chart layout"
              aria-label="Chart layout"
              aria-haspopup="menu"
              aria-expanded={toolbarMenu === "layout"}
              onClick={() => setToolbarMenu((m) => (m === "layout" ? null : "layout"))}
              className={cls(ICON_BTN, toolbarMenu === "layout" && "bg-surface-2 text-ink")}
            >
              <Columns3 size={17} />
            </button>
            {toolbarMenu === "layout" ? (
              <div role="menu" className={cls(POP_MENU, "right-0 top-full mt-1.5 w-[246px]")}>
                <p className="px-2 py-1 text-[10.5px] font-semibold uppercase tracking-wide text-faint">Chart layout</p>
                {([1, 2, 3, 4] as LayoutCount[]).map((n) => (
                  <button
                    key={n}
                    type="button"
                    role="menuitemradio"
                    aria-checked={layout === n}
                    onClick={() => {
                      useChart.getState().setLayout(n);
                      setToolbarMenu(null);
                    }}
                    className={cls(
                      "flex w-full cursor-pointer items-center justify-between rounded-md px-2 py-1.5 text-[13px] transition-colors",
                      layout === n ? "bg-[var(--chart-active)] font-medium text-ink" : "text-muted hover:bg-surface-2 hover:text-ink",
                    )}
                  >
                    <span className="flex items-center gap-2.5">
                      <LayoutGlyph n={n} />
                      {n === 1 ? "Single chart" : `${n} charts`}
                    </span>
                    {layout === n ? <Check size={13} className="text-accent" /> : null}
                  </button>
                ))}
                <div className="my-1 h-px bg-line" />
                {savedLayouts.length > 0 ? (
                  <>
                    <p className="px-2 py-1 text-[10.5px] font-semibold uppercase tracking-wide text-faint">Saved layouts</p>
                    {savedLayouts.slice(0, 4).map((l) => (
                      <button
                        key={l.id}
                        type="button"
                        onClick={() => {
                          useChart.getState().restoreLayout(l.id);
                          toast("Layout restored", { kind: "success", message: `“${l.name}” is now active.` });
                          setToolbarMenu(null);
                        }}
                        className="flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12.5px] text-muted transition-colors hover:bg-surface-2 hover:text-ink"
                      >
                        <FolderOpen size={13} className="shrink-0 text-accent" />
                        <span className="truncate">{l.name}</span>
                      </button>
                    ))}
                    <div className="my-1 h-px bg-line" />
                  </>
                ) : null}
                <button
                  type="button"
                  onClick={() => openModal("layouts")}
                  className="flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12.5px] font-medium text-ink transition-colors hover:bg-surface-2"
                >
                  <Save size={13} className="text-muted" />
                  {savedLayouts.length > 0 ? "Manage saved layouts…" : "Save current layout…"}
                </button>
              </div>
            ) : null}
          </div>

          <div ref={typeMenuRef} className="relative">
            <button
              type="button"
              title="Chart type"
              aria-label="Chart type"
              aria-haspopup="menu"
              aria-expanded={toolbarMenu === "chartType"}
              onClick={() => setToolbarMenu((m) => (m === "chartType" ? null : "chartType"))}
              className={cls(ICON_BTN, toolbarMenu === "chartType" && "bg-surface-2 text-ink")}
            >
              <ChartTypeIcon size={17} />
            </button>
            {toolbarMenu === "chartType" ? (
              <div role="menu" className={cls(POP_MENU, "right-0 top-full mt-1.5 w-[196px]")}>
                {CHART_TYPES.map(({ value, label, icon: Icon }) => (
                  <button
                    key={value}
                    type="button"
                    role="menuitemradio"
                    aria-checked={chartType === value}
                    onClick={() => {
                      useChart.getState().updateAppearance({ chartType: value });
                      setToolbarMenu(null);
                    }}
                    className={cls(
                      "flex w-full cursor-pointer items-center gap-2.5 rounded-md px-2 py-2 text-left text-[13px] transition-colors",
                      chartType === value ? "bg-[var(--chart-active)] font-medium text-ink" : "text-muted hover:bg-surface-2 hover:text-ink",
                    )}
                  >
                    <Icon size={15} className={chartType === value ? "text-accent" : "text-muted"} />
                    {label}
                    {chartType === value ? <Check size={13} className="ml-auto text-accent" /> : null}
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          <button type="button" title="Chart snapshot (PNG download)" aria-label="Chart snapshot" onClick={() => void handleSnapshot()} className={ICON_BTN}>
            <Camera size={17} />
          </button>
          <button type="button" title="Chart settings & appearance" aria-label="Chart settings" onClick={() => openModal("appearance")} className={ICON_BTN}>
            <Settings2 size={17} />
          </button>
          <button
            type="button"
            title={isFullscreen ? "Exit fullscreen" : "Fullscreen"}
            aria-label={isFullscreen ? "Exit fullscreen" : "Fullscreen"}
            onClick={toggleFullscreen}
            className={ICON_BTN}
          >
            {isFullscreen ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
          </button>
        </div>

        <span className="mx-1 hidden h-5 w-px shrink-0 bg-line lg:block" />

        {/* Panels & keyboard help (undo/redo live in the drawing rail and mobile bar) */}
        <div className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            title={panelOpen ? "Hide side panel (H)" : "Show side panel (H)"}
            aria-label={panelOpen ? "Hide side panel" : "Show side panel"}
            aria-pressed={panelOpen}
            onClick={() => setPanelOpen((v) => !v)}
            className={cls(ICON_BTN, panelOpen && "bg-surface-2 text-ink")}
          >
            {panelOpen ? <PanelRightClose size={17} /> : <PanelRight size={17} />}
          </button>
          <button
            type="button"
            title="Keyboard shortcuts (?)"
            aria-label="Keyboard shortcuts"
            onClick={() => openModal("shortcuts")}
            className={ICON_BTN}
          >
            <Keyboard size={17} />
          </button>
        </div>
      </div>

      {/* ------------------------------------------------------------------ */}
      {/* Workspace body: rail + charts + dock + right rail                   */}
      {/* ------------------------------------------------------------------ */}
      <div className="flex min-h-0 flex-1">
        {/* Left drawing toolbar: cursor group, favourites, grouped tool flyouts and management */}
        <DrawingToolbar
          slotKey={slotKey}
          replayOn={replayOn}
          selectedIds={selectedDrawingIds}
          onSelectDrawings={setSelectedDrawingIds}
          onOpenObjects={() => {
            setPanelOpen(true);
            setPanelTab("objects");
          }}
          onClearAll={() => {
            const count = (useChart.getState().drawings[slotKey] ?? []).length;
            if (count === 0) return;
            if (window.confirm(`Remove all ${count} drawings from this chart? You can undo with Ctrl+Z or the Undo button.`)) {
              useChart.getState().clearContextDrawings(slotKey);
              setSelectedDrawingIds([]);
            }
          }}
        />

        {/* Chart column */}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div className="relative min-h-0 min-w-0 flex-1 overflow-hidden">
            <div className={cls("grid h-full w-full", layout > 1 && "gap-px overflow-y-auto bg-line", GRID_CLASS[layout])}>
              {visibleSlots.map((slot, i) => {
                const key = `${i}-${slot.provider}-${slot.symbol}-${slot.timeframe}`;
                return (
                  <div key={key} className="min-h-0 min-w-0 bg-surface">
                    <ChartPane
                      slot={slot}
                      paneIndex={i}
                      isActive={i === activeSlot}
                      onActivate={() => {
                        if (i !== activeSlot) useChart.getState().setActiveSlot(i);
                      }}
                      selectedDrawingIds={selectedDrawingIds}
                      onSelectDrawings={(ids) => {
                        setSelectedDrawingIds(ids);
                        if (ids.length > 0) setPanelTab("objects");
                      }}
                      replayIndex={replayOn && i === activeSlot ? replayIdx : 0}
                      activeRing={layout > 1}
                    />
                  </div>
                );
              })}
            </div>

            {/* Floating bar replay control bar (SLK style) */}
            {replayOn ? (
              <div
                role="toolbar"
                aria-label="Bar replay controls"
                className="absolute bottom-3 left-1/2 z-40 flex w-max max-w-[calc(100%-16px)] -translate-x-1/2 flex-wrap items-center justify-center gap-1.5 rounded-[10px] border border-line bg-surface px-2 py-1.5 shadow-[0_10px_30px_-10px_rgba(0,0,0,0.4)] sm:px-3 md:bottom-2.5"
              >
                <span className="hidden items-center gap-1.5 whitespace-nowrap px-1 text-[11px] font-semibold uppercase tracking-wide text-accent sm:flex">
                  <History size={13} /> Replay
                </span>
                <div className="flex items-center gap-0.5">
                  <button
                    type="button"
                    title="Restart replay window (last 90 bars)"
                    aria-label="Restart replay window"
                    onClick={() => {
                      setPlaying(false);
                      setReplayIdx(Math.max(2, nActive - 90));
                    }}
                    className="focus-ring flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-muted transition-colors hover:bg-surface-2 hover:text-ink"
                  >
                    <SkipBack size={14} />
                  </button>
                  <button
                    type="button"
                    title="Step back one bar"
                    aria-label="Step back one bar"
                    disabled={rIdx <= 1}
                    onClick={() => stepReplay(-1)}
                    className="focus-ring flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-muted transition-colors hover:bg-surface-2 hover:text-ink disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <button
                    type="button"
                    title={playing ? "Pause replay" : "Play replay"}
                    aria-label={playing ? "Pause replay" : "Play replay"}
                    disabled={nActive < 2}
                    onClick={togglePlay}
                    className="focus-ring flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-ink transition-colors hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    {playing ? <Pause size={16} /> : <Play size={16} />}
                  </button>
                  <button
                    type="button"
                    title="Step forward one bar"
                    aria-label="Step forward one bar"
                    disabled={rIdx >= nActive}
                    onClick={() => stepReplay(1)}
                    className="focus-ring flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-muted transition-colors hover:bg-surface-2 hover:text-ink disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    <ChevronRight size={16} />
                  </button>
                  <button
                    type="button"
                    title="Jump to latest bar"
                    aria-label="Jump to latest bar"
                    disabled={rIdx >= nActive}
                    onClick={() => {
                      setPlaying(false);
                      setReplayIdx(nActive);
                    }}
                    className="focus-ring flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-muted transition-colors hover:bg-surface-2 hover:text-ink disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    <SkipForward size={14} />
                  </button>
                </div>

                <input
                  type="range"
                  className="slk-range h-1 min-w-[110px] flex-1 cursor-pointer sm:w-[150px] sm:flex-none"
                  min={2}
                  max={Math.max(2, nActive)}
                  value={rIdx}
                  step={1}
                  onChange={(e) => {
                    setPlaying(false);
                    setReplayIdx(Number(e.target.value));
                  }}
                  aria-label="Replay bar position"
                  title={rBar ? `Bar ${rIdx} / ${nActive} · ${fmtDateTime(rBar.time * 1000)} · close ${fmtPrice(rBar.close)}` : `Bar ${rIdx} / ${nActive}`}
                />

                <span className="inline-flex w-[62px] shrink-0">
                  <Select
                    aria-label="Replay speed"
                    value={String(replaySpeed)}
                    onChange={(e) => setReplaySpeed(Number(e.target.value))}
                    className="h-7 w-full rounded-md px-1.5 pr-5 text-[11px]"
                  >
                    <option value="0.5">0.5×</option>
                    <option value="1">1×</option>
                    <option value="2">2×</option>
                    <option value="4">4×</option>
                    <option value="8">8×</option>
                  </Select>
                </span>
                <span className="whitespace-nowrap px-1 text-[11.5px] font-medium text-muted">{timeframeLabel(active.timeframe)}</span>
                <span className="tabular hidden whitespace-nowrap text-[11px] text-muted lg:inline">
                  Bar <span className="font-semibold text-ink">{nActive > 0 ? rIdx : 0}</span> / {nActive}
                  {rBar ? ` · ${fmtDateTime(rBar.time * 1000)} · C ${fmtPrice(rBar.close)}` : ""}
                </span>

                <button
                  type="button"
                  title="Exit replay mode"
                  aria-label="Exit replay mode"
                  onClick={exitReplay}
                  className="focus-ring ml-0.5 flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-muted transition-colors hover:bg-surface-2 hover:text-ink"
                >
                  <X size={15} />
                </button>
              </div>
            ) : null}
          </div>

          {/* Mobile floating-style bottom toolbar (docked row below the chart like the reference) */}
          {!replayOn ? (
            <div className="flex h-12 shrink-0 items-center justify-between gap-1 border-t border-line bg-surface px-1.5 md:hidden">
              <button
                type="button"
                onClick={() => openModal("symbols")}
                title="Change symbol"
                className="focus-ring flex min-w-0 max-w-[108px] flex-col items-start rounded-md px-1.5 py-1 text-left"
              >
                <span className="text-[9px] font-semibold uppercase tracking-wider text-faint">Symbol</span>
                <span className="flex max-w-full items-center gap-1 text-[13px] font-semibold leading-tight text-ink">
                  <span className="truncate">{display}</span>
                  <ChevronDown size={12} className="shrink-0 text-muted" />
                </span>
              </button>

              <div ref={mobileTfRef} className="relative shrink-0">
                <button
                  type="button"
                  aria-label="Timeframe"
                  aria-haspopup="menu"
                  aria-expanded={mobileMenu === "tf"}
                  onClick={() => setMobileMenu((m) => (m === "tf" ? null : "tf"))}
                  className="focus-ring flex flex-col items-start rounded-md px-1.5 py-1 text-left"
                >
                  <span className="text-[9px] font-semibold uppercase tracking-wider text-faint">TF</span>
                  <span className="flex items-center gap-1 text-[13px] font-semibold leading-tight text-ink">
                    {timeframeLabel(active.timeframe)}
                    <ChevronDown size={12} className="text-muted" />
                  </span>
                </button>
                {mobileMenu === "tf" ? (
                  <div role="menu" className={cls(POP_MENU, "bottom-[calc(100%+10px)] left-0 w-[204px] p-2")}>
                    <p className="px-1 pb-1.5 text-[10.5px] font-semibold uppercase tracking-wide text-faint">Timeframes</p>
                    <div className="grid grid-cols-3 gap-1">
                      {TIMEFRAMES.map((tf) => (
                        <button
                          key={tf.id}
                          type="button"
                          role="menuitemradio"
                          aria-checked={active.timeframe === tf.id}
                          onClick={() => setSlotTimeframe(tf.id)}
                          className={cls(
                            "focus-ring h-9 cursor-pointer rounded-md text-[12.5px] font-semibold transition-colors",
                            active.timeframe === tf.id ? "bg-[var(--chart-active)] text-ink" : "text-muted hover:bg-surface-2 hover:text-ink",
                          )}
                        >
                          {tf.label}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>

              <div className="flex shrink-0 items-center gap-0.5">
                <div ref={mobileToolsRef} className="relative">
                  <button
                    type="button"
                    title="Drawing tools"
                    aria-label="Drawing tools"
                    aria-haspopup="menu"
                    aria-expanded={mobileMenu === "tools"}
                    onClick={() => setMobileMenu((m) => (m === "tools" ? null : "tools"))}
                    className={cls(ICON_BTN, "h-10 w-10", mobileMenu === "tools" && "bg-surface-2 text-ink")}
                  >
                    <ActiveToolIcon size={18} />
                  </button>
                  {mobileMenu === "tools" ? (
                    <div role="menu" className={cls(POP_MENU, "bottom-[calc(100%+10px)] left-1/2 -translate-x-1/2 p-0")}>
                      <MobileDrawingMenu replayOn={replayOn} onClose={() => setMobileMenu(null)} />
                    </div>
                  ) : null}
                </div>

                <button
                  type="button"
                  title="Undo drawing change"
                  aria-label="Undo drawing change"
                  disabled={!canUndo}
                  onClick={() => useChart.getState().undoDrawings()}
                  className={cls(ICON_BTN, "h-10 w-10")}
                >
                  <Undo2 size={17} />
                </button>
                <button
                  type="button"
                  title="Redo drawing change"
                  aria-label="Redo drawing change"
                  disabled={!canRedo}
                  onClick={() => useChart.getState().redoDrawings()}
                  className={cls(ICON_BTN, "h-10 w-10")}
                >
                  <Redo2 size={17} />
                </button>
                <button
                  type="button"
                  title={panelOpen ? "Hide side panel" : "Show side panel"}
                  aria-label={panelOpen ? "Hide side panel" : "Show side panel"}
                  aria-pressed={panelOpen}
                  onClick={() => setPanelOpen((v) => !v)}
                  className={cls(ICON_BTN, "h-10 w-10", panelOpen && "bg-surface-2 text-ink")}
                >
                  <PanelRight size={18} />
                </button>

                <div ref={mobileMoreRef} className="relative">
                  <button
                    type="button"
                    title="More actions"
                    aria-label="More actions"
                    aria-haspopup="menu"
                    aria-expanded={mobileMenu === "more"}
                    onClick={() => setMobileMenu((m) => (m === "more" ? null : "more"))}
                    className={cls(ICON_BTN, "h-10 w-10", mobileMenu === "more" && "bg-surface-2 text-ink")}
                  >
                    <Ellipsis size={19} />
                  </button>
                  {mobileMenu === "more" ? (
                    <div role="menu" className={cls(POP_MENU, "bottom-[calc(100%+10px)] right-0 max-h-[70vh] w-[236px] overflow-y-auto")}>
                      {(
                        [
                          { label: "Indicators", icon: SlidersHorizontal, onSelect: () => openModal("indicators") },
                          { label: replayOn ? "Exit bar replay" : "Bar replay", icon: History, onSelect: () => (replayOn ? exitReplay() : startReplay()) },
                          { label: "Save layout", icon: Save, onSelect: () => openModal("layouts") },
                          { label: "Chart snapshot", icon: Camera, onSelect: () => void handleSnapshot() },
                          { label: "Chart settings", icon: Settings2, onSelect: () => openModal("appearance") },
                          { label: "Structure overlays", icon: Layers, onSelect: () => openModal("smc") },
                          {
                            label: panelOpen ? "Hide side panel" : "Show side panel",
                            icon: PanelRight,
                            onSelect: () => {
                              setPanelOpen((v) => !v);
                              setMobileMenu(null);
                            },
                          },
                          { label: "Keyboard shortcuts", icon: Keyboard, onSelect: () => openModal("shortcuts") },
                          { label: isFullscreen ? "Exit fullscreen" : "Fullscreen", icon: isFullscreen ? Minimize2 : Maximize2, onSelect: toggleFullscreen },
                          {
                            label: theme === "dark" ? "Light theme" : "Dark theme",
                            icon: theme === "dark" ? Sun : MoonIcon,
                            onSelect: () => {
                              setTheme(theme === "dark" ? "light" : "dark");
                              setMobileMenu(null);
                            },
                          },
                          {
                            label: "AI analyst",
                            icon: Sparkles,
                            onSelect: () => {
                              setPanelTab("ai");
                              setPanelOpen(true);
                              setMobileMenu(null);
                            },
                          },
                        ] as Array<{ label: string; icon: LucideIcon; onSelect: () => void }>
                      ).map((item) => {
                        const Icon = item.icon;
                        return (
                          <button
                            key={item.label}
                            type="button"
                            role="menuitem"
                            onClick={item.onSelect}
                            className="flex w-full cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-[13px] text-muted transition-colors hover:bg-surface-2 hover:text-ink"
                          >
                            <Icon size={15} className="shrink-0" />
                            {item.label}
                          </button>
                        );
                      })}
                      <div className="my-1 h-px bg-line" />
                      <Link
                        href="/dashboard"
                        onClick={() => setMobileMenu(null)}
                        role="menuitem"
                        className="flex items-center justify-between rounded-md px-2.5 py-2 text-[13px] text-muted transition-colors hover:bg-surface-2 hover:text-ink"
                      >
                        Vantick workspace <ArrowUpRight size={13} />
                      </Link>
                    </div>
                  ) : null}
                </div>
              </div>
            </div>
          ) : null}
        </div>

        {/* Mobile / tablet drawer backdrop */}
        {panelOpen ? <div className="fixed inset-0 z-40 bg-black/45 lg:hidden" onClick={() => setPanelOpen(false)} aria-hidden="true" /> : null}

        {/* Dock: overlay drawer below lg, docked 316px column on desktop */}
        {panelOpen ? (
          <ChartSidePanel
            slot={active}
            candles={visibleCandles}
            marketData={activeQuery.data}
            selectedDrawingIds={selectedDrawingIds}
            onSelectDrawings={setSelectedDrawingIds}
            tab={panelTab}
            onTab={setPanelTab}
            onClose={() => setPanelOpen(false)}
            onSelectInstrument={selectInstrument}
            className="fixed inset-y-0 right-0 z-50 w-[min(92vw,320px)] shadow-[var(--c-shadow)] lg:static lg:inset-auto lg:z-auto lg:w-[316px] lg:shrink-0 lg:shadow-none"
          />
        ) : null}

        {/* Right icon rail (40px) */}
        <aside className="hidden w-10 shrink-0 flex-col items-center gap-1 border-l border-line bg-surface py-1.5 lg:flex" aria-label="Chart panels">
          {PANEL_TABS.map((t) => {
            const Icon = t.icon;
            const activeTab = panelOpen && panelTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                title={t.label}
                aria-label={t.label}
                aria-pressed={activeTab}
                onClick={() => togglePanelTab(t.id)}
                className={cls(
                  "focus-ring relative flex h-9 w-9 cursor-pointer items-center justify-center rounded-md transition-colors",
                  activeTab ? "bg-[var(--chart-active)] text-ink" : "text-muted hover:bg-surface-2 hover:text-ink",
                )}
              >
                <Icon size={17} />
                {t.id === "alerts" && recentAlerts > 0 ? (
                  <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-down" aria-hidden="true" />
                ) : null}
              </button>
            );
          })}
        </aside>
      </div>

      {/* ------------------------------------------------------------------ */}
      {/* Modals                                                              */}
      {/* ------------------------------------------------------------------ */}
      <InstrumentPickerModal open={modal === "symbols"} onClose={() => setModal(null)} current={active} onSelect={selectInstrument} />
      <InstrumentPickerModal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        current={null}
        title="Add symbol to watchlist"
        subtitle="Pick a market to add to your active watchlist. It will appear in the watchlist dock with live quotes."
        onSelect={addSymbolToWatchlist}
      />
      <Modal open={modal === "indicators"} onClose={() => setModal(null)} title="Indicators" subtitle="Overlays draw on the price pane; oscillators get their own pane below." size="lg">
        <IndicatorManager />
      </Modal>
      <SmcModal open={modal === "smc"} onClose={() => setModal(null)} />
      <AppearanceModal open={modal === "appearance"} onClose={() => setModal(null)} onOpenSmc={() => setModal("smc")} />
      <LayoutsModal open={modal === "layouts"} onClose={() => setModal(null)} />
      <ShortcutsModal open={modal === "shortcuts"} onClose={() => setModal(null)} />
    </div>
  );
}

// Small inline moon so we do not clash with the Sun/Moon imports used in the mobile menu.
function MoonIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
    </svg>
  );
}

// ---------------------------------------------------------------------------
// SMC overlay settings
// ---------------------------------------------------------------------------

type SmcToggleKey =
  | "swings"
  | "labels"
  | "events"
  | "internalStructure"
  | "fvg"
  | "fvgMidpoint"
  | "orderBlocks"
  | "mitigationBlocks"
  | "supplyDemand"
  | "liquidityVoids"
  | "liquidity"
  | "displacement"
  | "inducement"
  | "dealingRange"
  | "ote"
  | "killZones"
  | "openingRanges"
  | "previousLevels"
  | "sessionLevels";

const SMC_TOGGLE_GROUPS: Array<{ title: string; items: Array<{ key: SmcToggleKey; label: string; description: string }> }> = [
  {
    title: "Structure",
    items: [
      { key: "swings", label: "External swing points", description: "Causal confirmed pivots (swing length setting), drawn as HH / HL / LH / LL markers." },
      { key: "labels", label: "Labels", description: "Text labels and tags across the overlay (swing labels, zone names, level prices)." },
      { key: "events", label: "BOS & CHoCH", description: "Close-based Break of Structure and Change of Character against confirmed external swings." },
      { key: "internalStructure", label: "Internal structure", description: "Minor swings and internal BOS / CHoCH from the internal swing length setting." },
    ],
  },
  {
    title: "Zones & imbalances",
    items: [
      { key: "fvg", label: "Fair value gaps", description: "Active and partially mitigated three-candle imbalances, including inverse FVGs after a close-through." },
      { key: "fvgMidpoint", label: "FVG midpoint (consequent encroachment)", description: "50% level of each drawn gap — the level price often reacts to on rebalance." },
      { key: "orderBlocks", label: "Order blocks & breakers", description: "Last opposing candle before a break plus failed blocks that flip into breakers (with retest counts)." },
      { key: "mitigationBlocks", label: "Mitigation block tags", description: "Tag mitigated order blocks that subsequently produced a break in their own direction." },
      { key: "supplyDemand", label: "Supply & demand zones", description: "Opposing candle before a displacement candle, independent of a structural break." },
      { key: "liquidityVoids", label: "Liquidity voids", description: "Gaps whose height is at least the void ATR multiple — large displacement imbalances." },
      { key: "liquidity", label: "Liquidity pools & sweeps", description: "Buy-side / sell-side swing liquidity, equal-high/low clusters and recent wick sweeps." },
    ],
  },
  {
    title: "ICT concepts",
    items: [
      { key: "displacement", label: "Displacement candles", description: "Candles whose body is at least the displacement ATR multiple of the prior ATR(14)." },
      { key: "inducement", label: "Inducement", description: "Minor internal liquidity swept before price reaches an order block." },
      { key: "dealingRange", label: "Dealing range (premium / discount)", description: "Shaded premium and discount zones around equilibrium for the lookback dealing range." },
      { key: "ote", label: "OTE zone", description: "62–79% optimal trade entry band of the dealing range in the direction of the last external break." },
    ],
  },
  {
    title: "Sessions & previous periods",
    items: [
      { key: "killZones", label: "Kill zones", description: "Asia, London, NY AM and NY PM session bands with session highs and lows." },
      { key: "openingRanges", label: "Opening ranges", description: "High/low of the first bars of each session day (window configured below)." },
      { key: "previousLevels", label: "Previous day / week / month levels", description: "PDH/PDL, PWH/PWL and PMH/PML projected across the current period." },
      { key: "sessionLevels", label: "Previous session highs / lows", description: "Last completed kill-zone session high and low for each session." },
    ],
  },
];

function SmcModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const smc = useChart((s) => s.smc);
  const update = useChart((s) => s.updateSmc);
  const reset = useChart((s) => s.resetSmc);
  const theme = usePreferences((s) => s.theme);
  const pal = getChartPalette(theme);

  const setOption = (key: keyof typeof smc.options, value: number | string) => update({ options: { ...smc.options, [key]: value } });
  const toggleTimeframe = (tf: Timeframe) => {
    const next = smc.timeframes.includes(tf) ? smc.timeframes.filter((t) => t !== tf) : [...smc.timeframes, tf];
    update({ timeframes: next });
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Smart-money structure overlays"
      subtitle="Deterministic, causal calculations from the loaded candles — no AI involved. Settings apply to every chart slot and persist in this browser."
      size="lg"
    >
      <div className="space-y-5">
        {SMC_TOGGLE_GROUPS.map((group) => (
          <section key={group.title} className="space-y-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-faint">{group.title}</p>
            {group.items.map((item) => (
              <Toggle key={item.key} checked={Boolean(smc[item.key])} onChange={(v) => update({ [item.key]: v })} label={item.label} description={item.description} />
            ))}
          </section>
        ))}

        <section className="space-y-3 border-t border-line pt-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-faint">Detection options</p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <SmcNumberField label="External swing length" hint="Bars on each side of a confirmed external pivot." value={smc.options.swingLength} min={1} max={50} step={1} onCommit={(v) => setOption("swingLength", v)} />
            <SmcNumberField label="Internal swing length" hint="Shorter pivot length for internal structure." value={smc.options.internalSwingLength} min={1} max={25} step={1} onCommit={(v) => setOption("internalSwingLength", v)} />
            <SmcNumberField label="Equal high/low tolerance (%)" hint="Relative price difference that still counts as equal." value={smc.options.equalTolerancePct} min={0} max={5} step={0.05} onCommit={(v) => setOption("equalTolerancePct", v)} />
            <SmcNumberField label="Dealing range lookback (bars)" hint="Window used for premium / discount and OTE." value={smc.options.rangeLookback} min={5} max={1000} step={10} onCommit={(v) => setOption("rangeLookback", v)} />
            <SmcNumberField label="Displacement (× ATR 14)" hint="Minimum candle body relative to the prior ATR(14)." value={smc.options.displacementAtr} min={0.2} max={10} step={0.1} onCommit={(v) => setOption("displacementAtr", v)} />
            <SmcNumberField label="Liquidity void (× ATR 14)" hint="Minimum gap height relative to the prior ATR(14)." value={smc.options.voidAtrMultiple} min={0.5} max={20} step={0.25} onCommit={(v) => setOption("voidAtrMultiple", v)} />
            <SmcNumberField label="Opening range (minutes)" hint="Window from the session day open; bars longer than the window are skipped." value={smc.options.openingRangeMinutes} min={5} max={240} step={5} onCommit={(v) => setOption("openingRangeMinutes", v)} />
            <SmcNumberField label="Historical depth (bars)" hint="Only draw entities formed within the last N bars. 0 = all loaded bars." value={smc.options.historicalDepth} min={0} max={5000} step={25} onCommit={(v) => setOption("historicalDepth", v)} />
          </div>
          <Field label="Session timezone" hint="Used for kill zones, sessions, opening ranges and previous-period boundaries.">
            <Select value={smc.options.sessionTimezone} onChange={(e) => setOption("sessionTimezone", e.target.value)}>
              {SMC_TIMEZONES.map((z) => (
                <option key={z.value} value={z.value}>{z.label}</option>
              ))}
            </Select>
          </Field>
        </section>

        <section className="space-y-3 border-t border-line pt-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-faint">Timeframe filter</p>
            <button
              type="button"
              onClick={() => update({ timeframes: [] })}
              disabled={smc.timeframes.length === 0}
              className="focus-ring rounded-md border border-line px-2 py-1 text-[11px] font-medium text-muted transition-colors hover:bg-surface-2 hover:text-ink disabled:cursor-default disabled:opacity-50"
            >
              All timeframes
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Timeframes where structure overlays are shown">
            {TIMEFRAMES.map((tf) => {
              const active = smc.timeframes.length === 0 || smc.timeframes.includes(tf.id);
              return (
                <button
                  key={tf.id}
                  type="button"
                  aria-pressed={smc.timeframes.includes(tf.id)}
                  onClick={() => toggleTimeframe(tf.id)}
                  className={cls(
                    "focus-ring rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors",
                    active ? "border-accent/50 bg-accent/10 text-ink" : "border-line bg-surface text-faint hover:text-ink",
                  )}
                >
                  {tf.label}
                </button>
              );
            })}
          </div>
          <p className="text-[11px] leading-relaxed text-muted">
            {smc.timeframes.length === 0
              ? "Overlays show on every timeframe. Selecting one or more timeframes limits overlays and the structure dock panel to those charts."
              : `Overlays are limited to: ${smc.timeframes.join(", ")}. Charts on other timeframes hide the overlay and the structure dock shows a filter notice.`}
          </p>
        </section>

        <section className="space-y-3 border-t border-line pt-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-faint">Colours</p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <ThemeColorField label="Bullish zones & structure" value={smc.colors.bullish} fallback={pal.up} onChange={(v) => update({ colors: { ...smc.colors, bullish: v } })} />
            <ThemeColorField label="Bearish zones & structure" value={smc.colors.bearish} fallback={pal.down} onChange={(v) => update({ colors: { ...smc.colors, bearish: v } })} />
            <ThemeColorField label="Liquidity & warn accents" value={smc.colors.zone} fallback={pal.warn} onChange={(v) => update({ colors: { ...smc.colors, zone: v } })} />
            <ThemeColorField label="Neutral levels" value={smc.colors.neutral} fallback={pal.muted} onChange={(v) => update({ colors: { ...smc.colors, neutral: v } })} />
          </div>
        </section>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-line bg-surface-2/60 px-3 py-2.5">
          <p className="min-w-0 flex-1 text-[11px] leading-relaxed text-muted">
            Structure is computed independently for each chart slot by the same engine that feeds the Scanner, Intelligence page, alerts and AI context. Pivots confirm
            swingLength bars later and breaks only count on candle closes — treat overlays as context, not signals.
          </p>
          <Button variant="secondary" size="sm" onClick={reset}>Reset structure settings</Button>
        </div>
      </div>
    </Modal>
  );
}

function SmcNumberField({
  label,
  hint,
  value,
  min,
  max,
  step,
  onCommit,
}: {
  label: string;
  hint?: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onCommit: (value: number) => void;
}) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);
  function commit() {
    const n = Number(draft);
    if (draft.trim() === "" || !Number.isFinite(n)) {
      setDraft(String(value));
      return;
    }
    const clamped = Math.min(max, Math.max(min, n));
    setDraft(String(clamped));
    if (clamped !== value) onCommit(clamped);
  }
  return (
    <Field label={label} hint={hint}>
      <Input
        type="number"
        inputMode="decimal"
        min={min}
        max={max}
        step={step}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            commit();
          }
        }}
      />
    </Field>
  );
}

// ---------------------------------------------------------------------------
// Appearance
// ---------------------------------------------------------------------------

function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <Field label={label}>
      <div className="flex items-center gap-2">
        <input type="color" value={value} onChange={(e) => onChange(e.target.value)} className="h-8 w-10 cursor-pointer rounded-lg border border-line bg-surface p-1" aria-label={`${label} colour`} />
        <Input value={value} onChange={(e) => onChange(e.target.value)} className="h-8 font-mono text-xs" aria-label={`${label} value`} />
      </div>
    </Field>
  );
}

/** Colour field whose empty value follows the active theme palette. */
function ThemeColorField({
  label,
  value,
  fallback,
  onChange,
}: {
  label: string;
  value: string;
  fallback: string;
  onChange: (v: string) => void;
}) {
  const active = value.trim() !== "";
  return (
    <Field label={label}>
      <div className="flex items-center gap-2">
        <input
          type="color"
          value={active ? value : fallback}
          onChange={(e) => onChange(e.target.value)}
          className="h-8 w-10 shrink-0 cursor-pointer rounded-lg border border-line bg-surface p-1"
          aria-label={`${label} colour`}
        />
        <Input
          value={active ? value : fallback}
          onChange={(e) => onChange(e.target.value)}
          className="h-8 font-mono text-xs"
          aria-label={`${label} value`}
        />
        <button
          type="button"
          title={active ? "Follow the active theme colour" : "Following the active theme colour"}
          aria-label={`Use theme colour for ${label}`}
          disabled={!active}
          onClick={() => onChange("")}
          className="focus-ring h-8 shrink-0 rounded-md border border-line px-2 text-[11px] font-medium text-muted transition-colors hover:bg-surface-2 hover:text-ink disabled:cursor-default disabled:opacity-50 disabled:hover:bg-transparent"
        >
          Theme
        </button>
      </div>
    </Field>
  );
}

type AppearanceTab = "chart" | "appearance" | "scales" | "time";

function AppearanceModal({ open, onClose, onOpenSmc }: { open: boolean; onClose: () => void; onOpenSmc: () => void }) {
  const appearance = useChart((s) => s.appearance);
  const update = useChart((s) => s.updateAppearance);
  const reset = useChart((s) => s.resetAppearance);
  const autoScale = useChart((s) => s.autoScale);
  const setAutoScale = useChart((s) => s.setAutoScale);
  const priceScaleLocked = useChart((s) => s.priceScaleLocked);
  const setPriceScaleLocked = useChart((s) => s.setPriceScaleLocked);
  const theme = usePreferences((s) => s.theme);
  const pal = getChartPalette(theme);
  const [tab, setTab] = useState<AppearanceTab>("chart");

  const type = appearance.chartType;
  const isCandle = type === "candles" || type === "hollow" || type === "heikinAshi" || type === "renko";
  const isBars = type === "bars";
  const isBaseline = type === "baseline";
  const isLine = type === "line" || type === "area";
  const showWick = type === "candles" || type === "hollow" || type === "heikinAshi";
  const showBorder = type === "candles" || type === "heikinAshi" || type === "renko";
  const showAreaFill = type === "area";
  const showBodyColors = isCandle || isBars || isBaseline;
  const showBorderColors = showBorder || type === "hollow";
  const bodyUpLabel = isBaseline ? "Bullish colour" : type === "heikinAshi" ? "Up HA candles" : isBars ? "Up bars" : type === "hollow" ? "Up outline" : "Up candles";
  const bodyDownLabel = isBaseline ? "Bearish colour" : type === "heikinAshi" ? "Down HA candles" : isBars ? "Down bars" : "Down candles";

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Chart settings"
      subtitle="Appearance and scale options apply to every chart slot and are stored per browser."
      size="lg"
      footer={
        <>
          <Button
            variant="ghost"
            icon={<Layers size={14} />}
            onClick={() => {
              onClose();
              onOpenSmc();
            }}
          >
            Structure overlays
          </Button>
          <div className="flex-1" />
          <Button
            variant="ghost"
            icon={<RotateCcw size={14} />}
            onClick={() => {
              reset();
              setAutoScale(true);
              setPriceScaleLocked(false);
            }}
          >
            Reset defaults
          </Button>
          <Button variant="primary" onClick={onClose}>
            Done
          </Button>
        </>
      }
    >
      <Segmented<AppearanceTab>
        className="mb-4"
        value={tab}
        onChange={setTab}
        options={[
          { value: "chart", label: "Chart" },
          { value: "appearance", label: "Appearance" },
          { value: "scales", label: "Scales" },
          { value: "time", label: "Time" },
        ]}
      />

      {tab === "chart" ? (
        <div className="space-y-4">
          <Field label="Chart type">
            <Select value={type} onChange={(e) => update({ chartType: e.target.value as ChartType })}>
              {CHART_TYPES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </Select>
          </Field>
          <p className="text-[11px] leading-relaxed text-muted">
            {type === "heikinAshi"
              ? "Heikin Ashi averages each candle with the prior HA open/close to smooth trends."
              : type === "hollow"
                ? "Hollow candles draw up candles as outlines and fill down candles."
                : type === "renko"
                  ? "Renko builds wick-less bricks from close moves of one ATR(14)-derived brick size."
                  : "Candle, bar and line styles can be customised below."}
          </p>

          {showBodyColors ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <ColorField label={bodyUpLabel} value={appearance.upColor} onChange={(v) => update({ upColor: v })} />
              <ColorField label={bodyDownLabel} value={appearance.downColor} onChange={(v) => update({ downColor: v })} />
              {showWick ? (
                <>
                  <ColorField label="Up wicks" value={appearance.wickUpColor} onChange={(v) => update({ wickUpColor: v })} />
                  <ColorField label="Down wicks" value={appearance.wickDownColor} onChange={(v) => update({ wickDownColor: v })} />
                </>
              ) : null}
            </div>
          ) : null}

          {showBorderColors ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <ColorField label="Border up" value={appearance.borderUpColor} onChange={(v) => update({ borderUpColor: v })} />
              <ColorField label="Border down" value={appearance.borderDownColor} onChange={(v) => update({ borderDownColor: v })} />
            </div>
          ) : null}

          {(showWick || showBorder) && type !== "renko" ? (
            <div className="space-y-3 border-t border-line pt-3">
              {showWick ? (
                <Toggle checked={appearance.wickVisible} onChange={(v) => update({ wickVisible: v })} label="Show wicks" description="Draw high/low wicks on candle bodies." />
              ) : null}
              {showBorder ? (
                <Toggle checked={appearance.candleBorder} onChange={(v) => update({ candleBorder: v })} label="Candle body borders" description="Outline candle bodies with the border colours." />
              ) : null}
            </div>
          ) : null}

          {isLine ? (
            <div className="grid grid-cols-1 gap-3 border-t border-line pt-3 sm:grid-cols-2">
              <ColorField label="Line colour" value={appearance.lineColor} onChange={(v) => update({ lineColor: v })} />
              {showAreaFill ? (
                <>
                  <Field label="Area top / fill">
                    <Input value={appearance.areaTopColor} onChange={(e) => update({ areaTopColor: e.target.value })} className="h-8 font-mono text-xs" aria-label="Area top fill colour" />
                  </Field>
                  <Field label="Area bottom / fade">
                    <Input value={appearance.areaBottomColor} onChange={(e) => update({ areaBottomColor: e.target.value })} className="h-8 font-mono text-xs" aria-label="Area bottom fill colour" />
                  </Field>
                </>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {tab === "appearance" ? (
        <div className="space-y-4">
          <div className="rounded-[10px] border border-line bg-surface-2/50 p-3">
            <Toggle
              checked={appearance.backgroundColor !== ""}
              onChange={(v) => update({ backgroundColor: v ? (theme === "dark" ? "#0d1117" : "#ffffff") : "" })}
              label="Custom chart background"
              description={`Off follows the ${theme} theme canvas (${pal.bg}).`}
            />
            {appearance.backgroundColor !== "" ? (
              <div className="mt-3">
                <ColorField label="Background colour" value={appearance.backgroundColor} onChange={(v) => update({ backgroundColor: v })} />
              </div>
            ) : null}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <ThemeColorField label="Horizontal grid colour" value={appearance.gridHorizontalColor} fallback={pal.grid} onChange={(v) => update({ gridHorizontalColor: v })} />
            <ThemeColorField label="Vertical grid colour" value={appearance.gridVerticalColor} fallback={pal.grid} onChange={(v) => update({ gridVerticalColor: v })} />
          </div>
          <div className="space-y-3 border-t border-line pt-3">
            <Toggle checked={appearance.grid} onChange={(v) => update({ grid: v })} label="Grid lines" description="Master switch for chart guide lines." />
            <Toggle
              checked={appearance.grid && appearance.gridHorizontal}
              disabled={!appearance.grid}
              onChange={(v) => update({ gridHorizontal: v })}
              label="Horizontal grid lines"
              description="Price-level guide lines."
            />
            <Toggle
              checked={appearance.grid && appearance.gridVertical}
              disabled={!appearance.grid}
              onChange={(v) => update({ gridVertical: v })}
              label="Vertical grid lines"
              description="Time-axis guide lines."
            />
          </div>

          <div className="space-y-3 border-t border-line pt-3">
            <Toggle checked={appearance.crosshair} onChange={(v) => update({ crosshair: v })} label="Crosshair" description="Crosshair with price and time labels, mirrored across layout slots." />
            {appearance.crosshair ? (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <ThemeColorField label="Crosshair colour" value={appearance.crosshairColor} fallback={pal.accent} onChange={(v) => update({ crosshairColor: v })} />
                <Field label="Crosshair line style">
                  <Select value={appearance.crosshairStyle} onChange={(e) => update({ crosshairStyle: e.target.value as "solid" | "dashed" | "dotted" })}>
                    <option value="solid">Solid</option>
                    <option value="dashed">Dashed</option>
                    <option value="dotted">Dotted</option>
                  </Select>
                </Field>
              </div>
            ) : null}
          </div>

          <div className="space-y-3 border-t border-line pt-3">
            <Toggle checked={appearance.showVolume} onChange={(v) => update({ showVolume: v })} label="Volume histogram" description="Overlay at the bottom of the price pane." />
            <Toggle checked={appearance.legend} onChange={(v) => update({ legend: v })} label="Legend" description="Symbol, OHLC, change and indicator readouts in the top-left corner." />
            <Toggle checked={appearance.watermark} onChange={(v) => update({ watermark: v })} label="Instrument watermark" description="Large faded symbol and timeframe behind the chart." />
            <Toggle checked={appearance.lastPriceLabel} onChange={(v) => update({ lastPriceLabel: v })} label="Last price label" description="Shows the latest value on the price scale." />
            <Toggle checked={appearance.lastPriceLine} onChange={(v) => update({ lastPriceLine: v })} label="Last price line" description="Draws a horizontal line from the latest bar to the price scale." />
          </div>
        </div>
      ) : null}

      {tab === "scales" ? (
        <div className="space-y-4">
          <div className="space-y-3">
            <Toggle
              checked={autoScale}
              onChange={setAutoScale}
              label="Auto scale price axis"
              description="Keep the visible bars fitted to the price axis (A). Turn off to fix the scale range manually."
            />
            <Toggle
              checked={priceScaleLocked}
              onChange={setPriceScaleLocked}
              label="Lock price scale"
              description="Prevent drag-resizing the price axis with the pointer (L)."
            />
          </div>
          <div className="grid grid-cols-1 gap-3 border-t border-line pt-3 sm:grid-cols-2">
            <Field label="Top margin (%)" hint="Shown as a fraction of the pane height (0–50).">
              <Input
                type="number"
                min={0}
                max={50}
                step={1}
                value={Math.round(appearance.scaleTop * 100)}
                onChange={(e) => update({ scaleTop: clamp(Number(e.target.value) / 100, 0, 0.5) })}
                aria-label="Top price scale margin percent"
              />
            </Field>
            <Field label="Bottom margin (%)" hint={appearance.showVolume ? "Volume overlay needs at least 24% at the bottom." : "Shown as a fraction of the pane height (0–50)."}>
              <Input
                type="number"
                min={0}
                max={50}
                step={1}
                value={Math.round(appearance.scaleBottom * 100)}
                onChange={(e) => update({ scaleBottom: clamp(Number(e.target.value) / 100, 0, 0.5) })}
                aria-label="Bottom price scale margin percent"
              />
            </Field>
            <Field label="Price precision" className="sm:col-span-2" hint="Auto picks decimals from the instrument price magnitude.">
              <Select
                value={String(appearance.pricePrecision)}
                onChange={(e) => update({ pricePrecision: e.target.value === "auto" ? "auto" : Number(e.target.value) })}
                aria-label="Price precision"
              >
                {PRICE_PRECISION_OPTIONS.map((o) => (
                  <option key={String(o.value)} value={String(o.value)}>
                    {o.label}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        </div>
      ) : null}

      {tab === "time" ? (
        <div className="space-y-4">
          <Field label="Chart timezone" hint="Applied to the time axis, crosshair labels, legend time and session markers.">
            <Select value={appearance.timezone} onChange={(e) => update({ timezone: e.target.value })} aria-label="Chart timezone">
              {CHART_TIMEZONES.map((z) => (
                <option key={z.value} value={z.value}>
                  {z.label}
                </option>
              ))}
            </Select>
          </Field>
          <Toggle
            checked={appearance.sessions}
            onChange={(v) => update({ sessions: v })}
            label="Session markers"
            description="Draw day/session boundaries and date labels on intraday charts, using the selected timezone."
          />
          <p className="text-[11px] leading-relaxed text-faint">
            Session markers are shown on intraday timeframes (1m–4H). Daily and higher timeframes already sit on a calendar grid.
          </p>
        </div>
      ) : null}
    </Modal>
  );
}

function ShortcutsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Keyboard shortcuts"
      subtitle="Shortcuts work while the chart workspace is focused and are ignored while typing in a field."
      size="lg"
      footer={
        <Button variant="primary" onClick={onClose}>
          Done
        </Button>
      }
    >
      <div className="grid gap-5 sm:grid-cols-2">
        {CHART_SHORTCUTS.map((group) => (
          <section key={group.group}>
            <h4 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-faint">{group.group}</h4>
            <ul className="space-y-1.5">
              {group.items.map((item) => (
                <li key={item.keys} className="flex items-center justify-between gap-3 text-[13px]">
                  <span className="text-muted">{item.label}</span>
                  <kbd className="shrink-0 rounded-md border border-line bg-surface-2 px-2 py-0.5 font-mono text-[11px] text-ink">{item.keys}</kbd>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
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
    <Modal
      open={open}
      onClose={onClose}
      title="Save layout"
      subtitle="Save the whole chart workspace — up to four slots, timeframes, chart type, indicator settings, appearance and SMC overlays. Drawings stay attached to each chart context."
      size="lg"
    >
      <div className="space-y-5">
        <div className="rounded-[10px] border border-line bg-surface-2/60 p-3">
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
          <div className="rounded-[10px] border border-dashed border-line px-4 py-8 text-center">
            <p className="text-sm font-medium text-ink">No saved layouts yet</p>
            <p className="mt-1 text-xs text-muted">Save your current multi-chart setup to switch between strategies quickly. Layouts sync to your account when Supabase is connected.</p>
          </div>
        ) : (
          <ul className="space-y-2">
            {savedLayouts.map((l) => (
              <li key={l.id} className="flex flex-col gap-2 rounded-[10px] border border-line bg-surface p-3 sm:flex-row sm:items-center sm:justify-between">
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
