"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BellRing,
  ChevronDown,
  Cloud,
  CloudOff,
  LogOut,
  Menu,
  Moon,
  RefreshCw,
  Search,
  Settings,
  Sun,
  TriangleAlert,
  UserRound,
  X,
} from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { BrandMark } from "@/components/brand";
import { CommandPalette } from "@/components/command-palette";
import { AlertMonitor } from "@/components/alert-monitor";
import { NAV_ITEMS, findNav } from "@/components/nav-config";
import { Kbd } from "@/components/ui";
import { cls } from "@/lib/format";
import { toast } from "@/lib/client/toast";
import { useAlerts } from "@/store/alerts";
import { usePreferences } from "@/store/preferences";
import { useSyncStatus } from "@/store/sync";

export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <Link href="/" className="focus-ring flex items-center gap-2.5 rounded-lg" aria-label="Vantick home">
      <BrandMark />
      {!compact ? (
        <span className="flex flex-col leading-none">
          <span className="text-[17px] font-semibold tracking-tight text-ink">Vantick</span>
          <span className="mt-1 text-[10px] font-medium uppercase tracking-[0.18em] text-faint">AI trading workspace</span>
        </span>
      ) : null}
    </Link>
  );
}

function SyncBadge() {
  const { configured, user } = useAuth();
  const status = useSyncStatus((s) => s.status);
  const error = useSyncStatus((s) => s.error);
  if (!configured) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-2 px-2 py-1 text-[11px] text-muted" title="Supabase is not configured. All data stays in this browser (local mode).">
        <CloudOff size={12} /> Local mode
      </span>
    );
  }
  if (!user) {
    return (
      <Link href="/login" className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-2 px-2 py-1 text-[11px] text-muted transition hover:text-ink" title="Sign in to sync your workspace to the cloud.">
        <CloudOff size={12} /> Local mode · sign in to sync
      </Link>
    );
  }
  if (status === "error") {
    return (
      <Link href="/profile" className="inline-flex items-center gap-1.5 rounded-full border border-down/30 bg-down/10 px-2 py-1 text-[11px] text-down" title={error ?? "Cloud sync error"}>
        <TriangleAlert size={12} /> Sync error
      </Link>
    );
  }
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-2 px-2 py-1 text-[11px] text-muted"
      title={status === "syncing" ? "Syncing your workspace to Supabase…" : "Your workspace is synced to your Supabase account."}
    >
      {status === "syncing" ? <RefreshCw size={12} className="animate-spin text-accent" /> : <Cloud size={12} className="text-accent" />}
      {status === "syncing" ? "Syncing…" : status === "synced" ? "Cloud synced" : "Cloud"}
    </span>
  );
}

function UserMenu() {
  const { configured, user, displayName, signOut } = useAuth();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!user) {
    return (
      <div className="flex items-center gap-1.5">
        <Link href="/login" className="focus-ring hidden rounded-lg px-3 py-1.5 text-sm font-medium text-muted transition hover:bg-surface-2 hover:text-ink sm:inline-flex">
          Sign in
        </Link>
        <Link href="/signup" className="focus-ring inline-flex h-8 items-center rounded-lg bg-accent px-3 text-xs font-semibold text-accent-ink transition hover:bg-accent-strong">
          Get started
        </Link>
      </div>
    );
  }

  const initials = displayName
    .split(/\s+/)
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen((v) => !v)} className="focus-ring flex items-center gap-1.5 rounded-lg p-1 pr-1.5 transition hover:bg-surface-2" aria-haspopup="menu" aria-expanded={open} aria-label="Account menu">
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-accent/15 text-[11px] font-semibold text-accent ring-1 ring-accent/30">{initials || "V"}</span>
        <ChevronDown size={13} className="text-faint" />
      </button>
      {open ? (
        <div className="absolute right-0 top-full z-50 mt-2 w-60 overflow-hidden rounded-xl border border-line-strong bg-surface shadow-xl animate-fade-up" role="menu">
          <div className="border-b border-line px-3.5 py-3">
            <p className="truncate text-sm font-semibold text-ink">{displayName}</p>
            <p className="truncate text-xs text-muted">{user.email}</p>
            {configured ? <p className="mt-1 text-[10px] uppercase tracking-wider text-accent">Cloud account</p> : null}
          </div>
          <div className="p-1.5">
            <Link href="/profile" onClick={() => setOpen(false)} className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-muted transition hover:bg-surface-2 hover:text-ink" role="menuitem">
              <UserRound size={15} /> Profile
            </Link>
            <Link href="/settings" onClick={() => setOpen(false)} className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-muted transition hover:bg-surface-2 hover:text-ink" role="menuitem">
              <Settings size={15} /> Settings
            </Link>
            <button
              onClick={async () => {
                setOpen(false);
                await signOut();
                toast("Signed out", { kind: "info", message: "Your local workspace data remains on this device." });
                router.push("/");
              }}
              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm text-muted transition hover:bg-down/10 hover:text-down"
              role="menuitem"
            >
              <LogOut size={15} /> Sign out
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function SidebarContent({ pathname, onNavigate }: { pathname: string; onNavigate?: () => void }) {
  const activeAlerts = useAlerts((s) => s.alerts.filter((a) => a.active).length);
  const sections: Array<{ title: string; items: typeof NAV_ITEMS }> = [
    { title: "Workspace", items: NAV_ITEMS.filter((n) => n.section === "Workspace") },
    { title: "Trading ops", items: NAV_ITEMS.filter((n) => n.section === "Trading ops") },
    { title: "Account", items: NAV_ITEMS.filter((n) => n.section === "Account") },
  ];
  return (
    <div className="flex h-full flex-col">
      <div className="flex h-14 items-center justify-between border-b border-line px-4">
        <Brand />
      </div>
      <nav className="flex-1 overflow-y-auto px-3 py-4" aria-label="Primary">
        {sections.map((sec) => (
          <div key={sec.title} className="mb-5">
            <p className="mb-1.5 px-2.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-faint">{sec.title}</p>
            <ul className="space-y-0.5">
              {sec.items.map((item) => {
                const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                const Icon = item.icon;
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={onNavigate}
                      aria-current={active ? "page" : undefined}
                      className={cls(
                        "group relative flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors",
                        active ? "bg-accent/12 text-ink" : "text-muted hover:bg-surface-2 hover:text-ink",
                      )}
                    >
                      {active ? <span className="absolute left-0 top-1/2 h-4 w-[2.5px] -translate-y-1/2 rounded-full bg-accent" /> : null}
                      <Icon size={16} className={cls("shrink-0 transition-colors", active ? "text-accent" : "text-faint group-hover:text-muted")} />
                      <span className="flex-1 truncate">{item.label}</span>
                      {item.href === "/alerts" && activeAlerts > 0 ? (
                        <span className="rounded-full bg-accent/15 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-accent">{activeAlerts}</span>
                      ) : null}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
      <div className="border-t border-line p-3">
        <SyncBadge />
        <p className="mt-2 px-1 text-[10px] leading-relaxed text-faint">
          Analysis workspace only — no brokerage connection or order execution. Not financial advice.
        </p>
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() || "/";
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const theme = usePreferences((s) => s.theme);
  const setTheme = usePreferences((s) => s.setTheme);
  const events = useAlerts((s) => s.events);
  const nav = findNav(pathname);
  const alertsCount = events.filter((e) => Date.now() - new Date(e.triggeredAt).getTime() < 24 * 3600 * 1000).length;

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing = target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable);
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      } else if (e.key === "/" && !typing) {
        e.preventDefault();
        setPaletteOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="min-h-screen bg-bg">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-60 border-r border-line bg-surface lg:block">
        <SidebarContent pathname={pathname} />
      </aside>

      <div className="flex min-h-screen flex-col lg:pl-60">
        <header className="glass sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-line px-3 sm:gap-3 sm:px-5">
          <button onClick={() => setMobileOpen(true)} className="focus-ring rounded-lg p-2 text-muted transition hover:bg-surface-2 hover:text-ink lg:hidden" aria-label="Open navigation">
            <Menu size={18} />
          </button>
          <div className="flex min-w-0 items-center gap-2 lg:hidden">
            <Brand compact />
          </div>
          <div className="hidden min-w-0 items-center gap-2 lg:flex">
            <span className="truncate text-sm font-semibold text-ink">{nav?.label ?? "Vantick"}</span>
            <span className="text-faint">/</span>
            <span className="truncate text-xs text-muted">{nav?.description ?? "AI trading workspace"}</span>
          </div>

          <div className="ml-auto flex items-center gap-1 sm:gap-1.5">
            <button
              onClick={() => setPaletteOpen(true)}
              className="focus-ring mr-1 hidden h-8 items-center gap-2 rounded-lg border border-line bg-surface-2 px-3 text-xs text-faint transition hover:border-line-strong hover:text-muted md:flex"
              aria-label="Open command palette"
            >
              <Search size={13} />
              <span className="pr-6">Search symbols, pages…</span>
              <Kbd>Ctrl K</Kbd>
            </button>
            <button onClick={() => setPaletteOpen(true)} className="focus-ring rounded-lg p-2 text-muted transition hover:bg-surface-2 hover:text-ink md:hidden" aria-label="Search">
              <Search size={17} />
            </button>
            <Link href="/alerts" className="focus-ring relative rounded-lg p-2 text-muted transition hover:bg-surface-2 hover:text-ink" aria-label={`Alerts${alertsCount ? `, ${alertsCount} triggered in the last 24 hours` : ""}`} title="Alerts">
              <BellRing size={17} />
              {alertsCount > 0 ? (
                <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-down px-1 text-[9px] font-bold leading-none text-white">{alertsCount > 9 ? "9+" : alertsCount}</span>
              ) : null}
            </Link>
            <button
              onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
              className="focus-ring rounded-lg p-2 text-muted transition hover:bg-surface-2 hover:text-ink"
              aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
              title={theme === "dark" ? "Light theme" : "Dark theme"}
            >
              {theme === "dark" ? <Sun size={17} /> : <Moon size={17} />}
            </button>
            <div className="mx-1 hidden h-5 w-px bg-line sm:block" />
            <UserMenu />
          </div>
        </header>

        <main className="flex-1 px-4 py-5 sm:px-6 lg:px-7">{children}</main>
      </div>

      {/* Mobile drawer */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setMobileOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-[min(86vw,280px)] border-r border-line bg-surface shadow-2xl animate-fade-up">
            <button onClick={() => setMobileOpen(false)} className="focus-ring absolute right-2.5 top-3.5 z-10 rounded-lg p-1.5 text-muted hover:bg-surface-2 hover:text-ink" aria-label="Close navigation">
              <X size={17} />
            </button>
            <SidebarContent pathname={pathname} onNavigate={() => setMobileOpen(false)} />
          </aside>
        </div>
      ) : null}

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
      <AlertMonitor />
    </div>
  );
}
