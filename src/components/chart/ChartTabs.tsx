"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { X } from "lucide-react";
import { SlkUiGlyph } from "@/components/chart/slk-tool-icons";
import { cls } from "@/lib/format";
import { instrumentLabel } from "@/lib/market/instruments";
import { timeframeLabel } from "@/lib/types";
import { useChart, type ChartSlot } from "@/store/chart";

interface TabView {
  id: string;
  name: string | undefined;
  symbol: string;
  timeframe: string;
  active: boolean;
}

interface TabMenuState {
  tabId: string;
  x: number;
  y: number;
}

const TAB_MENU_WIDTH = 228;
const TAB_MENU_HEIGHT = 300;

function slotFor(tabSlots: ChartSlot[], layout: number, activeSlot: number): ChartSlot | undefined {
  return tabSlots[Math.min(Math.max(0, activeSlot), layout - 1)] ?? tabSlots[0];
}

function TabMenuItem({
  label,
  hint,
  disabled,
  onClick,
}: {
  label: string;
  hint?: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      onClick={onClick}
      className="focus-ring flex h-8 w-full cursor-pointer items-center justify-between gap-3 rounded-md px-2.5 text-left text-[12.5px] font-medium text-ink transition-colors hover:bg-surface-2 disabled:cursor-default disabled:opacity-40 disabled:hover:bg-transparent"
    >
      <span>{label}</span>
      {hint ? <span className="tabular shrink-0 text-[11px] font-normal text-faint">{hint}</span> : null}
    </button>
  );
}

/**
 * Chart tabs, modelled on SLK Radar: each tab is its own chart workspace
 * (symbol, timeframe, split layout, indicators). The active tab attaches to the
 * toolbar below; `+` opens a clone of the current chart, double-click renames,
 * right-click opens the tab menu, and Alt+Shift+T / Alt+W / Alt+[ / Alt+] drive
 * it from the keyboard.
 */
export function ChartTabs({ className }: { className?: string }) {
  const tabs = useChart((s) => s.tabs);
  const activeTabId = useChart((s) => s.activeTabId);
  const layout = useChart((s) => s.layout);
  const slots = useChart((s) => s.slots);
  const activeSlot = useChart((s) => s.activeSlot);

  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [menu, setMenu] = useState<TabMenuState | null>(null);
  const skipBlurRef = useRef(false);
  const stripRef = useRef<HTMLDivElement | null>(null);
  const renameRef = useRef<HTMLInputElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const views = useMemo<TabView[]>(() => {
    const liveSlot = slotFor(slots, layout, activeSlot);
    return tabs.flatMap((tab) => {
      const isActive = tab.id === activeTabId;
      const slot = isActive ? liveSlot : slotFor(tab.config.slots, tab.config.layout, tab.config.activeSlot);
      if (!slot) return [];
      return [
        {
          id: tab.id,
          name: tab.name?.trim() || undefined,
          symbol: instrumentLabel(slot.provider, slot.symbol),
          timeframe: timeframeLabel(slot.timeframe),
          active: isActive,
        },
      ];
    });
  }, [tabs, activeTabId, layout, slots, activeSlot]);

  const canClose = tabs.length > 1;

  useEffect(() => {
    if (!renamingId) return;
    const input = renameRef.current;
    if (input) {
      input.focus();
      input.select();
    }
  }, [renamingId]);

  // Keep the active tab scrolled into view when the strip overflows.
  useEffect(() => {
    const strip = stripRef.current;
    const el = strip?.querySelector<HTMLElement>('.chart-tab[data-active="true"]');
    if (!strip || !el) return;
    const left = el.offsetLeft;
    const right = left + el.offsetWidth;
    if (left < strip.scrollLeft) strip.scrollLeft = Math.max(0, left - 8);
    else if (right > strip.scrollLeft + strip.clientWidth) strip.scrollLeft = right - strip.clientWidth + 8;
  }, [activeTabId, views.length]);

  // SLK tab shortcuts.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.altKey || e.ctrlKey || e.metaKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable)
      ) {
        return;
      }
      const store = useChart.getState();
      if (e.code === "KeyT" && e.shiftKey) {
        e.preventDefault();
        store.addTab();
      } else if (e.code === "KeyW" && !e.shiftKey) {
        e.preventDefault();
        if (store.tabs.length > 1) store.closeTab(store.activeTabId);
      } else if (e.code === "BracketRight" && !e.shiftKey) {
        e.preventDefault();
        store.cycleTab(1);
      } else if (e.code === "BracketLeft" && !e.shiftKey) {
        e.preventDefault();
        store.cycleTab(-1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const closeMenu = useCallback(() => setMenu(null), []);

  useEffect(() => {
    if (!menu) return;
    const first = menuRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]:not(:disabled)');
    first?.focus();
    const onDown = (e: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenu(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenu(null);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("blur", closeMenu);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("blur", closeMenu);
    };
  }, [menu, closeMenu]);

  const beginRename = useCallback((tabId: string) => {
    const tab = useChart.getState().tabs.find((t) => t.id === tabId);
    skipBlurRef.current = false;
    setRenameValue(tab?.name ?? "");
    setRenamingId(tabId);
    setMenu(null);
  }, []);

  const commitRename = useCallback(() => {
    if (!renamingId) return;
    useChart.getState().renameTab(renamingId, renameValue);
    setRenamingId(null);
  }, [renamingId, renameValue]);

  const cancelRename = useCallback(() => {
    skipBlurRef.current = true;
    setRenamingId(null);
  }, []);

  function openMenu(e: React.MouseEvent, tabId: string) {
    e.preventDefault();
    e.stopPropagation();
    const x = Math.max(8, Math.min(e.clientX, window.innerWidth - TAB_MENU_WIDTH - 8));
    const y = Math.max(8, Math.min(e.clientY, window.innerHeight - TAB_MENU_HEIGHT - 8));
    setMenu({ tabId, x, y });
  }

  function handleMenuKeys(e: React.KeyboardEvent<HTMLDivElement>) {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const items = Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') ?? []);
    if (items.length === 0) return;
    const current = items.indexOf(document.activeElement as HTMLButtonElement);
    const next = e.key === "ArrowDown" ? (current + 1) % items.length : (current - 1 + items.length) % items.length;
    items[next]?.focus();
  }

  return (
    <div className={cls("relative hidden min-w-0 flex-1 items-stretch md:flex", className)}>
      <div ref={stripRef} className="chart-tabbar-strip" role="group" aria-label="Chart tabs">
        {views.map((tab) => {
          const label = tab.name ?? tab.symbol;
          const renaming = renamingId === tab.id;
          return (
            <div key={tab.id} className="chart-tab" data-active={tab.active ? "true" : "false"}>
              {renaming ? (
                <input
                  ref={renameRef}
                  className="chart-tab-rename"
                  value={renameValue}
                  maxLength={40}
                  placeholder={tab.symbol}
                  aria-label={`Rename tab ${tab.symbol} ${tab.timeframe}`}
                  onChange={(e) => setRenameValue(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                    if (e.key === "Enter") {
                      e.preventDefault();
                      commitRename();
                    } else if (e.key === "Escape") {
                      e.preventDefault();
                      cancelRename();
                    }
                  }}
                  onBlur={() => {
                    if (skipBlurRef.current) {
                      skipBlurRef.current = false;
                      return;
                    }
                    commitRename();
                  }}
                />
              ) : (
                <button
                  type="button"
                  className="chart-tab-pick"
                  aria-pressed={tab.active}
                  title={tab.name ? `${tab.name}: ${tab.symbol} ${tab.timeframe}` : undefined}
                  onClick={() => useChart.getState().setActiveTab(tab.id)}
                  onDoubleClick={() => beginRename(tab.id)}
                  onContextMenu={(e) => openMenu(e, tab.id)}
                >
                  <span className="chart-tab-name">{label}</span>
                  <span className="chart-tab-tf">{tab.timeframe}</span>
                </button>
              )}
              {canClose && !renaming ? (
                <button
                  type="button"
                  className="chart-tab-close"
                  aria-label={`Close ${tab.name ? `${tab.name} ${tab.timeframe}` : `${tab.symbol} ${tab.timeframe}`}`}
                  title="Close tab (Alt + W)"
                  onClick={(e) => {
                    e.stopPropagation();
                    useChart.getState().closeTab(tab.id);
                  }}
                >
                  <X size={12} strokeWidth={2} />
                </button>
              ) : null}
            </div>
          );
        })}
        <button
          type="button"
          className="chart-tab-add"
          aria-label="New tab"
          title="New tab (Alt + Shift + T)"
          onClick={() => useChart.getState().addTab()}
        >
          <SlkUiGlyph name="newTab" size={16} />
        </button>
      </div>

      {menu ? (
        <div
          ref={menuRef}
          role="menu"
          aria-label="Tab actions"
          className="animate-fade-up fixed z-50 w-[228px] rounded-[10px] border border-line bg-surface p-1.5 shadow-[var(--c-shadow)]"
          style={{ left: menu.x, top: menu.y }}
          onKeyDown={handleMenuKeys}
          onContextMenu={(e) => e.preventDefault()}
        >
          <TabMenuItem
            label="New tab"
            hint="Alt + Shift + T"
            onClick={() => {
              closeMenu();
              useChart.getState().addTab();
            }}
          />
          <TabMenuItem
            label="Duplicate tab"
            onClick={() => {
              closeMenu();
              useChart.getState().duplicateTab(menu.tabId);
            }}
          />
          <TabMenuItem
            label="Next tab"
            hint="Alt + ]"
            onClick={() => {
              closeMenu();
              useChart.getState().cycleTab(1);
            }}
          />
          <TabMenuItem
            label="Previous tab"
            hint="Alt + ["
            onClick={() => {
              closeMenu();
              useChart.getState().cycleTab(-1);
            }}
          />
          <TabMenuItem
            label="Rename…"
            onClick={() => beginRename(menu.tabId)}
          />
          <div role="separator" className="my-1 h-px bg-line" />
          <TabMenuItem
            label="Close tab"
            hint="Alt + W"
            disabled={!canClose}
            onClick={() => {
              closeMenu();
              useChart.getState().closeTab(menu.tabId);
            }}
          />
          <TabMenuItem
            label="Close other tabs"
            disabled={!canClose}
            onClick={() => {
              closeMenu();
              useChart.getState().closeOtherTabs(menu.tabId);
            }}
          />
        </div>
      ) : null}
    </div>
  );
}
