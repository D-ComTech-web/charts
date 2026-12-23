"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowUpRight, CornerDownLeft, Moon, Search, Sun, X } from "lucide-react";
import { Kbd } from "@/components/ui";
import { NAV_ITEMS } from "@/components/nav-config";
import { INSTRUMENTS } from "@/lib/market/instruments";
import { cls } from "@/lib/format";
import { TIMEFRAMES } from "@/lib/types";
import { usePreferences } from "@/store/preferences";

interface Command {
  id: string;
  group: string;
  title: string;
  hint?: string;
  keywords: string;
  icon: React.ReactNode;
  run: () => void;
}

export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const setTheme = usePreferences((s) => s.setTheme);
  const theme = usePreferences((s) => s.theme);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setActive(0);
    const t = setTimeout(() => inputRef.current?.focus(), 20);
    return () => clearTimeout(t);
  }, [open]);

  const commands = useMemo<Command[]>(() => {
    const nav: Command[] = NAV_ITEMS.map((n) => ({
      id: `nav:${n.href}`,
      group: "Navigate",
      title: n.label,
      hint: n.description,
      keywords: `${n.label} ${n.description} ${n.keywords ?? ""} ${n.href}`,
      icon: <n.icon size={15} />,
      run: () => router.push(n.href),
    }));
    const themeCmd: Command = {
      id: "theme",
      group: "Actions",
      title: theme === "dark" ? "Switch to light theme" : "Switch to dark theme",
      hint: "Appearance preference",
      keywords: "theme light dark appearance toggle",
      icon: theme === "dark" ? <Sun size={15} /> : <Moon size={15} />,
      run: () => setTheme(theme === "dark" ? "light" : "dark"),
    };
    const charts: Command[] = [];
    for (const inst of INSTRUMENTS) {
      for (const tf of TIMEFRAMES.filter((t) => ["15m", "1h", "4h", "1d"].includes(t.id))) {
        charts.push({
          id: `chart:${inst.provider}:${inst.symbol}:${tf.id}`,
          group: "Open chart",
          title: `${inst.display} · ${tf.label}`,
          hint: `${inst.name} — ${inst.provider === "binance" ? "Binance" : inst.provider === "yahoo" ? "Yahoo Finance" : "Sample data"}`,
          keywords: `${inst.symbol} ${inst.display} ${inst.name} ${inst.provider} ${tf.id} ${tf.label} chart`,
          icon: <ArrowUpRight size={15} />,
          run: () => router.push(`/charts?provider=${encodeURIComponent(inst.provider)}&symbol=${encodeURIComponent(inst.symbol)}&timeframe=${encodeURIComponent(tf.id)}`),
        });
      }
    }
    return [...nav, themeCmd, ...charts];
  }, [router, setTheme, theme]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands.filter((c) => c.group !== "Open chart").slice(0, 14).concat(commands.filter((c) => c.group === "Open chart").slice(0, 4));
    const terms = q.split(/\s+/);
    const scored = commands
      .map((c) => {
        const hay = c.keywords.toLowerCase();
        const title = c.title.toLowerCase();
        let score = 0;
        for (const term of terms) {
          if (!hay.includes(term)) return null;
          if (title.startsWith(term)) score += 4;
          else if (title.includes(term)) score += 2;
          else score += 1;
        }
        return { c, score };
      })
      .filter((x): x is { c: Command; score: number } => x !== null)
      .sort((a, b) => b.score - a.score || a.c.title.localeCompare(b.c.title))
      .slice(0, 40);
    return scored.map((s) => s.c);
  }, [commands, query]);

  useEffect(() => {
    setActive(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setActive((a) => (filtered.length === 0 ? 0 : (a + 1) % filtered.length));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setActive((a) => (filtered.length === 0 ? 0 : (a - 1 + filtered.length) % filtered.length));
      } else if (e.key === "Enter") {
        const cmd = filtered[active];
        if (cmd) {
          e.preventDefault();
          onClose();
          cmd.run();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, filtered, active, onClose]);

  useEffect(() => {
    if (!open) return;
    const el = listRef.current?.querySelector<HTMLElement>(`[data-idx="${active}"]`);
    el?.scrollIntoView({ block: "nearest" });
  }, [active, open]);

  if (!open) return null;

  let lastGroup = "";
  return (
    <div className="fixed inset-0 z-[95] flex items-start justify-center bg-black/60 p-4 pt-[10vh] backdrop-blur-sm" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="flex w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-line-strong bg-surface shadow-2xl animate-fade-up" role="dialog" aria-modal="true" aria-label="Command palette">
        <div className="flex items-center gap-2.5 border-b border-line px-4">
          <Search size={16} className="shrink-0 text-faint" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search pages, symbols, charts, actions…"
            className="h-12 flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-faint"
            aria-label="Command search"
          />
          <button onClick={onClose} className="rounded-md p-1 text-faint hover:bg-surface-2 hover:text-ink" aria-label="Close command palette">
            <X size={15} />
          </button>
        </div>
        <div ref={listRef} className="max-h-[52vh] overflow-y-auto p-2">
          {filtered.length === 0 ? (
            <p className="px-3 py-8 text-center text-sm text-muted">No matches. Try a symbol like BTC, EURUSD or AAPL, or a page name.</p>
          ) : (
            filtered.map((c, idx) => {
              const showGroup = c.group !== lastGroup;
              lastGroup = c.group;
              return (
                <div key={c.id}>
                  {showGroup ? <p className="px-2.5 pb-1 pt-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-faint first:pt-1">{c.group}</p> : null}
                  <button
                    data-idx={idx}
                    onMouseMove={() => setActive(idx)}
                    onClick={() => {
                      onClose();
                      c.run();
                    }}
                    className={cls(
                      "flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left transition-colors",
                      idx === active ? "bg-accent/12 text-ink" : "text-muted hover:bg-surface-2",
                    )}
                  >
                    <span className={cls("flex h-7 w-7 shrink-0 items-center justify-center rounded-md border", idx === active ? "border-accent/40 bg-accent/15 text-accent" : "border-line bg-surface-2 text-faint")}>{c.icon}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-ink">{c.title}</span>
                      {c.hint ? <span className="block truncate text-[11px] text-faint">{c.hint}</span> : null}
                    </span>
                    {idx === active ? <CornerDownLeft size={14} className="shrink-0 text-faint" /> : null}
                  </button>
                </div>
              );
            })
          )}
        </div>
        <div className="flex items-center justify-between border-t border-line bg-surface-2/60 px-4 py-2 text-[11px] text-faint">
          <span className="flex items-center gap-1.5">
            <Kbd>↑</Kbd>
            <Kbd>↓</Kbd> navigate <Kbd>↵</Kbd> open <Kbd>esc</Kbd> close
          </span>
          <span className="hidden sm:inline">{filtered.length} result{filtered.length === 1 ? "" : "s"}</span>
        </div>
      </div>
    </div>
  );
}
