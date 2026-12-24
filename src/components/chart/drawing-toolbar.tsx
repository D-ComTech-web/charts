"use client";

import { useEffect, useRef, useState } from "react";
import {
  Activity,
  Aperture,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  ArrowUpDown,
  ArrowUpRight,
  CalendarDays,
  CalendarRange,
  CheckCheck,
  ChevronsRight,
  Circle,
  CircleDashed,
  Clock,
  Columns3,
  Compass,
  Crosshair,
  DraftingCompass,
  Ellipse,
  Eraser,
  GitBranch,
  Grid2x2,
  Grid3x3,
  Info,
  LassoSelect,
  Layers,
  Magnet,
  MessageSquare,
  Milestone,
  Minus,
  MousePointer2,
  PenLine,
  Radio,
  Radius,
  Ratio,
  Redo2,
  RotateCw,
  Ruler,
  Shapes,
  Spline,
  Square,
  Star,
  StickyNote,
  Tag,
  TextCursorInput,
  Trash2,
  TrendingUp,
  Triangle,
  Type,
  Undo2,
  Waves,
  Waypoints,
  Ellipsis,
  Copy,
  Eye,
  EyeOff,
  Lock,
  LockOpen,
  ListTree,
  X,
  type LucideIcon,
} from "lucide-react";
import {
  CURSOR_TOOLS,
  DRAWING_GROUPS,
  drawingToolMeta,
  isCursorTool,
  isDrawingKind,
  toolsInGroup,
  type CursorTool,
  type DrawingGroupId,
  type DrawingKind,
  type DrawingTool,
} from "@/lib/chart/drawing-catalog";
import { cls } from "@/lib/format";
import { useChart } from "@/store/chart";

const CURSOR_ICONS: Record<CursorTool, LucideIcon> = {
  crosshair: Crosshair,
  pointer: MousePointer2,
  selection: LassoSelect,
  eraser: Eraser,
};

const GROUP_ICONS: Record<DrawingGroupId, LucideIcon> = {
  lines: TrendingUp,
  fibonacci: GitBranch,
  gann: DraftingCompass,
  patterns: Activity,
  positions: Ruler,
  shapes: Shapes,
  text: Type,
};

const TOOL_ICONS: Partial<Record<DrawingKind, LucideIcon>> = {
  trend: TrendingUp,
  ray: ArrowUpRight,
  extended: ChevronsRight,
  horizontal: Minus,
  horizontalRay: ArrowRight,
  vertical: Columns3,
  arrow: ArrowRight,
  infoLine: Info,
  trendAngle: Milestone,
  channel: Layers,
  regressionChannel: Activity,
  pitchfork: Waypoints,
  schiffPitchfork: Waypoints,
  modifiedSchiffPitchfork: Waypoints,
  fib: GitBranch,
  fibExt: GitBranch,
  fibChannel: Layers,
  fibFan: Aperture,
  fibArcs: Radius,
  fibCircles: CircleDashed,
  fibTimeZones: Clock,
  fibSpiral: Radio,
  gannFan: Compass,
  gannBox: Square,
  gannSquare: Grid2x2,
  gannFixedRange: Grid3x3,
  abcd: Waypoints,
  headShoulders: Activity,
  inverseHeadShoulders: Activity,
  elliottImpulse: Waves,
  elliottCorrection: Waves,
  elliottTriangle: Waves,
  trianglePattern: Triangle,
  long: ArrowUp,
  short: ArrowDown,
  riskReward: Ratio,
  measure: Ruler,
  priceRange: ArrowUpDown,
  dateRange: CalendarRange,
  datePriceRange: CalendarDays,
  rect: Square,
  rotatedRect: RotateCw,
  circle: Circle,
  ellipse: Ellipse,
  triangle: Triangle,
  polyline: Spline,
  brush: PenLine,
  arc: CircleDashed,
  text: Type,
  anchoredText: TextCursorInput,
  note: StickyNote,
  callout: MessageSquare,
  priceLabel: Tag,
  arrowMarker: ArrowUp,
  priceMarker: Tag,
};

const MAX_FAVORITES_IN_RAIL = 8;

/** Icon for a drawing or cursor tool, or null when the tool falls back to its glyph. */
export function toolIconFor(tool: DrawingTool): LucideIcon | null {
  if (isCursorTool(tool)) return CURSOR_ICONS[tool];
  return TOOL_ICONS[tool] ?? null;
}

export function groupIconFor(group: DrawingGroupId): LucideIcon {
  return GROUP_ICONS[group];
}

function ToolGlyph({ kind, size = 16 }: { kind: DrawingKind; size?: number }) {
  const Icon = TOOL_ICONS[kind];
  if (Icon) return <Icon size={size} />;
  return (
    <span className="inline-flex items-center justify-center font-mono text-[10px] font-bold leading-none" aria-hidden="true">
      {drawingToolMeta(kind).glyph}
    </span>
  );
}

function ToolRow({
  kind,
  active,
  disabled,
  favorite,
  onPick,
  onToggleFavorite,
}: {
  kind: DrawingKind;
  active: boolean;
  disabled: boolean;
  favorite: boolean;
  onPick: () => void;
  onToggleFavorite: () => void;
}) {
  const meta = drawingToolMeta(kind);
  return (
    <div
      className={cls(
        "group flex items-center gap-1 rounded-md transition-colors",
        active ? "bg-[var(--chart-active)]" : "hover:bg-surface-2",
      )}
    >
      <button
        type="button"
        role="menuitemradio"
        aria-checked={active}
        disabled={disabled}
        title={disabled ? `${meta.label} — disabled during replay` : `${meta.label} — ${meta.hint}`}
        onClick={onPick}
        className="focus-ring flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-md px-1.5 py-1.5 text-left disabled:cursor-not-allowed disabled:opacity-40"
      >
        <span
          className={cls(
            "flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-line bg-surface text-[11px]",
            active ? "border-accent/50 text-accent" : "text-muted group-hover:text-ink",
          )}
        >
          <ToolGlyph kind={kind} size={14} />
        </span>
        <span className="min-w-0 flex-1 truncate text-xs font-medium text-ink">{meta.label}</span>
        {meta.points === "variable" ? (
          <span className="shrink-0 rounded border border-line px-1 py-px text-[9px] font-medium text-faint">draw</span>
        ) : meta.points > 2 ? (
          <span className="shrink-0 rounded border border-line px-1 py-px text-[9px] font-medium text-faint">{meta.points} pts</span>
        ) : null}
      </button>
      <button
        type="button"
        role="menuitem"
        aria-label={favorite ? `Remove ${meta.label} from favourites` : `Add ${meta.label} to favourites`}
        aria-pressed={favorite}
        title={favorite ? "Remove from favourites" : "Add to favourites"}
        onClick={(e) => {
          e.stopPropagation();
          onToggleFavorite();
        }}
        className={cls(
          "focus-ring mr-1 flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md transition-colors hover:bg-surface",
          favorite ? "text-warn" : "text-faint hover:text-ink",
        )}
      >
        <Star size={12} fill={favorite ? "currentColor" : "none"} />
      </button>
    </div>
  );
}

function CursorRow({
  tool,
  active,
  disabled = false,
  onPick,
}: {
  tool: (typeof CURSOR_TOOLS)[number];
  active: boolean;
  disabled?: boolean;
  onPick: () => void;
}) {
  const Icon = CURSOR_ICONS[tool.id];
  return (
    <button
      type="button"
      role="menuitemradio"
      aria-checked={active}
      disabled={disabled}
      title={disabled ? `${tool.label} — disabled during replay` : `${tool.label} — ${tool.hint}`}
      onClick={onPick}
      className={cls(
        "focus-ring flex w-full cursor-pointer items-center gap-2 rounded-md px-1.5 py-1.5 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-40",
        active ? "bg-[var(--chart-active)]" : "hover:bg-surface-2",
      )}
    >
      <span
        className={cls(
          "flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-line bg-surface",
          active ? "border-accent/50 text-accent" : "text-muted",
        )}
      >
        <Icon size={14} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-xs font-medium text-ink">{tool.label}</span>
        <span className="block truncate text-[10px] text-faint">{tool.hint}</span>
      </span>
    </button>
  );
}

type FlyoutId = "cursor" | DrawingGroupId | "manage";

interface FlyoutState {
  id: FlyoutId;
  top: number;
}

const RAIL_BTN =
  "focus-ring relative flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-md transition-colors disabled:cursor-not-allowed disabled:opacity-35";
const FLYOUT_PANEL =
  "fixed z-50 w-[272px] rounded-[12px] border border-line bg-surface p-1.5 shadow-[var(--c-shadow)] animate-fade-up";

export interface DrawingToolbarProps {
  slotKey: string;
  replayOn: boolean;
  selectedIds: string[];
  onSelectDrawings: (ids: string[]) => void;
  onOpenObjects: () => void;
  onClearAll: () => void;
}

export function DrawingToolbar({ slotKey, replayOn, selectedIds, onSelectDrawings, onOpenObjects, onClearAll }: DrawingToolbarProps) {
  const activeTool = useChart((s) => s.activeTool);
  const magnet = useChart((s) => s.magnet);
  const keepDrawing = useChart((s) => s.keepDrawing);
  const favoriteTools = useChart((s) => s.favoriteTools);
  const drawings = useChart((s) => s.drawings[slotKey]);
  const canUndo = useChart((s) => s.past.length > 0);
  const canRedo = useChart((s) => s.future.length > 0);

  const list = drawings ?? [];
  const drawingCount = list.length;
  const allHidden = drawingCount > 0 && list.every((d) => Boolean(d.hidden));
  const allLocked = drawingCount > 0 && list.every((d) => Boolean(d.locked));
  const favoriteSet = new Set(favoriteTools);
  const railFavorites = favoriteTools.slice(0, MAX_FAVORITES_IN_RAIL);
  const activeGroup = isDrawingKind(activeTool) ? drawingToolMeta(activeTool).group : null;
  const activeCursor: CursorTool = isCursorTool(activeTool) ? activeTool : "pointer";

  const [flyout, setFlyout] = useState<FlyoutState | null>(null);
  const railWrapRef = useRef<HTMLDivElement>(null);
  const railRef = useRef<HTMLDivElement>(null);
  const flyoutRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!flyout) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (railWrapRef.current?.contains(target)) return;
      if (flyoutRef.current?.contains(target)) return;
      setFlyout(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFlyout(null);
    };
    const onScroll = () => setFlyout(null);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    railRef.current?.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
      railRef.current?.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [flyout]);

  useEffect(() => {
    setFlyout(null);
  }, [slotKey, activeTool]);

  function openFlyout(id: FlyoutId, el: HTMLElement) {
    if (flyout?.id === id) {
      setFlyout(null);
      return;
    }
    const rect = el.getBoundingClientRect();
    const maxTop = Math.max(8, window.innerHeight - 300);
    setFlyout({ id, top: Math.min(Math.max(8, rect.top - 6), maxTop) });
  }

  function pickTool(tool: DrawingTool) {
    useChart.getState().setActiveTool(tool);
    setFlyout(null);
  }

  function toggleFavorite(kind: DrawingKind) {
    useChart.getState().toggleFavoriteTool(kind);
  }

  const iconBtn = "text-muted hover:bg-surface-2 hover:text-ink";
  const activeBtn = "bg-[var(--chart-active)] text-ink";
  const ActiveCursorIcon = CURSOR_ICONS[activeCursor];

  const selectedUnlocked = selectedIds.filter((id) => {
    const d = list.find((x) => x.id === id);
    return Boolean(d) && !d!.locked;
  });

  return (
    <div ref={railWrapRef} className="relative hidden shrink-0 md:block">
      <div
        ref={railRef}
        role="toolbar"
        aria-label="Drawing tools"
        aria-orientation="vertical"
        className="flex h-full w-12 flex-col items-center gap-0.5 overflow-y-auto border-r border-line bg-surface py-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {/* Cursor group + magnet */}
        <button
          type="button"
          title={
            isCursorTool(activeTool)
              ? `${CURSOR_TOOLS.find((c) => c.id === activeCursor)?.label ?? "Pointer"} — click for cursor tools`
              : "Arrow pointer — selects, moves and resizes drawings"
          }
          aria-label="Cursor tools"
          aria-haspopup="menu"
          aria-expanded={flyout?.id === "cursor"}
          onClick={(e) => {
            if (isCursorTool(activeTool)) openFlyout("cursor", e.currentTarget);
            else useChart.getState().setActiveTool("pointer");
          }}
          className={cls(RAIL_BTN, isCursorTool(activeTool) ? activeBtn : iconBtn)}
        >
          <ActiveCursorIcon size={17} />
        </button>
        <button
          type="button"
          title="Magnet: snap drawing points to the nearest open/high/low/close (M)"
          aria-label="Toggle magnet mode"
          aria-pressed={magnet}
          disabled={replayOn}
          onClick={() => useChart.getState().setMagnet(!magnet)}
          className={cls(RAIL_BTN, magnet ? "bg-[var(--chart-active)] text-accent" : iconBtn)}
        >
          <Magnet size={16} />
        </button>

        <div className="my-0.5 h-px w-6 shrink-0 bg-line" aria-hidden="true" />

        {/* Favourites */}
        {railFavorites.length > 0 ? (
          railFavorites.map((kind) => {
            const meta = drawingToolMeta(kind);
            const active = activeTool === kind;
            return (
              <button
                key={kind}
                type="button"
                title={`${meta.label} — ${meta.hint}`}
                aria-label={meta.label}
                aria-pressed={active}
                disabled={replayOn}
                onClick={() => pickTool(kind)}
                className={cls(RAIL_BTN, active ? activeBtn : iconBtn)}
              >
                <ToolGlyph kind={kind} size={16} />
              </button>
            );
          })
        ) : (
          <button
            type="button"
            title="No favourites yet — open a group and star tools, or pick cursor tools"
            aria-label="Favourite drawing tools"
            onClick={(e) => openFlyout("cursor", e.currentTarget)}
            className={cls(RAIL_BTN, iconBtn)}
          >
            <Star size={15} />
          </button>
        )}

        <div className="my-0.5 h-px w-6 shrink-0 bg-line" aria-hidden="true" />

        {/* Group launchers */}
        {DRAWING_GROUPS.map((group) => {
          const Icon = GROUP_ICONS[group.id];
          const open = flyout?.id === group.id;
          return (
            <button
              key={group.id}
              type="button"
              title={`${group.label} — ${group.description}`}
              aria-label={`${group.label} tools`}
              aria-haspopup="menu"
              aria-expanded={open}
              onClick={(e) => openFlyout(group.id, e.currentTarget)}
              className={cls(
                RAIL_BTN,
                open ? activeBtn : activeGroup === group.id ? "bg-[var(--chart-active)]/60 text-ink" : iconBtn,
              )}
            >
              <Icon size={16} />
              {activeGroup === group.id ? (
                <span className="absolute bottom-1 right-1 h-1 w-1 rounded-full bg-accent" aria-hidden="true" />
              ) : null}
            </button>
          );
        })}

        {/* Footer actions */}
        <div className="mt-auto flex shrink-0 flex-col items-center gap-0.5 border-t border-line pt-1.5">
          <button
            type="button"
            title="Undo drawing change (Ctrl+Z)"
            aria-label="Undo drawing change"
            disabled={!canUndo}
            onClick={() => useChart.getState().undoDrawings()}
            className={cls(RAIL_BTN, iconBtn)}
          >
            <Undo2 size={16} />
          </button>
          <button
            type="button"
            title="Redo drawing change (Ctrl+Y)"
            aria-label="Redo drawing change"
            disabled={!canRedo}
            onClick={() => useChart.getState().redoDrawings()}
            className={cls(RAIL_BTN, iconBtn)}
          >
            <Redo2 size={16} />
          </button>
          <button
            type="button"
            title={`Objects panel (${drawingCount} on this chart)`}
            aria-label="Open object tree"
            onClick={onOpenObjects}
            className={cls(RAIL_BTN, iconBtn)}
          >
            <Layers size={16} />
          </button>
          <button
            type="button"
            title="Drawing management: hide all, lock all, duplicate, delete, clear"
            aria-label="Manage drawings"
            aria-haspopup="menu"
            aria-expanded={flyout?.id === "manage"}
            onClick={(e) => openFlyout("manage", e.currentTarget)}
            className={cls(RAIL_BTN, flyout?.id === "manage" ? activeBtn : iconBtn)}
          >
            <Ellipsis size={16} />
          </button>
        </div>
      </div>

      {/* Flyout */}
      {flyout ? (
        <div
          ref={flyoutRef}
          role="menu"
          aria-label={flyout.id === "cursor" ? "Cursor tools" : flyout.id === "manage" ? "Drawing management" : `${DRAWING_GROUPS.find((g) => g.id === flyout.id)?.label ?? ""} tools`}
          style={{ left: 52, top: flyout.top }}
          className={FLYOUT_PANEL}
        >
          {flyout.id === "cursor" ? (
            <>
              <p className="px-1.5 pb-1 text-[10.5px] font-semibold uppercase tracking-wide text-faint">Cursor tools</p>
              <div className="flex flex-col">
                {CURSOR_TOOLS.map((c) => (
                  <CursorRow
                    key={c.id}
                    tool={c}
                    active={activeTool === c.id}
                    disabled={replayOn && c.id === "eraser"}
                    onPick={() => pickTool(c.id)}
                  />
                ))}
              </div>
              <div className="mt-1.5 grid grid-cols-2 gap-1 border-t border-line pt-1.5">
                <button
                  type="button"
                  disabled={replayOn}
                  aria-pressed={magnet}
                  onClick={() => useChart.getState().setMagnet(!magnet)}
                  className={cls(
                    "focus-ring flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-md text-[11.5px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-35",
                    magnet ? "bg-[var(--chart-active)] text-accent" : "text-muted hover:bg-surface-2 hover:text-ink",
                  )}
                >
                  <Magnet size={14} /> Magnet
                </button>
                <button
                  type="button"
                  disabled={replayOn}
                  aria-pressed={keepDrawing}
                  onClick={() => useChart.getState().setKeepDrawing(!keepDrawing)}
                  className={cls(
                    "focus-ring flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-md text-[11.5px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-35",
                    keepDrawing ? "bg-[var(--chart-active)] text-accent" : "text-muted hover:bg-surface-2 hover:text-ink",
                  )}
                >
                  <CheckCheck size={14} /> Keep drawing
                </button>
              </div>
              <p className="mt-1.5 px-1.5 text-[10.5px] leading-relaxed text-faint">
                Star any tool in its group to pin it to the rail. Favourites are saved with your workspace.
              </p>
            </>
          ) : flyout.id === "manage" ? (
            <>
              <p className="px-1.5 pb-1 text-[10.5px] font-semibold uppercase tracking-wide text-faint">Manage drawings</p>
              <div className="flex flex-col gap-0.5">
                <button
                  type="button"
                  role="menuitem"
                  disabled={drawingCount === 0}
                  onClick={() => {
                    useChart.getState().setAllHidden(slotKey, !allHidden);
                    setFlyout(null);
                  }}
                  className="focus-ring flex h-8 cursor-pointer items-center gap-2 rounded-md px-2 text-xs font-medium text-ink transition-colors hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-35"
                >
                  {allHidden ? <Eye size={14} /> : <EyeOff size={14} />} {allHidden ? "Show all drawings" : "Hide all drawings"}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  disabled={drawingCount === 0}
                  onClick={() => {
                    useChart.getState().setAllLocked(slotKey, !allLocked);
                    setFlyout(null);
                  }}
                  className="focus-ring flex h-8 cursor-pointer items-center gap-2 rounded-md px-2 text-xs font-medium text-ink transition-colors hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-35"
                >
                  {allLocked ? <LockOpen size={14} /> : <Lock size={14} />} {allLocked ? "Unlock all drawings" : "Lock all drawings"}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  disabled={selectedUnlocked.length === 0}
                  onClick={() => {
                    const copies = useChart.getState().duplicateDrawings(slotKey, selectedUnlocked);
                    if (copies.length > 0) onSelectDrawings(copies);
                    setFlyout(null);
                  }}
                  className="focus-ring flex h-8 cursor-pointer items-center gap-2 rounded-md px-2 text-xs font-medium text-ink transition-colors hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-35"
                >
                  <Copy size={14} /> Duplicate selected{selectedUnlocked.length > 0 ? ` (${selectedUnlocked.length})` : ""}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  disabled={selectedUnlocked.length === 0}
                  onClick={() => {
                    useChart.getState().removeDrawings(slotKey, selectedUnlocked);
                    onSelectDrawings(selectedIds.filter((id) => !selectedUnlocked.includes(id)));
                    setFlyout(null);
                  }}
                  className="focus-ring flex h-8 cursor-pointer items-center gap-2 rounded-md px-2 text-xs font-medium text-down transition-colors hover:bg-down/10 disabled:cursor-not-allowed disabled:opacity-35"
                >
                  <Trash2 size={14} /> Delete selected
                </button>
                <button
                  type="button"
                  role="menuitem"
                  disabled={drawingCount === 0}
                  onClick={() => {
                    setFlyout(null);
                    onClearAll();
                  }}
                  className="focus-ring flex h-8 cursor-pointer items-center gap-2 rounded-md px-2 text-xs font-medium text-down transition-colors hover:bg-down/10 disabled:cursor-not-allowed disabled:opacity-35"
                >
                  <Trash2 size={14} /> Clear all drawings…
                </button>
                <div className="my-0.5 h-px bg-line" aria-hidden="true" />
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setFlyout(null);
                    onOpenObjects();
                  }}
                  className="focus-ring flex h-8 cursor-pointer items-center gap-2 rounded-md px-2 text-xs font-medium text-ink transition-colors hover:bg-surface-2"
                >
                  <ListTree size={14} /> Open object tree
                </button>
              </div>
              {replayOn ? <p className="mt-1 px-1.5 text-[10.5px] text-warn">Drawing edits are disabled during bar replay.</p> : null}
            </>
          ) : (
            (() => {
              const group = DRAWING_GROUPS.find((g) => g.id === flyout.id);
              if (!group) return null;
              return (
                <>
                  <div className="flex items-start justify-between gap-2 px-1.5 pb-1">
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-faint">{group.label}</p>
                      <p className="text-[10.5px] leading-snug text-muted">{group.description}</p>
                    </div>
                    <button
                      type="button"
                      aria-label="Close tool group"
                      onClick={() => setFlyout(null)}
                      className="focus-ring mt-0.5 rounded p-0.5 text-faint hover:bg-surface-2 hover:text-ink"
                    >
                      <X size={13} />
                    </button>
                  </div>
                  <div className="flex max-h-[min(62vh,520px)] flex-col overflow-y-auto">
                    {toolsInGroup(group.id).map((meta) => (
                      <ToolRow
                        key={meta.kind}
                        kind={meta.kind}
                        active={activeTool === meta.kind}
                        disabled={replayOn}
                        favorite={favoriteSet.has(meta.kind)}
                        onPick={() => pickTool(meta.kind)}
                        onToggleFavorite={() => toggleFavorite(meta.kind)}
                      />
                    ))}
                  </div>
                  {replayOn ? <p className="mt-1 px-1.5 text-[10.5px] text-warn">Drawing tools are disabled during bar replay.</p> : null}
                </>
              );
            })()
          )}
        </div>
      ) : null}
    </div>
  );
}

/** Mobile drawing sheet content: cursor tools, favourites and every grouped tool. */
export function MobileDrawingMenu({ replayOn, onClose }: { replayOn: boolean; onClose: () => void }) {
  const activeTool = useChart((s) => s.activeTool);
  const magnet = useChart((s) => s.magnet);
  const keepDrawing = useChart((s) => s.keepDrawing);
  const favoriteTools = useChart((s) => s.favoriteTools);
  const activeGroup = isDrawingKind(activeTool) ? drawingToolMeta(activeTool).group : null;
  const favoriteSet = new Set(favoriteTools);
  const [group, setGroup] = useState<DrawingGroupId | "cursor">(activeGroup ?? "cursor");

  function pick(tool: DrawingTool) {
    useChart.getState().setActiveTool(tool);
    onClose();
  }

  const railFavorites = favoriteTools.slice(0, MAX_FAVORITES_IN_RAIL);
  return (
    <div className="flex max-h-[64vh] w-[300px] flex-col">
      <div className="flex items-center gap-1 overflow-x-auto border-b border-line px-1.5 pb-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <button
          type="button"
          onClick={() => setGroup("cursor")}
          className={cls(
            "focus-ring shrink-0 rounded-md px-2 py-1 text-[11px] font-semibold transition-colors",
            group === "cursor" ? "bg-[var(--chart-active)] text-ink" : "text-muted hover:bg-surface-2 hover:text-ink",
          )}
        >
          Cursor
        </button>
        {DRAWING_GROUPS.map((g) => (
          <button
            key={g.id}
            type="button"
            onClick={() => setGroup(g.id)}
            className={cls(
              "focus-ring shrink-0 rounded-md px-2 py-1 text-[11px] font-semibold transition-colors",
              group === g.id ? "bg-[var(--chart-active)] text-ink" : "text-muted hover:bg-surface-2 hover:text-ink",
            )}
          >
            {g.label.split(" ")[0]}
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-1.5">
        {group === "cursor" ? (
          <>
            <p className="px-1.5 pb-1 text-[10px] font-semibold uppercase tracking-wide text-faint">Cursor tools</p>
            <div className="flex flex-col">
              {CURSOR_TOOLS.map((tool) => {
                const Icon = CURSOR_ICONS[tool.id];
                const active = activeTool === tool.id;
                return (
                  <button
                    key={tool.id}
                    type="button"
                    aria-pressed={active}
                    disabled={replayOn && tool.id === "eraser"}
                    title={replayOn && tool.id === "eraser" ? `${tool.label} — disabled during replay` : `${tool.label} — ${tool.hint}`}
                    onClick={() => pick(tool.id)}
                    className={cls(
                      "focus-ring flex items-center gap-2 rounded-md px-1.5 py-2 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-40",
                      active ? "bg-[var(--chart-active)]" : "hover:bg-surface-2",
                    )}
                  >
                    <span className="flex h-7 w-7 items-center justify-center rounded-md border border-line bg-surface text-muted">
                      <Icon size={15} />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-xs font-medium text-ink">{tool.label}</span>
                      <span className="block truncate text-[10px] text-faint">{tool.hint}</span>
                    </span>
                  </button>
                );
              })}
            </div>
            {railFavorites.length > 0 ? (
              <>
                <p className="mt-2 px-1.5 pb-1 text-[10px] font-semibold uppercase tracking-wide text-faint">Favourites</p>
                <div className="grid grid-cols-4 gap-1">
                  {railFavorites.map((kind) => (
                    <button
                      key={kind}
                      type="button"
                      disabled={replayOn}
                      title={drawingToolMeta(kind).label}
                      aria-label={drawingToolMeta(kind).label}
                      aria-pressed={activeTool === kind}
                      onClick={() => pick(kind)}
                      className={cls(
                        "focus-ring flex h-9 cursor-pointer items-center justify-center rounded-md transition-colors disabled:opacity-35",
                        activeTool === kind ? "bg-[var(--chart-active)] text-ink" : "text-muted hover:bg-surface-2 hover:text-ink",
                      )}
                    >
                      <ToolGlyph kind={kind} size={16} />
                    </button>
                  ))}
                </div>
              </>
            ) : null}
          </>
        ) : (
          <>
            <p className="px-1.5 pb-1 text-[10px] font-semibold uppercase tracking-wide text-faint">
              {DRAWING_GROUPS.find((g) => g.id === group)?.description}
            </p>
            <div className="flex flex-col">
              {toolsInGroup(group).map((meta) => (
                <ToolRow
                  key={meta.kind}
                  kind={meta.kind}
                  active={activeTool === meta.kind}
                  disabled={replayOn}
                  favorite={favoriteSet.has(meta.kind)}
                  onPick={() => pick(meta.kind)}
                  onToggleFavorite={() => useChart.getState().toggleFavoriteTool(meta.kind)}
                />
              ))}
            </div>
          </>
        )}
      </div>
      <div className="grid grid-cols-2 gap-1 border-t border-line p-1.5">
        <button
          type="button"
          disabled={replayOn}
          aria-pressed={magnet}
          onClick={() => useChart.getState().setMagnet(!magnet)}
          className={cls(
            "focus-ring flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-md text-[11.5px] font-medium transition-colors disabled:opacity-35",
            magnet ? "bg-[var(--chart-active)] text-accent" : "text-muted hover:bg-surface-2 hover:text-ink",
          )}
        >
          <Magnet size={14} /> Magnet
        </button>
        <button
          type="button"
          disabled={replayOn}
          aria-pressed={keepDrawing}
          onClick={() => useChart.getState().setKeepDrawing(!keepDrawing)}
          className={cls(
            "focus-ring flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-md text-[11.5px] font-medium transition-colors disabled:opacity-35",
            keepDrawing ? "bg-[var(--chart-active)] text-accent" : "text-muted hover:bg-surface-2 hover:text-ink",
          )}
        >
          <CheckCheck size={14} /> Keep drawing
        </button>
      </div>
    </div>
  );
}


