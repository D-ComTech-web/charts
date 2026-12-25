"use client";

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import { Columns3, GripVertical, Rows3, Shrink, type LucideIcon } from "lucide-react";
import { SlkToolGlyph } from "@/components/chart/slk-tool-icons";
import { toolDisplayLabel } from "@/lib/drawing-tool-catalog";
import { clamp, cls } from "@/lib/format";
import type {
  DrawingKind,
  DrawingTool,
  FavouritesBarOrientation,
  FavouritesBarPosition,
  FavouritesBarSize,
} from "@/store/chart";

const ORIENTATIONS: Array<{ value: FavouritesBarOrientation; label: string; icon: LucideIcon }> = [
  { value: "vertical", label: "Vertical", icon: Columns3 },
  { value: "horizontal", label: "Horizontal", icon: Rows3 },
];

interface SlkFavouritesBarProps {
  /** Chart area the bar floats over; its anchor and drag bounds are relative to this element. */
  containerRef: RefObject<HTMLDivElement | null>;
  tools: DrawingKind[];
  activeTool: DrawingTool;
  disabled?: boolean;
  position: FavouritesBarPosition;
  orientation: FavouritesBarOrientation;
  size: FavouritesBarSize;
  onPick: (tool: DrawingKind) => void;
  onMove: (position: FavouritesBarPosition) => void;
  onOrientationChange: (orientation: FavouritesBarOrientation) => void;
  onSizeChange: (size: FavouritesBarSize) => void;
}

interface DragSession {
  startX: number;
  startY: number;
  offsetX: number;
  offsetY: number;
  area: DOMRect;
  barW: number;
  barH: number;
  moved: boolean;
}

/**
 * SLK Radar's floating favourites bar: a draggable toolbar beside the drawing rail.
 * Right-click (or activate) the grip to switch orientation or compact density.
 */
export function SlkFavouritesBar({
  containerRef,
  tools,
  activeTool,
  disabled = false,
  position,
  orientation,
  size,
  onPick,
  onMove,
  onOrientationChange,
  onSizeChange,
}: SlkFavouritesBarProps) {
  const barRef = useRef<HTMLDivElement | null>(null);
  const gripRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<DragSession | null>(null);
  const latestDragRef = useRef<FavouritesBarPosition | null>(null);
  const suppressClickRef = useRef(false);

  const [dragging, setDragging] = useState(false);
  const [dragPosition, setDragPosition] = useState<FavouritesBarPosition | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [metrics, setMetrics] = useState<{ areaW: number; areaH: number; barW: number; barH: number } | null>(null);

  const compact = size === "compact";
  const horizontal = orientation === "horizontal";

  useEffect(() => {
    const area = containerRef.current;
    const bar = barRef.current;
    if (!area || !bar || typeof ResizeObserver === "undefined") return;
    const measure = () =>
      setMetrics({ areaW: area.clientWidth, areaH: area.clientHeight, barW: bar.offsetWidth, barH: bar.offsetHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(area);
    observer.observe(bar);
    return () => observer.disconnect();
  }, [containerRef]);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (target && (menuRef.current?.contains(target) || gripRef.current?.contains(target))) return;
      setMenuOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  function handleGripPointerDown(event: ReactPointerEvent<HTMLButtonElement>) {
    const area = containerRef.current;
    const bar = barRef.current;
    if (event.button !== 0 || !area || !bar) return;
    const barRect = bar.getBoundingClientRect();
    dragRef.current = {
      startX: event.clientX,
      startY: event.clientY,
      offsetX: event.clientX - barRect.left,
      offsetY: event.clientY - barRect.top,
      area: area.getBoundingClientRect(),
      barW: barRect.width,
      barH: barRect.height,
      moved: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    setMenuOpen(false);
  }

  function handleGripPointerMove(event: ReactPointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current;
    if (!drag) return;
    if (!drag.moved) {
      // A few pixels of travel separate a drag from a plain click (which opens the layout menu).
      if (Math.abs(event.clientX - drag.startX) < 3 && Math.abs(event.clientY - drag.startY) < 3) return;
      drag.moved = true;
      setDragging(true);
    }
    if (drag.area.width <= 0 || drag.area.height <= 0) return;
    const left = clamp(event.clientX - drag.offsetX - drag.area.left, 0, Math.max(0, drag.area.width - drag.barW));
    const top = clamp(event.clientY - drag.offsetY - drag.area.top, 0, Math.max(0, drag.area.height - drag.barH));
    const next = { x: (left / drag.area.width) * 100, y: (top / drag.area.height) * 100 };
    latestDragRef.current = next;
    setDragPosition(next);
  }

  function handleGripPointerUp(event: ReactPointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current;
    if (!drag) return;
    dragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    if (drag.moved) {
      suppressClickRef.current = true;
      const committed = latestDragRef.current;
      if (committed) onMove(committed);
    }
    latestDragRef.current = null;
    setDragging(false);
    setDragPosition(null);
  }

  function handleGripClick() {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    setMenuOpen((open) => !open);
  }

  const raw = dragPosition ?? position;
  const maxX = metrics && metrics.areaW > 0 ? Math.max(0, 100 - (metrics.barW / metrics.areaW) * 100) : 100;
  const maxY = metrics && metrics.areaH > 0 ? Math.max(0, 100 - (metrics.barH / metrics.areaH) * 100) : 100;
  const left = clamp(raw.x, 0, maxX);
  const top = clamp(raw.y, 0, maxY);

  return (
    <div
      ref={barRef}
      role="toolbar"
      aria-label="Favourite drawing tools"
      aria-orientation={orientation}
      data-orientation={orientation}
      data-size={size}
      data-dragging={dragging}
      style={{ left: `${left}%`, top: `${top}%` }}
      className={cls(
        "absolute z-30 hidden touch-none select-none items-center rounded-lg border border-line bg-surface shadow-[0_4px_16px_rgba(0,0,0,0.12)] md:flex",
        horizontal ? "flex-row" : "flex-col",
        compact ? "gap-px p-0.5" : "gap-0.5 p-1",
      )}
    >
      <button
        ref={gripRef}
        type="button"
        title="Drag to move. Right-click for vertical, horizontal or compact"
        aria-label="Favourites bar options"
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        onPointerDown={handleGripPointerDown}
        onPointerMove={handleGripPointerMove}
        onPointerUp={handleGripPointerUp}
        onPointerCancel={handleGripPointerUp}
        onClick={handleGripClick}
        onContextMenu={(event) => {
          event.preventDefault();
          setMenuOpen(true);
        }}
        className={cls(
          "focus-ring flex shrink-0 touch-none cursor-grab items-center justify-center rounded-md text-faint transition-colors hover:bg-surface-2 hover:text-muted active:cursor-grabbing",
          compact ? (horizontal ? "h-8 w-4" : "h-4 w-8") : horizontal ? "h-9 w-[18px]" : "h-[18px] w-9",
        )}
      >
        <GripVertical size={compact ? 13 : 15} />
      </button>

      {tools.map((tool) => {
        const label = toolDisplayLabel(tool);
        const active = activeTool === tool;
        return (
          <button
            key={tool}
            type="button"
            title={label}
            aria-label={label}
            aria-pressed={active}
            disabled={disabled}
            onClick={() => onPick(tool)}
            className={cls(
              "focus-ring flex shrink-0 cursor-pointer items-center justify-center rounded-md transition-colors disabled:cursor-not-allowed disabled:opacity-35",
              compact ? "h-8 w-8" : "h-9 w-9",
              active ? "bg-[var(--chart-active)] text-ink" : "text-muted hover:bg-surface-2 hover:text-ink",
            )}
          >
            <SlkToolGlyph tool={tool} size={compact ? 19 : 21} />
          </button>
        );
      })}

      {menuOpen ? (
        <div
          ref={menuRef}
          role="menu"
          aria-label="Favourites bar layout"
          className={cls(
            "absolute z-40 w-[148px] rounded-lg border border-line bg-surface p-1 shadow-[0_8px_24px_rgba(0,0,0,0.16)]",
            horizontal ? "left-0 top-full mt-1.5" : "left-full top-0 ml-1.5",
          )}
        >
          {ORIENTATIONS.map((option) => {
            const active = orientation === option.value;
            const Icon = option.icon;
            return (
              <button
                key={option.value}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                onClick={() => {
                  onOrientationChange(option.value);
                  setMenuOpen(false);
                }}
                className={cls(
                  "flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12px] transition-colors",
                  active ? "bg-[var(--chart-active)] font-medium text-accent" : "text-muted hover:bg-surface-2 hover:text-ink",
                )}
              >
                <Icon size={15} />
                {option.label}
              </button>
            );
          })}
          <button
            type="button"
            role="menuitemcheckbox"
            aria-checked={compact}
            onClick={() => {
              onSizeChange(compact ? "regular" : "compact");
              setMenuOpen(false);
            }}
            className={cls(
              "flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12px] transition-colors",
              compact ? "bg-[var(--chart-active)] font-medium text-accent" : "text-muted hover:bg-surface-2 hover:text-ink",
            )}
          >
            <Shrink size={15} />
            Compact
          </button>
        </div>
      ) : null}
    </div>
  );
}
