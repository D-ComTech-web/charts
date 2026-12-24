"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, Copy, Ellipsis, Eye, LayoutTemplate, Lock, LockOpen, Settings2, Trash2 } from "lucide-react";
import { ColorButton } from "./ChartSettingsModal";
import type { ChartPalette } from "./palette";
import { cls } from "@/lib/format";
import { useChart, type Drawing } from "@/store/chart";
import { isFibDrawingKind, resolveFibSettings, templateMatchesKind } from "@/lib/chart/drawing-settings";
import { isPositionKind, resolvePositionSettings, type PositionSettings } from "@/lib/chart/position-settings";

function useDismissMenu(open: boolean, onClose: () => void) {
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

export function DrawingSelectionToolbar({
  drawing,
  slotKey,
  pal,
  onSelectDrawing,
  onOpenSettings,
}: {
  drawing: Drawing;
  slotKey: string;
  pal: ChartPalette;
  onSelectDrawing: (id: string | null) => void;
  onOpenSettings: () => void;
}) {
  const [moreOpen, setMoreOpen] = useState(false);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [templateName, setTemplateName] = useState("");
  const moreRef = useDismissMenu(moreOpen, () => setMoreOpen(false));
  const templatesRef = useDismissMenu(templatesOpen, () => setTemplatesOpen(false));
  const templates = useChart((s) => s.drawingTemplates);
  const defaultTemplateId = useChart((s) => s.defaultDrawingTemplateId);
  const store = useChart.getState;
  const fib = isFibDrawingKind(drawing.kind);
  const isPosition = isPositionKind(drawing.kind);
  const positionStyle = resolvePositionSettings(drawing);
  const matchingTemplates = templates.filter((t) => templateMatchesKind(t, drawing.kind));

  function patchPosition(patch: Partial<PositionSettings>) {
    store().updateDrawing(slotKey, drawing.id, { extra: { ...drawing.extra, position: { ...drawing.extra?.position, ...patch } } }, true);
  }

  /** Fib keeps its own settings; the toolbar controls mirror its trend line so the two stay in sync. */
  function update(patch: Partial<Drawing>) {
    if (!fib) {
      store().updateDrawing(slotKey, drawing.id, patch, true);
      return;
    }
    const next: Partial<Drawing> = { ...patch };
    const settings = resolveFibSettings(drawing);
    if (patch.color !== undefined) next.extra = { ...drawing.extra, fib: { ...settings, singleColor: patch.color } };
    if (patch.width !== undefined) next.extra = { ...drawing.extra, fib: { ...resolveFibSettings({ extra: next.extra }), trendLineWidth: patch.width } };
    if (patch.lineStyle !== undefined) next.extra = { ...drawing.extra, fib: { ...resolveFibSettings({ extra: next.extra }), trendLineStyle: patch.lineStyle ?? "solid" } };
    store().updateDrawing(slotKey, drawing.id, next, true);
  }

  const widths = Array.from(new Set([1, 1.4, 1.8, 2.5, 3.5, drawing.width])).sort((a, b) => a - b);
  const currentLineStyle = fib ? resolveFibSettings(drawing).trendLineStyle : drawing.lineStyle ?? "solid";

  function clone() {
    const id = store().duplicateDrawing(slotKey, drawing.id);
    if (id) onSelectDrawing(id);
    setMoreOpen(false);
  }

  function saveTemplate() {
    const name = templateName.trim();
    if (!name) return;
    store().saveDrawingTemplate(drawing, name);
    setTemplateName("");
  }

  return (
    <div
      role="toolbar"
      aria-label="Selected drawing toolbar"
      className="absolute left-1/2 top-11 z-40 flex h-9 max-w-[calc(100%-16px)] -translate-x-1/2 items-center gap-0.5 rounded-[10px] border border-line bg-surface/95 px-1.5 shadow-[var(--c-shadow)] backdrop-blur-sm max-md:bottom-[72px] max-md:top-auto"
    >
      <div ref={templatesRef} className="relative shrink-0">
        <button
          type="button"
          title="Drawing templates"
          aria-label="Templates"
          aria-haspopup="menu"
          aria-expanded={templatesOpen}
          onClick={() => setTemplatesOpen((v) => !v)}
          className={cls(
            "focus-ring flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-muted transition-colors hover:bg-surface-2 hover:text-ink",
            templatesOpen && "bg-surface-2 text-ink",
          )}
        >
          <LayoutTemplate size={14} />
        </button>
        {templatesOpen ? (
          <div role="menu" aria-label="Drawing templates" className="absolute left-0 top-full z-50 mt-1.5 max-h-[320px] w-[272px] overflow-y-auto rounded-[9px] border border-line bg-surface p-1.5 shadow-[var(--c-shadow)] animate-fade-up">
            <div className="flex items-center gap-1.5 pb-1.5">
              <input
                value={templateName}
                onChange={(e) => setTemplateName(e.target.value)}
                placeholder="Template name"
                aria-label="Template name"
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    saveTemplate();
                  }
                }}
                className="h-7 min-w-0 flex-1 rounded-md border border-line bg-surface px-2 text-[12px] text-ink outline-none focus:border-accent"
              />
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
                <button
                  key={t.id}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    store().applyTemplateToDrawing(slotKey, drawing.id, t.id);
                    setTemplatesOpen(false);
                  }}
                  className="flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12.5px] text-ink transition-colors hover:bg-surface-2"
                >
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full border border-line" style={{ background: t.color }} aria-hidden="true" />
                  <span className="truncate">{t.name}</span>
                  {defaultTemplateId === t.id ? <span className="ml-auto shrink-0 text-[10px] font-semibold text-accent">Default</span> : null}
                </button>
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
                if (defaultTemplateId) store().applyTemplateToDrawing(slotKey, drawing.id, defaultTemplateId);
                setTemplatesOpen(false);
              }}
              className="block w-full cursor-pointer rounded-md px-2 py-1.5 text-left text-[12.5px] text-muted transition-colors hover:bg-surface-2 hover:text-ink disabled:cursor-not-allowed disabled:opacity-40"
            >
              Apply default drawing template
            </button>
          </div>
        ) : null}
      </div>
      <button
        type="button"
        title="Style & visibility settings"
        aria-label="Settings"
        onClick={onOpenSettings}
        className="focus-ring flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted transition-colors hover:bg-surface-2 hover:text-ink"
      >
        <Settings2 size={14} />
      </button>
      {isPosition ? (
        <>
          <ColorButton label="Profit background colour" value={positionStyle.targetColor} fallback="#089981" onChange={(v) => patchPosition({ targetColor: v ?? "#089981" })} />
          <ColorButton label="Stop background colour" value={positionStyle.stopColor} fallback="#f23645" onChange={(v) => patchPosition({ stopColor: v ?? "#f23645" })} />
        </>
      ) : (
        <ColorButton label="Line colour" value={drawing.color} fallback={pal.accent} onChange={(v) => update({ color: v ?? pal.accent })} />
      )}
      <label className="relative inline-flex shrink-0 items-center">
        <span className="sr-only">Line width</span>
        <select
          aria-label="Line width"
          value={String(drawing.width)}
          onChange={(e) => update({ width: Number(e.target.value) })}
          className="focus-ring h-7 cursor-pointer appearance-none rounded-md bg-transparent pl-1.5 pr-5 text-[12px] font-medium text-ink outline-none transition-colors hover:bg-surface-2"
        >
          {widths.map((w) => (
            <option key={w} value={String(w)}>
              {w}px
            </option>
          ))}
        </select>
        <ChevronDown size={12} className="pointer-events-none absolute right-1 text-muted" aria-hidden="true" />
      </label>
      <span className="mx-0.5 h-5 w-px shrink-0 bg-line" aria-hidden="true" />
      <button
        type="button"
        title="Hide drawing"
        aria-label="Hide"
        onClick={() => {
          update({ hidden: true });
          onSelectDrawing(null);
        }}
        className="focus-ring flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted transition-colors hover:bg-surface-2 hover:text-ink"
      >
        <Eye size={14} />
      </button>
      <button
        type="button"
        title={drawing.locked ? "Unlock drawing" : "Lock drawing"}
        aria-label={drawing.locked ? "Unlock" : "Lock"}
        aria-pressed={Boolean(drawing.locked)}
        onClick={() => update({ locked: !drawing.locked })}
        className={cls(
          "focus-ring flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md transition-colors hover:bg-surface-2",
          drawing.locked ? "text-warn" : "text-muted hover:text-ink",
        )}
      >
        {drawing.locked ? <Lock size={14} /> : <LockOpen size={14} />}
      </button>
      <button
        type="button"
        title="Delete drawing"
        aria-label="Delete drawing"
        onClick={() => {
          store().removeDrawing(slotKey, drawing.id);
          onSelectDrawing(null);
        }}
        className="focus-ring flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted transition-colors hover:bg-down/10 hover:text-down"
      >
        <Trash2 size={14} />
      </button>
      <div ref={moreRef} className="relative shrink-0">
        <button
          type="button"
          title="More drawing options"
          aria-label="More drawing options"
          aria-haspopup="menu"
          aria-expanded={moreOpen}
          onClick={() => setMoreOpen((v) => !v)}
          className={cls(
            "focus-ring flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-muted transition-colors hover:bg-surface-2 hover:text-ink",
            moreOpen && "bg-surface-2 text-ink",
          )}
        >
          <Ellipsis size={15} />
        </button>
        {moreOpen ? (
          <div
            role="menu"
            aria-label="More drawing options"
            className="absolute right-0 top-full z-50 mt-1.5 w-[196px] rounded-[9px] border border-line bg-surface p-1.5 shadow-[var(--c-shadow)] animate-fade-up"
          >
            <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-faint">Line style</p>
            <div className="grid grid-cols-3 gap-1">
              {(["solid", "dashed", "dotted"] as const).map((style) => (
                <button
                  key={style}
                  type="button"
                  role="menuitemradio"
                  aria-checked={currentLineStyle === style}
                  onClick={() => update({ lineStyle: style })}
                  className={cls(
                    "focus-ring h-7 cursor-pointer rounded-md text-[11px] font-medium capitalize transition-colors",
                    currentLineStyle === style ? "bg-[var(--chart-active)] text-ink" : "text-muted hover:bg-surface-2 hover:text-ink",
                  )}
                >
                  {style}
                </button>
              ))}
            </div>
            <div className="my-1 h-px bg-line" aria-hidden="true" />
            <button
              type="button"
              role="menuitem"
              onClick={clone}
              className="block w-full cursor-pointer rounded-md px-2 py-1.5 text-left text-[12px] text-muted transition-colors hover:bg-surface-2 hover:text-ink"
            >
              Clone
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                store().copyDrawing(slotKey, drawing.id);
                setMoreOpen(false);
              }}
              className="flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12px] text-muted transition-colors hover:bg-surface-2 hover:text-ink"
            >
              <Copy size={12} className="text-faint" /> Copy
              <span className="ml-auto text-[10.5px] text-faint">Ctrl + C</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                store().reorderDrawing(slotKey, drawing.id, "front");
                setMoreOpen(false);
              }}
              className="block w-full cursor-pointer rounded-md px-2 py-1.5 text-left text-[12px] text-muted transition-colors hover:bg-surface-2 hover:text-ink"
            >
              Bring to front
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                store().reorderDrawing(slotKey, drawing.id, "back");
                setMoreOpen(false);
              }}
              className="block w-full cursor-pointer rounded-md px-2 py-1.5 text-left text-[12px] text-muted transition-colors hover:bg-surface-2 hover:text-ink"
            >
              Send to back
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMoreOpen(false);
                onOpenSettings();
              }}
              className="block w-full cursor-pointer rounded-md px-2 py-1.5 text-left text-[12px] text-muted transition-colors hover:bg-surface-2 hover:text-ink"
            >
              Settings…
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
