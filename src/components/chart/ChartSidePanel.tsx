"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";
import {
  Activity,
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  BellPlus,
  BellRing,
  Brain,
  Check,
  ChevronDown,
  Copy,
  Eye,
  EyeOff,
  Layers,
  Lock,
  LockOpen,
  Plus,
  Save,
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
import { MarketStatusBadge } from "@/components/market-status-badge";
import { Badge, Button, EmptyState, Field, Input, Select, Toggle } from "@/components/ui";
import { fetchAiStatus, fetchQuotes, streamAi, type CandleResponse, type QuotesResponse } from "@/lib/client/api";
import { useBinanceMiniTickers } from "@/lib/client/market-stream";
import { quoteRefetchMs, quotesQueryKey, useProviderStatus, useQuotes } from "@/lib/client/queries";
import { toast } from "@/lib/client/toast";
import { buildAnalysisContext } from "@/lib/ai-context";
import { ALERT_CONDITIONS, alertConditionDef, type AlertConditionType } from "@/lib/alerts";
import { cls, fmtDateTime, fmtPct, fmtPrice } from "@/lib/format";
import { latestIndicatorSnapshot } from "@/lib/indicators";
import { findInstrument, instrumentLabel } from "@/lib/market/instruments";
import { analyzeStructure } from "@/lib/structure";
import { PROVIDER_IDS, providerInfo, timeframeLabel, type Candle, type ConnectionState, type ProviderId } from "@/lib/types";
import { useAi } from "@/store/ai";
import { useAlerts } from "@/store/alerts";
import {
  DRAWING_FONT_SIZES,
  DRAWING_LINE_STYLES,
  DRAWING_TOOLS,
  DRAWING_WIDTHS,
  drawingContextKey,
  drawingToolMeta,
  supportsFill,
  supportsLineStyle,
  supportsText,
  structureOptionsFromSmc,
  useChart,
  type ChartSlot,
  type Drawing,
  type DrawingStyle,
} from "@/store/chart";
import { usePreferences } from "@/store/preferences";
import { useMarketStatusEntry } from "@/store/market-status";
import { useWatchlist } from "@/store/watchlist";
import { MarketDataPanel } from "./MarketDataPanel";

export type PanelTab = "watchlist" | "objects" | "indicators" | "structure" | "data" | "alerts" | "ai";

const EMPTY: Drawing[] = [];

// Indicator manager lives in its own module (used in the side panel and the toolbar modal).
import { IndicatorManager } from "./IndicatorManager";
export { IndicatorManager };

// ---------------------------------------------------------------------------
// Watchlist dock panel (real quotes + CRUD through the shared watchlist store)
// ---------------------------------------------------------------------------

const PROVIDER_SHORT: Record<ProviderId, string> = {
  binance: "BN",
  twelvedata: "TD",
  deriv: "DV",
  yahoo: "YF",
  demo: "DEMO",
};

function WatchlistPanel({ slot, onSelectInstrument }: { slot: ChartSlot; onSelectInstrument?: (provider: ProviderId, symbol: string) => void }) {
  const lists = useWatchlist((s) => s.lists);
  const activeListId = useWatchlist((s) => s.activeListId);
  const setActiveList = useWatchlist((s) => s.setActiveList);
  const addList = useWatchlist((s) => s.addList);
  const addItem = useWatchlist((s) => s.addItem);
  const removeItem = useWatchlist((s) => s.removeItem);
  const quotesPollMs = usePreferences((s) => s.quotesPollMs);
  const binanceTicker = useMarketStatusEntry("watchlist:tickers:binance");
  const providersQ = useProviderStatus();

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
    const groups: Record<ProviderId, string[]> = { binance: [], twelvedata: [], deriv: [], yahoo: [], demo: [] };
    for (const it of items) groups[it.provider]?.push(it.symbol);
    return groups;
  }, [items]);

  const groups = useMemo(
    () => PROVIDER_IDS.filter((id) => (symbolsByProvider[id]?.length ?? 0) > 0).map((id) => ({ provider: id, symbols: symbolsByProvider[id]! })),
    [symbolsByProvider],
  );

  // Binance watchlist quotes stream live over the public WebSocket (fallback: REST polling).
  useBinanceMiniTickers(symbolsByProvider.binance);

  const results = useQueries({
    queries: groups.map((g) => ({
      queryKey: quotesQueryKey(g.provider, g.symbols),
      queryFn: ({ signal }: { signal: AbortSignal }) => fetchQuotes(g.provider, g.symbols, signal),
      staleTime: 3000,
      refetchInterval: quoteRefetchMs(g.provider, quotesPollMs),
      refetchIntervalInBackground: false,
      retry: 1,
    })),
  });

  const quoteMap = useMemo(() => {
    const map = new Map<string, { price: number; changePercent: number; status: string }>();
    results.forEach((r, i) => {
      const g = groups[i];
      const data = r.data as QuotesResponse | undefined;
      if (!g || !data) return;
      for (const quote of data.quotes) map.set(`${g.provider}:${quote.symbol}`, quote);
    });
    return map;
  }, [results, groups]);

  const anyLoading = results.some((r) => r.isFetching);
  const allError = items.length > 0 && results.length > 0 && results.every((r) => r.isError);

  const feedChips = useMemo(() => {
    const chips: Array<{ key: string; provider: ProviderId; state: ConnectionState; lastUpdate: number | null; note: string | null }> = [];
    groups.forEach((g, i) => {
      const res = results[i];
      const data = res?.data as QuotesResponse | undefined;
      const err = res?.isError ? (res.error instanceof Error ? res.error.message : "Quote request failed.") : null;
      const errCode = res?.isError && res.error && typeof res.error === "object" && "code" in res.error ? (res.error as { code?: string }).code : undefined;
      const fallbackUpdated = data ? Date.parse(data.fetchedAt) || null : (res?.dataUpdatedAt ?? null);
      if (g.provider === "binance") {
        if (binanceTicker) {
          chips.push({ key: "binance-ws", provider: binanceTicker.provider, state: binanceTicker.state, lastUpdate: binanceTicker.lastUpdate ?? fallbackUpdated, note: binanceTicker.error });
        } else {
          chips.push({
            key: "binance-poll",
            provider: "binance",
            state: res?.isError ? "offline" : data ? "polling" : "connecting",
            lastUpdate: fallbackUpdated,
            note: err,
          });
        }
        return;
      }
      if (g.provider === "yahoo") {
        const actual = data?.providers?.[0] ?? "yahoo";
        const cfg = providersQ.data?.providers.find((p) => p.id === actual);
        if (res?.isError) chips.push({ key: "yahoo", provider: "yahoo", state: "offline", lastUpdate: fallbackUpdated, note: err });
        else if (actual !== "yahoo") chips.push({ key: "yahoo", provider: actual, state: data?.status === "live" ? "polling" : "delayed", lastUpdate: fallbackUpdated, note: null });
        else chips.push({ key: "yahoo", provider: "yahoo", state: "delayed", lastUpdate: fallbackUpdated, note: cfg?.configured === false ? null : null });
        return;
      }
      if (g.provider === "demo") {
        chips.push({ key: "demo", provider: "demo", state: "demo", lastUpdate: fallbackUpdated, note: "DEMO sample data" });
        return;
      }
      // Twelve Data / Deriv watchlist quotes are polled; route fallback may have served delayed Yahoo data.
      const actual = data?.provider ?? g.provider;
      let state: ConnectionState = "polling";
      if (res?.isError) state = errCode === "not_configured" ? "not_configured" : "offline";
      else if (!data) state = "connecting";
      else if (data.status === "delayed" || actual === "yahoo") state = "delayed";
      chips.push({ key: `${g.provider}-${actual}`, provider: actual, state, lastUpdate: fallbackUpdated, note: err });
    });
    return chips;
  }, [groups, results, binanceTicker, providersQ.data]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center gap-1 border-b border-line px-2 py-2">
        <div className="relative min-w-0" ref={menuRef}>
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            className="focus-ring flex h-7 max-w-[200px] items-center gap-1.5 rounded-md px-2 text-[13px] font-semibold text-ink transition hover:bg-surface-2"
          >
            <span className="truncate">{activeList?.name ?? "Watchlist"}</span>
            <ChevronDown size={13} className="shrink-0 text-muted" />
          </button>
          {menuOpen ? (
            <div className="absolute left-0 top-full z-50 mt-1 w-60 rounded-[10px] border border-line bg-surface p-1 shadow-[var(--c-shadow)] animate-fade-up" role="menu">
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
                  className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-[12.5px] text-ink transition hover:bg-surface-2"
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
                className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12.5px] text-ink transition hover:bg-surface-2"
              >
                <Plus size={13} /> New watchlist
              </button>
              <Link
                href="/watchlist"
                onClick={() => setMenuOpen(false)}
                className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-[12.5px] text-muted transition hover:bg-surface-2 hover:text-ink"
              >
                Manage watchlists <ArrowUpRight size={12} />
              </Link>
            </div>
          ) : null}
        </div>
        <div className="flex-1" />
        {anyLoading ? <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent" title="Refreshing quotes" /> : null}
        <button
          type="button"
          onClick={() => setAddOpen(true)}
          title="Add symbol to watchlist"
          aria-label="Add symbol to watchlist"
          className="focus-ring flex h-7 w-7 items-center justify-center rounded-md text-muted transition hover:bg-surface-2 hover:text-ink"
        >
          <Plus size={15} />
        </button>
      </div>

      <div className="grid shrink-0 grid-cols-[minmax(0,1fr)_64px_60px_20px] gap-2 border-b border-line px-3 py-1.5 text-[10.5px] font-medium uppercase tracking-wide text-faint">
        <span>Symbol</span>
        <span className="text-right">Last</span>
        <span className="text-right">Chg%</span>
        <span />
      </div>

      {items.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center px-4 py-8 text-center">
          <p className="text-[13px] font-medium text-ink">No symbols in this list</p>
          <p className="mt-1 text-[11px] leading-relaxed text-muted">Add a market to track quotes next to your chart.</p>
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
              <li key={item.id} className={cls("group flex h-8 items-center pr-1 transition-colors hover:bg-surface-2", isCurrent && "bg-surface-2")}>
                <button
                  type="button"
                  onClick={() => onSelectInstrument?.(item.provider, item.symbol)}
                  title={`Open ${instrumentLabel(item.provider, item.symbol)} on chart`}
                  className="focus-ring flex min-w-0 flex-1 items-center gap-2 rounded-md px-3 text-left"
                >
                  <span className="flex min-w-0 flex-1 items-center gap-1.5">
                    <InstrumentIcon provider={item.provider} symbol={item.symbol} size={16} />
                    <span className={cls("truncate text-[13px] font-medium", isCurrent ? "text-ink" : "text-ink/90")}>{instrumentLabel(item.provider, item.symbol)}</span>
                    <span className="hidden text-[9px] uppercase tracking-wide text-faint xl:inline">{PROVIDER_SHORT[item.provider]}</span>
                  </span>
                  <span className="tabular w-[64px] shrink-0 text-right text-[12.5px] text-ink">{q ? fmtPrice(q.price) : "—"}</span>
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
                  className="focus-ring flex h-6 w-5 shrink-0 items-center justify-center rounded text-faint opacity-0 transition hover:bg-down/10 hover:text-down group-hover:opacity-100 max-lg:opacity-60"
                >
                  <X size={12} />
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <div className="flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1 border-t border-line px-3 py-2 text-[10.5px] text-faint">
        {allError ? (
          <span className="text-down">Quotes unavailable — retrying automatically</span>
        ) : feedChips.length === 0 ? (
          <span>{providerInfo(slot.provider).label}</span>
        ) : (
          feedChips.map((chip) => (
            <MarketStatusBadge key={chip.key} state={chip.state} provider={chip.provider} lastUpdate={chip.lastUpdate} note={chip.note} compact />
          ))
        )}
      </div>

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

function ObjectsPanel({ slotKey, selectedIds, onSelectDrawings }: { slotKey: string; selectedIds: string[]; onSelectDrawings: (ids: string[]) => void }) {
  const stored = useChart((s) => s.drawings[slotKey]);
  const drawings = stored ?? EMPTY;
  const templates = useChart((s) => s.drawingTemplates);
  const toolDefaults = useChart((s) => s.toolDefaults);
  const favoriteTools = useChart((s) => s.favoriteTools);
  const [templateName, setTemplateName] = useState("");

  const selectedSet = new Set(selectedIds);
  const selectedList = drawings.filter((d) => selectedSet.has(d.id));
  const selected = selectedList.length === 1 ? selectedList[0]! : null;
  const base = selected ?? selectedList[0] ?? null;
  const selectedMeta = selected ? drawingToolMeta(selected.kind) : null;
  const ids = selectedList.map((d) => d.id);
  const anyText = selectedList.some((d) => supportsText(d.kind) || d.kind === "horizontal");
  const anyFill = selectedList.some((d) => supportsFill(d.kind));
  const anyLineStyle = selectedList.some((d) => supportsLineStyle(d.kind));
  const anyRr = selectedList.some((d) => d.kind === "long" || d.kind === "short" || d.kind === "riskReward");
  const anyArrow = selectedList.some((d) => d.kind === "arrowMarker");
  const allLocked = drawings.length > 0 && drawings.every((d) => Boolean(d.locked));
  const allHidden = drawings.length > 0 && drawings.every((d) => Boolean(d.hidden));
  const selectedAllLocked = selectedList.length > 0 && selectedList.every((d) => Boolean(d.locked));
  const selectedAllHidden = selectedList.length > 0 && selectedList.every((d) => Boolean(d.hidden));

  const patch = (targets: string[], p: Partial<Drawing>, history = true) => useChart.getState().updateDrawings(slotKey, targets, p, history);
  const patchOne = (id: string, p: Partial<Drawing>, history = true) => useChart.getState().updateDrawing(slotKey, id, p, history);
  const snapshot = () => useChart.getState().snapshotDrawings();

  const colorValue = /^#[0-9a-fA-F]{6}$/.test(base?.color ?? "") ? base!.color : "#2962ff";
  const textColorValue = /^#[0-9a-fA-F]{6}$/.test(base?.textColor ?? "") ? base!.textColor! : colorValue;
  const lineStyle = base?.lineStyle ?? "solid";
  const fillPct = Math.round((base?.fillOpacity ?? 0.14) * 100);
  const fontSize = base?.fontSize ?? 12;
  const singleKind = selected?.kind ?? null;
  const visibleTemplates = templates.filter((t) => !t.kind || !singleKind || t.kind === singleKind);
  const currentStyle: DrawingStyle | null = base
    ? {
        color: base.color,
        width: base.width,
        lineStyle: base.lineStyle,
        fillOpacity: base.fillOpacity,
        fontSize: base.fontSize,
        textColor: base.textColor,
      }
    : null;

  function toggleSelect(id: string, additive: boolean) {
    if (additive) onSelectDrawings(selectedSet.has(id) ? selectedIds.filter((x) => x !== id) : [...selectedIds, id]);
    else onSelectDrawings(selectedSet.has(id) ? [] : [id]);
  }

  return (
    <div className="space-y-3">
      {selectedList.length > 0 && base ? (
        <div className="rounded-[10px] border border-accent/30 bg-accent/[0.04] p-3">
          <div className="flex items-center justify-between gap-2">
            <p className="truncate text-xs font-semibold text-ink">
              {selected ? `Selected · ${selectedMeta?.label ?? selected.kind}` : `${selectedList.length} drawings selected`}
            </p>
            <div className="flex items-center gap-0.5">
              {selected ? (
                <button
                  type="button"
                  onClick={() => useChart.getState().toggleFavoriteTool(selected.kind)}
                  aria-label={favoriteTools.includes(selected.kind) ? "Remove tool from favourites" : "Add tool to favourites"}
                  aria-pressed={favoriteTools.includes(selected.kind)}
                  title={favoriteTools.includes(selected.kind) ? "Remove tool from favourites" : "Pin this tool to the toolbar"}
                  className={cls("rounded-md p-1 transition hover:bg-surface-2", favoriteTools.includes(selected.kind) ? "text-warn" : "text-faint hover:text-ink")}
                >
                  <Star size={13} fill={favoriteTools.includes(selected.kind) ? "currentColor" : "none"} />
                </button>
              ) : null}
              <button type="button" onClick={() => onSelectDrawings([])} className="rounded-md p-1 text-faint hover:bg-surface-2 hover:text-ink" aria-label="Deselect drawing">
                <X size={13} />
              </button>
            </div>
          </div>
          <div className="mt-3 space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <Field label="Colour">
                <input
                  type="color"
                  value={colorValue}
                  onPointerDown={snapshot}
                  onChange={(e) => patch(ids, { color: e.target.value }, false)}
                  className="h-8 w-full cursor-pointer rounded-lg border border-line bg-surface p-1"
                  aria-label="Drawing colour"
                />
              </Field>
              <Field label="Line width">
                <Select value={String(base.width)} onChange={(e) => patch(ids, { width: Number(e.target.value) })} className="h-8 text-xs" aria-label="Line width">
                  {DRAWING_WIDTHS.map((w) => (
                    <option key={w.value} value={String(w.value)}>
                      {w.label}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {anyLineStyle ? (
                <Field label="Line style">
                  <Select value={lineStyle} onChange={(e) => patch(ids, { lineStyle: e.target.value as Drawing["lineStyle"] })} className="h-8 text-xs" aria-label="Line style">
                    {DRAWING_LINE_STYLES.map((s) => (
                      <option key={s.value} value={s.value}>
                        {s.label}
                      </option>
                    ))}
                  </Select>
                </Field>
              ) : <div />}
              {anyFill ? (
                <Field label={`Fill opacity · ${fillPct}%`}>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={fillPct}
                    aria-label="Fill opacity"
                    onPointerDown={snapshot}
                    onChange={(e) => patch(ids, { fillOpacity: Number(e.target.value) / 100 }, false)}
                    className="h-8 w-full cursor-pointer accent-[var(--c-accent)]"
                  />
                </Field>
              ) : null}
            </div>
            {anyText ? (
              <div className="grid grid-cols-2 gap-2">
                <Field label="Text colour">
                  <input
                    type="color"
                    value={textColorValue}
                    onPointerDown={snapshot}
                    onChange={(e) => patch(ids, { textColor: e.target.value }, false)}
                    className="h-8 w-full cursor-pointer rounded-lg border border-line bg-surface p-1"
                    aria-label="Drawing text colour"
                  />
                </Field>
                <Field label="Font size">
                  <Select value={String(fontSize)} onChange={(e) => patch(ids, { fontSize: Number(e.target.value) })} className="h-8 text-xs" aria-label="Font size">
                    {DRAWING_FONT_SIZES.map((f) => (
                      <option key={f.value} value={String(f.value)}>
                        {f.label}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>
            ) : null}
            {selected && (supportsText(selected.kind) || selected.kind === "horizontal") ? (
              <Field label={selected.kind === "text" ? "Text" : selected.kind === "note" ? "Note" : "Text (optional)"}>
                <Input
                  value={selected.text ?? ""}
                  maxLength={160}
                  placeholder={selected.kind === "horizontal" ? "e.g. Weekly open" : "Type text…"}
                  onFocus={snapshot}
                  onChange={(e) => patchOne(selected.id, { text: e.target.value }, false)}
                  className="h-8 text-xs"
                />
              </Field>
            ) : null}
            {anyRr ? (
              <Field label="Risk : reward multiple" hint="The profit zone and target are positioned at entry ± (R:R × risk).">
                <Input
                  type="number"
                  min={0.1}
                  max={20}
                  step={0.1}
                  value={base.extra?.rr ?? 2}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (!Number.isFinite(v)) return;
                    patch(ids, { extra: { ...base.extra, rr: Math.min(20, Math.max(0.1, v)) } });
                  }}
                  className="h-8 text-xs"
                />
              </Field>
            ) : null}
            {anyArrow ? (
              <Field label="Arrow direction">
                <Select
                  value={base.extra?.arrowDir ?? "down"}
                  onChange={(e) => patch(ids, { extra: { ...base.extra, arrowDir: e.target.value === "up" ? "up" : "down" } })}
                  className="h-8 text-xs"
                  aria-label="Arrow direction"
                >
                  <option value="down">Points down at the level</option>
                  <option value="up">Points up at the level</option>
                </Select>
              </Field>
            ) : null}
            {selected && ids.length === 1 ? (
              <div className="grid grid-cols-2 gap-2">
                <Toggle checked={Boolean(selected.locked)} onChange={(v) => patchOne(selected.id, { locked: v })} label={<span className="text-xs">Lock</span>} />
                <Toggle checked={Boolean(selected.hidden)} onChange={(v) => patchOne(selected.id, { hidden: v })} label={<span className="text-xs">Hide</span>} />
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <Button variant="outline" size="sm" icon={selectedAllHidden ? <Eye size={13} /> : <EyeOff size={13} />} onClick={() => patch(ids, { hidden: !selectedAllHidden })}>
                  {selectedAllHidden ? "Show" : "Hide"}
                </Button>
                <Button variant="outline" size="sm" icon={selectedAllLocked ? <LockOpen size={13} /> : <Lock size={13} />} onClick={() => patch(ids, { locked: !selectedAllLocked })}>
                  {selectedAllLocked ? "Unlock" : "Lock"}
                </Button>
              </div>
            )}
            {selected && ids.length === 1 ? (
              <div className="grid grid-cols-2 gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  icon={<ArrowDown size={13} />}
                  disabled={drawings.findIndex((d) => d.id === selected.id) <= 0}
                  onClick={() => useChart.getState().reorderDrawing(slotKey, selected.id, "backward")}
                >
                  Send back
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  icon={<ArrowUp size={13} />}
                  disabled={drawings.findIndex((d) => d.id === selected.id) >= drawings.length - 1}
                  onClick={() => useChart.getState().reorderDrawing(slotKey, selected.id, "forward")}
                >
                  Bring front
                </Button>
              </div>
            ) : null}
            <div className="grid grid-cols-2 gap-2">
              <Button
                variant="outline"
                size="sm"
                icon={<Copy size={13} />}
                onClick={() => {
                  const copies = useChart.getState().duplicateDrawings(slotKey, ids);
                  if (copies.length > 0) onSelectDrawings(copies);
                }}
              >
                Duplicate
              </Button>
              <Button
                variant="danger"
                size="sm"
                icon={<Trash2 size={13} />}
                onClick={() => {
                  useChart.getState().removeDrawings(slotKey, ids);
                  onSelectDrawings([]);
                }}
              >
                Delete
              </Button>
            </div>
            {currentStyle ? (
              <div className="space-y-1.5 border-t border-line pt-2.5">
                <p className="text-[11px] font-semibold text-ink">Tool defaults</p>
                <p className="text-[10.5px] leading-relaxed text-faint">
                  New {selected ? selectedMeta?.label.toLowerCase() : "drawings"} will start with this style, including colour, width, line style and opacity.
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    icon={<Star size={13} />}
                    onClick={() => {
                      if (!selected) {
                        if (base) useChart.getState().setToolDefault(base.kind, currentStyle);
                      } else {
                        useChart.getState().setToolDefault(selected.kind, currentStyle);
                      }
                      toast("Default style saved", { kind: "success", message: "New drawings of this tool will use these settings." });
                    }}
                  >
                    Set default
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      if (selected) useChart.getState().resetToolDefault(selected.kind);
                      else if (base) useChart.getState().resetToolDefault(base.kind);
                    }}
                    disabled={!singleKind || !toolDefaults[singleKind]}
                  >
                    Reset default
                  </Button>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      ) : (
        <p className="rounded-[10px] border border-dashed border-line px-3 py-2.5 text-[11px] leading-relaxed text-muted">
          Pick a tool from the left toolbar and click the chart to draw. Click a drawing to select it — drag anchors to reshape or drag the body to move it. Double-click text drawings to edit them inline. Backspace deletes selected drawings, Ctrl/⌘+D duplicates them.
        </p>
      )}

      {/* Saved drawing templates */}
      <div>
        <p className="mb-1.5 text-xs font-semibold text-ink">Drawing templates</p>
        {currentStyle ? (
          <div className="mb-2 flex gap-1.5">
            <Input
              value={templateName}
              maxLength={60}
              placeholder="Template name"
              aria-label="Template name"
              onChange={(e) => setTemplateName(e.target.value)}
              className="h-8 flex-1 text-xs"
            />
            <Button
              variant="outline"
              size="sm"
              icon={<Save size={13} />}
              onClick={() => {
                const id = useChart.getState().saveDrawingTemplate(templateName, singleKind ?? undefined, currentStyle);
                if (id) {
                  setTemplateName("");
                  toast("Template saved", { kind: "success", message: "Apply it to any drawing from this list." });
                }
              }}
            >
              Save
            </Button>
          </div>
        ) : (
          <p className="mb-2 text-[10.5px] leading-relaxed text-faint">Select a drawing to save its style as a reusable template.</p>
        )}
        {visibleTemplates.length === 0 ? (
          <p className="text-[10.5px] text-faint">No templates yet.</p>
        ) : (
          <ul className="space-y-1">
            {visibleTemplates.map((t) => (
              <li key={t.id} className="flex items-center gap-1.5 rounded-lg border border-line px-2 py-1.5">
                <span className="h-4 w-4 shrink-0 rounded-sm border border-line" style={{ background: t.style.color }} aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs font-medium text-ink">{t.name}</span>
                  <span className="block truncate text-[10px] text-faint">{t.kind ? drawingToolMeta(t.kind).label : "Any drawing"}</span>
                </span>
                <button
                  type="button"
                  disabled={ids.length === 0}
                  onClick={() => useChart.getState().applyTemplate(slotKey, ids, t.id)}
                  className="focus-ring rounded-md border border-line px-2 py-1 text-[11px] font-medium text-muted transition hover:bg-surface-2 hover:text-ink disabled:cursor-not-allowed disabled:opacity-35"
                >
                  Apply
                </button>
                <button
                  type="button"
                  onClick={() => useChart.getState().deleteDrawingTemplate(t.id)}
                  className="rounded-md p-1 text-faint transition hover:bg-down/10 hover:text-down"
                  aria-label={`Delete template ${t.name}`}
                >
                  <Trash2 size={12} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Object tree */}
      <div>
        <div className="mb-2 flex items-center justify-between gap-2">
          <p className="text-xs font-semibold text-ink">Object tree · {drawings.length}</p>
          {drawings.length > 0 ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => useChart.getState().setAllHidden(slotKey, !allHidden)}
                className="rounded-md border border-line px-1.5 py-0.5 text-[10.5px] font-medium text-muted transition hover:bg-surface-2 hover:text-ink"
                title={allHidden ? "Show all drawings" : "Hide all drawings"}
              >
                {allHidden ? "Show all" : "Hide all"}
              </button>
              <button
                type="button"
                onClick={() => useChart.getState().setAllLocked(slotKey, !allLocked)}
                className="rounded-md border border-line px-1.5 py-0.5 text-[10.5px] font-medium text-muted transition hover:bg-surface-2 hover:text-ink"
                title={allLocked ? "Unlock all drawings" : "Lock all drawings"}
              >
                {allLocked ? "Unlock all" : "Lock all"}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (window.confirm(`Remove all ${drawings.length} drawings from this chart? You can undo with Ctrl+Z or the Undo button.`)) {
                    useChart.getState().clearContextDrawings(slotKey);
                    onSelectDrawings([]);
                  }
                }}
                className="text-[11px] font-medium text-muted transition hover:text-down"
              >
                Clear all
              </button>
            </div>
          ) : null}
        </div>
        {drawings.length === 0 ? (
          <EmptyState
            icon={<Layers size={18} />}
            title="No drawings on this chart"
            description="Use the grouped toolbar for trend lines, channels, Fibonacci, Gann, patterns, positions, shapes and annotations."
            className="rounded-[10px] border border-dashed border-line py-6"
          />
        ) : (
          <ul className="space-y-1">
            {[...drawings].reverse().map((d) => {
              const meta = drawingToolMeta(d.kind);
              const isSel = selectedSet.has(d.id);
              return (
                <li
                  key={d.id}
                  className={cls(
                    "flex items-center gap-1.5 rounded-lg border px-2 py-1.5 transition",
                    isSel ? "border-accent/40 bg-accent/10" : "border-transparent hover:border-line hover:bg-surface-2",
                    d.hidden && "opacity-55",
                  )}
                >
                  <button
                    type="button"
                    onClick={(e) => toggleSelect(d.id, e.shiftKey)}
                    aria-pressed={isSel}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left"
                    title={`${meta.hint}${d.locked ? " · Locked" : ""}`}
                  >
                    <span
                      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-line bg-surface font-mono text-[10px] font-bold"
                      style={{ color: d.textColor || d.color }}
                    >
                      {meta.glyph}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-xs font-medium text-ink">{d.text?.trim() ? d.text : meta.label}</span>
                      <span className="block text-[10px] text-faint">
                        {d.points[0] ? `${fmtPrice(d.points[0].price)} · ${fmtDateTime(d.points[0].time * 1000)}${d.points.length > 1 ? ` · ${d.points.length} pts` : ""}` : ""}
                      </span>
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => patchOne(d.id, { hidden: !d.hidden })}
                    className="rounded-md p-1 text-faint transition hover:bg-surface hover:text-ink"
                    title={d.hidden ? "Show" : "Hide"}
                    aria-label={d.hidden ? "Show drawing" : "Hide drawing"}
                  >
                    {d.hidden ? <EyeOff size={13} /> : <Eye size={13} />}
                  </button>
                  <button
                    type="button"
                    onClick={() => patchOne(d.id, { locked: !d.locked })}
                    className={cls("rounded-md p-1 transition hover:bg-surface", d.locked ? "text-warn" : "text-faint hover:text-ink")}
                    title={d.locked ? "Unlock" : "Lock"}
                    aria-label={d.locked ? "Unlock drawing" : "Lock drawing"}
                  >
                    {d.locked ? <Lock size={13} /> : <LockOpen size={13} />}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      useChart.getState().removeDrawing(slotKey, d.id);
                      if (isSel) onSelectDrawings(selectedIds.filter((id) => id !== d.id));
                    }}
                    className="rounded-md p-1 text-faint transition hover:bg-down/10 hover:text-down"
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
// Structure panel
// ---------------------------------------------------------------------------

function StructurePanel({ slot, candles }: { slot: ChartSlot; candles: Candle[] }) {
  const smc = useChart((s) => s.smc);
  const structure = useMemo(() => analyzeStructure(candles, structureOptionsFromSmc(smc, slot.timeframe)), [candles, smc, slot.timeframe]);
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

  if (structure.filtered) {
    return (
      <EmptyState
        icon={<Layers size={18} />}
        title="Structure filtered on this timeframe"
        description={`Overlays are limited to ${smc.timeframes.join(", ")}. Enable ${timeframeLabel(slot.timeframe)} under Structure overlays → Timeframe filter to analyse this chart.`}
      />
    );
  }

  const last = candles[candles.length - 1]!;
  const activeFvgs = structure.fvgs.filter((z) => !z.mitigated);
  const partialFvgs = structure.fvgs.filter((z) => z.state === "partially_mitigated");
  const activeObs = structure.orderBlocks.filter((o) => !o.mitigated);
  const partialObs = structure.orderBlocks.filter((o) => o.state === "partially_mitigated");
  const mitigationBlocks = structure.orderBlocks.filter((o) => o.mitigationBlock);
  const activeSd = structure.supplyDemand.filter((z) => z.state === "active" || z.state === "partially_mitigated");
  const voids = structure.fvgs.filter((z) => z.isVoid && z.state !== "invalidated");
  const prev = structure.previousLevels;
  const latestOr = structure.openingRanges[structure.openingRanges.length - 1] ?? null;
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
        <p className="mt-1 text-[10px] text-faint">
          Engine: external swing {smc.options.swingLength} · internal {smc.options.internalSwingLength} · EQ tolerance {smc.options.equalTolerancePct}% · range {smc.options.rangeLookback} bars
          {smc.options.historicalDepth > 0 ? ` · depth ${smc.options.historicalDepth} bars` : ""} · {smc.options.sessionTimezone}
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

      <div>
        <p className="mb-1.5 flex items-center justify-between text-xs font-semibold text-ink">
          Zone lifecycle <span className="font-normal text-faint">{structure.totals.fvgs + structure.totals.inverseFvgs} FVG · {structure.totals.orderBlocks + structure.totals.breakers} OB/breaker</span>
        </p>
        <div className="grid grid-cols-2 gap-2">
          {[
            { label: "FVG active / partial", value: `${activeFvgs.length} / ${partialFvgs.length}` },
            { label: "OB active / partial", value: `${activeObs.length} / ${partialObs.length}` },
            { label: "Mitigation blocks", value: String(mitigationBlocks.length) },
            { label: "Supply / demand live", value: String(activeSd.length) },
            { label: "Liquidity voids", value: String(voids.length) },
            { label: "Displacement / inducement", value: `${structure.displacements.length} / ${structure.inducements.length}` },
          ].map((x) => (
            <div key={x.label} className="rounded-lg border border-line bg-surface-2/60 px-2.5 py-2">
              <p className="text-[10px] font-medium uppercase tracking-wide text-faint">{x.label}</p>
              <p className="tabular mt-0.5 text-[13px] font-semibold text-ink">{x.value}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-[10px] border border-line bg-surface p-3">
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

      <div>
        <p className="mb-1.5 flex items-center justify-between text-xs font-semibold text-ink">
          Active fair value gaps <span className="font-normal text-faint">{activeFvgs.length}</span>
        </p>
        {activeFvgs.length === 0 ? (
          <p className="text-[11px] text-muted">No unmitigated FVG / inverse FVG in the loaded window.</p>
        ) : (
          <ul className="space-y-1">
            {activeFvgs.slice(-4).reverse().map((z) => (
              <li key={z.id} className="flex items-center justify-between gap-2 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[11px]">
                <span className="flex items-center gap-1.5">
                  <Badge tone={z.direction === "bullish" ? "up" : "down"}>{z.kind} {z.direction === "bullish" ? "▲" : "▼"}</Badge>
                  <span className="tabular text-muted">{fmtPrice(z.bottom)} – {fmtPrice(z.top)}</span>
                </span>
                <span className="hidden text-[10px] text-faint sm:inline">{fmtDateTime((candles[z.index]?.time ?? z.time) * 1000)}</span>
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
          <p className="text-[11px] text-muted">No unmitigated order blocks in the loaded window.</p>
        ) : (
          <ul className="space-y-1">
            {activeObs.slice(-3).reverse().map((o) => (
              <li key={o.id} className="flex items-center justify-between gap-2 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[11px]">
                <span className="flex items-center gap-1.5">
                  <Badge tone={o.direction === "bullish" ? "up" : "down"}>{o.kind} {o.direction === "bullish" ? "▲" : "▼"}</Badge>
                  <span className="tabular text-muted">{fmtPrice(o.bottom)} – {fmtPrice(o.top)}</span>
                </span>
                <span className="text-[10px] text-faint">{fmtDateTime((candles[o.index]?.time ?? o.time) * 1000)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="rounded-[10px] border border-line bg-surface p-3">
        <p className="text-xs font-semibold text-ink">Previous period levels</p>
        <div className="mt-2 space-y-1.5 text-[11px]">
          {(
            [
              { key: "day", label: "Previous day", lv: prev.day },
              { key: "week", label: "Previous week", lv: prev.week },
              { key: "month", label: "Previous month", lv: prev.month },
            ] as const
          ).map(({ key, label, lv }) => (
            <div key={key} className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-faint">{label}</span>
              {lv ? (
                <span className="tabular text-muted">
                  H {fmtPrice(lv.high)} · L {fmtPrice(lv.low)} · EQ {fmtPrice(lv.midpoint)}
                </span>
              ) : (
                <span className="text-faint">needs a completed prior period</span>
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-[10px] border border-line bg-surface p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold text-ink">Sessions & ICT levels</p>
          {structure.oteZone ? (
            <Badge tone={structure.oteZone.direction === "bullish" ? "up" : "down"}>
              OTE {fmtPrice(structure.oteZone.bottom)} – {fmtPrice(structure.oteZone.top)}
            </Badge>
          ) : null}
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {structure.sessionLevels.length === 0 ? (
            <span className="text-[11px] text-faint">No completed kill-zone session yet.</span>
          ) : (
            structure.sessionLevels.map((s) => (
              <span key={s.zone} className="tabular rounded-md border border-line bg-surface-2/60 px-2 py-1 text-[10.5px] text-muted">
                <span className="font-semibold text-ink">{s.label}</span> H {fmtPrice(s.high)} · L {fmtPrice(s.low)}
              </span>
            ))
          )}
        </div>
        <div className="mt-2 flex items-center justify-between text-[11px] text-muted">
          <span>Opening range{latestOr ? ` (${latestOr.dateKey}${latestOr.complete ? "" : ", forming"})` : ""}</span>
          <span className="tabular">{latestOr ? `${fmtPrice(latestOr.low)} – ${fmtPrice(latestOr.high)}` : "—"}</span>
        </div>
        <p className="mt-1.5 text-[10px] leading-relaxed text-faint">
          Kill zones, sessions and previous periods use {smc.options.sessionTimezone}. Definitions are documented in docs/phase-4-smc-ict.md.
        </p>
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
                <span className="tabular text-muted">level {fmtPrice(e.level)} · close {fmtPrice(e.price)}</span>
                <span className="text-[10px] text-faint">{fmtDateTime(e.time * 1000)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div>
        <p className="mb-1.5 flex items-center justify-between text-xs font-semibold text-ink">
          Lifecycle event log <span className="font-normal text-faint">showing {Math.min(6, structure.eventLog.length)} of {structure.eventLog.length}</span>
        </p>
        {structure.eventLog.length === 0 ? (
          <p className="text-[11px] text-muted">No lifecycle transitions in the loaded window.</p>
        ) : (
          <ul className="space-y-1">
            {structure.eventLog.slice(-6).reverse().map((entry) => (
              <li key={entry.id} className="flex items-center justify-between gap-2 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[11px]">
                <span className="min-w-0 truncate capitalize text-muted">{entry.label}</span>
                <span className="tabular shrink-0 text-[10px] text-faint">{fmtDateTime(entry.time * 1000)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="rounded-[10px] border border-line bg-surface-2/60 p-3 text-[11px] leading-relaxed text-muted">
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
      <p className="text-[10.5px] leading-relaxed text-faint">Deterministic technical readings from OHLCV. Educational only — not financial advice.</p>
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
              <li key={a.id} className={cls("rounded-[10px] border border-line bg-surface p-2.5", !a.active && "opacity-60")}>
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
                      className="rounded-md p-1 text-faint transition hover:bg-down/10 hover:text-down"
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

  const smcOptions = useChart((s) => s.smc);
  const structure = useMemo(() => analyzeStructure(candles, structureOptionsFromSmc(smcOptions, slot.timeframe)), [candles, smcOptions, slot.timeframe]);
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
        <div className="rounded-[10px] border border-line bg-surface-2/60 px-2.5 py-2 text-[10.5px] leading-relaxed text-muted">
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
                  <div className="max-w-[90%] rounded-[10px] rounded-br-sm border border-line bg-surface-2 px-2.5 py-2 text-ink">{m.content}</div>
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
              className="focus-ring flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent text-white transition hover:bg-accent-strong disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Send size={14} />
            </button>
          )}
        </div>
        <Link
          href={`/assistant?${queryStr}`}
          className="focus-ring mt-2 flex items-center justify-between rounded-md px-1 py-1 text-[10.5px] font-medium text-muted transition hover:text-ink"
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
  data: "Data feed",
  alerts: "Alerts",
  ai: "AI analyst",
};

const TAB_ICONS: Record<PanelTab, LucideIcon> = {
  watchlist: Star,
  objects: Layers,
  indicators: SlidersHorizontal,
  structure: TrendingUp,
  data: Activity,
  alerts: BellRing,
  ai: Sparkles,
};

export function ChartSidePanel({
  slot,
  candles,
  marketData,
  selectedDrawingIds,
  onSelectDrawings,
  tab,
  onTab,
  onClose,
  onSelectInstrument,
  className,
}: {
  slot: ChartSlot;
  candles: Candle[];
  marketData?: CandleResponse;
  selectedDrawingIds: string[];
  onSelectDrawings: (ids: string[]) => void;
  tab: PanelTab;
  onTab: (t: PanelTab) => void;
  onClose: () => void;
  onSelectInstrument?: (provider: ProviderId, symbol: string) => void;
  className?: string;
}) {
  const slotKey = `${slot.provider}:${slot.symbol}:${slot.timeframe}`;
  const isFlexBody = tab === "watchlist" || tab === "alerts" || tab === "ai";
  let body: ReactNode;
  if (tab === "watchlist") body = <WatchlistPanel slot={slot} onSelectInstrument={onSelectInstrument} />;
  else if (tab === "objects") body = <ObjectsPanel slotKey={slotKey} selectedIds={selectedDrawingIds} onSelectDrawings={onSelectDrawings} />;
  else if (tab === "indicators") body = <IndicatorManager />;
  else if (tab === "structure") body = <StructurePanel slot={slot} candles={candles} />;
  else if (tab === "data") body = <MarketDataPanel slot={slot} marketData={marketData} />;
  else if (tab === "alerts") body = <AlertsPanel slot={slot} candles={candles} />;
  else body = <AiPanel slot={slot} candles={candles} />;

  return (
    <aside className={cls("flex h-full min-h-0 flex-col overflow-hidden border-l border-line bg-surface", className)} aria-label="Chart side panel">
      <div className="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-line px-3">
        <p className="truncate text-[13px] font-semibold text-ink">{TAB_TITLES[tab]}</p>
        <button type="button" onClick={onClose} className="focus-ring rounded-md p-1.5 text-faint transition hover:bg-surface-2 hover:text-ink" aria-label="Close panel">
          <X size={15} />
        </button>
      </div>
      {/* Compact panel switcher for overlay mode (below lg, where the right icon rail is hidden) */}
      <div className="flex shrink-0 items-center gap-0.5 overflow-x-auto border-b border-line px-1.5 py-1 lg:hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist" aria-label="Chart panels">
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
                "focus-ring flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-md px-2 text-[11.5px] font-medium transition-colors",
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
