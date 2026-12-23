"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import {
  ArrowUpRight,
  Brain,
  Eye,
  EyeOff,
  Layers,
  Lock,
  LockOpen,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { Badge, Button, EmptyState, Field, Input, Select, Toggle } from "@/components/ui";
import { fmtDateTime, fmtPct, fmtPrice, cls } from "@/lib/format";
import { INDICATOR_DEFS, indicatorDef, latestIndicatorSnapshot, type IndicatorType } from "@/lib/indicators";
import { DRAWING_TOOLS, drawingToolMeta, type ChartSlot, type Drawing, type DrawingKind } from "@/store/chart";
import { useChart } from "@/store/chart";
import { analyzeStructure } from "@/lib/structure";
import type { Candle } from "@/lib/types";
import { timeframeLabel } from "@/lib/types";
import { instrumentLabel } from "@/lib/market/instruments";
import { useMemo } from "react";

export type PanelTab = "objects" | "indicators" | "structure";

const EMPTY: Drawing[] = [];

const KIND_ICON: Record<DrawingKind, string> = {
  trend: "／",
  ray: "↗",
  extended: "↔",
  horizontal: "─",
  vertical: "│",
  channel: "▱",
  rect: "▭",
  fib: "ƒ",
  fibExt: "ƒ⁺",
  text: "T",
  arrow: "→",
  long: "▲",
  short: "▼",
  measure: "⇕",
};

// ---------------------------------------------------------------------------
// Indicator manager (used in the side panel and the toolbar modal)
// ---------------------------------------------------------------------------

export function IndicatorManager() {
  const indicators = useChart((s) => s.indicators);
  const addIndicator = useChart((s) => s.addIndicator);
  const removeIndicator = useChart((s) => s.removeIndicator);
  const toggleIndicator = useChart((s) => s.toggleIndicator);
  const setIndicatorParams = useChart((s) => s.setIndicatorParams);
  const [addType, setAddType] = useState<IndicatorType>("rsi");

  const already = new Set(indicators.map((i) => i.type));
  const canAdd = (t: IndicatorType) => t === "sma" || t === "ema" || !already.has(t);
  const addable = INDICATOR_DEFS.filter((d) => canAdd(d.type));
  const selectedDef = indicatorDef(addType);
  const selectedDisabled = !addable.some((d) => d.type === addType);

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-line bg-surface-2/60 p-3">
        <p className="text-xs font-semibold text-ink">Add indicator</p>
        <div className="mt-2 flex flex-col gap-2 sm:flex-row">
          <Select
            value={selectedDisabled ? (addable[0]?.type ?? "rsi") : addType}
            onChange={(e) => setAddType(e.target.value as IndicatorType)}
            aria-label="Indicator to add"
            className="flex-1"
          >
            {addable.map((d) => (
              <option key={d.type} value={d.type}>
                {d.label} · {d.category}
              </option>
            ))}
          </Select>
          <Button
            variant="primary"
            icon={<Plus size={15} />}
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
          <EmptyState icon={<Layers size={18} />} title="No indicators yet" description="Add a moving average, oscillator or overlay above." className="rounded-xl border border-dashed border-line" />
        ) : (
          <ul className="space-y-2">
            {indicators.map((ind) => {
              const def = indicatorDef(ind.type);
              return (
                <li key={ind.id} className={cls("rounded-xl border border-line bg-surface p-3", !ind.visible && "opacity-60")}>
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
                        className="focus-ring rounded-md p-1.5 text-muted transition hover:bg-surface-2 hover:text-ink"
                        title={ind.visible ? "Hide indicator" : "Show indicator"}
                        aria-label={ind.visible ? `Hide ${def.label}` : `Show ${def.label}`}
                      >
                        {ind.visible ? <Eye size={14} /> : <EyeOff size={14} />}
                      </button>
                      <button
                        type="button"
                        onClick={() => removeIndicator(ind.id)}
                        className="focus-ring rounded-md p-1.5 text-muted transition hover:bg-down/10 hover:text-down"
                        title="Remove indicator"
                        aria-label={`Remove ${def.label}`}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                  {def.params.length > 0 ? (
                    <div className="mt-2.5 grid grid-cols-2 gap-2">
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
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <p className="text-[11px] leading-relaxed text-faint">
        Indicator values are computed from the loaded candles in the browser (and identically on the server for the AI context). Settings persist in this browser and sync when signed in.
      </p>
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

  return (
    <div className="space-y-4">
      {selected ? (
        <div className="rounded-xl border border-accent/30 bg-accent/[0.04] p-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-ink">Selected · {selectedMeta?.label ?? selected.kind}</p>
            <button type="button" onClick={() => onSelectDrawing(null)} className="rounded-md p-1 text-faint hover:bg-surface-2 hover:text-ink" aria-label="Deselect drawing">
              <X size={13} />
            </button>
          </div>
          <div className="mt-3 space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <Field label="Colour">
                <input
                  type="color"
                  value={/^#[0-9a-fA-F]{6}$/.test(selected.color) ? selected.color : "#38bdf8"}
                  onChange={(e) => patch(selected.id, { color: e.target.value })}
                  className="h-8 w-full cursor-pointer rounded-lg border border-line bg-surface-2 p-1"
                  aria-label="Drawing colour"
                />
              </Field>
              <Field label="Line width">
                <Select value={String(selected.width)} onChange={(e) => patch(selected.id, { width: Number(e.target.value) })} className="h-8 text-xs">
                  <option value="1">Thin (1)</option>
                  <option value="1.4">Regular (1.4)</option>
                  <option value="1.8">Medium (1.8)</option>
                  <option value="2.5">Bold (2.5)</option>
                  <option value="3.5">Heavy (3.5)</option>
                </Select>
              </Field>
            </div>
            {selected.kind === "text" || selected.kind === "horizontal" || selected.kind === "rect" ? (
              <Field label={selected.kind === "text" ? "Text" : "Label (optional)"}>
                <Input
                  value={selected.text ?? ""}
                  maxLength={120}
                  placeholder={selected.kind === "text" ? "Note text" : "e.g. Weekly open"}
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
              <Toggle
                checked={Boolean(selected.locked)}
                onChange={(v) => patch(selected.id, { locked: v })}
                label={<span className="text-xs">Lock</span>}
              />
              <Toggle
                checked={Boolean(selected.hidden)}
                onChange={(v) => patch(selected.id, { hidden: v })}
                label={<span className="text-xs">Hide</span>}
              />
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
        <p className="rounded-xl border border-dashed border-line px-3 py-2.5 text-[11px] leading-relaxed text-muted">
          Pick a tool from the left rail and click the chart to draw. Click a drawing to select it — drag handles to reshape, or edit colour, text and R:R here. Backspace deletes a selected drawing.
        </p>
      )}

      <div>
        <div className="mb-2 flex items-center justify-between gap-2">
          <p className="text-xs font-semibold text-ink">Objects on this chart</p>
          {drawings.length > 0 ? (
            <button
              type="button"
              onClick={() => {
                if (window.confirm(`Remove all ${drawings.length} drawings from this chart? You can undo with Ctrl+Z in your browser or the Undo button.`)) {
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
          <EmptyState icon={<Layers size={18} />} title="No drawings on this chart" description="Tools include trend lines, channels, Fibonacci, positions and measure." className="rounded-xl border border-dashed border-line py-6" />
        ) : (
          <ul className="space-y-1">
            {drawings.map((d) => {
              const meta = drawingToolMeta(d.kind);
              const isSel = d.id === selectedDrawingId;
              return (
                <li
                  key={d.id}
                  className={cls(
                    "flex items-center gap-2 rounded-lg border px-2 py-1.5 transition",
                    isSel ? "border-accent/40 bg-accent/10" : "border-transparent hover:border-line hover:bg-surface-2",
                  )}
                >
                  <button type="button" onClick={() => onSelectDrawing(isSel ? null : d.id)} className="flex min-w-0 flex-1 items-center gap-2 text-left" title={meta.hint}>
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-line bg-surface text-[11px] font-semibold" style={{ color: d.color }}>
                      {KIND_ICON[d.kind]}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-xs font-medium text-ink">
                        {d.kind === "text" && d.text ? d.text : meta.label}
                      </span>
                      <span className="block text-[10px] text-faint">
                        {d.points[0] ? `${fmtPrice(d.points[0].price)} · ${fmtDateTime(d.points[0].time)}` : ""}
                      </span>
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => patch(d.id, { hidden: !d.hidden })}
                    className="rounded-md p-1 text-faint transition hover:bg-surface hover:text-ink"
                    title={d.hidden ? "Show" : "Hide"}
                    aria-label={d.hidden ? "Show drawing" : "Hide drawing"}
                  >
                    {d.hidden ? <EyeOff size={13} /> : <Eye size={13} />}
                  </button>
                  <button
                    type="button"
                    onClick={() => patch(d.id, { locked: !d.locked })}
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
                      if (isSel) onSelectDrawing(null);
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
  const structure = useMemo(() => analyzeStructure(candles, { swingLength: 3 }), [candles]);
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
  const activeFvgs = structure.fvgs.filter((z) => !z.mitigated);
  const activeObs = structure.orderBlocks.filter((o) => !o.mitigated);
  const dr = structure.dealingRange;
  const trendTone = structure.trend === "bullish" ? "up" : structure.trend === "bearish" ? "down" : "neutral";
  const trendLabel = structure.trend === "bullish" ? "Bullish" : structure.trend === "bearish" ? "Bearish" : "Ranging";
  const display = instrumentLabel(slot.provider, slot.symbol);

  return (
    <div className="space-y-4">
      <div>
        <div className="flex flex-wrap items-center gap-2">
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
            <p className="tabular mt-0.5 text-sm font-semibold text-ink">{x.value}</p>
          </div>
        ))}
      </div>

      {/* Dealing range */}
      <div className="rounded-xl border border-line bg-surface p-3">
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
                <span className="hidden text-[10px] text-faint sm:inline">{fmtDateTime(candles[z.index]?.time ?? z.time)}</span>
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
                <span className="text-[10px] text-faint">{fmtDateTime(candles[o.index]?.time ?? o.time)}</span>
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
                <span className="tabular text-muted">level {fmtPrice(e.level)} · close {fmtPrice(e.price)}</span>
                <span className="text-[10px] text-faint">{fmtDateTime(e.time)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="rounded-xl border border-line bg-surface-2/60 p-3 text-[11px] leading-relaxed text-muted">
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
// Side panel shell
// ---------------------------------------------------------------------------

export function ChartSidePanel({
  slot,
  candles,
  selectedDrawingId,
  onSelectDrawing,
  tab,
  onTab,
  onClose,
  className,
}: {
  slot: ChartSlot;
  candles: Candle[];
  selectedDrawingId: string | null;
  onSelectDrawing: (id: string | null) => void;
  tab: PanelTab;
  onTab: (t: PanelTab) => void;
  onClose: () => void;
  className?: string;
}) {
  const slotKey = `${slot.provider}:${slot.symbol}:${slot.timeframe}`;
  const tabs: Array<{ id: PanelTab; label: string }> = [
    { id: "objects", label: "Objects" },
    { id: "indicators", label: "Indicators" },
    { id: "structure", label: "Structure" },
  ];
  let body: ReactNode;
  if (tab === "objects") body = <ObjectsPanel slotKey={slotKey} selectedDrawingId={selectedDrawingId} onSelectDrawing={onSelectDrawing} />;
  else if (tab === "indicators") body = <IndicatorManager />;
  else body = <StructurePanel slot={slot} candles={candles} />;

  return (
    <aside className={cls("flex h-full min-h-0 flex-col overflow-hidden border border-line bg-surface", className)} aria-label="Chart side panel">
      <div className="flex items-center justify-between gap-2 border-b border-line px-3 py-2.5">
        <div className="min-w-0">
          <p className="truncate text-xs font-semibold text-ink">{instrumentLabel(slot.provider, slot.symbol)} · {timeframeLabel(slot.timeframe)}</p>
          <p className="text-[10px] text-faint">Active chart</p>
        </div>
        <button type="button" onClick={onClose} className="focus-ring rounded-lg p-1.5 text-faint transition hover:bg-surface-2 hover:text-ink" aria-label="Close panel">
          <X size={15} />
        </button>
      </div>
      <div className="flex gap-0.5 border-b border-line px-2 pt-1.5">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => onTab(t.id)}
            className={cls(
              "focus-ring relative rounded-t-lg px-3 py-2 text-xs font-medium transition",
              tab === t.id ? "text-ink" : "text-muted hover:text-ink",
            )}
          >
            {t.label}
            {tab === t.id ? <span className="absolute inset-x-2 bottom-0 h-[2px] rounded-full bg-accent" /> : null}
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-3">{body}</div>
    </aside>
  );
}

// Re-export some labels used by the page toolbar
export const DRAWING_TOOL_LABELS = DRAWING_TOOLS;
