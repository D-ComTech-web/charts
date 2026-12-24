"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, Ellipsis, Eye, Lock, LockOpen, Settings2, Trash2 } from "lucide-react";
import { ColorButton } from "./ChartSettingsModal";
import type { ChartPalette } from "./palette";
import { cls } from "@/lib/format";
import { useChart, type Drawing } from "@/store/chart";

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
  const moreRef = useDismissMenu(moreOpen, () => setMoreOpen(false));
  const store = useChart.getState;
  const update = (patch: Partial<Drawing>) => store().updateDrawing(slotKey, drawing.id, patch, true);

  const widths = Array.from(new Set([1, 1.4, 1.8, 2.5, 3.5, drawing.width])).sort((a, b) => a - b);

  function duplicate() {
    const copy: Omit<Drawing, "id" | "createdAt"> = {
      kind: drawing.kind,
      points: drawing.points.map((p) => ({ ...p })),
      color: drawing.color,
      width: drawing.width,
      lineStyle: drawing.lineStyle,
      text: drawing.text,
      extra: drawing.extra ? { ...drawing.extra } : undefined,
    };
    const id = store().addDrawing(slotKey, copy);
    onSelectDrawing(id);
    setMoreOpen(false);
  }

  return (
    <div
      role="toolbar"
      aria-label="Selected drawing toolbar"
      className="absolute left-1/2 top-11 z-40 flex h-9 max-w-[calc(100%-16px)] -translate-x-1/2 items-center gap-0.5 rounded-[10px] border border-line bg-surface/95 px-1.5 shadow-[var(--c-shadow)] backdrop-blur-sm max-md:bottom-[72px] max-md:top-auto"
    >
      <button
        type="button"
        title="Style & visibility settings"
        aria-label="Settings"
        onClick={onOpenSettings}
        className="focus-ring flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted transition-colors hover:bg-surface-2 hover:text-ink"
      >
        <Settings2 size={14} />
      </button>
      <ColorButton label="Line colour" value={drawing.color} fallback={pal.accent} onChange={(v) => update({ color: v ?? pal.accent })} />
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
                  aria-checked={(drawing.lineStyle ?? "solid") === style}
                  onClick={() => update({ lineStyle: style })}
                  className={cls(
                    "focus-ring h-7 cursor-pointer rounded-md text-[11px] font-medium capitalize transition-colors",
                    (drawing.lineStyle ?? "solid") === style ? "bg-[var(--chart-active)] text-ink" : "text-muted hover:bg-surface-2 hover:text-ink",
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
              onClick={duplicate}
              className="block w-full cursor-pointer rounded-md px-2 py-1.5 text-left text-[12px] text-muted transition-colors hover:bg-surface-2 hover:text-ink"
            >
              Duplicate drawing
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
              Style &amp; visibility…
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
