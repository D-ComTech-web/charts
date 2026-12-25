"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowUpRight,
  BellPlus,
  BellRing,
  Brain,
  Calculator,
  CalendarDays,
  Check,
  ChevronDown,
  Eye,
  EyeOff,
  Layers,
  Lock,
  LockOpen,
  PanelRight,
  Plus,
  Radar,
  Send,
  SlidersHorizontal,
  Sparkles,
  Square,
  Star,
  Trash2,
  TrendingUp,
  X,
  type LucideIcon,
} from "lucide-react";
import { InstrumentIcon } from "@/components/instrument-icon";
import { InstrumentPickerModal } from "@/components/instrument-picker";
import { ObjectsDataDock } from "./ObjectTreeDock";
import { SlkGlyphPicker } from "./SlkGlyphPicker";
import { SlkGlyph } from "./slk-tool-icons";
import { iconGlyphLabel, parseIconGlyph } from "@/lib/slk-glyphs";
import { BiasAlertsPanel } from "./BiasAlertsPanel";
import { NewsCalendarPanel, useCalendarFeed } from "./NewsCalendarPanel";
import { Badge, Button, EmptyState, Field, Input, Select, Toggle } from "@/components/ui";
import { fetchAiStatus, streamAi } from "@/lib/client/api";
import { useQuotes } from "@/lib/client/queries";
import { toast } from "@/lib/client/toast";
import { buildAnalysisContext } from "@/lib/ai-context";
import { ALERT_CONDITIONS, alertConditionDef, type AlertConditionType } from "@/lib/alerts";
import { cls, fmtDateTime, fmtPct, fmtPrice } from "@/lib/format";
import { INDICATOR_DEFS, indicatorDef, latestIndicatorSnapshot, type IndicatorType } from "@/lib/indicators";
import { calendarRangeLabel } from "@/lib/market/economic-calendar";
import { findInstrument, instrumentLabel } from "@/lib/market/instruments";
import { calculateLotSize, formatLotSize, formatPipSize, pipSizeForAssetClass, unitLabelForSlot, type RiskMode, type StopMode } from "@/lib/lot-size";
import { analyzeStructure } from "@/lib/structure";
import type { VolumeProfileMode } from "@/lib/volume-profile";
import { providerInfo, timeframeLabel, type Candle, type ProviderId } from "@/lib/types";
import { useAi } from "@/store/ai";
import { useAlerts } from "@/store/alerts";
import { DRAWING_TOOLS, drawingContextKey, drawingToolMeta, useChart, type ChartSlot, type Drawing, type DrawingKind } from "@/store/chart";
import { usePreferences } from "@/store/preferences";
import { useWatchlist } from "@/store/watchlist";

export type PanelTab = "watchlist" | "objects" | "indicators" | "structure" | "alerts" | "bias" | "news" | "ai" | "lots";

const EMPTY: Drawing[] = [];

const KIND_ICON: Partial<Record<DrawingKind, string>> = {
  trend: "／",
  ray: "↗",
  infoLine: "ⓘ",
  extended: "↔",
  trendAngle: "∡",
  horizontal: "─",
  horizontalRay: "→",
  vertical: "│",
  crossLine: "✛",
  channel: "▱",
  regressionTrend: "⌁",
  flatTopBottom: "⊓",
  disjointChannel: "▰",
  rect: "▭",
  rotatedRect: "◇",
  ellipse: "○",
  circle: "◯",
  triangle: "△",
  pitchfork: "⑂",
  schiffPitchfork: "⑂",
  fib: "ƒ",
  fibExt: "ƒ⁺",
  fibChannel: "ƒc",
  fibTimeZone: "ƒt",
  gannBox: "⊞",
  gannFan: "⌔",
  xabcd: "X",
  abcd: "AB",
  headShoulders: "H&S",
  trianglePattern: "▲",
  threeDrives: "3D",
  elliottImpulse: "5W",
  elliottCorrection: "ABC",
  text: "T",
  note: "N",
  priceNote: "₦",
  callout: "▣",
  priceLabel: "₮",
  flagMark: "⚑",
  arrow: "→",
  arrowMarker: "➤",
  arrowUp: "↑",
  arrowDown: "↓",
  brush: "✎",
  highlighter: "▌",
  path: "⌇",
  polyline: "⌁",
  arc: "⌒",
  curve: "∿",
  long: "▲",
  short: "▼",
  measure: "⇕",
  dateRange: "▤",
  datePriceRange: "▦",
  priceRange: "↕",
  anchoredVwap: "VW",
  fixedRangeVolumeProfile: "VP",
  anchoredVolumeProfile: "vp",
  icon: "◉",
};

/** Object-row marker: SLK emoji image or icon glyph for Icon drawings, the compact text hint otherwise. */
function DrawingRowGlyph({ kind, text, color }: { kind: DrawingKind; text?: string; color: string }) {
  if (kind !== "icon") return <>{KIND_ICON[kind] ?? "•"}</>;
  const glyph = parseIconGlyph(text);
  if (glyph.kind === "emoji") {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={glyph.src} alt="" width={16} height={16} draggable={false} className="select-none" />;
  }
  if (glyph.kind === "icon") return <SlkGlyph markup={glyph.markup} size={16} className="text-ink" />;
  return <span style={{ color }}>{glyph.text}</span>;
}

// ---------------------------------------------------------------------------
// Indicator manager (used in the side panel and the toolbar modal)
// ---------------------------------------------------------------------------

export function IndicatorManager() {
  const indicators = useChart((s) => s.indicators);
  const addIndicator = useChart((s) => s.addIndicator);
  const removeIndicator = useChart((s) => s.removeIndicator);
  const toggleIndicator = useChart((s) => s.toggleIndicator);
  const setIndicatorParams = useChart((s) => s.setIndicatorParams);
  const setIndicatorStyle = useChart((s) => s.setIndicatorStyle);
  const presets = useChart((s) => s.indicatorPresets);
  const saveIndicatorPreset = useChart((s) => s.saveIndicatorPreset);
  const applyIndicatorPreset = useChart((s) => s.applyIndicatorPreset);
  const deleteIndicatorPreset = useChart((s) => s.deleteIndicatorPreset);
  const vp = useChart((s) => s.volumeProfile);
  const updateVolumeProfile = useChart((s) => s.updateVolumeProfile);
  const [addType, setAddType] = useState<IndicatorType>("rsi");
  const [presetName, setPresetName] = useState("");

  const already = new Set(indicators.map((i) => i.type));
  const canAdd = (t: IndicatorType) => t === "sma" || t === "ema" || !already.has(t);
  const addable = INDICATOR_DEFS.filter((d) => canAdd(d.type));
  const selectedDef = indicatorDef(addType);
  const selectedDisabled = !addable.some((d) => d.type === addType);

  return (
    <div className="space-y-3">
      <div className="rounded-[18px] border border-line bg-surface-2/60 p-3">
        <Toggle
          checked={vp.enabled}
          onChange={(v) => updateVolumeProfile({ enabled: v })}
          label={<span className="text-xs font-semibold">Volume Profile</span>}
          description="Volume traded by price, drawn on the price pane with POC and value-area (VAH/VAL) levels. Markets without volume data show a clear notice instead of fabricated values."
        />
        {vp.enabled ? (
          <div className="mt-3 grid grid-cols-2 gap-2">
            <label className="block">
              <span className="mb-0.5 block text-[10px] font-medium text-muted">Range</span>
              <Select
                value={vp.mode}
                onChange={(e) => updateVolumeProfile({ mode: e.target.value as VolumeProfileMode })}
                className="h-7 text-xs"
                aria-label="Volume profile range"
              >
                <option value="visible">Visible range</option>
                <option value="session">UTC session</option>
                <option value="fixed">Fixed bars</option>
              </Select>
            </label>
            <label className="block">
              <span className="mb-0.5 block text-[10px] font-medium text-muted">Rows</span>
              <Input
                type="number"
                min={6}
                max={80}
                value={vp.rows}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isFinite(v)) updateVolumeProfile({ rows: v });
                }}
                className="h-7 px-2 text-xs"
                aria-label="Volume profile rows"
              />
            </label>
            <label className="block">
              <span className="mb-0.5 block text-[10px] font-medium text-muted">Value area %</span>
              <Input
                type="number"
                min={50}
                max={95}
                value={vp.valueAreaPct}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isFinite(v)) updateVolumeProfile({ valueAreaPct: v });
                }}
                className="h-7 px-2 text-xs"
                aria-label="Value area percent"
              />
            </label>
            <label className="block">
              <span className="mb-0.5 block text-[10px] font-medium text-muted">Fixed bars</span>
              <Input
                type="number"
                min={20}
                max={500}
                value={vp.fixedBars}
                disabled={vp.mode !== "fixed"}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isFinite(v)) updateVolumeProfile({ fixedBars: v });
                }}
                className="h-7 px-2 text-xs disabled:opacity-50"
                aria-label="Fixed range bars"
              />
            </label>
          </div>
        ) : null}
      </div>
      <div className="rounded-[18px] border border-line bg-surface-2/60 p-3">
        <p className="text-xs font-semibold text-ink">Add indicator</p>
        <div className="mt-2 flex flex-col gap-2 sm:flex-row">
          <Select
            value={selectedDisabled ? (addable[0]?.type ?? "rsi") : addType}
            onChange={(e) => setAddType(e.target.value as IndicatorType)}
            aria-label="Indicator to add"
            className="h-8 flex-1 text-xs"
          >
            {addable.map((d) => (
              <option key={d.type} value={d.type}>
                {d.label} · {d.category}
              </option>
            ))}
          </Select>
          <Button
            variant="primary"
            size="sm"
            icon={<Plus size={14} />}
            onClick={() => {
              const t = selectedDisabled ? addable[0]?.type : addType;
              if (!t) return;
              addIndicator(t);
            }}
            disabled={addable.length === 0}
          >
            Add
          </Button>
        </div>
        <p className="mt-2 text-[11px] leading-relaxed text-muted">
          {selectedDisabled ? "This indicator is already on the chart." : selectedDef.description}
          {selectedDef.pane === "oscillator" ? " Renders in its own pane below price." : " Renders over the price chart."}
        </p>
      </div>

      <div>
        <div className="mb-2 flex items-center justify-between">
          <p className="text-xs font-semibold text-ink">On this chart</p>
          <span className="text-[11px] text-faint">{indicators.filter((i) => i.visible).length} visible</span>
        </div>
        {indicators.length === 0 ? (
          <EmptyState icon={<Layers size={18} />} title="No indicators yet" description="Add a moving average, oscillator or overlay above." className="rounded-[18px] border border-dashed border-line" />
        ) : (
          <ul className="space-y-2">
            {indicators.map((ind) => {
              const def = indicatorDef(ind.type);
              return (
                <li key={ind.id} className={cls("rounded-[18px] border border-line bg-surface p-2.5", !ind.visible && "opacity-60")}>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-line bg-surface-2 font-mono text-[10px] font-semibold text-accent">
                        {def.label.slice(0, 2).toUpperCase()}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-ink">{def.label}</p>
                        <p className="text-[10px] text-faint">{def.pane === "oscillator" ? "Separate pane" : "Price overlay"}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() => toggleIndicator(ind.id)}
                        className="focus-ring rounded-full p-1.5 text-muted transition hover:bg-surface-2 hover:text-ink"
                        title={ind.visible ? "Hide indicator" : "Show indicator"}
                        aria-label={ind.visible ? `Hide ${def.label}` : `Show ${def.label}`}
                      >
                        {ind.visible ? <Eye size={14} /> : <EyeOff size={14} />}
                      </button>
                      <button
                        type="button"
                        onClick={() => removeIndicator(ind.id)}
                        className="focus-ring rounded-full p-1.5 text-muted transition hover:bg-down/10 hover:text-down"
                        title="Remove indicator"
                        aria-label={`Remove ${def.label}`}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                  {def.params.length > 0 ? (
                    <div className="mt-2 grid grid-cols-2 gap-2">
                      {def.params.map((p) => {
                        const value = ind.params[p.key] ?? p.default;
                        return (
                          <label key={p.key} className="block">
                            <span className="mb-0.5 block text-[10px] font-medium text-muted">{p.label}</span>
                            <Input
                              type="number"
                              min={p.min}
                              max={p.max}
                              step={p.step}
                              value={value}
                              onChange={(e) => {
                                const v = Number(e.target.value);
                                if (!Number.isFinite(v)) return;
                                setIndicatorParams(ind.id, { ...ind.params, [p.key]: Math.min(p.max, Math.max(p.min, v)) });
                              }}
                              className="h-7 px-2 text-xs"
                            />
                          </label>
                        );
                      })}
                    </div>
                  ) : null}
                  <div className="mt-2 flex flex-wrap items-center gap-3 border-t border-line/70 pt-2">
                    <label className="flex items-center gap-1.5 text-[10px] font-medium text-muted">
                      Colour
                      <input
                        type="color"
                        aria-label={`${def.label} colour`}
                        value={/^#[0-9a-fA-F]{6}$/.test(ind.color ?? "") ? ind.color! : /^#[0-9a-fA-F]{6}$/.test(def.colors[0] ?? "") ? def.colors[0]! : "#0072f5"}
                        onChange={(e) => setIndicatorStyle(ind.id, { color: e.target.value })}
                        className="h-6 w-7 cursor-pointer rounded border border-line bg-surface p-0.5"
                      />
                    </label>
                    <label className="flex items-center gap-1.5 text-[10px] font-medium text-muted">
                      Width
                      <Select
                        aria-label={`${def.label} line width`}
                        value={String(ind.lineWidth ?? 2)}
                        onChange={(e) => setIndicatorStyle(ind.id, { lineWidth: Number(e.target.value) })}
                        className="h-6 w-14 px-1 text-[10px]"
                      >
                        <option value="1">1</option>
                        <option value="2">2</option>
                        <option value="3">3</option>
                      </Select>
                    </label>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div>
        <p className="mb-2 text-xs font-semibold text-ink">Presets</p>
        <div className="flex gap-2">
          <Input
            value={presetName}
            maxLength={60}
            onChange={(e) => setPresetName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && indicators.length > 0) {
                saveIndicatorPreset(presetName);
                setPresetName("");
              }
            }}
            placeholder="e.g. Trend + momentum"
            aria-label="Indicator preset name"
            className="h-8 flex-1 text-xs"
          />
          <Button
            variant="secondary"
            size="sm"
            disabled={indicators.length === 0}
            onClick={() => {
              saveIndicatorPreset(presetName);
              setPresetName("");
            }}
          >
            Save
          </Button>
        </div>
        {presets.length > 0 ? (
          <ul className="mt-2 space-y-1.5">
            {presets.map((preset) => (
              <li key={preset.id} className="flex items-center justify-between gap-2 rounded-lg border border-line bg-surface px-2 py-1.5">
                <div className="min-w-0">
                  <p className="truncate text-[11.5px] font-medium text-ink">{preset.name}</p>
                  <p className="truncate text-[10px] text-faint">{preset.indicators.map((i) => indicatorDef(i.type).label).join(", ") || "Empty set"}</p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <Button variant="secondary" size="sm" onClick={() => applyIndicatorPreset(preset.id)}>
                    Apply
                  </Button>
                  <button
                    type="button"
                    aria-label={`Delete preset ${preset.name}`}
                    title="Delete preset"
                    onClick={() => deleteIndicatorPreset(preset.id)}
                    className="rounded-md p-1.5 text-faint transition hover:bg-down/10 hover:text-down"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-[10.5px] leading-relaxed text-faint">
            Save the current indicator set (types, params, colours and widths) to reuse it. Presets stay in this
            browser workspace for now; cloud sync of indicator presets is tracked with the sync overhaul.
          </p>
        )}
      </div>
      <p className="text-[11px] leading-relaxed text-faint">
        Indicator values are computed from the loaded candles in the browser (and identically on the server for the AI context). Settings persist in this browser and sync when signed in.
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Watchlist dock panel (real quotes + CRUD through the shared watchlist store)
// ---------------------------------------------------------------------------

function WatchlistPanel({
  slot,
  onSelectInstrument,
  onClose,
}: {
  slot: ChartSlot;
  onSelectInstrument?: (provider: ProviderId, symbol: string) => void;
  onClose: () => void;
}) {
  const lists = useWatchlist((s) => s.lists);
  const activeListId = useWatchlist((s) => s.activeListId);
  const setActiveList = useWatchlist((s) => s.setActiveList);
  const addList = useWatchlist((s) => s.addList);
  const addItem = useWatchlist((s) => s.addItem);
  const removeItem = useWatchlist((s) => s.removeItem);
  const quotesPollMs = usePreferences((s) => s.quotesPollMs);

  const activeList = lists.find((l) => l.id === activeListId) ?? lists[0];
  const items = activeList?.items ?? [];
  const [menuOpen, setMenuOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  const symbolsByProvider = useMemo(() => {
    const groups: Record<ProviderId, string[]> = { binance: [], oanda: [], fxcm: [], twelvedata: [], deriv: [], yahoo: [], demo: [] };
    for (const it of items) groups[it.provider].push(it.symbol);
    return groups;
  }, [items]);

  const binanceQ = useQuotes("binance", symbolsByProvider.binance, quotesPollMs);
  const oandaQ = useQuotes("oanda", symbolsByProvider.oanda, quotesPollMs);
  const fxcmQ = useQuotes("fxcm", symbolsByProvider.fxcm, quotesPollMs);
  const twelvedataQ = useQuotes("twelvedata", symbolsByProvider.twelvedata, quotesPollMs);
  const derivQ = useQuotes("deriv", symbolsByProvider.deriv, quotesPollMs);
  const yahooQ = useQuotes("yahoo", symbolsByProvider.yahoo, quotesPollMs);
  const demoQ = useQuotes("demo", symbolsByProvider.demo, quotesPollMs);

  const quoteMap = useMemo(() => {
    const map = new Map<string, { price: number; changePercent: number; status: string }>();
    for (const [provider, q] of [
      ["binance", binanceQ.data],
      ["oanda", oandaQ.data],
      ["fxcm", fxcmQ.data],
      ["twelvedata", twelvedataQ.data],
      ["deriv", derivQ.data],
      ["yahoo", yahooQ.data],
      ["demo", demoQ.data],
    ] as const) {
      for (const quote of q?.quotes ?? []) map.set(`${provider}:${quote.symbol}`, quote);
    }
    return map;
  }, [binanceQ.data, oandaQ.data, fxcmQ.data, yahooQ.data, demoQ.data]);

  const anyLoading = binanceQ.isFetching || yahooQ.isFetching || demoQ.isFetching;
  const allError = items.length > 0 && binanceQ.isError && yahooQ.isError && demoQ.isError;
  const hasYahoo = symbolsByProvider.yahoo.length > 0;
  const hasBinance = symbolsByProvider.binance.length > 0;
  const hasDemo = symbolsByProvider.demo.length > 0;
  const status = allError
    ? { dot: "bg-faint", label: "Quotes unavailable", pulse: false }
    : hasBinance && hasYahoo
      ? { dot: "bg-warn", label: "Live + delayed", pulse: false }
      : hasBinance
        ? { dot: "bg-up", label: "Live", pulse: true }
        : hasYahoo
          ? { dot: "bg-warn", label: "Delayed", pulse: false }
          : hasDemo
            ? { dot: "bg-purple", label: "Sample", pulse: false }
            : null;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex h-9 shrink-0 items-center gap-2 border-b border-line px-2">
        <div className="relative min-w-0" ref={menuRef}>
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            className="focus-ring flex h-7 max-w-[176px] items-center gap-1 rounded-full px-2.5 text-[14px] font-semibold text-ink transition hover:bg-surface-2"
          >
            <span className="truncate">{activeList?.name ?? "Watchlist"}</span>
            <ChevronDown size={13} className="shrink-0 text-muted" />
          </button>
          {menuOpen ? (
            <div className="absolute left-0 top-full z-50 mt-1 w-60 rounded-[18px] border border-line bg-surface p-1 shadow-[var(--c-shadow)] animate-fade-up" role="menu">
              <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-faint">Watchlists</p>
              {lists.map((l) => (
                <button
                  key={l.id}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setActiveList(l.id);
                    setMenuOpen(false);
                  }}
                  className="flex w-full items-center justify-between gap-2 rounded-full px-3 py-2 text-left text-[12.5px] text-ink transition hover:bg-surface-2"
                >
                  <span className="truncate">{l.name}</span>
                  {l.id === activeList?.id ? <Check size={13} className="text-accent" /> : <span className="text-[10px] text-faint">{l.items.length}</span>}
                </button>
              ))}
              <div className="my-1 h-px bg-line" />
              <button
                type="button"
                onClick={() => {
                  addList("New watchlist");
                  setMenuOpen(false);
                }}
                className="flex w-full items-center gap-2 rounded-full px-3 py-2 text-left text-[12.5px] text-ink transition hover:bg-surface-2"
              >
                <Plus size={13} /> New watchlist
              </button>
              <Link
                href="/watchlist"
                onClick={() => setMenuOpen(false)}
                className="flex w-full items-center justify-between gap-2 rounded-full px-3 py-2 text-left text-[12.5px] text-muted transition hover:bg-surface-2 hover:text-ink"
              >
                Manage watchlists <ArrowUpRight size={12} />
              </Link>
            </div>
          ) : null}
        </div>
        {status ? (
          <span className="flex shrink-0 items-center gap-1 text-[11.5px] text-muted">
            <span className={cls("h-1.5 w-1.5 rounded-full", status.dot, status.pulse && "animate-dot")} />
            {status.label}
          </span>
        ) : null}
        {anyLoading ? <span className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-accent" title="Refreshing quotes" /> : null}
        <div className="min-w-0 flex-1" />
        <button
          type="button"
          onClick={() => setAddOpen(true)}
          title="Add symbol to watchlist"
          aria-label="Add symbol to watchlist"
          className="focus-ring flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-muted transition hover:bg-surface-2 hover:text-ink"
        >
          <Plus size={15} />
        </button>
        <button
          type="button"
          onClick={onClose}
          title="Hide panel"
          aria-label="Close panel"
          className="focus-ring flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-muted transition hover:bg-surface-2 hover:text-ink"
        >
          <PanelRight size={15} />
        </button>
      </div>

      <div className="grid shrink-0 grid-cols-[minmax(0,1fr)_64px_60px_28px] items-center gap-2 border-b border-line px-3 py-1.5 text-[11px] font-medium text-muted">
        <span>Symbol</span>
        <span className="text-right">Last</span>
        <span className="text-right">Chg%</span>
        <span />
      </div>

      {items.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center px-4 py-8 text-center">
          <p className="text-[13px] font-medium text-ink">No symbols in this list</p>
          <p className="mt-1 text-[11px] leading-relaxed text-muted">Add a market to start tracking live quotes next to your chart.</p>
          <Button variant="primary" size="sm" icon={<Plus size={14} />} className="mt-3" onClick={() => setAddOpen(true)}>
            Add symbol
          </Button>
        </div>
      ) : (
        <ul className="min-h-0 flex-1 overflow-y-auto py-1">
          {items.map((item) => {
            const q = quoteMap.get(`${item.provider}:${item.symbol}`);
            const up = q ? q.changePercent >= 0 : true;
            const isCurrent = item.provider === slot.provider && item.symbol === slot.symbol;
            return (
              <li key={item.id} className={cls("group flex h-8 items-center pr-1.5 transition-colors hover:bg-surface-2", isCurrent && "bg-surface-2")}>
                <button
                  type="button"
                  onClick={() => onSelectInstrument?.(item.provider, item.symbol)}
                  title={`Open ${instrumentLabel(item.provider, item.symbol)} on chart`}
                  className="focus-ring flex min-w-0 flex-1 items-center gap-2 rounded-md px-3 text-left"
                >
                  <span className="flex min-w-0 flex-1 items-center gap-2">
                    <InstrumentIcon provider={item.provider} symbol={item.symbol} size={17} />
                    <span className="truncate text-[13px] font-medium text-ink">{instrumentLabel(item.provider, item.symbol)}</span>
                  </span>
                  <span className="tabular w-[64px] shrink-0 text-right text-[12.5px] text-ink/90">{q ? fmtPrice(q.price) : "—"}</span>
                  <span className={cls("tabular w-[60px] shrink-0 text-right text-[12px] font-medium", q ? (up ? "text-up" : "text-down") : "text-faint")}>
                    {q ? fmtPct(q.changePercent) : "—"}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (activeList) removeItem(activeList.id, item.id);
                  }}
                  title={`Remove ${instrumentLabel(item.provider, item.symbol)} from ${activeList?.name ?? "watchlist"}`}
                  aria-label={`Remove ${instrumentLabel(item.provider, item.symbol)} from watchlist`}
                  className="focus-ring flex h-6 w-5 shrink-0 items-center justify-center rounded text-faint opacity-70 transition hover:bg-down/10 hover:text-down hover:opacity-100"
                >
                  <X size={12} />
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <InstrumentPickerModal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        current={null}
        title="Add symbol to watchlist"
        subtitle={`Pick a market to add to “${activeList?.name ?? "Watchlist"}”.`}
        onSelect={(provider, symbol) => {
          if (!activeList) {
            toast("No watchlist selected", { kind: "warning", message: "Create a watchlist first from the list menu." });
            setAddOpen(false);
            return;
          }
          const added = addItem(activeList.id, provider, symbol);
          if (added) {
            toast("Added to watchlist", { kind: "success", message: `${instrumentLabel(provider, symbol)} is now tracked in “${activeList.name}”.` });
          } else {
            toast("Already in watchlist", { kind: "info", message: `${instrumentLabel(provider, symbol)} is already in “${activeList.name}”.` });
          }
          setAddOpen(false);
        }}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Objects / drawings panel
// ---------------------------------------------------------------------------

function ObjectsPanel({ slotKey, selectedDrawingId, onSelectDrawing }: { slotKey: string; selectedDrawingId: string | null; onSelectDrawing: (id: string | null) => void }) {
  const stored = useChart((s) => s.drawings[slotKey]);
  const drawings = stored ?? EMPTY;
  const selected = selectedDrawingId ? drawings.find((d) => d.id === selectedDrawingId) ?? null : null;

  const patch = (id: string, p: Partial<Drawing>, history = true) => useChart.getState().updateDrawing(slotKey, id, p, history);
  const selectedMeta = selected ? drawingToolMeta(selected.kind) : null;
  const patchStyle = (p: Partial<Pick<Drawing, "color" | "width" | "lineStyle">>) => {
    if (!selected) return;
    patch(selected.id, p);
    useChart.getState().setToolStyle(selected.kind, {
      color: p.color ?? selected.color,
      width: p.width ?? selected.width,
      lineStyle: p.lineStyle ?? selected.lineStyle ?? "solid",
    });
  };

  return (
    <div className="space-y-3">
      {selected ? (
        <div className="rounded-[18px] border border-accent/30 bg-accent/[0.04] p-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-ink">Selected · {selectedMeta?.label ?? selected.kind}</p>
            <button type="button" onClick={() => onSelectDrawing(null)} className="rounded-full p-1 text-faint hover:bg-surface-2 hover:text-ink" aria-label="Deselect drawing">
              <X size={13} />
            </button>
          </div>
          <div className="mt-3 space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <Field label="Colour">
                <input
                  type="color"
                  value={/^#[0-9a-fA-F]{6}$/.test(selected.color) ? selected.color : "#0072f5"}
                  onChange={(e) => patchStyle({ color: e.target.value })}
                  className="h-8 w-full cursor-pointer rounded-lg border border-line bg-surface p-1"
                  aria-label="Drawing colour"
                />
              </Field>
              <Field label="Line width">
                <Select value={String(selected.width)} onChange={(e) => patchStyle({ width: Number(e.target.value) })} className="h-8 text-xs">
                  <option value="1">Thin (1)</option>
                  <option value="1.4">Regular (1.4)</option>
                  <option value="1.8">Medium (1.8)</option>
                  <option value="2.5">Bold (2.5)</option>
                  <option value="3.5">Heavy (3.5)</option>
                </Select>
              </Field>
            </div>
            <Field label="Line style" hint="New drawings of this tool reuse the selected colour, width and line style.">
              <Select
                value={selected.lineStyle ?? "solid"}
                onChange={(e) => patchStyle({ lineStyle: e.target.value as Drawing["lineStyle"] })}
                className="h-8 text-xs"
                aria-label="Drawing line style"
              >
                <option value="solid">Solid</option>
                <option value="dashed">Dashed</option>
                <option value="dotted">Dotted</option>
              </Select>
            </Field>
            {selected.kind === "icon" ? (
              <Field label="Marker glyph">
                <div className="space-y-1.5">
                  <p className="text-[11px] text-muted">
                    Current marker: <span className="font-medium text-ink">{iconGlyphLabel(selected.text)}</span>
                  </p>
                  <div className="overflow-hidden rounded-lg border border-line">
                    <SlkGlyphPicker value={selected.text ?? ""} onPick={(encoded) => patch(selected.id, { text: encoded })} inline />
                  </div>
                </div>
              </Field>
            ) : null}
            {selected.kind === "text" ||
            selected.kind === "note" ||
            selected.kind === "callout" ||
            selected.kind === "horizontal" ||
            selected.kind === "horizontalRay" ||
            selected.kind === "crossLine" ||
            selected.kind === "rect" ||
            selected.kind === "priceNote" ||
            selected.kind === "priceLabel" ||
            selected.kind === "flagMark" ||
            selected.kind === "arrowUp" ||
            selected.kind === "arrowDown" ||
            selected.kind === "arrowMarker" ? (
              <Field
                label={
                  selected.kind === "text" || selected.kind === "note"
                    ? "Text"
                    : selected.kind === "callout"
                      ? "Callout text"
                      : selected.kind === "priceNote"
                        ? "Sub-label (optional)"
                        : "Label (optional)"
                }
              >
                <Input
                  value={selected.text ?? ""}
                  maxLength={120}
                  placeholder={
                    selected.kind === "text" || selected.kind === "note"
                      ? "Note text"
                      : selected.kind === "callout"
                        ? "Callout text"
                        : selected.kind === "priceNote"
                          ? "e.g. Target zone"
                          : "e.g. Weekly open"
                  }
                  onChange={(e) => patch(selected.id, { text: e.target.value })}
                  className="h-8 text-xs"
                />
              </Field>
            ) : null}
            {selected.kind === "long" || selected.kind === "short" ? (
              <Field label="Risk : reward multiple" hint="The profit zone and target are positioned at entry ± (R:R × risk).">
                <Input
                  type="number"
                  min={0.1}
                  max={20}
                  step={0.1}
                  value={selected.extra?.rr ?? 2}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (!Number.isFinite(v)) return;
                    patch(selected.id, { extra: { ...selected.extra, rr: Math.min(20, Math.max(0.1, v)) } });
                  }}
                  className="h-8 text-xs"
                />
              </Field>
            ) : null}
            <div className="grid grid-cols-2 gap-2">
              <Toggle checked={Boolean(selected.locked)} onChange={(v) => patch(selected.id, { locked: v })} label={<span className="text-xs">Lock</span>} />
              <Toggle checked={Boolean(selected.hidden)} onChange={(v) => patch(selected.id, { hidden: v })} label={<span className="text-xs">Hide</span>} />
            </div>
            <Button
              variant="danger"
              size="sm"
              className="w-full"
              icon={<Trash2 size={13} />}
              onClick={() => {
                useChart.getState().removeDrawing(slotKey, selected.id);
                onSelectDrawing(null);
              }}
            >
              Delete drawing
            </Button>
          </div>
        </div>
      ) : (
        <p className="rounded-[18px] border border-dashed border-line px-3 py-2.5 text-[11px] leading-relaxed text-muted">
          Pick a tool from the left rail and click the chart to draw (multi-point tools ask for each anchor, Brush is click-and-drag). Click a drawing to select it — drag handles to reshape, or edit colour, line style, text and R:R here. Backspace deletes a selected drawing.
        </p>
      )}

      <div>
        <div className="mb-2 flex items-center justify-between gap-2">
          <p className="text-xs font-semibold text-ink">Objects on this chart</p>
          {drawings.length > 0 ? (
            <button
              type="button"
              onClick={() => {
                if (window.confirm(`Remove all ${drawings.length} drawings from this chart? You can undo with Ctrl+Z or the Undo button.`)) {
                  useChart.getState().clearContextDrawings(slotKey);
                  onSelectDrawing(null);
                }
              }}
              className="text-[11px] font-medium text-muted transition hover:text-down"
            >
              Clear all
            </button>
          ) : null}
        </div>
        {drawings.length === 0 ? (
          <EmptyState icon={<Layers size={18} />} title="No drawings on this chart" description="Tools include trend lines, channels, shapes, pitchfork, Fibonacci, ABCD patterns, positions, measure and freehand brush." className="rounded-[18px] border border-dashed border-line py-6" />
        ) : (
          <ul className="space-y-1">
            {drawings.map((d) => {
              const meta = drawingToolMeta(d.kind);
              const isSel = d.id === selectedDrawingId;
              return (
                <li
                  key={d.id}
                  className={cls(
                    "flex items-center gap-1.5 rounded-lg border px-2 py-1.5 transition",
                    isSel ? "border-accent/40 bg-accent/10" : "border-transparent hover:border-line hover:bg-surface-2",
                  )}
                >
                  <button type="button" onClick={() => onSelectDrawing(isSel ? null : d.id)} className="flex min-w-0 flex-1 items-center gap-2 text-left" title={meta.hint}>
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-line bg-surface text-[10px] font-semibold" style={{ color: d.color }}>
                      <DrawingRowGlyph kind={d.kind} text={d.text} color={d.color} />
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-xs font-medium text-ink">
                        {d.kind === "icon"
                          ? iconGlyphLabel(d.text)
                          : d.kind === "text" || d.kind === "note" || d.kind === "callout"
                            ? d.text?.trim() || meta.label
                            : meta.label}
                      </span>
                      <span className="block text-[10px] text-faint">
                        {d.points[0] ? `${fmtPrice(d.points[0].price)} · ${fmtDateTime(d.points[0].time * 1000)}` : ""}
                      </span>
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => patch(d.id, { hidden: !d.hidden })}
                    className="rounded-full p-1 text-faint transition hover:bg-surface hover:text-ink"
                    title={d.hidden ? "Show" : "Hide"}
                    aria-label={d.hidden ? "Show drawing" : "Hide drawing"}
                  >
                    {d.hidden ? <EyeOff size={13} /> : <Eye size={13} />}
                  </button>
                  <button
                    type="button"
                    onClick={() => patch(d.id, { locked: !d.locked })}
                    className={cls("rounded-full p-1 transition hover:bg-surface", d.locked ? "text-warn" : "text-faint hover:text-ink")}
                    title={d.locked ? "Unlock" : "Lock"}
                    aria-label={d.locked ? "Unlock drawing" : "Lock drawing"}
                  >
                    {d.locked ? <Lock size={13} /> : <LockOpen size={13} />}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      useChart.getState().removeDrawing(slotKey, d.id);
                      if (isSel) onSelectDrawing(null);
                    }}
                    className="rounded-full p-1 text-faint transition hover:bg-down/10 hover:text-down"
                    title="Delete"
                    aria-label="Delete drawing"
                  >
                    <Trash2 size={13} />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <p className="text-[11px] leading-relaxed text-faint">
        Drawings autosave per instrument, timeframe and data provider in this browser, and sync to your account when Supabase is connected.
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Lot size calculator (SLK right-rail module)
// ---------------------------------------------------------------------------

function LotSizePanel({ slot }: { slot: ChartSlot }) {
  const inst = findInstrument(slot.provider, slot.symbol);
  const assetClass = inst?.assetClass;
  const display = instrumentLabel(slot.provider, slot.symbol);
  const pipSize = pipSizeForAssetClass(assetClass);
  const unit = unitLabelForSlot(assetClass, slot.symbol);
  const [balance, setBalance] = useState("");
  const [currency, setCurrency] = useState("USD");
  const [riskValue, setRiskValue] = useState("1");
  const [riskMode, setRiskMode] = useState<RiskMode>("percent");
  const [stopMode, setStopMode] = useState<StopMode>("pips");
  const [stopValue, setStopValue] = useState("");
  const [contractSize, setContractSize] = useState("1");

  const result = calculateLotSize({
    balance: Number(balance),
    riskValue: Number(riskValue),
    riskMode,
    stopValue: Number(stopValue),
    stopMode,
    contractSize: Number(contractSize),
    pipSize,
  });
  const hasInputs = balance.trim() !== "" && stopValue.trim() !== "" && riskValue.trim() !== "";
  const unitButton =
    "focus-ring h-7 cursor-pointer rounded-[5px] px-2 text-[11px] font-semibold transition-colors";

  return (
    <div className="space-y-3.5">
      <div>
        <p className="text-[11.5px] text-muted">
          1 pip = {formatPipSize(pipSize)} on {display}
        </p>
      </div>
      <div>
        <label htmlFor="lot-balance" className="mb-1.5 block text-[12px] font-medium text-ink">
          Account balance
        </label>
        <div className="flex gap-1.5">
          <div className="min-w-0 flex-1">
            <Input
              id="lot-balance"
              type="text"
              inputMode="decimal"
              value={balance}
              onChange={(e) => setBalance(e.target.value.replace(/[^0-9.]/g, ""))}
              placeholder="e.g. 5000"
              aria-label="Account balance"
              className="h-9 w-full text-[13px]"
            />
          </div>
          <div className="w-[82px] shrink-0">
            <Select
              aria-label="Account currency"
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              className="h-9 w-full px-2 text-[12px]"
            >
              {["USD", "EUR", "GBP", "JPY", "AUD", "CAD"].map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          </div>
        </div>
      </div>
      <div>
        <p className="mb-1.5 text-[12px] font-medium text-ink">Risk</p>
        <div className="flex gap-1.5">
          <Input
            type="text"
            inputMode="decimal"
            value={riskValue}
            onChange={(e) => setRiskValue(e.target.value.replace(/[^0-9.]/g, ""))}
            aria-label="Risk"
            className="h-9 flex-1 text-[13px]"
          />
          <div className="flex shrink-0 items-center gap-0.5 rounded-lg border border-line p-0.5" role="group" aria-label="Risk unit">
            <button
              type="button"
              aria-pressed={riskMode === "percent"}
              onClick={() => setRiskMode("percent")}
              className={cls(unitButton, riskMode === "percent" ? "bg-surface text-ink shadow-sm ring-1 ring-line" : "text-muted hover:text-ink")}
            >
              %
            </button>
            <button
              type="button"
              aria-pressed={riskMode === "fixed"}
              onClick={() => setRiskMode("fixed")}
              className={cls(unitButton, riskMode === "fixed" ? "bg-surface text-ink shadow-sm ring-1 ring-line" : "text-muted hover:text-ink")}
            >
              {currency}
            </button>
          </div>
        </div>
      </div>
      <div>
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <p className="text-[12px] font-medium text-ink">Stop loss</p>
          <div className="flex items-center gap-0.5 rounded-lg border border-line p-0.5" role="group" aria-label="Stop loss unit">
            {(
              [
                ["pips", "Pips"],
                ["prices", "Prices"],
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                aria-pressed={stopMode === mode}
                onClick={() => setStopMode(mode)}
                className={cls(unitButton, stopMode === mode ? "bg-surface text-ink shadow-sm ring-1 ring-line" : "text-muted hover:text-ink")}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <Input
          type="text"
          inputMode="decimal"
          value={stopValue}
          onChange={(e) => setStopValue(e.target.value.replace(/[^0-9.]/g, ""))}
          placeholder={stopMode === "pips" ? "Pips, e.g. 20" : "Price distance, e.g. 500"}
          aria-label="Stop loss"
          className="h-9 text-[13px]"
        />
      </div>
      <div>
        <p className="mb-1.5 text-[12px] font-medium text-ink">Contract size</p>
        <div className="flex items-center gap-2">
          <Input
            type="text"
            inputMode="decimal"
            value={contractSize}
            onChange={(e) => setContractSize(e.target.value.replace(/[^0-9.]/g, ""))}
            aria-label="Contract size"
            className="h-9 flex-1 text-[13px]"
          />
          <span className="shrink-0 text-[11px] text-muted">{unit} per lot</span>
        </div>
        <p className="mt-2 text-[11px] leading-relaxed text-faint">Check this against your broker&apos;s contract specification.</p>
      </div>
      <div role="status" aria-live="polite" className="rounded-[18px] border border-line bg-surface-2/70 p-3">
        {result ? (
          <>
            <p className="text-[11px] font-medium text-muted">Position size</p>
            <p className="tabular mt-0.5 text-[22px] font-semibold leading-tight text-ink">
              {formatLotSize(result.lotSize)} <span className="text-[12px] font-medium text-muted">lots</span>
            </p>
            <dl className="mt-2.5 space-y-1 text-[11.5px]">
              <div className="flex items-center justify-between gap-3">
                <dt className="text-muted">Risk amount</dt>
                <dd className="tabular text-ink">
                  {currency} {result.riskAmount.toLocaleString("en-US", { maximumFractionDigits: 2 })}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-muted">Stop distance</dt>
                <dd className="tabular text-ink">
                  {stopMode === "pips" ? `${stopValue} pips` : fmtPrice(result.stopDistance)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-muted">Position units</dt>
                <dd className="tabular text-ink">
                  {formatLotSize(result.positionUnits)} {unit}
                </dd>
              </div>
            </dl>
          </>
        ) : (
          <p className="text-[12px] leading-relaxed text-muted">
            {hasInputs ? "Enter valid positive balance, risk, stop loss and contract size." : "Enter your account balance and stop loss to see your lot size."}
          </p>
        )}
      </div>
      <p className="text-[10.5px] leading-relaxed text-faint">
        Assumes the instrument quote currency matches the account currency. No FX conversion, leverage or broker fees are applied.
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Structure panel
// ---------------------------------------------------------------------------

function StructurePanel({ slot, candles }: { slot: ChartSlot; candles: Candle[] }) {
  const smcOptions = useChart((s) => s.smcOptions);
  const structure = useMemo(() => analyzeStructure(candles, smcOptions), [candles, smcOptions]);
  const snapshot = useMemo(() => {
    if (candles.length === 0) return null;
    return {
      rsi: latestIndicatorSnapshot("rsi", candles, { period: 14 }).rsi ?? null,
      sma20: latestIndicatorSnapshot("sma", candles, { period: 20 }).sma ?? null,
      sma50: latestIndicatorSnapshot("sma", candles, { period: 50 }).sma ?? null,
    };
  }, [candles]);

  if (candles.length === 0) {
    return <EmptyState icon={<Layers size={18} />} title="Waiting for candles" description="Structure appears once this chart's data has loaded." />;
  }

  const last = candles[candles.length - 1]!;
  const openFvgs = structure.fvgs.filter((z) => z.state !== "filled");
  const activeObs = structure.orderBlocks.filter((o) => o.state === "active");
  const lc = structure.totals;
  const dr = structure.dealingRange;
  const trendTone = structure.trend === "bullish" ? "up" : structure.trend === "bearish" ? "down" : "neutral";
  const trendLabel = structure.trend === "bullish" ? "Bullish" : structure.trend === "bearish" ? "Bearish" : "Ranging";
  const display = instrumentLabel(slot.provider, slot.symbol);

  return (
    <div className="space-y-3">
      <div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone={trendTone}>Trend · {trendLabel}</Badge>
          {structure.lastEvent ? (
            <Badge tone={structure.lastEvent.direction === "bullish" ? "up" : "down"}>
              {structure.lastEvent.kind} {structure.lastEvent.direction === "bullish" ? "▲" : "▼"}
            </Badge>
          ) : (
            <Badge tone="neutral">No break yet</Badge>
          )}
        </div>
        <p className="mt-2 text-[11px] leading-relaxed text-muted">
          {display} · {timeframeLabel(slot.timeframe)} · {candles.length} bars analysed.
          {structure.lastEvent
            ? ` Latest ${structure.lastEvent.kind} broke ${fmtPrice(structure.lastEvent.level)} on a close of ${fmtPrice(structure.lastEvent.price)}.`
            : " No close-based break of a confirmed swing has occurred in this window."}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-2">
        {[
          { label: "Last close", value: fmtPrice(last.close) },
          { label: "RSI (14)", value: snapshot?.rsi !== null && snapshot?.rsi !== undefined ? snapshot.rsi.toFixed(1) : "—" },
          { label: "SMA 20", value: fmtPrice(snapshot?.sma20) },
          { label: "SMA 50", value: fmtPrice(snapshot?.sma50) },
        ].map((x) => (
          <div key={x.label} className="rounded-lg border border-line bg-surface-2/60 px-2.5 py-2">
            <p className="text-[10px] font-medium uppercase tracking-wide text-faint">{x.label}</p>
            <p className="tabular mt-0.5 text-[13px] font-semibold text-ink">{x.value}</p>
          </div>
        ))}
      </div>

      <div className="rounded-[18px] border border-line bg-surface p-3">
        <div className="flex items-center justify-between">
          <p className="text-xs font-semibold text-ink">Dealing range</p>
          <Badge tone={dr.zone === "premium" ? "warn" : dr.zone === "discount" ? "up" : "neutral"}>{dr.zone}</Badge>
        </div>
        <div className="tabular mt-2 flex items-center justify-between text-[10.5px] text-muted">
          <span>Low {fmtPrice(dr.low)}</span>
          <span className="font-semibold text-ink">{dr.positionPct.toFixed(1)}% of range</span>
          <span>High {fmtPrice(dr.high)}</span>
        </div>
        <div className="relative mt-2 h-2 overflow-hidden rounded-full bg-gradient-to-r from-up/45 via-surface-3 to-down/45">
          <span className="absolute top-1/2 h-3.5 w-1 -translate-y-1/2 rounded-full bg-ink shadow" style={{ left: `calc(${Math.min(100, Math.max(0, dr.positionPct))}% - 2px)` }} />
        </div>
        <div className="mt-1.5 flex justify-between text-[9.5px] uppercase tracking-wide text-faint">
          <span>Discount</span>
          <span>Equilibrium {fmtPrice(dr.equilibrium)}</span>
          <span>Premium</span>
        </div>
      </div>

      <div className="rounded-[18px] border border-line bg-surface">
        <div className="flex items-center justify-between border-b border-line px-3 py-2">
          <p className="text-xs font-semibold text-ink">Lifecycle</p>
          <span className="text-[10px] text-faint">as of the latest bar</span>
        </div>
        <dl className="divide-y divide-line/70 text-[11px]">
          <div className="flex items-center justify-between gap-2 px-3 py-2">
            <dt className="font-medium text-muted">Fair value gaps</dt>
            <dd className="flex flex-wrap items-center justify-end gap-1 text-[10px]">
              <span className="rounded bg-accent/10 px-1.5 py-0.5 font-semibold text-accent">Fresh {lc.freshFvgs}</span>
              <span className="rounded bg-warn/10 px-1.5 py-0.5 font-semibold text-warn">Partial {lc.partialFvgs}</span>
              <span className="rounded bg-surface-2 px-1.5 py-0.5 font-semibold text-muted">Filled {lc.filledFvgs}</span>
            </dd>
          </div>
          <div className="flex items-center justify-between gap-2 px-3 py-2">
            <dt className="font-medium text-muted">Order blocks</dt>
            <dd className="flex flex-wrap items-center justify-end gap-1 text-[10px]">
              <span className="rounded bg-accent/10 px-1.5 py-0.5 font-semibold text-accent">Active {lc.activeOrderBlocks}</span>
              <span className="rounded bg-warn/10 px-1.5 py-0.5 font-semibold text-warn">Tested {lc.mitigatedOrderBlocks}</span>
              <span className="rounded bg-surface-2 px-1.5 py-0.5 font-semibold text-muted">Invalid {lc.invalidatedOrderBlocks}</span>
            </dd>
          </div>
          <div className="flex items-center justify-between gap-2 px-3 py-2">
            <dt className="font-medium text-muted">Liquidity</dt>
            <dd className="flex flex-wrap items-center justify-end gap-1 text-[10px]">
              <span className="rounded bg-accent/10 px-1.5 py-0.5 font-semibold text-accent">Resting {lc.restingLiquidity}</span>
              <span className="rounded bg-warn/10 px-1.5 py-0.5 font-semibold text-warn">Swept {lc.sweptLiquidity}</span>
              <span className="rounded bg-surface-2 px-1.5 py-0.5 font-semibold text-muted">Broken {lc.brokenLiquidity}</span>
            </dd>
          </div>
        </dl>
      </div>

      <div>
        <p className="mb-1.5 flex items-center justify-between text-xs font-semibold text-ink">
          Open fair value gaps <span className="font-normal text-faint">{openFvgs.length}</span>
        </p>
        {openFvgs.length === 0 ? (
          <p className="text-[11px] text-muted">No fresh or partially filled FVG / inverse FVG in the loaded window.</p>
        ) : (
          <ul className="space-y-1">
            {openFvgs.slice(-4).reverse().map((z) => (
              <li key={z.id} className="flex items-center justify-between gap-2 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[11px]">
                <span className="flex min-w-0 items-center gap-1.5">
                  <Badge tone={z.direction === "bullish" ? "up" : "down"}>{z.kind} {z.direction === "bullish" ? "▲" : "▼"}</Badge>
                  <span className="tabular truncate text-muted">{fmtPrice(z.bottom)} – {fmtPrice(z.top)}</span>
                </span>
                <span className="flex shrink-0 items-center gap-1.5">
                  {z.state === "partially_filled" ? (
                    <span className="rounded bg-warn/10 px-1.5 py-0.5 text-[9.5px] font-semibold text-warn">{z.fillPct.toFixed(0)}% filled</span>
                  ) : (
                    <span className="rounded bg-accent/10 px-1.5 py-0.5 text-[9.5px] font-semibold text-accent">Fresh</span>
                  )}
                  <span className="hidden text-[10px] text-faint sm:inline">{fmtDateTime((candles[z.index]?.time ?? z.time) * 1000)}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div>
        <p className="mb-1.5 flex items-center justify-between text-xs font-semibold text-ink">
          Active order blocks / breakers <span className="font-normal text-faint">{activeObs.length}</span>
        </p>
        {activeObs.length === 0 ? (
          <p className="text-[11px] text-muted">No untested order blocks or breakers in the loaded window.</p>
        ) : (
          <ul className="space-y-1">
            {activeObs.slice(-3).reverse().map((o) => (
              <li key={o.id} className="flex items-center justify-between gap-2 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[11px]">
                <span className="flex min-w-0 items-center gap-1.5">
                  <Badge tone={o.kind === "Breaker" ? "warn" : o.direction === "bullish" ? "up" : "down"}>{o.kind} {o.direction === "bullish" ? "▲" : "▼"}</Badge>
                  <span className="tabular truncate text-muted">{fmtPrice(o.bottom)} – {fmtPrice(o.top)}</span>
                </span>
                <span className="hidden shrink-0 text-[10px] text-faint sm:inline">{fmtDateTime((candles[o.index]?.time ?? o.time) * 1000)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div>
        <p className="mb-1.5 text-xs font-semibold text-ink">Recent structure events</p>
        {structure.events.length === 0 ? (
          <p className="text-[11px] text-muted">No BOS or CHoCH in the loaded window. Confirm swings with more history or lower timeframes.</p>
        ) : (
          <ul className="space-y-1">
            {structure.events.slice(-4).reverse().map((e, i) => (
              <li key={`${e.index}-${e.kind}-${i}`} className="flex items-center justify-between gap-2 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[11px]">
                <Badge tone={e.direction === "bullish" ? "up" : "down"}>{e.kind} {e.direction === "bullish" ? "▲" : "▼"}</Badge>
                <span className="tabular truncate text-muted">level {fmtPrice(e.level)} · close {fmtPrice(e.price)}</span>
                <span className="hidden shrink-0 text-[10px] text-faint sm:inline">{fmtDateTime(e.time * 1000)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div>
        <p className="mb-1.5 flex items-center justify-between text-xs font-semibold text-ink">
          Lifecycle feed <span className="font-normal text-faint">last {Math.min(5, structure.lifecycle.length)}</span>
        </p>
        {structure.lifecycle.length === 0 ? (
          <p className="text-[11px] text-muted">No zone or liquidity transitions in the loaded window.</p>
        ) : (
          <ul className="space-y-1">
            {structure.lifecycle.slice(-5).reverse().map((ev, i) => {
              const formed = ev.type.endsWith("FORMED");
              const filled = ev.type === "FVG_FILLED" || ev.type === "LIQUIDITY_BROKEN";
              const dotClass = filled ? "bg-muted" : formed ? "bg-accent" : "bg-warn";
              const textClass = filled ? "text-muted" : formed ? "text-accent" : "text-warn";
              return (
                <li key={`${ev.type}-${ev.id}-${ev.index}-${i}`} className="flex items-center justify-between gap-2 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[11px]">
                  <span className="flex min-w-0 items-center gap-1.5">
                    <span className={cls("h-1.5 w-1.5 shrink-0 rounded-full", dotClass)} aria-hidden="true" />
                    <span className={cls("truncate font-medium", textClass)}>{ev.label}</span>
                  </span>
                  <span className="shrink-0 text-[10px] text-faint">{fmtDateTime(ev.time * 1000)}</span>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="rounded-[18px] border border-line bg-surface-2/60 p-3 text-[11px] leading-relaxed text-muted">
        <p className="flex items-center gap-1.5 font-semibold text-ink"><Brain size={13} className="text-accent" /> Want the full picture?</p>
        <p className="mt-1">The Intelligence page adds multi-timeframe alignment, liquidity sweeps and indicator context.</p>
        <div className="mt-2.5 flex flex-col gap-1.5">
          <Link
            href={`/intelligence?provider=${slot.provider}&symbol=${encodeURIComponent(slot.symbol)}&timeframe=${slot.timeframe}`}
            className="focus-ring inline-flex items-center justify-between rounded-lg border border-line-strong bg-surface px-2.5 py-2 text-xs font-medium text-ink transition hover:bg-surface-3"
          >
            Open full intelligence report <ArrowUpRight size={13} className="text-accent" />
          </Link>
          <Link
            href={`/assistant?provider=${slot.provider}&symbol=${encodeURIComponent(slot.symbol)}&timeframe=${slot.timeframe}`}
            className="focus-ring inline-flex items-center justify-between rounded-lg border border-accent/30 bg-accent/10 px-2.5 py-2 text-xs font-semibold text-accent transition hover:bg-accent/15"
          >
            Ask the AI about this chart <ArrowUpRight size={13} />
          </Link>
        </div>
      </div>
      <p className="text-[10.5px] leading-relaxed text-faint">
        Deterministic technical readings from OHLCV · pivot length {smcOptions.swingLength}, EQ tolerance {smcOptions.equalTolerancePct}%, range {smcOptions.rangeLookback} bars.
        Educational only — not financial advice.
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Alerts dock panel (inline real alert creation + management)
// ---------------------------------------------------------------------------

function AlertsPanel({ slot, candles }: { slot: ChartSlot; candles: Candle[] }) {
  const alerts = useAlerts((s) => s.alerts);
  const events = useAlerts((s) => s.events);
  const addAlert = useAlerts((s) => s.addAlert);
  const toggleAlert = useAlerts((s) => s.toggleAlert);
  const removeAlert = useAlerts((s) => s.removeAlert);

  const latestClose = candles.length > 0 ? candles[candles.length - 1]!.close : null;
  const display = instrumentLabel(slot.provider, slot.symbol);
  const [cond, setCond] = useState<AlertConditionType>("price_above");
  const [threshold, setThreshold] = useState("");
  const def = alertConditionDef(cond);

  // Reset the level input when the active chart changes.
  const slotKey = `${slot.provider}:${slot.symbol}:${slot.timeframe}`;
  useEffect(() => {
    setCond("price_above");
    setThreshold(latestClose !== null ? String(Number(latestClose.toFixed(6))) : "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slotKey]);

  function onConditionChange(next: AlertConditionType) {
    setCond(next);
    const nextDef = alertConditionDef(next);
    if (nextDef.defaultThreshold !== null) setThreshold(String(nextDef.defaultThreshold));
    else if (nextDef.thresholdLabel !== null) setThreshold(latestClose !== null ? String(Number(latestClose.toFixed(6))) : "");
    else setThreshold("");
  }

  function createAlert() {
    const needs = def.thresholdLabel !== null;
    const parsed = Number(threshold);
    if (needs && (threshold.trim() === "" || !Number.isFinite(parsed))) {
      toast("Enter a threshold", { kind: "warning", message: `${def.thresholdLabel ?? "Threshold"} is required for “${def.label}”.` });
      return;
    }
    const levelText = needs ? ` @ ${parsed}` : "";
    addAlert({
      name: `${display} · ${def.label}${levelText} (${timeframeLabel(slot.timeframe)})`,
      provider: slot.provider,
      symbol: slot.symbol,
      timeframe: slot.timeframe,
      conditionType: cond,
      threshold: needs ? parsed : null,
      params: {},
      active: true,
    });
    toast("Alert created", { kind: "success", message: `Monitoring ${display} ${timeframeLabel(slot.timeframe)} for “${def.label}”.` });
  }

  const chartAlerts = alerts.filter((a) => a.provider === slot.provider && a.symbol === slot.symbol);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="shrink-0 space-y-2.5 border-b border-line p-3">
        <div className="flex items-center justify-between gap-2">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-ink">
            <BellPlus size={14} className="text-accent" /> New alert on {display}
          </p>
          <Link
            href={`/alerts?new=1&provider=${slot.provider}&symbol=${encodeURIComponent(slot.symbol)}&timeframe=${slot.timeframe}`}
            className="text-[11px] font-medium text-accent hover:underline"
            title="Open the full alert form on the Alerts page"
          >
            Full form
          </Link>
        </div>
        <Field label="Condition">
          <Select value={cond} onChange={(e) => onConditionChange(e.target.value as AlertConditionType)} className="h-8 text-xs" aria-label="Alert condition">
            {ALERT_CONDITIONS.map((c) => (
              <option key={c.type} value={c.type}>
                {c.group} · {c.label}
              </option>
            ))}
          </Select>
        </Field>
        {def.thresholdLabel !== null ? (
          <Field label={def.thresholdLabel}>
            <Input
              type="number"
              step="any"
              value={threshold}
              onChange={(e) => setThreshold(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") createAlert();
              }}
              placeholder={def.thresholdLabel}
              className="tabular h-8 text-xs"
              aria-label={def.thresholdLabel}
            />
          </Field>
        ) : null}
        <div className="flex items-center justify-between gap-2">
          <p className="text-[10.5px] leading-relaxed text-faint">
            {latestClose !== null ? `Last ${display} price: ${fmtPrice(latestClose)}` : "Waiting for candles to load."}
          </p>
          <Button variant="primary" size="sm" onClick={createAlert}>
            Create
          </Button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        <div className="mb-2 flex items-center justify-between">
          <p className="text-xs font-semibold text-ink">On this chart · {chartAlerts.length}</p>
          <span className="text-[10.5px] text-faint">{events.length} events logged</span>
        </div>
        {chartAlerts.length === 0 ? (
          <EmptyState icon={<BellRing size={18} />} title="No alerts on this symbol" description="Create a level, indicator or structure alert above. AlertMonitor evaluates them against live candles in this browser, and the backend route evaluates synced alerts on a schedule." />
        ) : (
          <ul className="space-y-1.5">
            {chartAlerts.map((a) => (
              <li key={a.id} className={cls("rounded-[18px] border border-line bg-surface p-2.5", !a.active && "opacity-60")}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-ink">{a.name}</p>
                    <p className="mt-0.5 text-[10.5px] text-muted">
                      {alertConditionDef(a.conditionType).label}
                      {a.threshold !== null ? ` · ${fmtPrice(a.threshold)}` : ""}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={a.active}
                      aria-label={a.active ? `Pause alert ${a.name}` : `Resume alert ${a.name}`}
                      title={a.active ? "Pause alert" : "Resume alert"}
                      onClick={() => toggleAlert(a.id)}
                      className={cls("focus-ring h-4 w-7 rounded-full border transition-colors", a.active ? "border-accent bg-accent" : "border-line-strong bg-surface-3")}
                    >
                      <span className={cls("block h-2.5 w-2.5 rounded-full bg-white shadow transition-transform", a.active ? "translate-x-[13px]" : "translate-x-[2px]")} />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeAlert(a.id)}
                      title="Delete alert"
                      aria-label={`Delete alert ${a.name}`}
                      className="rounded-full p-1 text-faint transition hover:bg-down/10 hover:text-down"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
                {a.lastMessage ? (
                  <p className="mt-1.5 rounded-md bg-surface-2 px-2 py-1 text-[10.5px] leading-relaxed text-muted">
                    Last: {a.lastMessage}
                    {a.lastTriggeredAt ? ` · ${fmtDateTime(a.lastTriggeredAt)}` : ""}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        )}

        {alerts.length > chartAlerts.length ? (
          <div className="mt-4">
            <p className="mb-1.5 text-xs font-semibold text-ink">Other alerts · {alerts.length - chartAlerts.length}</p>
            <ul className="space-y-1">
              {alerts
                .filter((a) => !(a.provider === slot.provider && a.symbol === slot.symbol))
                .slice(0, 6)
                .map((a) => (
                  <li key={a.id} className="flex items-center justify-between gap-2 rounded-lg px-1 py-1 text-[11px]">
                    <span className="truncate text-muted">
                      {instrumentLabel(a.provider, a.symbol)} · {alertConditionDef(a.conditionType).label}
                    </span>
                    <span className={cls("shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-semibold", a.active ? "bg-up/10 text-up" : "bg-surface-2 text-faint")}>
                      {a.active ? "Active" : "Paused"}
                    </span>
                  </li>
                ))}
            </ul>
          </div>
        ) : null}
      </div>

      <div className="shrink-0 border-t border-line px-3 py-2">
        <Link href="/alerts" className="focus-ring flex items-center justify-between rounded-lg px-1 py-1 text-[11px] font-medium text-muted transition hover:text-ink">
          Open Alerts page (history, notifications, editing) <ArrowUpRight size={12} />
        </Link>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// AI dock panel — real chart context, streamed through /api/ai
// ---------------------------------------------------------------------------

const AI_PROMPTS = ["Summarise the trend and key levels", "What would invalidate the current structure?", "Where are the nearest FVG and order block zones?"];

function AiPanel({ slot, candles }: { slot: ChartSlot; candles: Candle[] }) {
  const conversations = useAi((s) => s.conversations);
  const activeId = useAi((s) => s.activeId);
  const quotesPollMs = usePreferences((s) => s.quotesPollMs);
  const quoteQ = useQuotes(slot.provider, [slot.symbol], quotesPollMs);
  const aiStatus = useQuery({ queryKey: ["ai-status"], queryFn: ({ signal }) => fetchAiStatus(signal), staleTime: 120_000, retry: 0 });

  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState<{ conversationId: string; messageId: string } | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const display = instrumentLabel(slot.provider, slot.symbol);
  const inst = findInstrument(slot.provider, slot.symbol);
  const quote = quoteQ.data?.quotes.find((q) => q.symbol === slot.symbol) ?? null;

  const conv =
    conversations.find((c) => c.provider === slot.provider && c.symbol === slot.symbol && c.timeframe === slot.timeframe) ??
    (activeId ? conversations.find((c) => c.id === activeId && c.provider === slot.provider && c.symbol === slot.symbol && c.timeframe === slot.timeframe) : undefined) ??
    null;
  const messages = conv?.messages ?? [];

  const structure = useMemo(() => analyzeStructure(candles, { swingLength: 3 }), [candles]);
  const drawingCount = useChart((s) => (s.drawings[drawingContextKey(slot)] ?? []).filter((d) => !d.hidden).length);

  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length, streaming, conv?.id]);

  async function send(textOverride?: string) {
    if (streaming) return;
    const text = (textOverride ?? input).trim();
    if (!text) return;
    if (candles.length < 30) {
      toast("Not enough candles for context", {
        kind: "warning",
        message: `Only ${candles.length} candle${candles.length === 1 ? "" : "s"} loaded for ${display} ${timeframeLabel(slot.timeframe)}. At least 30 are needed to compute indicators and structure — the AI is never asked to analyse missing data.`,
      });
      return;
    }

    const store = useAi.getState();
    let cid = conv?.id ?? null;
    if (!cid) {
      cid = store.createConversation({ provider: slot.provider, symbol: slot.symbol, timeframe: slot.timeframe });
    } else {
      store.setActive(cid);
    }
    const conversationId = cid;
    const existing = useAi.getState().conversations.find((c) => c.id === conversationId);
    const history = (existing?.messages ?? [])
      .filter((m) => m.content.trim().length > 0 && !m.error)
      .slice(-10)
      .map((m) => ({ role: m.role, content: m.content.slice(0, 6000) }));

    store.addMessage(conversationId, "user", text);
    if (!(existing?.messages ?? []).some((m) => m.role === "user")) store.setTitle(conversationId, text.replace(/\s+/g, " ").slice(0, 60));
    history.push({ role: "user", content: text });
    const assistantId = store.addMessage(conversationId, "assistant", "");
    setInput("");

    const savedDrawings = useChart.getState().drawings[drawingContextKey(slot)] ?? [];
    const drawingsPayload = savedDrawings
      .filter((d) => !d.hidden)
      .map((d) => ({ type: d.kind, label: d.text || undefined, points: d.points.map((p) => ({ time: p.time, price: p.price })) }));
    const context = buildAnalysisContext({
      symbol: slot.symbol,
      display,
      name: inst?.name,
      provider: slot.provider,
      dataStatus: providerInfo(slot.provider).status,
      timeframe: slot.timeframe,
      candles,
      quote: quote
        ? { price: quote.price, changePercent: quote.changePercent, high: quote.high, low: quote.low, volume: quote.volume, time: quote.time }
        : null,
      drawings: drawingsPayload,
      extras: {
        source: `Loaded ${slot.provider} candles in the chart workspace`,
        candlesLoaded: candles.length,
        chartDrawingsAttached: drawingsPayload.length,
        note: "Computed from the active chart's loaded candles and saved drawings immediately before this question. The model has no access to other market data, news or fundamentals.",
      },
    });

    const controller = new AbortController();
    abortRef.current = controller;
    setStreaming({ conversationId, messageId: assistantId });
    let received = "";
    try {
      const res = await streamAi(
        { messages: history, context },
        (chunk) => {
          received += chunk;
          useAi.getState().appendToMessage(conversationId, assistantId, chunk);
        },
        controller.signal,
      );
      if (!res.ok) {
        const hint =
          res.code === "ai_not_configured"
            ? " Add GROQ_API_KEY to .env.local and restart the app to enable live responses — every deterministic chart tool still works without it."
            : "";
        const failure = received.trim() ? `${received}\n\n⚠ ${res.error}${hint}` : `${res.error}${hint}`;
        useAi.getState().setMessage(conversationId, assistantId, failure, true);
      } else if (!res.text.trim()) {
        useAi.getState().setMessage(conversationId, assistantId, "The model returned an empty response. Try rephrasing your question or asking about a specific level from the context.", true);
      }
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") {
        if (received.trim()) useAi.getState().setMessage(conversationId, assistantId, `${received}\n\n_(Generation stopped.)_`);
        else useAi.getState().setMessage(conversationId, assistantId, "Generation stopped before any text was returned.", true);
      } else {
        const msg = e instanceof Error ? e.message : "Unexpected error";
        useAi.getState().setMessage(conversationId, assistantId, received.trim() ? `${received}\n\n⚠ ${msg}` : `Something went wrong while streaming: ${msg}`, true);
      }
    } finally {
      abortRef.current = null;
      setStreaming((cur) => (cur && cur.messageId === assistantId ? null : cur));
    }
  }

  const queryStr = `provider=${slot.provider}&symbol=${encodeURIComponent(slot.symbol)}&timeframe=${slot.timeframe}`;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="shrink-0 space-y-2 border-b border-line p-3">
        <div className="rounded-[18px] border border-line bg-surface-2/60 px-2.5 py-2 text-[10.5px] leading-relaxed text-muted">
          <span className="font-semibold text-ink">Context snapshot:</span> {candles.length} candles · {display} {timeframeLabel(slot.timeframe)} · structure{" "}
          {structure.trend === "bullish" ? "bullish" : structure.trend === "bearish" ? "bearish" : "ranging"}
          {structure.lastEvent ? ` · last ${structure.lastEvent.kind}` : ""} · {drawingCount} drawing{drawingCount === 1 ? "" : "s"}. The model only sees these computed values.
        </div>
        {aiStatus.data && !aiStatus.data.configured ? (
          <div className="rounded-lg border border-warn/30 bg-warn/5 px-2.5 py-2 text-[10.5px] leading-relaxed text-muted">
            <span className="font-semibold text-ink">AI responses are not configured on this server.</span> {aiStatus.data.note}{" "}
            <Link href="/settings" className="font-semibold text-accent hover:underline">
              Settings
            </Link>
          </div>
        ) : null}
        {aiStatus.isError ? (
          <div className="rounded-lg border border-warn/30 bg-warn/5 px-2.5 py-2 text-[10.5px] leading-relaxed text-muted">
            Could not verify the AI server status. You can still send a question — endpoint errors appear in the conversation.
          </div>
        ) : null}
      </div>

      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
        {messages.length === 0 ? (
          <div className="space-y-2">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-ink">
              <Sparkles size={14} className="text-accent" /> Ask about {display} {timeframeLabel(slot.timeframe)}
            </p>
            <p className="text-[11px] leading-relaxed text-muted">Answers are grounded in the candle snapshot above. Nothing is fetched by the model itself.</p>
            <div className="flex flex-col gap-1.5 pt-1">
              {AI_PROMPTS.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => void send(p)}
                  className="focus-ring rounded-lg border border-line bg-surface px-2.5 py-2 text-left text-[11.5px] text-muted transition hover:bg-surface-2 hover:text-ink"
                >
                  {p}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {messages.map((m) => (
              <div key={m.id} className={cls("text-[12px] leading-relaxed", m.role === "user" ? "flex justify-end" : "")}>
                {m.role === "user" ? (
                  <div className="max-w-[90%] rounded-[18px] rounded-br-sm border border-line bg-surface-2 px-2.5 py-2 text-ink">{m.content}</div>
                ) : (
                  <div className={cls("whitespace-pre-wrap break-words", m.error ? "text-down" : "text-ink")}>
                    {m.content || (streaming?.messageId === m.id ? <span className="text-muted">Thinking…</span> : null)}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="shrink-0 border-t border-line p-2.5">
        <div className="flex items-end gap-1.5">
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void send();
              }
            }}
            rows={2}
            placeholder={`Ask about ${display}…`}
            aria-label="Ask AI about this chart"
            className="min-h-[56px] w-full resize-none rounded-lg border border-line bg-surface px-2.5 py-2 text-[12px] text-ink placeholder:text-faint outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/15"
          />
          {streaming ? (
            <button
              type="button"
              title="Stop generating"
              aria-label="Stop generating"
              onClick={() => abortRef.current?.abort()}
              className="focus-ring flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-line bg-surface text-muted transition hover:bg-surface-2 hover:text-ink"
            >
              <Square size={13} />
            </button>
          ) : (
            <button
              type="button"
              title="Send question"
              aria-label="Send question"
              disabled={!input.trim()}
              onClick={() => void send()}
              className="focus-ring flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-ink transition hover:bg-accent-strong disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Send size={14} />
            </button>
          )}
        </div>
        <Link
          href={`/assistant?${queryStr}`}
          className="focus-ring mt-2 flex items-center justify-between rounded-full px-2 py-1 text-[10.5px] font-medium text-muted transition hover:text-ink"
        >
          Open full AI Assistant <ArrowUpRight size={12} />
        </Link>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Side panel shell
// ---------------------------------------------------------------------------

const TAB_TITLES: Record<PanelTab, string> = {
  watchlist: "Watchlist",
  objects: "Object tree",
  indicators: "Indicators",
  structure: "Structure",
  alerts: "Alerts",
  bias: "Bias alerts",
  news: "News",
  ai: "AI analyst",
  lots: "Lot size",
};

const TAB_ICONS: Record<PanelTab, LucideIcon> = {
  watchlist: Star,
  objects: Layers,
  indicators: SlidersHorizontal,
  structure: TrendingUp,
  alerts: BellRing,
  bias: Radar,
  news: CalendarDays,
  ai: Sparkles,
  lots: Calculator,
};

export function ChartSidePanel({
  slot,
  candles,
  selectedDrawingId,
  onSelectDrawing,
  tab,
  onTab,
  onClose,
  onSelectInstrument,
  onDrawingCreated,
  className,
}: {
  slot: ChartSlot;
  candles: Candle[];
  selectedDrawingId: string | null;
  onSelectDrawing: (id: string | null) => void;
  tab: PanelTab;
  onTab: (t: PanelTab) => void;
  onClose: () => void;
  onSelectInstrument?: (provider: ProviderId, symbol: string) => void;
  onDrawingCreated?: (drawingId: string) => void;
  className?: string;
}) {
  const slotKey = `${slot.provider}:${slot.symbol}:${slot.timeframe}`;
  const tabsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const activeTab = tabsRef.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
    activeTab?.scrollIntoView({ inline: "center", block: "nearest" });
  }, [tab]);
  const calendarQuery = useCalendarFeed(tab === "news");
  const newsRange = tab === "news" && calendarQuery.data ? calendarRangeLabel(calendarQuery.data.events) : "";
  const isFlexBody = tab === "watchlist" || tab === "alerts" || tab === "bias" || tab === "news" || tab === "ai" || tab === "objects";
  let body: ReactNode;
  if (tab === "watchlist") body = <WatchlistPanel slot={slot} onSelectInstrument={onSelectInstrument} onClose={onClose} />;
  else if (tab === "objects")
    body = (
      <ObjectsDataDock
        slot={slot}
        candles={candles}
        selectedDrawingId={selectedDrawingId}
        onSelectDrawing={onSelectDrawing}
        onClose={onClose}
      />
    );
  else if (tab === "indicators") body = <IndicatorManager />;
  else if (tab === "structure") body = <StructurePanel slot={slot} candles={candles} />;
  else if (tab === "alerts") body = <AlertsPanel slot={slot} candles={candles} />;
  else if (tab === "bias") body = <BiasAlertsPanel slot={slot} candles={candles} onDrawingCreated={onDrawingCreated} />;
  else if (tab === "news") body = <NewsCalendarPanel slot={slot} />;
  else if (tab === "lots") body = <LotSizePanel slot={slot} />;
  else body = <AiPanel slot={slot} candles={candles} />;

  return (
    <aside className={cls("flex h-full min-h-0 flex-col overflow-hidden border-l border-line bg-surface", className)} aria-label="Chart side panel">
      {tab !== "watchlist" && tab !== "objects" ? (
        <div className="flex h-9 shrink-0 items-center justify-between gap-2 border-b border-line px-3">
          <div className="flex min-w-0 items-baseline gap-2">
            <p className="truncate text-[13px] font-semibold text-ink">{TAB_TITLES[tab]}</p>
            {tab === "news" && newsRange ? <span className="shrink-0 text-[11.5px] font-medium text-muted">{newsRange}</span> : null}
          </div>
          <button type="button" onClick={onClose} className="focus-ring rounded-full p-1.5 text-faint transition hover:bg-surface-2 hover:text-ink" aria-label="Close panel">
            <X size={15} />
          </button>
        </div>
      ) : null}
      {/* Compact panel switcher for overlay mode (below lg, where the right icon rail is hidden) */}
      <div ref={tabsRef} className="flex shrink-0 items-center gap-0.5 overflow-x-auto border-b border-line px-1.5 py-1 lg:hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist" aria-label="Chart panels">
        {(Object.keys(TAB_TITLES) as PanelTab[]).map((t) => {
          const Icon = TAB_ICONS[t];
          const active = t === tab;
          return (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={active}
              title={TAB_TITLES[t]}
              onClick={() => onTab(t)}
              className={cls(
                "focus-ring flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-3 text-[11.5px] font-medium transition-colors",
                active ? "bg-[var(--chart-active)] text-ink" : "text-muted hover:bg-surface-2 hover:text-ink",
              )}
            >
              <Icon size={14} />
              <span className="hidden sm:inline">{TAB_TITLES[t]}</span>
            </button>
          );
        })}
      </div>
      <div className={cls("min-h-0 flex-1", isFlexBody ? "flex flex-col overflow-hidden" : "overflow-y-auto p-3")}>{body}</div>
    </aside>
  );
}

// Re-export some labels used by the page toolbar
export const DRAWING_TOOL_LABELS = DRAWING_TOOLS;
