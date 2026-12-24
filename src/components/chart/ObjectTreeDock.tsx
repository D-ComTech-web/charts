"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Eye, EyeOff, LayoutTemplate, Lock, LockOpen, Trash2, X } from "lucide-react";
import { InstrumentIcon } from "@/components/instrument-icon";
import { Button, Input, Modal, Select, Toggle } from "@/components/ui";
import { ColorButton } from "./ChartSettingsModal";
import { defaultDrawingColor, getChartPalette } from "./palette";
import { subscribeCrosshair } from "@/lib/client/crosshair-bus";
import { formatDataWindowDate, formatDataWindowTime } from "@/lib/chart-format";
import { computeIndicator, defaultIndicatorParams } from "@/lib/indicators";
import { formatIndicatorValue } from "@/lib/indicator-readouts";
import { cls, fmtCompact, fmtPrice } from "@/lib/format";
import { instrumentLabel } from "@/lib/market/instruments";
import { providerInfo, timeframeLabel, timeframeSeconds, type Candle } from "@/lib/types";
import { drawingToolMeta, useChart, type ChartSlot, type Drawing, type DrawingKind } from "@/store/chart";
import { usePreferences } from "@/store/preferences";

type DockTab = "objects" | "data";

const DRAWING_ICON: Partial<Record<DrawingKind, string>> = {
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

function useOutsideDismiss(open: boolean, onClose: () => void) {
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);
  return ref;
}

const TEXT_EDIT_KINDS = new Set<DrawingKind>([
  "text",
  "note",
  "callout",
  "horizontal",
  "horizontalRay",
  "crossLine",
  "rect",
  "priceNote",
  "priceLabel",
  "flagMark",
  "icon",
  "arrowUp",
  "arrowDown",
  "arrowMarker",
]);

export function ObjectsDataDock({
  slot,
  candles,
  selectedDrawingId,
  onSelectDrawing,
  onClose,
}: {
  slot: ChartSlot;
  candles: Candle[];
  selectedDrawingId: string | null;
  onSelectDrawing: (id: string | null) => void;
  onClose: () => void;
}) {
  const slotKey = `${slot.provider}:${slot.symbol}:${slot.timeframe}`;
  const [tab, setTab] = useState<DockTab>("objects");
  const [settingsId, setSettingsId] = useState<string | null>(null);
  const stored = useChart((s) => s.drawings[slotKey]);
  const drawings = stored ?? [];
  const display = instrumentLabel(slot.provider, slot.symbol);
  const provider = providerInfo(slot.provider);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-center gap-1.5 px-2 pt-2">
        <div
          role="tablist"
          aria-label="Object tree and data window"
          className="grid flex-1 grid-cols-2 gap-1 rounded-[8px] bg-surface-2/70 p-0.5"
        >
          {(
            [
              ["objects", "Object tree"],
              ["data", "Data window"],
            ] as const
          ).map(([id, label]) => {
            const active = tab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(id)}
                className={cls(
                  "focus-ring h-7 cursor-pointer rounded-[6px] text-[12px] font-medium transition-colors",
                  active ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink",
                )}
              >
                {label}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close panel"
          className="focus-ring flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-faint transition hover:bg-surface-2 hover:text-ink lg:hidden"
        >
          <X size={14} />
        </button>
      </div>
      <div className="flex shrink-0 items-center gap-1.5 px-3 pb-2 pt-3 text-[12.5px] font-semibold text-ink">
        <InstrumentIcon provider={slot.provider} symbol={slot.symbol} display={display} size={16} />
        <span className="truncate">
          {display} · {provider.label}, {timeframeLabel(slot.timeframe)}
        </span>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        {tab === "objects" ? (
          <ObjectTreeList
            slotKey={slotKey}
            drawings={drawings}
            selectedDrawingId={selectedDrawingId}
            onSelectDrawing={onSelectDrawing}
            onOpenSettings={(id) => setSettingsId(id)}
          />
        ) : (
          <DataWindowPanel slot={slot} candles={candles} />
        )}
      </div>
      {settingsId ? <DrawingSettingsModal slotKey={slotKey} drawingId={settingsId} onClose={() => setSettingsId(null)} /> : null}
    </div>
  );
}

function ObjectTreeList({
  slotKey,
  drawings,
  selectedDrawingId,
  onSelectDrawing,
  onOpenSettings,
}: {
  slotKey: string;
  drawings: Drawing[];
  selectedDrawingId: string | null;
  onSelectDrawing: (id: string | null) => void;
  onOpenSettings: (id: string) => void;
}) {
  const patch = (id: string, p: Partial<Drawing>) => useChart.getState().updateDrawing(slotKey, id, p);

  if (drawings.length === 0) {
    return <p className="px-1 pt-1 text-[12px] leading-relaxed text-muted">Drawings you add to the chart are listed here.</p>;
  }

  return (
    <div>
      <ul className="space-y-0.5">
        {drawings.map((d) => {
          const meta = drawingToolMeta(d.kind);
          const name = meta.label;
          const isSel = d.id === selectedDrawingId;
          return (
            <li
              key={d.id}
              className={cls(
                "flex h-8 items-center gap-0.5 rounded-[6px] px-2 transition-colors",
                isSel ? "bg-accent/10" : "hover:bg-surface-2",
                d.hidden && "opacity-55",
              )}
              onDoubleClick={() => onOpenSettings(d.id)}
            >
              <button
                type="button"
                onClick={() => onSelectDrawing(isSel ? null : d.id)}
                title={`${meta.hint} · double-click for style & visibility`}
                className="flex min-w-0 flex-1 items-center gap-2 text-left"
              >
                <span className="flex w-4 shrink-0 items-center justify-center text-[12px] font-semibold leading-none" style={{ color: d.color }}>
                  {DRAWING_ICON[d.kind] ?? "•"}
                </span>
                <span className="truncate text-[12.5px] text-ink">{name}</span>
              </button>
              <button
                type="button"
                onClick={() => patch(d.id, { locked: !d.locked })}
                aria-label={`${d.locked ? "Unlock" : "Lock"} ${name}`}
                title={d.locked ? "Unlock" : "Lock"}
                className={cls(
                  "flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-[5px] transition-colors hover:bg-surface",
                  d.locked ? "text-warn" : "text-faint hover:text-ink",
                )}
              >
                {d.locked ? <Lock size={13} /> : <LockOpen size={13} />}
              </button>
              <button
                type="button"
                onClick={() => patch(d.id, { hidden: !d.hidden })}
                aria-label={`${d.hidden ? "Show" : "Hide"} ${name}`}
                title={d.hidden ? "Show" : "Hide"}
                className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-[5px] text-faint transition-colors hover:bg-surface hover:text-ink"
              >
                {d.hidden ? <EyeOff size={13} /> : <Eye size={13} />}
              </button>
              <button
                type="button"
                onClick={() => {
                  useChart.getState().removeDrawing(slotKey, d.id);
                  if (isSel) onSelectDrawing(null);
                }}
                aria-label={`Remove ${name}`}
                title="Remove"
                className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-[5px] text-faint transition-colors hover:bg-down/10 hover:text-down"
              >
                <Trash2 size={13} />
              </button>
            </li>
          );
        })}
      </ul>
      <p className="px-1 pt-3 text-[10.5px] leading-relaxed text-faint">
        Double-click a row or use the floating toolbar on the chart for style &amp; visibility settings.
      </p>
    </div>
  );
}

function DataWindowPanel({ slot, candles }: { slot: ChartSlot; candles: Candle[] }) {
  const appearance = useChart((s) => s.appearance);
  const indicators = useChart((s) => s.indicators);
  const theme = usePreferences((s) => s.theme);
  const pal = getChartPalette(theme);
  const [hoverTime, setHoverTime] = useState<number | null>(null);

  useEffect(() => subscribeCrosshair((from, time) => setHoverTime(time)), []);

  const candle = useMemo(() => {
    if (candles.length === 0) return null;
    if (hoverTime !== null) {
      let bestIdx = 0;
      let bestDiff = Infinity;
      for (let i = 0; i < candles.length; i++) {
        const diff = Math.abs(candles[i]!.time - hoverTime);
        if (diff < bestDiff) {
          bestDiff = diff;
          bestIdx = i;
        }
      }
      if (bestDiff <= timeframeSeconds(slot.timeframe) * 0.51) return candles[bestIdx]!;
    }
    return candles[candles.length - 1]!;
  }, [candles, hoverTime, slot.timeframe]);

  const displayOpts = { timeZone: appearance.timeZone, hourFormat: appearance.timeFormat };
  const change = candle ? candle.close - candle.open : 0;
  const pct = candle && candle.open !== 0 ? (change / candle.open) * 100 : 0;
  const tone = change >= 0 ? pal.up : pal.down;

  const indicatorRows = useMemo(() => {
    if (!candle || indicators.length === 0) return [];
    const slice = candles.filter((c) => c.time <= candle.time);
    if (slice.length === 0) return [];
    const rows: Array<{ key: string; label: string; value: string; color: string }> = [];
    for (const ind of indicators) {
      if (!ind.visible) continue;
      const params = { ...defaultIndicatorParams(ind.type), ...ind.params };
      const res = computeIndicator(ind.type, slice, params, ind.color ? [ind.color] : undefined);
      res.series.forEach((s, idx) => {
        const last = s.data[s.data.length - 1];
        if (last) rows.push({ key: `${ind.id}-${idx}`, label: s.label, value: formatIndicatorValue(last.value), color: s.color });
      });
    }
    return rows;
  }, [candles, candle, indicators]);

  if (!candle) {
    return <p className="px-1 pt-1 text-[12px] leading-relaxed text-muted">Move the crosshair over the chart to inspect a bar&apos;s data.</p>;
  }

  return (
    <div className="px-1 pt-1">
      <dl className="space-y-1.5 text-[12px]">
        <DataRow label="Date" value={formatDataWindowDate(candle.time, displayOpts)} />
        <DataRow label="Time" value={formatDataWindowTime(candle.time, displayOpts)} />
        <DataRow label="Open" value={fmtPrice(candle.open)} />
        <DataRow label="High" value={fmtPrice(candle.high)} />
        <DataRow label="Low" value={fmtPrice(candle.low)} />
        <DataRow label="Close" value={fmtPrice(candle.close)} />
        <div className="flex items-center justify-between gap-3">
          <dt className="text-muted">Change</dt>
          <dd className="tabular font-medium" style={{ color: tone }}>
            {change >= 0 ? "+" : ""}
            {fmtPrice(change)} ({pct >= 0 ? "+" : ""}
            {pct.toFixed(2)}%)
          </dd>
        </div>
        <DataRow label="Volume" value={candle.volume > 0 ? fmtCompact(candle.volume, false) : "—"} />
      </dl>
      {indicatorRows.length > 0 ? (
        <div className="mt-3 border-t border-line pt-2">
          <p className="pb-1.5 text-[10px] font-semibold uppercase tracking-wide text-faint">Indicators</p>
          <dl className="space-y-1.5 text-[12px]">
            {indicatorRows.map((row) => (
              <div key={row.key} className="flex items-center justify-between gap-3">
                <dt className="flex min-w-0 items-center gap-1.5 text-muted">
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: row.color }} aria-hidden="true" />
                  <span className="truncate">{row.label}</span>
                </dt>
                <dd className="tabular shrink-0 text-ink">{row.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      ) : null}
    </div>
  );
}

function DataRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="text-muted">{label}</dt>
      <dd className="tabular text-ink">{value}</dd>
    </div>
  );
}

export function DrawingSettingsModal({ slotKey, drawingId, onClose }: { slotKey: string; drawingId: string; onClose: () => void }) {
  const drawing = useChart((s) => (s.drawings[slotKey] ?? []).find((d) => d.id === drawingId) ?? null);
  const theme = usePreferences((s) => s.theme);
  const pal = getChartPalette(theme);
  const [draft, setDraft] = useState<Drawing | null>(null);
  const [tab, setTab] = useState<"style" | "visibility">("style");
  const [orderDir, setOrderDir] = useState<"front" | "back" | null>(null);
  const [templateOpen, setTemplateOpen] = useState(false);
  const templateRef = useOutsideDismiss(templateOpen, () => setTemplateOpen(false));

  useEffect(() => {
    if (!drawing) return;
    setDraft({ ...drawing, points: drawing.points, extra: drawing.extra ? { ...drawing.extra } : undefined });
    setTab("style");
    setOrderDir(null);
    setTemplateOpen(false);
    // Capture a draft only when the modal opens for a different drawing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawingId]);

  if (!drawing || !draft) return null;
  const meta = drawingToolMeta(drawing.kind);
  const patchDraft = (patch: Partial<Drawing>) => setDraft((prev) => (prev ? { ...prev, ...patch } : prev));

  function confirm() {
    if (!drawing || !draft) return;
    const store = useChart.getState();
    store.updateDrawing(
      slotKey,
      drawing.id,
      {
        color: draft.color,
        width: draft.width,
        lineStyle: draft.lineStyle,
        text: draft.text,
        extra: draft.extra,
        hidden: Boolean(draft.hidden),
        locked: Boolean(draft.locked),
      },
      true,
    );
    if (draft.color !== drawing.color || draft.width !== drawing.width || (draft.lineStyle ?? "solid") !== (drawing.lineStyle ?? "solid")) {
      store.setToolStyle(drawing.kind, { color: draft.color, width: draft.width, lineStyle: draft.lineStyle ?? "solid" });
    }
    if (orderDir) store.reorderDrawing(slotKey, drawing.id, orderDir);
    onClose();
  }

  const widthOptions = Array.from(new Set([1, 1.4, 1.8, 2.5, 3.5, draft.width])).sort((a, b) => a - b);

  return (
    <Modal
      open
      onClose={onClose}
      title={meta.label}
      size="sm"
      panelClassName="flex max-h-[calc(100dvh-24px)] flex-col"
      bodyClassName="min-h-0 flex-1 overflow-y-auto"
      footer={
        <>
          <div ref={templateRef} className="relative">
            <Button variant="ghost" icon={<LayoutTemplate size={14} />} onClick={() => setTemplateOpen((v) => !v)} aria-haspopup="menu" aria-expanded={templateOpen}>
              Template
            </Button>
            {templateOpen ? (
              <div
                role="menu"
                aria-label="Drawing templates"
                className="absolute bottom-full left-0 z-30 mb-2 w-[250px] rounded-[10px] border border-line bg-surface p-1.5 shadow-[var(--c-shadow)] animate-fade-up"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    useChart.getState().setToolStyle(draft.kind, { color: draft.color, width: draft.width, lineStyle: draft.lineStyle ?? "solid" });
                    setTemplateOpen(false);
                  }}
                  className="block w-full cursor-pointer rounded-md px-2 py-1.5 text-left text-[12.5px] text-ink transition-colors hover:bg-surface-2"
                >
                  Use style as default for this tool
                  <span className="block text-[10.5px] text-faint">New {meta.label.toLowerCase()} drawings reuse these styles.</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    patchDraft({ color: defaultDrawingColor(draft.kind, pal), width: 1.8, lineStyle: "solid" });
                    setTemplateOpen(false);
                  }}
                  className="block w-full cursor-pointer rounded-md px-2 py-1.5 text-left text-[12.5px] text-muted transition-colors hover:bg-surface-2 hover:text-ink"
                >
                  Reset style to theme default
                </button>
              </div>
            ) : null}
          </div>
          <div className="flex-1" />
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={confirm}>
            Ok
          </Button>
        </>
      }
    >
      <div className="mb-3 flex items-center gap-5 border-b border-line" role="tablist" aria-label="Drawing settings sections">
        {(
          [
            ["style", "Style"],
            ["visibility", "Visibility"],
          ] as const
        ).map(([id, label]) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(id)}
              className={cls(
                "focus-ring relative -mb-px cursor-pointer pb-2.5 text-[13px] font-medium transition-colors",
                active ? "text-ink" : "text-muted hover:text-ink",
              )}
            >
              {label}
              {active ? <span className="absolute inset-x-0 -bottom-px h-[2px] rounded-full bg-accent" aria-hidden="true" /> : null}
            </button>
          );
        })}
      </div>

      {tab === "style" ? (
        <div className="space-y-2">
          <div className="flex min-h-8 items-center justify-between gap-3">
            <span className="shrink-0 text-[13px] text-ink">Line</span>
            <div className="flex items-center gap-1.5">
              <ColorButton label="Line colour" value={draft.color} fallback={pal.accent} onChange={(v) => patchDraft({ color: v ?? pal.accent })} />
              <div className="w-[86px]">
                <Select
                  aria-label="Line width"
                  value={String(draft.width)}
                  onChange={(e) => patchDraft({ width: Number(e.target.value) })}
                  className="h-8 w-full rounded-[7px] px-2 text-[12px]"
                >
                  {widthOptions.map((w) => (
                    <option key={w} value={String(w)}>
                      {w}px
                    </option>
                  ))}
                </Select>
              </div>
            </div>
          </div>
          <div className="flex min-h-8 items-center justify-between gap-3">
            <span className="shrink-0 text-[13px] text-ink">Line style</span>
            <div className="w-[128px]">
              <Select
                aria-label="Line style"
                value={draft.lineStyle ?? "solid"}
                onChange={(e) => patchDraft({ lineStyle: e.target.value as Drawing["lineStyle"] })}
                className="h-8 w-full rounded-[7px] px-2 text-[12px]"
              >
                <option value="solid">Solid line</option>
                <option value="dashed">Dashed line</option>
                <option value="dotted">Dotted line</option>
              </Select>
            </div>
          </div>
          {TEXT_EDIT_KINDS.has(draft.kind) ? (
            <div className="flex min-h-8 items-center justify-between gap-3">
              <span className="shrink-0 text-[13px] text-ink">{draft.kind === "icon" ? "Marker glyph" : "Text"}</span>
              <Input
                value={draft.text ?? ""}
                maxLength={draft.kind === "icon" ? 4 : 120}
                onChange={(e) => patchDraft({ text: e.target.value })}
                placeholder={draft.kind === "icon" ? "◉" : "Label"}
                className="h-8 w-[164px] text-xs"
                aria-label={draft.kind === "icon" ? "Marker glyph" : "Drawing text"}
              />
            </div>
          ) : null}
          {draft.kind === "long" || draft.kind === "short" ? (
            <div className="flex min-h-8 items-center justify-between gap-3">
              <span className="shrink-0 text-[13px] text-ink">Risk : reward</span>
              <Input
                type="number"
                min={0.1}
                max={20}
                step={0.1}
                value={draft.extra?.rr ?? 2}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isFinite(v)) patchDraft({ extra: { ...draft.extra, rr: Math.min(20, Math.max(0.1, v)) } });
                }}
                className="h-8 w-[100px] text-xs"
                aria-label="Risk to reward multiple"
              />
            </div>
          ) : null}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="space-y-2.5">
            <Toggle checked={!draft.hidden} onChange={(v) => patchDraft({ hidden: !v })} label="Show drawing" />
            <Toggle checked={Boolean(draft.locked)} onChange={(v) => patchDraft({ locked: v })} label="Lock drawing" />
          </div>
          <div>
            <p className="mb-1.5 text-[11px] font-semibold text-faint">Layer order</p>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  ["front", "Bring to front"],
                  ["back", "Send to back"],
                ] as const
              ).map(([dir, label]) => (
                <button
                  key={dir}
                  type="button"
                  aria-pressed={orderDir === dir}
                  onClick={() => setOrderDir(orderDir === dir ? null : dir)}
                  className={cls(
                    "focus-ring h-8 cursor-pointer rounded-[7px] border text-[12px] font-medium transition-colors",
                    orderDir === dir ? "border-accent/40 bg-accent/10 text-accent" : "border-line bg-surface text-muted hover:bg-surface-2 hover:text-ink",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <p className="text-[10.5px] leading-relaxed text-faint">
            Vantick stores drawings per instrument, provider and timeframe, so SLK&apos;s minute/hour/day/week/month visibility ranges do not
            apply here. Show, lock and layer order control how this object is displayed on this chart.
          </p>
        </div>
      )}
    </Modal>
  );
}
