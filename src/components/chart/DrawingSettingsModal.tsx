"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, LayoutTemplate, Star, Trash2 } from "lucide-react";
import { Button, Input, Modal, Select, Toggle } from "@/components/ui";
import { ColorButton } from "./ChartSettingsModal";
import { SlkGlyphPicker } from "./SlkGlyphPicker";
import { defaultDrawingColor, getChartPalette } from "./palette";
import { cls } from "@/lib/format";
import { iconGlyphLabel } from "@/lib/slk-glyphs";
import { drawingToolMeta, useChart, type Drawing, type DrawingKind } from "@/store/chart";
import { usePreferences } from "@/store/preferences";
import {
  FIB_FONT_SIZES,
  FIB_LEVEL_DEFAULTS,
  applyDrawingTemplate,
  isFibDrawingKind,
  resolveFibSettings,
  templateMatchesKind,
  type FibLabelAcross,
  type FibLabelVertical,
  type FibLevel,
  type FibLevelsMode,
  type FibSettings,
} from "@/lib/chart/drawing-settings";
import {
  POSITION_FONT_SIZES,
  POSITION_LINE_WIDTHS,
  POSITION_QTY_PRECISIONS,
  POSITION_STAT_IDS,
  POSITION_STAT_LABELS,
  computePositionMetrics,
  defaultPipSizeForPrice,
  isPositionKind,
  positionFootnote,
  resolvePositionSettings,
  targetPriceFor,
  type PositionSettings,
  type PositionStatId,
} from "@/lib/chart/position-settings";

type SettingsTab = "inputs" | "style" | "text" | "coordinates" | "visibility";

const TEXT_KINDS = new Set<DrawingKind>(["text", "note", "callout", "horizontal", "horizontalRay", "crossLine", "rect", "priceNote", "priceLabel", "flagMark", "icon", "arrowUp", "arrowDown", "arrowMarker"]);
const TEXT_FIELD_KINDS = new Set<DrawingKind>(["text", "note", "callout", "horizontal", "horizontalRay", "crossLine", "rect", "priceNote", "priceLabel", "flagMark"]);

const WIDTH_OPTIONS = [1, 1.4, 1.8, 2.5, 3.5];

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

function toUtcInput(time: number): string {
  return new Date(time * 1000).toISOString().slice(0, 16);
}

function fromUtcInput(value: string): number | null {
  const ms = Date.parse(`${value}:00Z`);
  return Number.isFinite(ms) ? Math.round(ms / 1000) : null;
}

function paletteFallbackColor(kind: DrawingKind, color: string): string {
  if (kind === "fib" || kind === "fibExt") return color || "#787b86";
  return color || "#2962ff";
}

export function DrawingSettingsModal({ slotKey, drawingId, onClose }: { slotKey: string; drawingId: string; onClose: () => void }) {
  const drawing = useChart((s) => (s.drawings[slotKey] ?? []).find((d) => d.id === drawingId) ?? null);
  const templates = useChart((s) => s.drawingTemplates);
  const defaultTemplateId = useChart((s) => s.defaultDrawingTemplateId);
  const theme = usePreferences((s) => s.theme);
  const pal = getChartPalette(theme);
  const [draft, setDraft] = useState<Drawing | null>(null);
  const [tab, setTab] = useState<SettingsTab>("style");
  const [orderDir, setOrderDir] = useState<"front" | "back" | null>(null);
  const [templateOpen, setTemplateOpen] = useState(false);
  const [templateName, setTemplateName] = useState("");
  const templateRef = useOutsideDismiss(templateOpen, () => setTemplateOpen(false));
  const [statsOpen, setStatsOpen] = useState(false);
  const statsRef = useOutsideDismiss(statsOpen, () => setStatsOpen(false));

  useEffect(() => {
    if (!drawing) return;
    setDraft({ ...drawing, points: drawing.points.map((p) => ({ ...p })), extra: drawing.extra ? JSON.parse(JSON.stringify(drawing.extra)) : undefined });
    setTab(isPositionKind(drawing.kind) ? "inputs" : "style");
    setOrderDir(null);
    setTemplateOpen(false);
    setTemplateName("");
    setStatsOpen(false);
    // Capture a draft only when the modal opens for a different drawing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawingId]);

  if (!drawing || !draft) return null;
  const meta = drawingToolMeta(drawing.kind);
  const showTextTab = TEXT_KINDS.has(draft.kind);
  const isPosition = isPositionKind(draft.kind);
  const isFib = isFibDrawingKind(draft.kind);
  const patchDraft = (patch: Partial<Drawing>) => setDraft((prev) => (prev ? { ...prev, ...patch } : prev));
  const patchExtra = (patch: Partial<NonNullable<Drawing["extra"]>>) =>
    setDraft((prev) => (prev ? { ...prev, extra: { ...prev.extra, ...patch } } : prev));
  const patchFib = (patch: Partial<FibSettings>) => patchExtra({ fib: { ...resolveFibSettings(draft), ...patch } });
  const patchPosition = (patch: Partial<PositionSettings>) =>
    setDraft((prev) => (prev ? { ...prev, extra: { ...prev.extra, position: { ...prev.extra?.position, ...patch } } } : prev));
  const fib = resolveFibSettings(draft);
  const pos = resolvePositionSettings(draft);
  const matchingTemplates = templates.filter((t) => templateMatchesKind(t, draft.kind));
  const tabs: SettingsTab[] = [...(isPosition ? (["inputs"] as const) : []), "style", ...(showTextTab ? (["text"] as const) : []), "coordinates", "visibility"];

  const posEntry = draft.points[0]?.price ?? 0;
  const posStop = draft.points[1]?.price ?? 0;
  const posIsLong = draft.kind === "long";
  const posRr = Math.max(0.1, draft.extra?.rr ?? 1);
  const posTarget = targetPriceFor(posIsLong, posEntry, posStop, posRr);
  const posPipSize = defaultPipSizeForPrice(posEntry);
  const posMetrics = isPosition
    ? computePositionMetrics({ isLong: posIsLong, entry: posEntry, stop: posStop, target: posTarget, settings: pos, pipSize: posPipSize })
    : null;

  function setPositionPointPrice(index: 0 | 1, value: number) {
    if (!Number.isFinite(value)) return;
    setDraft((prev) => (prev ? { ...prev, points: prev.points.map((p, i) => (i === index ? { ...p, price: value } : p)) } : prev));
  }

  function setPositionProfitPrice(value: number) {
    const risk = Math.abs(posEntry - posStop);
    if (!Number.isFinite(value) || risk <= 1e-12) return;
    const rr = Math.min(50, Math.max(0.1, Math.abs(value - posEntry) / risk));
    patchExtra({ rr: Number(rr.toFixed(3)) });
  }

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
        points: draft.points,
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

  function applyTemplateToDraft(templateId: string) {
    const template = useChart.getState().drawingTemplates.find((t) => t.id === templateId);
    if (!template || !draft || !templateMatchesKind(template, draft.kind)) return;
    const next = applyDrawingTemplate(draft, template);
    setDraft({ ...next });
  }

  function saveTemplate() {
    if (!draft) return;
    const name = templateName.trim() || `${meta.label} template`;
    const id = useChart.getState().saveDrawingTemplate(draft, name);
    if (!defaultTemplateId) useChart.getState().setDefaultDrawingTemplate(id);
    setTemplateName("");
  }

  const widthOptions = Array.from(new Set([...WIDTH_OPTIONS, draft.width])).sort((a, b) => a - b);
  const lineStyleOptions = (
    <>
      <option value="solid">Solid line</option>
      <option value="dashed">Dashed line</option>
      <option value="dotted">Dotted line</option>
    </>
  );

  function updateLevel(index: number, patch: Partial<FibLevel>) {
    const levels = fib.levels.map((l, i) => (i === index ? { ...l, ...patch } : l));
    patchFib({ levels });
  }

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
                className="absolute bottom-full left-0 z-30 mb-2 max-h-[360px] w-[272px] overflow-y-auto rounded-[10px] border border-line bg-surface p-1.5 shadow-[var(--c-shadow)] animate-fade-up"
              >
                <div className="flex items-center gap-1.5 px-1 pb-1.5">
                  <Input
                    value={templateName}
                    list="vantick-drawing-templates"
                    onChange={(e) => setTemplateName(e.target.value)}
                    placeholder="Template name"
                    aria-label="Template name"
                    className="h-7 flex-1 text-[12px]"
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        saveTemplate();
                      }
                    }}
                  />
                  <datalist id="vantick-drawing-templates">
                    {matchingTemplates.map((t) => (
                      <option key={t.id} value={t.name} />
                    ))}
                  </datalist>
                  <button
                    type="button"
                    role="menuitem"
                    disabled={!templateName.trim()}
                    onClick={saveTemplate}
                    className="focus-ring h-7 shrink-0 cursor-pointer rounded-md bg-accent px-2 text-[11.5px] font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Save
                  </button>
                </div>
                <p className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wide text-faint">Save drawing template as</p>
                {matchingTemplates.length > 0 ? (
                  matchingTemplates.map((t) => (
                    <div key={t.id} className="flex items-center gap-0.5 rounded-md hover:bg-surface-2">
                      <button type="button" role="menuitem" onClick={() => applyTemplateToDraft(t.id)} className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 px-2 py-1.5 text-left text-[12.5px] text-ink">
                        <span className="h-2.5 w-2.5 shrink-0 rounded-full border border-line" style={{ background: t.color }} aria-hidden="true" />
                        <span className="truncate">{t.name}</span>
                        {defaultTemplateId === t.id ? <span className="ml-auto shrink-0 text-[10px] font-semibold text-accent">Default</span> : null}
                      </button>
                      <button
                        type="button"
                        aria-label={`Set ${t.name} as default template`}
                        title="Set as default template"
                        onClick={() => useChart.getState().setDefaultDrawingTemplate(defaultTemplateId === t.id ? null : t.id)}
                        className={cls("flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-[5px] hover:bg-surface", defaultTemplateId === t.id ? "text-accent" : "text-faint hover:text-ink")}
                      >
                        <Star size={12} fill={defaultTemplateId === t.id ? "currentColor" : "none"} />
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete template ${t.name}`}
                        title="Delete template"
                        onClick={() => useChart.getState().deleteDrawingTemplate(t.id)}
                        className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-[5px] text-faint hover:bg-down/10 hover:text-down"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  ))
                ) : (
                  <p className="px-2 py-1 text-[11px] leading-relaxed text-faint">No saved templates for this tool yet.</p>
                )}
                <div className="my-1 h-px bg-line" aria-hidden="true" />
                <button
                  type="button"
                  role="menuitem"
                  disabled={!defaultTemplateId || !matchingTemplates.some((t) => t.id === defaultTemplateId)}
                  onClick={() => {
                    if (defaultTemplateId) applyTemplateToDraft(defaultTemplateId);
                    setTemplateOpen(false);
                  }}
                  className="block w-full cursor-pointer rounded-md px-2 py-1.5 text-left text-[12.5px] text-ink transition-colors hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Apply default drawing template
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    useChart.getState().setToolStyle(draft.kind, { color: draft.color, width: draft.width, lineStyle: draft.lineStyle ?? "solid" });
                    setTemplateOpen(false);
                  }}
                  className="block w-full cursor-pointer rounded-md px-2 py-1.5 text-left text-[12.5px] text-muted transition-colors hover:bg-surface-2 hover:text-ink"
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
      <div className="mb-3 flex items-center gap-5 overflow-x-auto border-b border-line" role="tablist" aria-label="Drawing settings sections">
        {tabs.map((id) => {
          const active = tab === id;
          const label = id === "inputs" ? "Inputs" : id === "style" ? "Style" : id === "text" ? "Text" : id === "coordinates" ? "Coordinates" : "Visibility";
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(id)}
              className={cls("focus-ring relative -mb-px shrink-0 cursor-pointer pb-2.5 text-[13px] font-medium transition-colors", active ? "text-ink" : "text-muted hover:text-ink")}
            >
              {label}
              {active ? <span className="absolute inset-x-0 -bottom-px h-[2px] rounded-full bg-accent" aria-hidden="true" /> : null}
            </button>
          );
        })}
      </div>

      {tab === "inputs" && isPosition && posMetrics ? (
        <div className="space-y-2">
          <div className="flex min-h-8 items-center justify-between gap-3">
            <span className="shrink-0 text-[13px] text-ink">Account size</span>
            <Input
              type="number"
              min={0}
              step={100}
              value={pos.accountSize}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v)) patchPosition({ accountSize: Math.max(0, v) });
              }}
              className="h-8 w-[140px] text-right text-[12px]"
              aria-label="Account size"
            />
          </div>
          <div className="flex min-h-8 items-center justify-between gap-3">
            <span className="shrink-0 text-[13px] text-ink">Lot size</span>
            <Input
              type="number"
              min={0}
              step={1000}
              value={pos.lotSize}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v)) patchPosition({ lotSize: Math.max(0, v) });
              }}
              className="h-8 w-[140px] text-right text-[12px]"
              aria-label="Lot size"
            />
          </div>
          <div className="flex min-h-8 items-center justify-between gap-3">
            <span className="shrink-0 text-[13px] text-ink">Risk</span>
            <div className="flex items-center gap-1.5">
              <Input
                type="number"
                min={0}
                step={1}
                value={pos.risk}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isFinite(v)) patchPosition({ risk: Math.max(0, v) });
                }}
                className="h-8 w-[86px] text-right text-[12px]"
                aria-label="Risk"
              />
              <div className="w-[96px]">
                <Select aria-label="Risk in" title="Risk in: Percent of the account" value={pos.riskUnit} onChange={(e) => patchPosition({ riskUnit: e.target.value === "fixed" ? "fixed" : "percent" })} className="h-8 w-full rounded-[7px] px-2 text-[12px]">
                  <option value="percent">%</option>
                  <option value="fixed">Amount</option>
                </Select>
              </div>
            </div>
          </div>
          <div className="flex min-h-8 items-center justify-between gap-3">
            <span className="shrink-0 text-[13px] text-ink">Entry price</span>
            <Input
              type="number"
              step="any"
              value={Number(posEntry.toFixed(posMetrics.priceDigits))}
              onChange={(e) => setPositionPointPrice(0, Number(e.target.value))}
              className="h-8 w-[140px] text-right text-[12px]"
              aria-label="Entry price"
            />
          </div>
          <div className="flex min-h-8 items-center justify-between gap-3">
            <span className="shrink-0 text-[13px] text-ink">Leverage</span>
            <Input
              type="number"
              min={0}
              step={100}
              value={pos.leverage}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v)) patchPosition({ leverage: Math.max(0, v) });
              }}
              className="h-8 w-[140px] text-right text-[12px]"
              aria-label="Leverage"
            />
          </div>
          <p className="pt-1 text-[11.5px] font-medium text-muted">Profit level</p>
          <div className="flex min-h-8 items-center justify-between gap-3">
            <span className="shrink-0 text-[13px] text-ink">Pips</span>
            <Input
              type="number"
              step={0.1}
              value={Number(posMetrics.targetPips.toFixed(1))}
              onChange={(e) => {
                const pips = Number(e.target.value);
                if (Number.isFinite(pips)) setPositionProfitPrice(posEntry + (posIsLong ? 1 : -1) * pips * posPipSize);
              }}
              className="h-8 w-[140px] text-right text-[12px]"
              aria-label="Profit level pips"
            />
          </div>
          <div className="flex min-h-8 items-center justify-between gap-3">
            <span className="shrink-0 text-[13px] text-ink">Price</span>
            <Input
              type="number"
              step="any"
              value={Number(posTarget.toFixed(posMetrics.priceDigits))}
              onChange={(e) => setPositionProfitPrice(Number(e.target.value))}
              className="h-8 w-[140px] text-right text-[12px]"
              aria-label="Profit level price"
            />
          </div>
          <p className="pt-1 text-[11.5px] font-medium text-muted">Stop level</p>
          <div className="flex min-h-8 items-center justify-between gap-3">
            <span className="shrink-0 text-[13px] text-ink">Pips</span>
            <Input
              type="number"
              step={0.1}
              value={Number(posMetrics.stopPips.toFixed(1))}
              onChange={(e) => {
                const pips = Number(e.target.value);
                if (Number.isFinite(pips)) setPositionPointPrice(1, posEntry - (posIsLong ? 1 : -1) * pips * posPipSize);
              }}
              className="h-8 w-[140px] text-right text-[12px]"
              aria-label="Stop level pips"
            />
          </div>
          <div className="flex min-h-8 items-center justify-between gap-3">
            <span className="shrink-0 text-[13px] text-ink">Price</span>
            <Input
              type="number"
              step="any"
              value={Number(posStop.toFixed(posMetrics.priceDigits))}
              onChange={(e) => setPositionPointPrice(1, Number(e.target.value))}
              className="h-8 w-[140px] text-right text-[12px]"
              aria-label="Stop level price"
            />
          </div>
          <div className="flex min-h-8 items-center justify-between gap-3">
            <span className="shrink-0 text-[13px] text-ink">Qty precision</span>
            <div className="w-[140px]">
              <Select
                aria-label="Qty precision"
                value={String(pos.qtyPrecision)}
                onChange={(e) => patchPosition({ qtyPrecision: Number(e.target.value) })}
                className="h-8 w-full rounded-[7px] px-2 text-[12px]"
              >
                {POSITION_QTY_PRECISIONS.map((n) => (
                  <option key={n} value={String(n)}>
                    {n} {n === 1 ? "decimal" : "decimals"}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          <p className="pt-1 text-[10.5px] leading-relaxed text-faint">{positionFootnote(posPipSize)}</p>
        </div>
      ) : null}

      {tab === "style" ? (
        <div className="space-y-2">
          {isFib ? (
            <FibStyleEditor draft={draft} fib={fib} pal={pal} onPatchFib={patchFib} onPatchDraft={patchDraft} onLevel={updateLevel} />
          ) : isPosition ? (
            <>
              <div className="flex min-h-8 items-center justify-between gap-3">
                <span className="shrink-0 text-[13px] text-ink">Lines</span>
                <div className="flex items-center gap-1.5">
                  <ColorButton label="Lines colour" value={pos.linesColor} fallback="#787b86" onChange={(v) => patchPosition({ linesColor: v ?? "#787b86" })} />
                  <div className="w-[72px]">
                    <Select aria-label="Line width" value={String(pos.lineWidth)} onChange={(e) => patchPosition({ lineWidth: Number(e.target.value) })} className="h-8 w-full rounded-[7px] px-2 text-[12px]">
                      {POSITION_LINE_WIDTHS.map((w) => (
                        <option key={w} value={String(w)}>
                          {w}px
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div className="w-[94px]">
                    <Select
                      aria-label="Line style"
                      value={pos.lineStyle}
                      onChange={(e) => patchPosition({ lineStyle: e.target.value as PositionSettings["lineStyle"] })}
                      className="h-8 w-full rounded-[7px] px-2 text-[12px]"
                    >
                      <option value="solid">Solid</option>
                      <option value="dashed">Dashed</option>
                      <option value="dotted">Dotted</option>
                    </Select>
                  </div>
                </div>
              </div>
              <div className="flex min-h-8 items-center justify-between gap-3">
                <span className="shrink-0 text-[13px] text-ink">Stop</span>
                <ColorButton label="Stop colour" value={pos.stopColor} fallback="#f23645" onChange={(v) => patchPosition({ stopColor: v ?? "#f23645" })} />
              </div>
              <div className="flex min-h-8 items-center justify-between gap-3">
                <span className="shrink-0 text-[13px] text-ink">Target</span>
                <ColorButton label="Target colour" value={pos.targetColor} fallback="#089981" onChange={(v) => patchPosition({ targetColor: v ?? "#089981" })} />
              </div>
              <div className="flex min-h-8 items-center justify-between gap-3">
                <span className="shrink-0 text-[13px] text-ink">Text</span>
                <div className="flex items-center gap-1.5">
                  <ColorButton label="Text colour" value={pos.textColor} fallback="#ffffff" onChange={(v) => patchPosition({ textColor: v ?? "#ffffff" })} />
                  <div className="w-[82px]">
                    <Select aria-label="Font size" value={String(pos.fontSize)} onChange={(e) => patchPosition({ fontSize: Number(e.target.value) })} className="h-8 w-full rounded-[7px] px-2 text-[12px]">
                      {POSITION_FONT_SIZES.map((s) => (
                        <option key={s} value={String(s)}>
                          {s}
                        </option>
                      ))}
                    </Select>
                  </div>
                </div>
              </div>
              <div className="flex min-h-8 items-start justify-between gap-3">
                <span className="shrink-0 pt-1.5 text-[13px] text-ink">Stats</span>
                <div ref={statsRef} className="relative min-w-0 flex-1">
                  <button
                    type="button"
                    title="Stats"
                    aria-haspopup="menu"
                    aria-expanded={statsOpen}
                    aria-label={`Stats: ${pos.stats.map((id) => POSITION_STAT_LABELS[id]).join(", ")}`}
                    onClick={() => setStatsOpen((v) => !v)}
                    className="focus-ring flex h-8 w-full cursor-pointer items-center justify-between gap-2 rounded-[7px] border border-line bg-surface px-2 text-left text-[12px] text-ink"
                  >
                    <span className="truncate">{pos.stats.length > 0 ? pos.stats.map((id) => POSITION_STAT_LABELS[id]).join(", ") : "None"}</span>
                    <ChevronDown size={12} className="shrink-0 text-muted" aria-hidden="true" />
                  </button>
                  {statsOpen ? (
                    <div role="menu" aria-label="Stats" className="mt-1 max-h-[240px] overflow-y-auto rounded-[9px] border border-line bg-surface p-1.5 shadow-[var(--c-shadow)] animate-fade-up">
                      {POSITION_STAT_IDS.map((id) => {
                        const checked = pos.stats.includes(id);
                        return (
                          <button
                            key={id}
                            type="button"
                            role="menuitemcheckbox"
                            aria-checked={checked}
                            onClick={() =>
                              patchPosition({
                                stats: checked ? pos.stats.filter((s) => s !== id) : POSITION_STAT_IDS.filter((s) => s === id || pos.stats.includes(s)),
                              })
                            }
                            className="flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-left text-[12.5px] text-ink transition-colors hover:bg-surface-2"
                          >
                            <span className={cls("flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-[3px] border", checked ? "border-accent bg-accent text-white" : "border-line")}>
                              {checked ? <Check size={10} strokeWidth={3} /> : null}
                            </span>
                            <span className="truncate">{POSITION_STAT_LABELS[id]}</span>
                          </button>
                        );
                      })}
                    </div>
                  ) : null}
                </div>
              </div>
              <Toggle checked={pos.compactStats} onChange={(v) => patchPosition({ compactStats: v })} label="Compact stats mode" />
              <Toggle checked={pos.alwaysShowStats} onChange={(v) => patchPosition({ alwaysShowStats: v })} label="Always show stats" />
              <Toggle checked={pos.showTradeArrow} onChange={(v) => patchPosition({ showTradeArrow: v })} label="Trade arrow" />
              <Toggle checked={pos.showPriceLabels} onChange={(v) => patchPosition({ showPriceLabels: v })} label="Price labels" />
            </>
          ) : (
            <div className="flex min-h-8 items-center justify-between gap-3">
              <span className="shrink-0 text-[13px] text-ink">Line</span>
              <div className="flex items-center gap-1.5">
                <ColorButton label="Line colour" value={draft.color} fallback={paletteFallbackColor(draft.kind, draft.color)} onChange={(v) => patchDraft({ color: v ?? pal.accent })} />
                <div className="w-[86px]">
                  <Select aria-label="Line width" value={String(draft.width)} onChange={(e) => patchDraft({ width: Number(e.target.value) })} className="h-8 w-full rounded-[7px] px-2 text-[12px]">
                    {widthOptions.map((w) => (
                      <option key={w} value={String(w)}>
                        {w}px
                      </option>
                    ))}
                  </Select>
                </div>
                <div className="w-[104px]">
                  <Select aria-label="Line style" value={draft.lineStyle ?? "solid"} onChange={(e) => patchDraft({ lineStyle: e.target.value as Drawing["lineStyle"] })} className="h-8 w-full rounded-[7px] px-2 text-[12px]">
                    {lineStyleOptions}
                  </Select>
                </div>
              </div>
            </div>
          )}
          <div className="border-t border-line pt-2">
            <Toggle checked={!draft.hidden} onChange={(v) => patchDraft({ hidden: !v })} label="Show drawing" />
            <Toggle checked={Boolean(draft.locked)} onChange={(v) => patchDraft({ locked: v })} label="Lock drawing" />
          </div>
        </div>
      ) : null}

      {tab === "text" ? (
        <div className="space-y-2">
          {draft.kind === "icon" ? (
            <div className="space-y-1.5">
              <div className="flex min-h-8 items-center justify-between gap-3">
                <span className="shrink-0 text-[13px] text-ink">Marker glyph</span>
                <span className="truncate text-[11.5px] text-muted">{iconGlyphLabel(draft.text)}</span>
              </div>
              <div className="overflow-hidden rounded-lg border border-line">
                <SlkGlyphPicker value={draft.text ?? ""} onPick={(encoded) => patchDraft({ text: encoded })} inline />
              </div>
            </div>
          ) : null}
          {TEXT_FIELD_KINDS.has(draft.kind) ? (
            <div className="flex min-h-8 items-center justify-between gap-3">
              <span className="shrink-0 text-[13px] text-ink">Text</span>
              <Input
                value={draft.text ?? ""}
                maxLength={120}
                onChange={(e) => patchDraft({ text: e.target.value })}
                placeholder="Label"
                className="h-8 w-[164px] text-xs"
                aria-label="Drawing text"
              />
            </div>
          ) : null}
          <p className="text-[10.5px] leading-relaxed text-faint">
            Text colour and font size follow the drawing colour and width for tools that render a fixed label. Inline text (Text, Note, Callout) is edited by double-clicking
            the drawing on the chart.
          </p>
        </div>
      ) : null}

      {tab === "coordinates" ? (
        <div className="space-y-3">
          {draft.points.map((point, index) => (
            <div key={index} className="grid grid-cols-[52px_1fr_1fr] items-center gap-2">
              <span className="text-[12px] font-medium text-muted">Point {index + 1}</span>
              <Input
                type="number"
                step="any"
                aria-label={`Point ${index + 1} price`}
                value={Number.isFinite(point.price) ? Number(point.price.toFixed(8)) : point.price}
                onChange={(e) => {
                  const value = Number(e.target.value);
                  if (!Number.isFinite(value)) return;
                  patchDraft({ points: draft.points.map((p, i) => (i === index ? { ...p, price: value } : p)) });
                }}
                className="h-8 text-[12px]"
              />
              <Input
                type="datetime-local"
                aria-label={`Point ${index + 1} time (UTC)`}
                value={toUtcInput(point.time)}
                onChange={(e) => {
                  const time = fromUtcInput(e.target.value);
                  if (time === null) return;
                  patchDraft({ points: draft.points.map((p, i) => (i === index ? { ...p, time } : p)) });
                }}
                className="h-8 text-[12px]"
              />
            </div>
          ))}
          <p className="text-[10.5px] leading-relaxed text-faint">Times are UTC, as on the chart. A time snaps to the candle at or before it when drawn.</p>
        </div>
      ) : null}

      {tab === "visibility" ? (
        <div className="space-y-3">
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
            Vantick stores drawings per instrument, provider and timeframe, so SLK&apos;s minute/hour/day/week/month visibility ranges do not apply here. Show, lock and layer
            order control how this object is displayed on this chart.
          </p>
        </div>
      ) : null}
    </Modal>
  );
}

function FibStyleEditor({
  draft,
  fib,
  pal,
  onPatchFib,
  onPatchDraft,
  onLevel,
}: {
  draft: Drawing;
  fib: FibSettings;
  pal: ReturnType<typeof getChartPalette>;
  onPatchFib: (patch: Partial<FibSettings>) => void;
  onPatchDraft: (patch: Partial<Drawing>) => void;
  onLevel: (index: number, patch: Partial<FibLevel>) => void;
}) {
  const [levelsOpen, setLevelsOpen] = useState(true);
  const [moreOpen, setMoreOpen] = useState(false);
  const trendColor = fib.singleColor ?? draft.color;
  return (
    <div className="space-y-2.5">
      <div className="flex min-h-8 items-center justify-between gap-3">
        <label className="flex cursor-pointer items-center gap-2 text-[13px] text-ink">
          <input type="checkbox" checked={fib.trendLine} onChange={(e) => onPatchFib({ trendLine: e.target.checked })} aria-label="Trend line" className="h-3.5 w-3.5 accent-[var(--accent)]" />
          Trend line
        </label>
        <div className="flex items-center gap-1.5">
          <ColorButton label="Trend line colour" value={trendColor} fallback={pal.accent} onChange={(v) => (fib.singleColor ? onPatchFib({ singleColor: v ?? pal.accent }) : onPatchDraft({ color: v ?? pal.accent }))} />
          <Select aria-label="Trend line width" value={String(fib.trendLineWidth)} onChange={(e) => onPatchFib({ trendLineWidth: Number(e.target.value) })} className="h-8 w-[74px] rounded-[7px] px-2 text-[12px]">
            {WIDTH_OPTIONS.map((w) => (
              <option key={w} value={String(w)}>
                {w}px
              </option>
            ))}
          </Select>
          <Select aria-label="Trend line style" value={fib.trendLineStyle} onChange={(e) => onPatchFib({ trendLineStyle: e.target.value as FibSettings["trendLineStyle"] })} className="h-8 w-[96px] rounded-[7px] px-2 text-[12px]">
            <option value="solid">Solid line</option>
            <option value="dashed">Dashed line</option>
            <option value="dotted">Dotted line</option>
          </Select>
        </div>
      </div>

      <div className="flex min-h-8 items-center justify-between gap-3">
        <span className="shrink-0 text-[13px] text-ink">Levels line</span>
        <div className="flex items-center gap-1.5">
          <Select aria-label="Levels line width" value={String(fib.levelsLineWidth)} onChange={(e) => onPatchFib({ levelsLineWidth: Number(e.target.value) })} className="h-8 w-[74px] rounded-[7px] px-2 text-[12px]">
            {WIDTH_OPTIONS.map((w) => (
              <option key={w} value={String(w)}>
                {w}px
              </option>
            ))}
          </Select>
          <Select aria-label="Levels line style" value={fib.levelsLineStyle} onChange={(e) => onPatchFib({ levelsLineStyle: e.target.value as FibSettings["levelsLineStyle"] })} className="h-8 w-[96px] rounded-[7px] px-2 text-[12px]">
            <option value="solid">Solid line</option>
            <option value="dashed">Dashed line</option>
            <option value="dotted">Dotted line</option>
          </Select>
        </div>
      </div>

      <div className="flex min-h-8 items-center justify-between gap-3">
        <span className="shrink-0 text-[13px] text-ink">Extend</span>
        <div className="flex items-center gap-3">
          <label className="flex cursor-pointer items-center gap-1.5 text-[12px] text-muted">
            <input type="checkbox" checked={fib.extendLeft} onChange={(e) => onPatchFib({ extendLeft: e.target.checked })} aria-label="Extend left" className="h-3.5 w-3.5 accent-[var(--accent)]" />
            Left
          </label>
          <label className="flex cursor-pointer items-center gap-1.5 text-[12px] text-muted">
            <input type="checkbox" checked={fib.extendRight} onChange={(e) => onPatchFib({ extendRight: e.target.checked })} aria-label="Extend right" className="h-3.5 w-3.5 accent-[var(--accent)]" />
            Right
          </label>
        </div>
      </div>

      <div>
        <button
          type="button"
          onClick={() => setLevelsOpen((v) => !v)}
          aria-expanded={levelsOpen}
          className="mb-1.5 flex w-full cursor-pointer items-center justify-between text-[11px] font-semibold text-faint"
        >
          <span>Levels ({fib.levels.filter((l) => l.enabled).length} shown)</span>
          <span>{levelsOpen ? "Hide" : "Show"}</span>
        </button>
        {levelsOpen ? (
          <div className="grid grid-cols-2 gap-x-3 gap-y-1.5">
            {fib.levels.map((level, index) => (
              <div key={index} className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={level.enabled}
                  onChange={(e) => onLevel(index, { enabled: e.target.checked })}
                  aria-label={`Show level ${level.value}`}
                  className="h-3.5 w-3.5 shrink-0 accent-[var(--accent)]"
                />
                <input
                  type="number"
                  step="any"
                  value={level.value}
                  aria-label={`Level ${index + 1}`}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (Number.isFinite(v)) onLevel(index, { value: v });
                  }}
                  className="h-7 min-w-0 flex-1 rounded-[6px] border border-line bg-surface px-1.5 text-[12px] tabular text-ink outline-none focus:border-accent"
                />
                <ColorButton label={`Level ${level.value} colour`} value={fib.singleColor ?? level.color} fallback={FIB_LEVEL_DEFAULTS[index]?.color ?? level.color} onChange={(v) => onLevel(index, { color: v ?? level.color })} />
              </div>
            ))}
          </div>
        ) : null}
      </div>

      <div className="flex min-h-8 items-center justify-between gap-3">
        <span className="shrink-0 text-[13px] text-ink">Use one colour</span>
        <div className="flex items-center gap-2">
          <label className="flex cursor-pointer items-center gap-1.5 text-[12px] text-muted">
            <input type="checkbox" checked={fib.singleColor !== null} onChange={(e) => onPatchFib({ singleColor: e.target.checked ? trendColor || pal.accent : null })} aria-label="One colour for every level" className="h-3.5 w-3.5 accent-[var(--accent)]" />
            All levels
          </label>
        </div>
      </div>

      <div className="flex min-h-8 items-center justify-between gap-3">
        <label className="flex shrink-0 cursor-pointer items-center gap-2 text-[13px] text-ink">
          <input type="checkbox" checked={fib.background} onChange={(e) => onPatchFib({ background: e.target.checked })} aria-label="Background" className="h-3.5 w-3.5 accent-[var(--accent)]" />
          Background
        </label>
        <div className="flex items-center gap-2">
          <span className="text-[11.5px] text-muted">Opacity</span>
          <input
            type="range"
            min={0}
            max={100}
            value={fib.backgroundOpacity}
            aria-label="Background opacity"
            onChange={(e) => onPatchFib({ backgroundOpacity: Number(e.target.value) })}
            className="w-[110px] accent-[var(--accent)]"
          />
          <Input
            type="number"
            min={0}
            max={100}
            value={fib.backgroundOpacity}
            aria-label="Background opacity, percent"
            onChange={(e) => {
              const v = Number(e.target.value);
              if (Number.isFinite(v)) onPatchFib({ backgroundOpacity: Math.min(100, Math.max(0, v)) });
            }}
            className="h-7 w-[64px] text-[12px]"
          />
        </div>
      </div>

      <Toggle checked={fib.reverse} onChange={(v) => onPatchFib({ reverse: v })} label="Reverse" />

      <div className="flex items-center gap-4">
        <label className="flex cursor-pointer items-center gap-1.5 text-[12.5px] text-ink">
          <input type="checkbox" checked={fib.prices} onChange={(e) => onPatchFib({ prices: e.target.checked })} aria-label="Prices" className="h-3.5 w-3.5 accent-[var(--accent)]" />
          Prices
        </label>
        <label className="flex cursor-pointer items-center gap-1.5 text-[12.5px] text-ink">
          <input type="checkbox" checked={fib.levelLabels} onChange={(e) => onPatchFib({ levelLabels: e.target.checked })} aria-label="Levels" className="h-3.5 w-3.5 accent-[var(--accent)]" />
          Levels
        </label>
      </div>

      <button type="button" onClick={() => setMoreOpen((v) => !v)} aria-expanded={moreOpen} className="focus-ring cursor-pointer text-[11.5px] font-medium text-accent">
        {moreOpen ? "Hide label options" : "Label options"}
      </button>
      {moreOpen ? (
        <div className="grid grid-cols-2 gap-2">
          <label className="block">
            <span className="mb-1 block text-[11px] text-muted">Levels as</span>
            <Select value={fib.levelsMode} onChange={(e) => onPatchFib({ levelsMode: e.target.value as FibLevelsMode })} aria-label="Levels as" className="h-8 w-full rounded-[7px] px-2 text-[12px]">
              <option value="values">Values</option>
              <option value="percent">Percentages</option>
            </Select>
          </label>
          <label className="block">
            <span className="mb-1 block text-[11px] text-muted">Labels across</span>
            <Select value={fib.labelsAcross} onChange={(e) => onPatchFib({ labelsAcross: e.target.value as FibLabelAcross })} aria-label="Labels across" className="h-8 w-full rounded-[7px] px-2 text-[12px]">
              <option value="left">Left</option>
              <option value="center">Center</option>
              <option value="right">Right</option>
            </Select>
          </label>
          <label className="block">
            <span className="mb-1 block text-[11px] text-muted">Labels up and down</span>
            <Select value={fib.labelsVertical} onChange={(e) => onPatchFib({ labelsVertical: e.target.value as FibLabelVertical })} aria-label="Labels up and down" className="h-8 w-full rounded-[7px] px-2 text-[12px]">
              <option value="top">Top</option>
              <option value="middle">Middle</option>
              <option value="bottom">Bottom</option>
            </Select>
          </label>
          <label className="block">
            <span className="mb-1 block text-[11px] text-muted">Font size</span>
            <Select value={String(fib.fontSize)} onChange={(e) => onPatchFib({ fontSize: Number(e.target.value) })} aria-label="Font size" className="h-8 w-full rounded-[7px] px-2 text-[12px]">
              {FIB_FONT_SIZES.map((size) => (
                <option key={size} value={String(size)}>
                  {size}px
                </option>
              ))}
            </Select>
          </label>
        </div>
      ) : null}
    </div>
  );
}

