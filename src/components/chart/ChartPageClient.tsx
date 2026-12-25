"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ComponentType } from "react";
import {
  ArrowUpRight,
  Camera,
  ChartArea,
  ChartCandlestick,
  ChartColumn,
  ChartLine,
  ChartNoAxesCombined,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Ellipsis,
  FolderOpen,
  History,
  Layers,
  Lock,
  LogOut,
  Magnet,
  Maximize2,
  Minimize2,
  MousePointer2,
  Pause,
  Play,
  Plus,
  Radar,
  RotateCcw,
  Save,
  Settings,
  Settings2,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Trash2,
  TrendingUp,
  UserRound,
  X,
  type LucideIcon,
} from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { ChartPane } from "@/components/chart/ChartPane";
import { AppearanceModal } from "@/components/chart/ChartSettingsModal";
import { ChartSidePanel, IndicatorManager, type PanelTab } from "@/components/chart/ChartSidePanel";
import { ChartTabs } from "@/components/chart/ChartTabs";
import { SlkFavouritesBar } from "@/components/chart/SlkFavouritesBar";
import { SlkGlyphPicker } from "@/components/chart/SlkGlyphPicker";
import { SlkIconToolGlyph, SlkUiGlyph, slkToolIcon, slkUiIcon } from "@/components/chart/slk-tool-icons";
import { InstrumentPickerModal } from "@/components/instrument-picker";
import { Button, Field, Input, Modal, Select, Toggle } from "@/components/ui";
import { DEFAULT_STRUCTURE_OPTIONS } from "@/lib/structure";
import { DIRECT_TOOLS, TOOL_CATEGORIES, categoryOfTool, toolDisplayLabel } from "@/lib/drawing-tool-catalog";
import { takeChartSnapshot } from "@/lib/client/chart-registry";
import { useCandles } from "@/lib/client/queries";
import { toast } from "@/lib/client/toast";
import { clamp, cls, fmtDateTime, fmtPrice } from "@/lib/format";
import { instrumentLabel, searchInstruments } from "@/lib/market/instruments";
import { isProvider, isTimeframe, providerInfo, TIMEFRAMES, TIMEFRAME_GROUPS, timeframeLabel, type ProviderId, type Timeframe } from "@/lib/types";
import { useAlerts } from "@/store/alerts";
import {
  DRAWING_TOOLS,
  useChart,
  type ChartSlot,
  type ChartType,
  type DrawingKind,
  type DrawingTool,
  type LayoutCount,
} from "@/store/chart";
import { usePreferences } from "@/store/preferences";
import { useWatchlist } from "@/store/watchlist";

// ---------------------------------------------------------------------------
// Static maps
// ---------------------------------------------------------------------------

type ToolIconComponent = ComponentType<{ size?: number; className?: string }>;

/** Every drawing tool renders SLK Radar's own rail / flyout glyph; the Icons tool shows SLK's emoji marker. */
const TOOL_ICONS = Object.fromEntries(
  [...DRAWING_TOOLS.map((t) => t.kind), "cursor", "eraser"].map((tool) => [
    tool,
    tool === "icon" ? SlkIconToolGlyph : slkToolIcon(tool as DrawingTool),
  ]),
) as Record<DrawingTool, ToolIconComponent>;

const CHART_TYPES: Array<{ value: ChartType; label: string; icon: LucideIcon }> = [
  { value: "candles", label: "Candlesticks", icon: ChartCandlestick },
  { value: "bars", label: "OHLC bars", icon: ChartColumn },
  { value: "line", label: "Line", icon: ChartLine },
  { value: "area", label: "Area", icon: ChartArea },
  { value: "baseline", label: "Baseline", icon: ChartNoAxesCombined },
];

const INLINE_TIMEFRAMES: Timeframe[] = ["5m", "15m", "1h", "4h", "1d"];

const GRID_CLASS: Record<LayoutCount, string> = {
  1: "grid-cols-1 auto-rows-[minmax(0,1fr)]",
  2: "grid-cols-1 auto-rows-[minmax(280px,1fr)] xl:grid-cols-2 xl:auto-rows-[minmax(0,1fr)]",
  3: "grid-cols-1 auto-rows-[minmax(280px,1fr)] lg:grid-cols-3 lg:auto-rows-[minmax(0,1fr)]",
  4: "grid-cols-1 auto-rows-[minmax(280px,1fr)] sm:grid-cols-2 lg:grid-cols-2 lg:auto-rows-[minmax(0,1fr)]",
};

const PANEL_TABS: Array<{ id: PanelTab; label: string; icon: ToolIconComponent }> = [
  { id: "watchlist", label: "Watchlist", icon: slkUiIcon("watchlist") },
  { id: "alerts", label: "Alerts", icon: slkUiIcon("alerts") },
  { id: "bias", label: "Bias alerts", icon: slkUiIcon("biasAlerts") },
  { id: "news", label: "News: the economic calendar", icon: slkUiIcon("news") },
  { id: "structure", label: "Structure", icon: TrendingUp },
  { id: "indicators", label: "Indicators", icon: SlidersHorizontal },
  { id: "ai", label: "AI analyst", icon: Sparkles },
  { id: "lots", label: "Lot size", icon: slkUiIcon("lotSize") },
  { id: "objects", label: "Object tree", icon: slkUiIcon("objectTree") },
];

const FEED_ALIASES: Record<string, ProviderId> = {
  forexcom: "yahoo",
  forex: "yahoo",
  yahoo: "yahoo",
  binance: "binance",
};

type ToolbarMenu = "timeframes" | "chartType" | "user" | null;
type MobileMenu = "tf" | "tools" | "more" | null;
type ModalId = "symbols" | "indicators" | "smc" | "appearance" | "layouts" | null;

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

function chartQueryKey(slot: { provider: ProviderId; symbol: string; timeframe: Timeframe }): string {
  return new URLSearchParams({ provider: slot.provider, symbol: slot.symbol, timeframe: slot.timeframe }).toString();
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
  "focus-ring inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted transition-colors hover:bg-surface-2 hover:text-ink disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:text-muted";
const TEXT_BTN =
  "focus-ring inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-[13px] font-normal text-muted transition-colors hover:bg-surface-2 hover:text-ink";
const POP_MENU = "absolute z-50 rounded-[18px] border border-line bg-surface p-2 shadow-[var(--c-shadow)] animate-fade-up";

function TimeframeMenu({
  active,
  onSelect,
  className,
  title = "All timeframes",
}: {
  active: Timeframe;
  onSelect: (tf: Timeframe) => void;
  className?: string;
  title?: string;
}) {
  return (
    <div role="menu" aria-label={title} className={cls(POP_MENU, "w-[236px] p-2", className)}>
      <p className="px-1 pb-1.5 text-[10.5px] font-semibold uppercase tracking-wide text-faint">{title}</p>
      <div className="max-h-[min(58vh,340px)] space-y-2 overflow-y-auto pr-0.5">
        {TIMEFRAME_GROUPS.map((group) => (
          <div key={group.label}>
            <p className="px-1 pb-1 text-[9.5px] font-semibold uppercase tracking-wide text-faint">{group.label}</p>
            <div className="grid grid-cols-4 gap-1">
              {group.items.map((tf) => (
                <button
                  key={tf.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={active === tf.id}
                  onClick={() => onSelect(tf.id)}
                  className={cls(
                    "focus-ring h-8 cursor-pointer rounded-full text-[12px] font-semibold transition-colors",
                    active === tf.id ? "bg-[var(--chart-active)] text-ink" : "text-muted hover:bg-surface-2 hover:text-ink",
                  )}
                >
                  {tf.label}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Chart workspace
// ---------------------------------------------------------------------------

export function ChartPageClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const appliedQueryRef = useRef("");
  const pendingQueryRef = useRef<string | null>(null);
  const [chartHydrated, setChartHydrated] = useState(false);
  const { configured, user, displayName, signOut } = useAuth();

  // Wait for the persisted chart store before reading the active tab or touching the URL.
  useEffect(() => {
    if (useChart.persist.hasHydrated()) {
      setChartHydrated(true);
      return;
    }
    return useChart.persist.onFinishHydration(() => setChartHydrated(true));
  }, []);

  const layout = useChart((s) => s.layout);
  const slots = useChart((s) => s.slots);
  const activeSlot = useChart((s) => s.activeSlot);
  const activeTabId = useChart((s) => s.activeTabId);
  const chartType = useChart((s) => s.appearance.chartType);
  const activeTool = useChart((s) => s.activeTool);
  const magnet = useChart((s) => s.magnet);
  const magnetStrength = useChart((s) => s.magnetStrength);
  const keepDrawing = useChart((s) => s.keepDrawing);
  const favouriteTools = useChart((s) => s.favouriteTools);
  const favouritesBarVisible = useChart((s) => s.favouritesBarVisible);
  const favouritesBarOrientation = useChart((s) => s.favouritesBarOrientation);
  const favouritesBarSize = useChart((s) => s.favouritesBarSize);
  const favouritesBarPosition = useChart((s) => s.favouritesBarPosition);
  const activeIcon = useChart((s) => s.activeIcon);
  const allDrawingsMap = useChart((s) => s.drawings);
  const canUndo = useChart((s) => s.past.length > 0);
  const canRedo = useChart((s) => s.future.length > 0);
  const indicators = useChart((s) => s.indicators);
  const savedLayouts = useChart((s) => s.savedLayouts);

  const theme = usePreferences((s) => s.theme);
  const setTheme = usePreferences((s) => s.setTheme);
  const quotesPollMs = usePreferences((s) => s.quotesPollMs);
  const panelWidthPref = usePreferences((s) => s.panelWidth);

  const alertEvents = useAlerts((s) => s.events);
  const recentAlerts = alertEvents.filter((e) => Date.now() - new Date(e.triggeredAt).getTime() < 24 * 3600 * 1000).length;

  const visibleSlots = useMemo(() => slots.slice(0, layout), [slots, layout]);
  const active: ChartSlot = slots[activeSlot] ?? slots[0] ?? { provider: "binance", symbol: "BTCUSDT", timeframe: "1h" };
  const slotKey = `${active.provider}:${active.symbol}:${active.timeframe}`;
  const display = instrumentLabel(active.provider, active.symbol);
  const totalDrawings = Object.values(allDrawingsMap).reduce((n, list) => n + list.length, 0);
  const allDrawingList = Object.values(allDrawingsMap).flat();
  const allLocked = totalDrawings > 0 && allDrawingList.every((d) => d.locked);
  const allHidden = totalDrawings > 0 && allDrawingList.every((d) => d.hidden);
  const activeDrawingsCount = (allDrawingsMap[slotKey] ?? []).length;

  const [selectedDrawingId, setSelectedDrawingId] = useState<string | null>(null);
  const [modal, setModal] = useState<ModalId>(null);
  const [panelOpen, setPanelOpen] = useState(true);
  const [panelTab, setPanelTab] = useState<PanelTab>("watchlist");
  const [railOpen, setRailOpen] = useState(true);
  const [panelWidthLive, setPanelWidthLive] = useState<number | null>(null);
  const [resizingPanel, setResizingPanel] = useState(false);
  const [openFlyout, setOpenFlyout] = useState<{ id: string; top: number } | null>(null);
  const [lastToolByCategory, setLastToolByCategory] = useState<Record<string, DrawingTool>>({});
  const railMenuRef = useRef<HTMLDivElement | null>(null);
  const chartAreaRef = useRef<HTMLDivElement | null>(null);
  const flyoutRef = useRef<HTMLDivElement | null>(null);
  const [toolbarMenu, setToolbarMenu] = useState<ToolbarMenu>(null);
  const [mobileMenu, setMobileMenu] = useState<MobileMenu>(null);
  const [addOpen, setAddOpen] = useState(false);

  const tfMenuRef = useDismiss<HTMLDivElement>(toolbarMenu === "timeframes", () => setToolbarMenu(null));
  const typeMenuRef = useDismiss<HTMLDivElement>(toolbarMenu === "chartType", () => setToolbarMenu(null));
  const userMenuRef = useDismiss<HTMLDivElement>(toolbarMenu === "user", () => setToolbarMenu(null));

  useEffect(() => {
    const category = categoryOfTool(activeTool);
    if (!category) return;
    setLastToolByCategory((prev) => (prev[category.id] === activeTool ? prev : { ...prev, [category.id]: activeTool }));
  }, [activeTool]);

  useEffect(() => {
    if (!openFlyout) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (railMenuRef.current?.contains(target) || flyoutRef.current?.contains(target)) return;
      setOpenFlyout(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenFlyout(null);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [openFlyout]);

  function toggleFlyout(id: string, el: HTMLElement) {
    const rect = el.getBoundingClientRect();
    setOpenFlyout((prev) =>
      prev?.id === id ? null : { id, top: Math.max(8, Math.min(rect.top - 6, typeof window !== "undefined" ? window.innerHeight - 360 : rect.top)) },
    );
  }

  function pickTool(tool: DrawingTool, categoryId?: string) {
    useChart.getState().setActiveTool(tool);
    if (tool === "cursor") setSelectedDrawingId(null);
    if (categoryId) setLastToolByCategory((prev) => ({ ...prev, [categoryId]: tool }));
    setOpenFlyout(null);
  }

  function pickIconGlyph(glyph: string) {
    useChart.getState().setActiveIcon(glyph);
    pickTool("icon", "icons");
  }

  function pickMagnetStrength(strength: "weak" | "strong") {
    useChart.getState().setMagnetStrength(strength);
    useChart.getState().setMagnet(true);
    setOpenFlyout(null);
  }

  function removeDrawings(mode: "chart" | "all") {
    const count = mode === "chart" ? activeDrawingsCount : totalDrawings;
    if (count === 0) return;
    const what = mode === "chart" ? `all ${count} drawing${count === 1 ? "" : "s"} on this chart` : `all ${count} drawings across every chart`;
    if (typeof window !== "undefined" && !window.confirm(`Remove ${what}? You can undo with Ctrl+Z or the Undo button.`)) return;
    if (mode === "chart") useChart.getState().clearContextDrawings(slotKey);
    else useChart.getState().clearAllDrawings();
    setSelectedDrawingId(null);
    setOpenFlyout(null);
  }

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

  // Two-way URL sync:
  //   incoming  /charts?symbol=EURUSD&tf=1H&feed=forexcom  or  ?provider=…&symbol=…&timeframe=…
  //   outgoing  every tab switch, symbol or timeframe change mirrors the active
  //             chart into the query string, the way SLK gives each tab its own URL.
  useEffect(() => {
    if (!chartHydrated) return;
    const queryKey = searchParams.toString();
    // router.replace lands a render later; ignore the stale query until it does.
    if (pendingQueryRef.current !== null) {
      if (queryKey === pendingQueryRef.current) {
        pendingQueryRef.current = null;
        appliedQueryRef.current = queryKey;
      }
      return;
    }
    if (queryKey && queryKey !== appliedQueryRef.current) {
      appliedQueryRef.current = queryKey;
      const symbol = searchParams.get("symbol");
      const provider = resolveProvider(searchParams.get("provider") ?? searchParams.get("feed"));
      const inst = symbol ? findDeepLinkInstrument(provider, symbol) : null;
      if (inst) {
        const tf = resolveTimeframe(searchParams.get("timeframe") ?? searchParams.get("tf"));
        const store = useChart.getState();
        store.setSlotInstrument(store.activeSlot, inst.provider, inst.symbol);
        if (tf) store.setSlotTimeframe(store.activeSlot, tf);
        const canonical = chartQueryKey({
          provider: inst.provider,
          symbol: inst.symbol,
          timeframe: tf ?? store.slots[store.activeSlot]?.timeframe ?? active.timeframe,
        });
        if (canonical !== queryKey) {
          appliedQueryRef.current = canonical;
          pendingQueryRef.current = canonical;
          router.replace(`/charts?${canonical}`, { scroll: false });
        }
        return;
      }
    }
    const canonical = chartQueryKey(active);
    if (canonical === queryKey) return;
    appliedQueryRef.current = canonical;
    pendingQueryRef.current = canonical;
    router.replace(`/charts?${canonical}`, { scroll: false });
  }, [chartHydrated, searchParams, active, router]);

  // Reset per-chart transient state when the active chart changes
  useEffect(() => {
    setSelectedDrawingId(null);
    setReplayOn(false);
    setPlaying(false);
    setMobileMenu(null);
    setToolbarMenu(null);
  }, [activeSlot, activeTabId, slotKey]);

  // Active chart candles (same query key as the pane → TanStack dedupes the request)
  const activeQuery = useCandles(active, quotesPollMs);
  const allActive = activeQuery.data?.candles ?? [];
  const visibleCandles = useMemo(
    () => (replayOn ? allActive.slice(0, Math.max(1, Math.min(replayIdx, allActive.length || 1))) : allActive),
    [allActive, replayOn, replayIdx],
  );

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
    store.setActiveTool("cursor");
    setSelectedDrawingId(null);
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

  const activeToolIcon = TOOL_ICONS[activeTool];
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

  const DOCK_MIN = 240;
  const DOCK_MAX = 560;
  const DOCK_DEFAULT = 300;
  const panelWidth = Math.min(DOCK_MAX, Math.max(DOCK_MIN, panelWidthLive ?? panelWidthPref ?? DOCK_DEFAULT));
  const setStoredPanelWidth = (next: number) => {
    const clamped = Math.min(DOCK_MAX, Math.max(DOCK_MIN, Math.round(next)));
    setPanelWidthLive(clamped);
    usePreferences.getState().update({ panelWidth: clamped });
  };

  function startPanelResize(e: React.PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return;
    e.preventDefault();
    const handle = e.currentTarget;
    handle.focus({ preventScroll: true });
    handle.setPointerCapture(e.pointerId);
    const startX = e.clientX;
    const startWidth = panelWidth;
    let latest = startWidth;
    setResizingPanel(true);
    const onMove = (ev: PointerEvent) => {
      latest = Math.min(DOCK_MAX, Math.max(DOCK_MIN, startWidth + (startX - ev.clientX)));
      setPanelWidthLive(latest);
    };
    const onUp = (ev: PointerEvent) => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      if (handle.hasPointerCapture(ev.pointerId)) handle.releasePointerCapture(ev.pointerId);
      setResizingPanel(false);
      usePreferences.getState().update({ panelWidth: Math.round(latest) });
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  }

  function onPanelResizeKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      setStoredPanelWidth(panelWidth + 16);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      setStoredPanelWidth(panelWidth - 16);
    } else if (e.key === "Home") {
      e.preventDefault();
      setStoredPanelWidth(DOCK_MIN);
    } else if (e.key === "End") {
      e.preventDefault();
      setStoredPanelWidth(DOCK_MAX);
    }
  }

  return (
    <div ref={workspaceRef} className="flex h-[100dvh] w-full flex-col overflow-hidden bg-surface text-ink">
      {/* ------------------------------------------------------------------ */}
      {/* Top tab bar — SLK Radar strip, restyled as Upcomers pills           */}
      {/* ------------------------------------------------------------------ */}
      <div className="chart-tabbar">
        {/* Chart tabs — desktop / tablet (phones hide the strip like SLK) */}
        <ChartTabs />

        {/* Spacer where the tabs are hidden on phones */}
        <div className="min-w-0 flex-1 md:hidden" />

        {/* Auth pills — phones and tablets; the toolbar carries them from lg */}
        <div className="flex shrink-0 items-center gap-1.5 pr-0.5 lg:hidden">
          {user ? (
            <Link
              href="/profile"
              aria-label="Account"
              title={displayName || user.email || "Account"}
              className="focus-ring flex h-8 w-8 items-center justify-center rounded-full bg-accent/15 text-[11px] font-semibold text-accent ring-1 ring-accent/30"
            >
              {initials || "V"}
            </Link>
          ) : (
            <>
              <Link
                href="/login"
                className="focus-ring inline-flex h-8 items-center rounded-full px-2.5 text-[13px] font-medium text-muted transition-colors hover:bg-surface-2 hover:text-ink"
              >
                Log in
              </Link>
              <Link
                href="/signup"
                className="focus-ring inline-flex h-8 items-center gap-1 rounded-full bg-brand px-3 text-[12.5px] font-medium text-brand-ink transition-colors hover:bg-brand-hover"
              >
                Start free <ArrowUpRight size={13} aria-hidden="true" />
              </Link>
            </>
          )}
        </div>
      </div>

      {/* ------------------------------------------------------------------ */}
      {/* Main toolbar (46px desktop; wraps at tablet; hidden on mobile)      */}
      {/* ------------------------------------------------------------------ */}
      <div className="hidden h-[46px] shrink-0 items-center gap-2 border-b border-line bg-surface px-3 md:flex">
        {/* Symbol picker */}
        <button
          type="button"
          onClick={() => openModal("symbols")}
          title={`Change instrument — currently ${display} (${activeQuery.data?.name ?? providerInfo(active.provider).label})`}
          className="focus-ring flex h-9 w-[140px] shrink-0 cursor-pointer items-center justify-between gap-2 rounded-full border border-line bg-surface pl-4 pr-3 text-left text-[13.5px] font-semibold text-ink transition-colors hover:bg-surface-2"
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
          className={ICON_BTN}
        >
          <SlkUiGlyph name="compare" size={18} />
        </button>

        {/* Bar replay */}
        <button
          type="button"
          title={replayOn ? "Exit bar replay mode" : "Bar-by-bar replay on loaded history"}
          aria-label={replayOn ? "Exit bar replay" : "Bar replay"}
          aria-pressed={replayOn}
          onClick={() => (replayOn ? exitReplay() : startReplay())}
          className={cls(TEXT_BTN, replayOn && "bg-accent/10 text-accent hover:bg-accent/15 hover:text-accent")}
        >
          <SlkUiGlyph name="replay" size={16} />
          <span className="hidden xl:inline">Bar replay</span>
        </button>

        {/* Indicators */}
        <button
          type="button"
          title={`Indicators & parameters (${indicators.filter((i) => i.visible).length} visible on this chart)`}
          aria-label="Indicators"
          onClick={() => openModal("indicators")}
          className={TEXT_BTN}
        >
          <SlkUiGlyph name="indicators" size={16} />
          <span className="hidden xl:inline">Indicators</span>
        </button>

        {/* Save layout */}
        <button
          type="button"
          title={`Save or restore layouts (${savedLayouts.length} saved)`}
          aria-label="Save layout"
          onClick={() => openModal("layouts")}
          className="focus-ring inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border border-line bg-surface px-3.5 text-[13px] font-medium text-ink transition-colors hover:bg-surface-2"
        >
          <SlkUiGlyph name="saveLayout" size={16} className="text-muted" />
          <span className="hidden xl:inline">Save layout</span>
          {savedLayouts.length > 0 ? (
            <span className="hidden rounded-full bg-surface-2 px-1.5 text-[10px] font-semibold leading-4 text-muted xl:inline">{savedLayouts.length}</span>
          ) : null}
        </button>

        {/* Inline timeframes + All timeframes */}
        <div className="flex shrink-0 items-center gap-0.5">
          <div className="hidden items-center gap-0.5 lg:flex">
            {INLINE_TIMEFRAMES.map((tf) => (
              <button
                key={tf}
                type="button"
                role="tab"
                aria-selected={active.timeframe === tf}
                onClick={() => setSlotTimeframe(tf)}
                className={cls(
                  "focus-ring h-[34px] min-w-[36px] cursor-pointer rounded-full px-2 text-[12.5px] font-semibold transition-colors",
                  active.timeframe === tf ? "bg-[var(--chart-active)] text-ink" : "text-muted hover:bg-surface-2 hover:text-ink",
                )}
              >
                {timeframeLabel(tf)}
              </button>
            ))}
          </div>
          <div ref={tfMenuRef} className="relative">
            <button
              type="button"
              title="All timeframes"
              aria-label="All timeframes"
              aria-haspopup="menu"
              aria-expanded={toolbarMenu === "timeframes"}
              onClick={() => setToolbarMenu((m) => (m === "timeframes" ? null : "timeframes"))}
              className={cls(
                "focus-ring flex h-[34px] cursor-pointer items-center justify-center gap-1 rounded-full px-2 text-muted transition-colors hover:bg-surface-2 hover:text-ink lg:w-8 lg:px-0",
                toolbarMenu === "timeframes" && "bg-[var(--chart-active)] text-ink",
              )}
            >
              <span className="text-[12.5px] font-semibold text-ink lg:hidden">{timeframeLabel(active.timeframe)}</span>
              <SlkUiGlyph name="allTimeframes" size={15} />
            </button>
            {toolbarMenu === "timeframes" ? (
              <TimeframeMenu active={active.timeframe} onSelect={setSlotTimeframe} className="right-0 top-full mt-1.5" />
            ) : null}
          </div>
        </div>

        {/* Flexible spacer */}
        <div className="min-w-0 flex-1" />

        {/* Utility icon cluster */}
        <div className="flex shrink-0 items-center gap-0.5">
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
              <SlkUiGlyph name="chartType" size={18} />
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
                      "flex w-full cursor-pointer items-center gap-2.5 rounded-full px-3 py-2 text-left text-[13px] transition-colors",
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
            <SlkUiGlyph name="snapshot" size={18} />
          </button>
          <button type="button" title="Chart settings & appearance" aria-label="Chart settings" onClick={() => openModal("appearance")} className={ICON_BTN}>
            <SlkUiGlyph name="chartSettings" size={18} />
          </button>
          <button
            type="button"
            title={isFullscreen ? "Exit fullscreen" : "Fullscreen"}
            aria-label={isFullscreen ? "Exit fullscreen" : "Fullscreen"}
            onClick={toggleFullscreen}
            className={ICON_BTN}
          >
            <SlkUiGlyph name="fullscreen" size={18} />
          </button>
          <button
            type="button"
            title={panelOpen ? "Hide side panel" : "Show side panel"}
            aria-label={panelOpen ? "Hide side panel" : "Show side panel"}
            aria-pressed={panelOpen}
            onClick={() => setPanelOpen((v) => !v)}
            className={cls(
              "focus-ring hidden h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted transition-colors hover:bg-surface-2 hover:text-ink md:flex lg:hidden",
              panelOpen && "bg-surface-2 text-ink",
            )}
          >
            <SlkUiGlyph name="panelToggle" size={18} />
          </button>
        </div>

        {/* Theme toggle */}
        <button
          type="button"
          onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
          aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
          title={theme === "dark" ? "Light theme" : "Dark theme"}
          className="focus-ring hidden h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-line bg-surface text-muted transition-colors hover:bg-surface-2 hover:text-ink lg:inline-flex"
        >
          <SlkUiGlyph name="theme" size={18} />
        </button>

        {/* Account / auth pills — the Upcomers header actions, kept inside the workspace */}
        <div ref={userMenuRef} className="relative hidden shrink-0 lg:block">
          {user ? (
            <>
              <button
                type="button"
                onClick={() => setToolbarMenu((m) => (m === "user" ? null : "user"))}
                aria-haspopup="menu"
                aria-expanded={toolbarMenu === "user"}
                aria-label="Account menu"
                className="focus-ring flex h-9 cursor-pointer items-center gap-1.5 rounded-full border border-line bg-surface pl-1 pr-2.5 transition-colors hover:bg-surface-2"
              >
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-accent/15 text-[11px] font-semibold text-accent ring-1 ring-accent/30">{initials || "V"}</span>
                <ChevronDown size={13} className="text-muted" />
              </button>
              {toolbarMenu === "user" ? (
                <div role="menu" className={cls(POP_MENU, "right-0 top-full mt-2 w-64")}>
                  <div className="px-3 py-2">
                    <p className="truncate text-[13px] font-semibold text-ink">{displayName || "Account"}</p>
                    <p className="truncate text-[11.5px] text-muted">{user.email}</p>
                    {configured ? (
                      <p className="mt-2 inline-flex items-center rounded-full bg-accent/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-accent">Cloud account</p>
                    ) : null}
                  </div>
                  <div className="mt-1 space-y-0.5 border-t border-line pt-2">
                    <Link
                      href="/profile"
                      onClick={() => setToolbarMenu(null)}
                      role="menuitem"
                      className="flex items-center gap-2.5 rounded-full px-3 py-2 text-[13px] text-muted transition-colors hover:bg-surface-2 hover:text-ink"
                    >
                      <UserRound size={14} /> Profile
                    </Link>
                    <Link
                      href="/settings"
                      onClick={() => setToolbarMenu(null)}
                      role="menuitem"
                      className="flex items-center gap-2.5 rounded-full px-3 py-2 text-[13px] text-muted transition-colors hover:bg-surface-2 hover:text-ink"
                    >
                      <Settings size={14} /> Settings
                    </Link>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => void handleSignOut()}
                      className="flex w-full items-center gap-2.5 rounded-full px-3 py-2 text-left text-[13px] text-muted transition-colors hover:bg-down/10 hover:text-down"
                    >
                      <LogOut size={14} /> Sign out
                    </button>
                  </div>
                </div>
              ) : null}
            </>
          ) : (
            <div className="flex items-center gap-1.5">
              <Link href="/login" className="focus-ring inline-flex h-9 items-center rounded-full px-3 text-[13px] text-muted transition-colors hover:bg-surface-2 hover:text-ink">
                Log in
              </Link>
              <Link
                href="/signup"
                className="focus-ring inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full bg-brand px-4 text-[13px] font-medium text-brand-ink transition-colors hover:bg-brand-hover"
              >
                Start free <ArrowUpRight size={14} aria-hidden="true" />
              </Link>
            </div>
          )}
        </div>

        <span className="mx-1 hidden h-5 w-px shrink-0 bg-line lg:block" />

        {/* Undo / redo */}
        <div className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            title="Undo drawing change (Ctrl+Z)"
            aria-label="Undo drawing change"
            disabled={!canUndo}
            onClick={() => useChart.getState().undoDrawings()}
            className={ICON_BTN}
          >
            <SlkUiGlyph name="undo" size={17} />
          </button>
          <button
            type="button"
            title="Redo drawing change (Ctrl+Y)"
            aria-label="Redo drawing change"
            disabled={!canRedo}
            onClick={() => useChart.getState().redoDrawings()}
            className={ICON_BTN}
          >
            <SlkUiGlyph name="redo" size={17} />
          </button>
        </div>
      </div>

      {/* ------------------------------------------------------------------ */}
      {/* Workspace body: rail + charts + dock + right rail                   */}
      {/* ------------------------------------------------------------------ */}
      <div className="flex min-h-0 flex-1">
        {/* Left drawing rail (48px) */}
        {railOpen ? (
          <div ref={railMenuRef} className="hidden w-12 shrink-0 flex-col border-r border-line bg-surface md:flex">
            <div
              className="flex min-h-0 flex-1 flex-col items-center gap-0.5 overflow-y-auto py-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              role="toolbar"
              aria-label="Drawing tools"
              aria-orientation="vertical"
            >
              {TOOL_CATEGORIES.map((category) => {
                const current = lastToolByCategory[category.id];
                const displayTool = current ?? (category.tools.includes(activeTool) ? activeTool : category.primary);
                const Icon = TOOL_ICONS[displayTool];
                const label = toolDisplayLabel(displayTool);
                const active = category.tools.includes(activeTool);
                const open = openFlyout?.id === category.id;
                const meta = displayTool === "cursor" || displayTool === "eraser" ? null : DRAWING_TOOLS.find((t) => t.kind === displayTool);
                return (
                  <div key={category.id} className="relative h-9 w-9 shrink-0">
                    <button
                      type="button"
                      title={meta ? `${label} — ${meta.hint}${replayOn ? " (disabled during replay)" : ""}` : label}
                      aria-label={label}
                      aria-pressed={active}
                      disabled={replayOn && displayTool !== "cursor"}
                      onClick={() => pickTool(displayTool, category.id)}
                      className={cls(
                        "focus-ring flex h-9 w-9 cursor-pointer items-center justify-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-35",
                        active ? "bg-[var(--chart-active)] text-ink" : "text-muted hover:bg-surface-2 hover:text-ink",
                      )}
                    >
                      <Icon size={21} />
                    </button>
                    <button
                      type="button"
                      data-tool-flyout-trigger
                      title={`${category.label} — choose tool`}
                      aria-label={category.label}
                      aria-haspopup="menu"
                      aria-expanded={open}
                      onClick={(e) => toggleFlyout(category.id, e.currentTarget)}
                      className={cls(
                        "focus-ring absolute bottom-0 right-0 flex h-4 w-4 cursor-pointer items-center justify-center rounded-full text-faint transition-colors hover:bg-surface-3 hover:text-ink",
                        open && "bg-surface-3 text-ink",
                      )}
                    >
                      <SlkUiGlyph name="flyoutArrow" size={7} />
                    </button>
                  </div>
                );
              })}
              {DIRECT_TOOLS.map((tool) => {
                const Icon = TOOL_ICONS[tool];
                const label = toolDisplayLabel(tool);
                const isActive = activeTool === tool;
                return (
                  <button
                    key={tool}
                    type="button"
                    title={`${label} — click start and end to measure move, %, and bars`}
                    aria-label={label}
                    aria-pressed={isActive}
                    disabled={replayOn}
                    onClick={() => pickTool(tool)}
                    className={cls(
                      "focus-ring flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-35",
                      isActive ? "bg-[var(--chart-active)] text-ink" : "text-muted hover:bg-surface-2 hover:text-ink",
                    )}
                  >
                    <Icon size={21} />
                  </button>
                );
              })}
              <div className="mt-auto flex flex-col items-center gap-0.5 pt-1.5">
                <div className="mb-0.5 h-px w-6 shrink-0 bg-line" aria-hidden="true" />
                <div className="relative h-9 w-9 shrink-0">
                  <button
                    type="button"
                    title={magnet ? `${magnetStrength === "strong" ? "Strong" : "Weak"} magnet on — click to turn off` : "Magnet off — click to turn on"}
                    aria-label={magnet ? `${magnetStrength === "strong" ? "Strong" : "Weak"} magnet on` : "Magnet off"}
                    aria-pressed={magnet}
                    disabled={replayOn}
                    onClick={() => useChart.getState().setMagnet(!magnet)}
                    className={cls(
                      "focus-ring flex h-9 w-9 cursor-pointer items-center justify-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-35",
                      magnet ? "bg-[var(--chart-active)] text-accent" : "text-muted hover:bg-surface-2 hover:text-ink",
                    )}
                  >
                    <SlkUiGlyph name="magnet" size={18} />
                  </button>
                  <button
                    type="button"
                    data-tool-flyout-trigger
                    title="Magnet options"
                    aria-label="Magnet options"
                    aria-haspopup="menu"
                    aria-expanded={openFlyout?.id === "magnet"}
                    onClick={(e) => toggleFlyout("magnet", e.currentTarget)}
                    className={cls(
                      "focus-ring absolute bottom-0 right-0 flex h-4 w-4 cursor-pointer items-center justify-center rounded-full text-faint transition-colors hover:bg-surface-3 hover:text-ink",
                      openFlyout?.id === "magnet" && "bg-surface-3 text-ink",
                    )}
                  >
                    <ChevronRight size={9} strokeWidth={2.6} />
                  </button>
                </div>
                <button
                  type="button"
                  title="Keep drawing: stay on the selected tool after placing a drawing"
                  aria-label="Toggle keep drawing mode"
                  aria-pressed={keepDrawing}
                  disabled={replayOn}
                  onClick={() => useChart.getState().setKeepDrawing(!keepDrawing)}
                  className={cls(
                    "focus-ring flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-35",
                    keepDrawing ? "bg-[var(--chart-active)] text-accent" : "text-muted hover:bg-surface-2 hover:text-ink",
                  )}
                >
                  <SlkUiGlyph name="keepDrawing" size={18} />
                </button>
                <button
                  type="button"
                  title={
                    favouriteTools.length === 0
                      ? "Favourites bar: star a tool in a menu to add it"
                      : favouritesBarVisible
                        ? "Hide favourites bar"
                        : "Show favourites bar"
                  }
                  aria-label={
                    favouriteTools.length === 0
                      ? "Favourites bar: star a tool in a menu to add it"
                      : favouritesBarVisible
                        ? "Hide favourites bar"
                        : "Show favourites bar"
                  }
                  aria-pressed={favouriteTools.length > 0 && favouritesBarVisible}
                  disabled={favouriteTools.length === 0}
                  onClick={() => useChart.getState().setFavouritesBarVisible(!favouritesBarVisible)}
                  className={cls(
                    "focus-ring flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-35",
                    favouriteTools.length > 0 && favouritesBarVisible
                      ? "bg-[var(--chart-active)] text-accent"
                      : "text-muted hover:bg-surface-2 hover:text-ink",
                  )}
                >
                  <SlkUiGlyph
                    name="favourites"
                    size={18}
                    className={favouriteTools.length > 0 && favouritesBarVisible ? "[&_svg_path]:fill-current" : undefined}
                  />
                </button>
                <button
                  type="button"
                  title={allLocked ? "Unlock all drawings" : "Lock all drawings"}
                  aria-label={allLocked ? "Unlock all drawings" : "Lock all drawings"}
                  aria-pressed={allLocked}
                  disabled={totalDrawings === 0}
                  onClick={() => useChart.getState().patchAllDrawings({ locked: !allLocked })}
                  className={cls(
                    "focus-ring flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-35",
                    allLocked ? "bg-[var(--chart-active)] text-accent" : "text-muted hover:bg-surface-2 hover:text-ink",
                  )}
                >
                  <SlkUiGlyph name="lockAll" size={18} />
                </button>
                <button
                  type="button"
                  title={allHidden ? "Show all drawings" : "Hide all drawings"}
                  aria-label={allHidden ? "Show all drawings" : "Hide all drawings"}
                  aria-pressed={allHidden}
                  disabled={totalDrawings === 0}
                  onClick={() => useChart.getState().patchAllDrawings({ hidden: !allHidden })}
                  className={cls(
                    "focus-ring flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-35",
                    allHidden ? "bg-[var(--chart-active)] text-accent" : "text-muted hover:bg-surface-2 hover:text-ink",
                  )}
                >
                  <SlkUiGlyph name="hideAll" size={18} />
                </button>
                <button
                  type="button"
                  title="Remove drawings"
                  aria-label="Remove drawings"
                  aria-haspopup="menu"
                  aria-expanded={openFlyout?.id === "remove"}
                  disabled={totalDrawings === 0}
                  onClick={(e) => toggleFlyout("remove", e.currentTarget)}
                  className={cls(
                    "focus-ring flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-35",
                    openFlyout?.id === "remove" ? "bg-[var(--chart-active)] text-accent" : "text-muted hover:bg-surface-2 hover:text-ink",
                  )}
                >
                  <SlkUiGlyph name="removeDrawings" size={18} />
                </button>
              </div>
            </div>
            <button
              type="button"
              title="Hide drawing tools"
              aria-label="Hide drawing tools"
              onClick={() => setRailOpen(false)}
              className="focus-ring mx-auto flex h-8 w-9 shrink-0 items-center justify-center rounded-full text-faint transition-colors hover:bg-surface-2 hover:text-ink"
            >
              <SlkUiGlyph name="hideRail" size={16} />
            </button>
          </div>
        ) : (
          <div className="hidden w-7 shrink-0 flex-col items-center justify-end border-r border-line bg-surface pb-1.5 md:flex">
            <button
              type="button"
              title="Show drawing tools"
              aria-label="Show drawing tools"
              onClick={() => setRailOpen(true)}
              className="focus-ring flex h-8 w-7 items-center justify-center rounded-full text-faint transition-colors hover:bg-surface-2 hover:text-ink"
            >
              <ChevronRight size={14} />
            </button>
          </div>
        )}

        {/* Chart column */}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div ref={chartAreaRef} className="relative min-h-0 min-w-0 flex-1 overflow-hidden">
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
                      selectedDrawingId={selectedDrawingId}
                      onSelectDrawing={(id) => {
                        setSelectedDrawingId(id);
                        if (id) setPanelTab("objects");
                      }}
                      replayIndex={replayOn && i === activeSlot ? replayIdx : 0}
                      activeRing={layout > 1}
                      onOpenObjects={() => {
                        setPanelTab("objects");
                        setPanelOpen(true);
                      }}
                      onOpenChartSettings={() => openModal("appearance")}
                    />
                  </div>
                );
              })}
            </div>

            {/* Floating favourites bar (SLK style): drag by the grip, right-click for layout options */}
            {railOpen && favouriteTools.length > 0 && favouritesBarVisible ? (
              <SlkFavouritesBar
                containerRef={chartAreaRef}
                tools={favouriteTools}
                activeTool={activeTool}
                disabled={replayOn}
                position={favouritesBarPosition}
                orientation={favouritesBarOrientation}
                size={favouritesBarSize}
                onPick={(tool) => pickTool(tool, categoryOfTool(tool)?.id)}
                onMove={(position) => useChart.getState().setFavouritesBarPosition(position)}
                onOrientationChange={(orientation) => useChart.getState().setFavouritesBarOrientation(orientation)}
                onSizeChange={(size) => useChart.getState().setFavouritesBarSize(size)}
              />
            ) : null}

            {/* Floating bar replay control bar (SLK style) */}
            {replayOn ? (
              <div
                role="toolbar"
                aria-label="Bar replay controls"
                className="absolute bottom-3 left-1/2 z-40 flex w-max max-w-[calc(100%-16px)] -translate-x-1/2 flex-wrap items-center justify-center gap-1.5 rounded-[22px] border border-line bg-surface px-3 py-1.5 shadow-[var(--c-shadow)] md:bottom-2.5"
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
                    className="focus-ring flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-muted transition-colors hover:bg-surface-2 hover:text-ink"
                  >
                    <SkipBack size={14} />
                  </button>
                  <button
                    type="button"
                    title="Step back one bar"
                    aria-label="Step back one bar"
                    disabled={rIdx <= 1}
                    onClick={() => stepReplay(-1)}
                    className="focus-ring flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-muted transition-colors hover:bg-surface-2 hover:text-ink disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <button
                    type="button"
                    title={playing ? "Pause replay" : "Play replay"}
                    aria-label={playing ? "Pause replay" : "Play replay"}
                    disabled={nActive < 2}
                    onClick={togglePlay}
                    className="focus-ring flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-ink transition-colors hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    {playing ? <Pause size={16} /> : <Play size={16} />}
                  </button>
                  <button
                    type="button"
                    title="Step forward one bar"
                    aria-label="Step forward one bar"
                    disabled={rIdx >= nActive}
                    onClick={() => stepReplay(1)}
                    className="focus-ring flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-muted transition-colors hover:bg-surface-2 hover:text-ink disabled:cursor-not-allowed disabled:opacity-35"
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
                    className="focus-ring flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-muted transition-colors hover:bg-surface-2 hover:text-ink disabled:cursor-not-allowed disabled:opacity-35"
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
                    className="h-7 w-full rounded-full px-2.5 pr-5 text-[11px]"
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
                  className="focus-ring ml-0.5 flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-muted transition-colors hover:bg-surface-2 hover:text-ink"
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
                className="focus-ring flex min-w-0 max-w-[108px] flex-col items-start rounded-xl px-1.5 py-1 text-left"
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
                  className="focus-ring flex flex-col items-start rounded-xl px-1.5 py-1 text-left"
                >
                  <span className="text-[9px] font-semibold uppercase tracking-wider text-faint">TF</span>
                  <span className="flex items-center gap-1 text-[13px] font-semibold leading-tight text-ink">
                    {timeframeLabel(active.timeframe)}
                    <ChevronDown size={12} className="text-muted" />
                  </span>
                </button>
                {mobileMenu === "tf" ? (
                  <TimeframeMenu active={active.timeframe} onSelect={setSlotTimeframe} title="All timeframes" className="bottom-[calc(100%+10px)] left-0" />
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
                    <div role="menu" className={cls(POP_MENU, "bottom-[calc(100%+10px)] left-1/2 w-[min(88vw,304px)] -translate-x-1/2 p-2")}>
                      <p className="px-1 pb-1.5 text-[10.5px] font-semibold uppercase tracking-wide text-faint">
                        Drawing tools {replayOn ? "· disabled during replay" : ""}
                      </p>
                      <div className="max-h-[48vh] space-y-2 overflow-y-auto pr-0.5">
                        {TOOL_CATEGORIES.map((category) => (
                          <div key={category.id}>
                            <p className="px-1 pb-1 text-[9.5px] font-semibold uppercase tracking-wide text-faint">{category.label}</p>
                            <div className="grid grid-cols-6 gap-1">
                              {category.tools.map((tool) => {
                                const Icon = TOOL_ICONS[tool];
                                const label = toolDisplayLabel(tool);
                                const disabled = replayOn && tool !== "cursor";
                                return (
                                  <button
                                    key={tool}
                                    type="button"
                                    title={replayOn && tool !== "cursor" ? `${label} (disabled during replay)` : label}
                                    aria-label={label}
                                    aria-pressed={activeTool === tool}
                                    disabled={disabled}
                                    onClick={() => {
                                      pickTool(tool, category.id);
                                      setMobileMenu(null);
                                    }}
                                    className={cls(
                                      "focus-ring flex h-9 w-full cursor-pointer items-center justify-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-35",
                                      activeTool === tool ? "bg-[var(--chart-active)] text-ink" : "text-muted hover:bg-surface-2 hover:text-ink",
                                    )}
                                  >
                                    <Icon size={19} />
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        ))}
                        <div>
                          <p className="px-1 pb-1 text-[9.5px] font-semibold uppercase tracking-wide text-faint">Direct</p>
                          <div className="grid grid-cols-6 gap-1">
                            {DIRECT_TOOLS.map((tool) => {
                              const Icon = TOOL_ICONS[tool];
                              const label = toolDisplayLabel(tool);
                              return (
                                <button
                                  key={tool}
                                  type="button"
                                  title={label}
                                  aria-label={label}
                                  aria-pressed={activeTool === tool}
                                  disabled={replayOn}
                                  onClick={() => {
                                    pickTool(tool);
                                    setMobileMenu(null);
                                  }}
                                  className={cls(
                                    "focus-ring flex h-9 w-full cursor-pointer items-center justify-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-35",
                                    activeTool === tool ? "bg-[var(--chart-active)] text-ink" : "text-muted hover:bg-surface-2 hover:text-ink",
                                  )}
                                >
                                  <Icon size={19} />
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                      <div className="mt-1.5 grid grid-cols-2 gap-1 border-t border-line pt-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            useChart.getState().setMagnet(!magnet);
                          }}
                          disabled={replayOn}
                          className={cls(
                            "focus-ring flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-full text-[11.5px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-35",
                            magnet ? "bg-[var(--chart-active)] text-accent" : "text-muted hover:bg-surface-2 hover:text-ink",
                          )}
                        >
                          <SlkUiGlyph name="magnet" size={16} /> Magnet
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            useChart.getState().setKeepDrawing(!keepDrawing);
                          }}
                          disabled={replayOn}
                          className={cls(
                            "focus-ring flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-full text-[11.5px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-35",
                            keepDrawing ? "bg-[var(--chart-active)] text-accent" : "text-muted hover:bg-surface-2 hover:text-ink",
                          )}
                        >
                          <SlkUiGlyph name="keepDrawing" size={16} /> Keep drawing
                        </button>
                      </div>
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
                  <SlkUiGlyph name="undo" size={18} />
                </button>
                <button
                  type="button"
                  title="Redo drawing change"
                  aria-label="Redo drawing change"
                  disabled={!canRedo}
                  onClick={() => useChart.getState().redoDrawings()}
                  className={cls(ICON_BTN, "h-10 w-10")}
                >
                  <SlkUiGlyph name="redo" size={18} />
                </button>
                <button
                  type="button"
                  title={panelOpen ? "Hide side panel" : "Show side panel"}
                  aria-label={panelOpen ? "Hide side panel" : "Show side panel"}
                  aria-pressed={panelOpen}
                  onClick={() => setPanelOpen((v) => !v)}
                  className={cls(ICON_BTN, "h-10 w-10", panelOpen && "bg-surface-2 text-ink")}
                >
                  <SlkUiGlyph name="panelToggle" size={19} />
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
                            className="flex w-full cursor-pointer items-center gap-2.5 rounded-full px-3 py-2 text-left text-[13px] text-muted transition-colors hover:bg-surface-2 hover:text-ink"
                          >
                            <Icon size={15} className="shrink-0" />
                            {item.label}
                          </button>
                        );
                      })}
                      <div className="my-1 h-px bg-line" />
                      <Link
                        href="/journal"
                        onClick={() => setMobileMenu(null)}
                        role="menuitem"
                        className="flex items-center justify-between rounded-full px-3 py-2 text-[13px] text-muted transition-colors hover:bg-surface-2 hover:text-ink"
                      >
                        Trade journal <ArrowUpRight size={13} />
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

        {/* Resize handle: drag to widen the dock (SLK Radar behaviour); the chart reflows live */}
        {panelOpen ? (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Panel width. Drag, or use the arrow keys; double-click for the usual width."
            aria-valuenow={Math.round(panelWidth)}
            aria-valuemin={DOCK_MIN}
            aria-valuemax={DOCK_MAX}
            tabIndex={0}
            onPointerDown={startPanelResize}
            onDoubleClick={() => setStoredPanelWidth(DOCK_DEFAULT)}
            onKeyDown={onPanelResizeKeyDown}
            className={cls(
              "focus-ring hidden w-1.5 shrink-0 cursor-col-resize touch-none select-none transition-colors lg:block",
              resizingPanel ? "bg-accent/40" : "bg-transparent hover:bg-accent/20",
            )}
          />
        ) : null}

        {/* Dock: overlay drawer below lg, docked resizable column on desktop */}
        {panelOpen ? (
          <ChartSidePanel
            slot={active}
            candles={visibleCandles}
            selectedDrawingId={selectedDrawingId}
            onSelectDrawing={setSelectedDrawingId}
            tab={panelTab}
            onTab={setPanelTab}
            onClose={() => setPanelOpen(false)}
            onSelectInstrument={selectInstrument}
            onDrawingCreated={setSelectedDrawingId}
            className="fixed inset-y-0 right-0 z-50 w-[min(92vw,320px)] shadow-[var(--c-shadow)] lg:static lg:inset-auto lg:z-auto lg:w-[var(--panel-w,300px)] lg:shrink-0 lg:shadow-none"
            style={{ "--panel-w": `${panelWidth}px` } as React.CSSProperties}
          />
        ) : null}

        {/* Right icon rail (40px) */}
        <aside className="hidden w-10 shrink-0 flex-col items-center gap-1 border-l border-line bg-surface py-1.5 md:flex" aria-label="Chart panels">
          {PANEL_TABS.map((t) => {
            const Icon = t.icon;
            const activeTab = panelOpen && panelTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                title={t.id === "objects" ? "Object tree and data window" : t.label}
                aria-label={t.id === "objects" ? "Object tree and data window" : t.label}
                aria-pressed={activeTab}
                onClick={() => togglePanelTab(t.id)}
                className={cls(
                  "focus-ring relative flex h-9 w-9 cursor-pointer items-center justify-center rounded-full transition-colors",
                  activeTab ? "bg-[var(--chart-active)] text-ink" : "text-muted hover:bg-surface-2 hover:text-ink",
                )}
              >
                <Icon size={21} />
                {t.id === "alerts" && recentAlerts > 0 ? (
                  <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-down" aria-hidden="true" />
                ) : null}
              </button>
            );
          })}
        </aside>
      </div>

      {/* ------------------------------------------------------------------ */}
      {/* Tool flyouts (fixed so they are not clipped by the rail scroll)     */}
      {/* ------------------------------------------------------------------ */}
      {openFlyout
        ? (() => {
            const category = TOOL_CATEGORIES.find((c) => c.id === openFlyout.id);
            const style = { top: openFlyout.top, left: 56 };
            const shell = "fixed z-[70] max-h-[70vh] overflow-y-auto rounded-[18px] border border-line bg-surface p-2 shadow-[var(--c-shadow)] animate-fade-up";
            if (openFlyout.id === "magnet") {
              return (
                <div ref={flyoutRef} role="menu" aria-label="Magnet options" className={cls(shell, "w-[226px]")} style={style}>
                  <p className="px-2 py-1 text-[10.5px] font-semibold uppercase tracking-wide text-faint">Magnet options</p>
                  {(
                    [
                      { value: "weak", label: "Weak magnet", hint: "Snaps to nearest O / H / L / C" },
                      { value: "strong", label: "Strong magnet", hint: "Snaps to the candle high or low" },
                    ] as const
                  ).map((opt) => {
                    const checked = magnet && magnetStrength === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        role="menuitemradio"
                        aria-checked={checked}
                        onClick={() => pickMagnetStrength(opt.value)}
                        className={cls(
                          "flex w-full cursor-pointer items-start justify-between gap-2 rounded-xl px-3 py-2 text-left text-[12.5px] transition-colors",
                          checked ? "bg-[var(--chart-active)] font-medium text-ink" : "text-muted hover:bg-surface-2 hover:text-ink",
                        )}
                      >
                        <span>
                          <span className="block">{opt.label}</span>
                          <span className="block text-[10px] text-faint">{opt.hint}</span>
                        </span>
                        {checked ? <Check size={13} className="mt-0.5 shrink-0 text-accent" /> : null}
                      </button>
                    );
                  })}
                </div>
              );
            }
            if (openFlyout.id === "remove") {
              return (
                <div ref={flyoutRef} role="menu" aria-label="Remove drawings" className={cls(shell, "w-[248px]")} style={style}>
                  <p className="px-2 py-1 text-[10.5px] font-semibold uppercase tracking-wide text-faint">Remove drawings</p>
                  <button
                    type="button"
                    role="menuitem"
                    disabled={activeDrawingsCount === 0}
                    onClick={() => removeDrawings("chart")}
                    className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-[12.5px] text-muted transition-colors hover:bg-down/10 hover:text-down disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    Remove drawings on this chart <span className="tabular text-[10.5px] text-faint">{activeDrawingsCount}</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    disabled={totalDrawings === 0}
                    onClick={() => removeDrawings("all")}
                    className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-[12.5px] text-muted transition-colors hover:bg-down/10 hover:text-down disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    Remove all drawings <span className="tabular text-[10.5px] text-faint">{totalDrawings}</span>
                  </button>
                </div>
              );
            }
            if (category?.id === "icons") {
              const fav = favouriteTools.includes("icon");
              return (
                <div ref={flyoutRef} role="dialog" aria-label="Emojis and icons" className="fixed z-[70] animate-fade-up" style={style}>
                  <SlkGlyphPicker
                    value={activeIcon}
                    onPick={pickIconGlyph}
                    favourite={fav}
                    onToggleFavourite={() => useChart.getState().toggleFavouriteTool("icon")}
                  />
                </div>
              );
            }
            if (category) {
              return (
                <div ref={flyoutRef} role="menu" aria-label={category.label} className={cls(shell, "w-[262px]")} style={style}>
                  <p className="px-2 py-1 text-[10.5px] font-semibold uppercase tracking-wide text-faint">{category.label}</p>
                  {category.tools.map((tool) => {
                    const Icon = TOOL_ICONS[tool];
                    const selected = activeTool === tool;
                    const label = toolDisplayLabel(tool);
                    const fav = tool !== "cursor" && tool !== "eraser" && favouriteTools.includes(tool as DrawingKind);
                    return (
                      <div key={tool} className="flex items-center gap-1">
                        <button
                          type="button"
                          role="menuitemradio"
                          aria-checked={selected}
                        disabled={replayOn}
                          onClick={() => pickTool(tool, category.id)}
                          className={cls(
                            "flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[12.5px] transition-colors disabled:cursor-not-allowed disabled:opacity-35",
                            selected ? "bg-[var(--chart-active)] font-medium text-ink" : "text-muted hover:bg-surface-2 hover:text-ink",
                          )}
                        >
                          <Icon size={20} className={selected ? "shrink-0 text-accent" : "shrink-0 text-muted"} />
                          <span className="truncate">{label}</span>
                        </button>
                        {tool !== "cursor" && tool !== "eraser" ? (
                          <button
                            type="button"
                            title={fav ? "Remove from favourites" : "Add to favourites"}
                            aria-label={fav ? `Remove ${label} from favourites` : `Add ${label} to favourites`}
                            aria-pressed={fav}
                            onClick={() => useChart.getState().toggleFavouriteTool(tool)}
                            className={cls("focus-ring flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors hover:bg-surface-2", fav ? "text-warn" : "text-faint hover:text-ink")}
                          >
                            <SlkUiGlyph name="favourites" size={15} className={fav ? "[&_svg_path]:fill-current" : undefined} />
                          </button>
                        ) : (
                          <span className="w-7" />
                        )}
                      </div>
                    );
                  })}
                </div>
              );
            }
            return null;
          })()
        : null}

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

function SmcModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const smc = useChart((s) => s.smc);
  const update = useChart((s) => s.updateSmc);
  const smcOptions = useChart((s) => s.smcOptions);
  const updateSmcOptions = useChart((s) => s.updateSmcOptions);
  const items: Array<{ key: keyof typeof smc; label: string; description: string }> = [
    { key: "swings", label: "Swing points", description: "Confirmed pivots marked at the pivot high/low (HH / HL / LH / LL)." },
    { key: "labels", label: "Swing labels", description: "Text labels beside pivots, including EQH / EQL for equal highs and lows." },
    { key: "events", label: "BOS & CHoCH", description: "Close-based Break of Structure / Change of Character with the origin swing level and break marker." },
    { key: "fvg", label: "Fair value gaps", description: "Fresh and partially filled 3-candle imbalances, including inverse FVGs. Fill % is shown as the zone fills." },
    { key: "orderBlocks", label: "Order blocks & breakers", description: "Active (untested) order blocks; failed blocks flip to breakers on a close through the far edge." },
    { key: "liquidity", label: "Liquidity pools & sweeps", description: "Resting EQH / EQL and swing liquidity, with recent wick sweeps marked by an ×." },
    { key: "dealingRange", label: "Dealing range (premium / discount)", description: "Shaded premium and discount zones with equilibrium for the active dealing range." },
  ];
  const resetOptions = () => updateSmcOptions({ ...DEFAULT_STRUCTURE_OPTIONS });
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Smart-money structure overlays"
      subtitle="Deterministic, causal calculations from the loaded candles — no AI involved. Settings apply to every chart slot and persist in this browser."
      size="lg"
      footer={
        <>
          <div className="flex-1" />
          <Button variant="primary" onClick={onClose}>
            Done
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <section className="rounded-[18px] border border-line bg-surface">
          <div className="flex items-center justify-between border-b border-line px-3 py-2">
            <p className="text-xs font-semibold text-ink">Chart overlays</p>
            <span className="text-[10.5px] text-faint">
              {Object.values(smc).filter(Boolean).length} of {Object.keys(smc).length} active
            </span>
          </div>
          <div className="space-y-3.5 px-3 py-3">
            {items.map((item) => (
              <Toggle key={item.key} checked={Boolean(smc[item.key])} onChange={(v) => update({ [item.key]: v })} label={item.label} description={item.description} />
            ))}
          </div>
        </section>

        <section className="rounded-[18px] border border-line bg-surface">
          <div className="flex items-center justify-between border-b border-line px-3 py-2">
            <p className="text-xs font-semibold text-ink">Detection settings</p>
            <button
              type="button"
              onClick={resetOptions}
              className="focus-ring inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-medium text-muted transition hover:bg-surface-2 hover:text-ink"
            >
              <RotateCcw size={11} /> Reset
            </button>
          </div>
          <div className="grid gap-3 px-3 py-3 sm:grid-cols-3">
            <Field label="Swing length" hint="Bars each side to confirm a pivot.">
              <Input
                type="number"
                min={1}
                max={20}
                step={1}
                value={smcOptions.swingLength}
                aria-label="Swing length"
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isFinite(v)) updateSmcOptions({ swingLength: v });
                }}
                className="h-8 text-xs"
              />
            </Field>
            <Field label="Equal tolerance %" hint="Distance for EQH / EQL.">
              <Input
                type="number"
                min={0}
                max={2}
                step={0.05}
                value={smcOptions.equalTolerancePct}
                aria-label="Equal high/low tolerance percent"
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isFinite(v)) updateSmcOptions({ equalTolerancePct: v });
                }}
                className="h-8 text-xs"
              />
            </Field>
            <Field label="Range lookback" hint="Bars in the dealing range.">
              <Input
                type="number"
                min={10}
                max={500}
                step={10}
                value={smcOptions.rangeLookback}
                aria-label="Dealing range lookback bars"
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isFinite(v)) updateSmcOptions({ rangeLookback: v });
                }}
                className="h-8 text-xs"
              />
            </Field>
          </div>
          <p className="border-t border-line px-3 py-2 text-[10.5px] leading-relaxed text-muted">
            Changes recalculate the overlay and the Structure panel immediately. Larger swing length means fewer, more significant pivots.
          </p>
        </section>

        <div className="rounded-[18px] border border-line bg-surface-2/60 px-4 py-3 text-[11px] leading-relaxed text-muted">
          Each zone carries a causal lifecycle: FVG fresh → partial fill % → filled, order block active → tested → invalidated / breaker, liquidity resting → wick
          sweep → broken on close. Swing pivots are only confirmed after the swing length elapses, and BOS / CHoCH count only on candle closes — overlays are context,
          not signals.
        </div>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Appearance
// ---------------------------------------------------------------------------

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
        <div>
          <p className="mb-2 text-xs font-semibold text-ink">Chart layout</p>
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4" role="group" aria-label="Chart layout">
            {([1, 2, 3, 4] as LayoutCount[]).map((n) => (
              <button
                key={n}
                type="button"
                aria-pressed={layout === n}
                onClick={() => useChart.getState().setLayout(n)}
                className={cls(
                  "focus-ring flex h-9 items-center justify-center gap-2 rounded-full border text-[12.5px] font-medium transition-colors",
                  layout === n ? "border-accent/40 bg-accent/10 text-accent" : "border-line bg-surface text-muted hover:bg-surface-2 hover:text-ink",
                )}
              >
                <LayoutGlyph n={n} />
                {n === 1 ? "Single" : `${n} charts`}
              </button>
            ))}
          </div>
        </div>
        <div className="rounded-[18px] border border-line bg-surface-2/60 p-4">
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
          <div className="rounded-[18px] border border-dashed border-line px-4 py-8 text-center">
            <p className="text-sm font-medium text-ink">No saved layouts yet</p>
            <p className="mt-1 text-xs text-muted">Save your current multi-chart setup to switch between strategies quickly. Layouts sync to your account when Supabase is connected.</p>
          </div>
        ) : (
          <ul className="space-y-2">
            {savedLayouts.map((l) => (
              <li key={l.id} className="flex flex-col gap-2 rounded-[18px] border border-line bg-surface p-4 sm:flex-row sm:items-center sm:justify-between">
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
