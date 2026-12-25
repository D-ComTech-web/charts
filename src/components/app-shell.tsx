"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowUpRight,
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
import { TopRibbon } from "@/components/landing/LandingHeader";
import { NAV_ITEMS } from "@/components/nav-config";
import { Kbd } from "@/components/ui";
import { cls } from "@/lib/format";
import { toast } from "@/lib/client/toast";
import { useAlerts } from "@/store/alerts";
import { usePreferences } from "@/store/preferences";
import { useSyncStatus } from "@/store/sync";

// The landing header's six surfaces plus the dashboard stay visible at laptop widths;
// the remaining workspace pages join at xl so the bar never overflows.
const CORE_HREFS = new Set(["/dashboard", "/charts", "/scanner", "/alerts", "/journal", "/backtesting", "/assistant"]);

function SyncBadge() {
  const { configured, user } = useAuth();
  const status = useSyncStatus((s) => s.status);
  const error = useSyncStatus((s) => s.error);
  if (!configured) {
    return (
      <span
        className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1.5 text-[11.5px] leading-none text-muted"
        title="Supabase is not configured. All data stays in this browser (local mode)."
      >
        <CloudOff size={12} /> Local mode
      </span>
    );
  }
  if (!user) {
    return (
      <Link
        href="/login"
        className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1.5 text-[11.5px] leading-none text-muted transition hover:text-ink"
        title="Sign in to sync your workspace to the cloud."
      >
        <CloudOff size={12} /> Local mode · sign in to sync
      </Link>
    );
  }
  if (status === "error") {
    return (
      <Link
        href="/profile"
        className="inline-flex items-center gap-1.5 rounded-full border border-down/30 bg-down/10 px-3 py-1.5 text-[11.5px] leading-none text-down"
        title={error ?? "Cloud sync error"}
      >
        <TriangleAlert size={12} /> Sync error
      </Link>
    );
  }
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1.5 text-[11.5px] leading-none text-muted"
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
        <Link
          href="/login"
          className="focus-ring hidden rounded-full px-3.5 py-2 text-[14px] text-muted transition hover:text-ink sm:inline-flex"
        >
          Log in
        </Link>
        <Link
          href="/signup"
          className="focus-ring inline-flex h-10 items-center gap-1.5 rounded-full bg-accent px-4 text-[14px] font-medium text-accent-ink transition hover:bg-accent-strong"
        >
          Start free <ArrowUpRight size={15} aria-hidden="true" />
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
      <button
        onClick={() => setOpen((v) => !v)}
        className="focus-ring flex cursor-pointer items-center gap-1.5 rounded-full p-1 pr-1.5 transition hover:bg-surface-2"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Account menu"
      >
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-accent/15 text-[11px] font-semibold text-accent ring-1 ring-accent/30">
          {initials || "V"}
        </span>
        <ChevronDown size={13} className="text-faint" />
      </button>
      {open ? (
        <div
          className="absolute right-0 top-full z-50 mt-2 w-60 overflow-hidden rounded-[18px] border border-line bg-surface shadow-[var(--c-shadow)] animate-fade-up"
          role="menu"
        >
          <div className="border-b border-line px-4 py-3.5">
            <p className="truncate text-[13px] font-semibold text-ink">{displayName}</p>
            <p className="truncate text-[11.5px] text-muted">{user.email}</p>
            {configured ? <p className="mt-1 text-[10px] uppercase tracking-wider text-accent">Cloud account</p> : null}
          </div>
          <div className="p-1.5">
            <Link
              href="/profile"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2.5 rounded-full px-3 py-2 text-[13px] text-muted transition hover:bg-surface-2 hover:text-ink"
              role="menuitem"
            >
              <UserRound size={15} /> Profile
            </Link>
            <Link
              href="/settings"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2.5 rounded-full px-3 py-2 text-[13px] text-muted transition hover:bg-surface-2 hover:text-ink"
              role="menuitem"
            >
              <Settings size={15} /> Settings
            </Link>
            <button
              onClick={async () => {
                setOpen(false);
                await signOut();
                toast("Signed out", { kind: "info", message: "Your local workspace data remains on this device." });
                router.push("/");
              }}
              className="flex w-full cursor-pointer items-center gap-2.5 rounded-full px-3 py-2 text-left text-[13px] text-muted transition hover:bg-down/10 hover:text-down"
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
      <div className="flex h-[64px] items-center gap-2.5 border-b border-line px-5">
        <Link href="/" className="focus-ring flex items-center gap-2.5 rounded-lg" aria-label="Vantick home">
          <BrandMark size={28} />
          <span className="text-[19px] font-semibold tracking-tight text-ink">Vantick</span>
        </Link>
      </div>
      <nav className="flex-1 overflow-y-auto px-3 py-5" aria-label="Primary">
        {sections.map((sec) => (
          <div key={sec.title} className="mb-6">
            <p className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-faint">{sec.title}</p>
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
                        "focus-ring flex items-center gap-2.5 rounded-full px-3 py-2 text-[13.5px] font-medium transition-colors",
                        active ? "bg-surface-2 text-ink" : "text-muted hover:bg-surface-2 hover:text-ink",
                      )}
                    >
                      <Icon size={16} className={cls("shrink-0", active ? "text-accent" : "text-faint")} />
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
      <div className="border-t border-line p-4">
        <SyncBadge />
        <p className="mt-3 px-1 text-[10.5px] leading-relaxed text-faint">Analysis workspace only — no brokerage connection or order execution. Not financial advice.</p>
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() || "/";
  const [mobileOpen, setMobileOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const theme = usePreferences((s) => s.theme);
  const setTheme = usePreferences((s) => s.setTheme);
  const events = useAlerts((s) => s.events);
  const alertsCount = events.filter((e) => Date.now() - new Date(e.triggeredAt).getTime() < 24 * 3600 * 1000).length;
  const isChart = pathname === "/charts" || pathname.startsWith("/charts/");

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

  // The chart workspace is full-bleed like SLK Radar: it owns its own tab bar, toolbar and
  // panels, so the marketing ribbon and site navigation stay off that route.
  if (isChart) {
    return (
      <>
        <div className="h-[100dvh] w-full overflow-hidden bg-bg">{children}</div>
        <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
        <AlertMonitor />
      </>
    );
  }

  const primaryNav = NAV_ITEMS.filter((n) => n.section !== "Account");

  return (
    <div className="flex min-h-screen flex-col bg-bg">
      <TopRibbon />

      <div className="sticky top-0 z-40">
        <header className="border-b border-line bg-bg/85 backdrop-blur-xl">
          <div className="mx-auto flex h-[64px] w-full max-w-[1560px] items-center gap-3 px-4 sm:gap-5 sm:px-6 lg:px-7">
            <button
              onClick={() => setMobileOpen(true)}
              className="focus-ring -ml-1.5 rounded-full p-2 text-muted transition hover:bg-surface-2 hover:text-ink lg:hidden"
              aria-label="Open navigation"
            >
              <Menu size={19} />
            </button>

            <Link href="/" className="focus-ring flex shrink-0 items-center gap-2.5 rounded-lg" aria-label="Vantick home">
              <BrandMark size={30} />
              <span className="hidden text-[19px] font-semibold tracking-tight text-ink sm:inline">Vantick</span>
            </Link>

            <nav className="hidden min-w-0 flex-1 items-center gap-0.5 overflow-x-auto px-1 lg:flex [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" aria-label="Primary">
              {primaryNav.map((item) => {
                const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    title={item.description}
                    className={cls(
                      "focus-ring h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-[13.5px] transition-colors",
                      CORE_HREFS.has(item.href) ? "inline-flex" : "hidden xl:inline-flex",
                      active ? "bg-surface-2 font-medium text-ink" : "text-muted hover:bg-surface-2/70 hover:text-ink",
                    )}
                  >
                    {item.label}
                    {item.href === "/alerts" && alertsCount > 0 ? (
                      <span className="rounded-full bg-down/10 px-1.5 text-[10px] font-semibold leading-4 text-down">{alertsCount}</span>
                    ) : null}
                  </Link>
                );
              })}
            </nav>

            <div className="ml-auto flex shrink-0 items-center gap-1">
              <button
                onClick={() => setPaletteOpen(true)}
                className="focus-ring hidden h-10 w-[220px] items-center gap-2 rounded-full border border-line bg-surface px-3.5 text-[13px] text-faint transition hover:border-line-strong hover:text-muted 2xl:flex"
                aria-label="Open command palette"
              >
                <Search size={14} />
                <span>Search symbols, pages…</span>
                <span className="ml-auto">
                  <Kbd>Ctrl K</Kbd>
                </span>
              </button>
              <button
                onClick={() => setPaletteOpen(true)}
                className="focus-ring rounded-full p-2 text-muted transition hover:bg-surface-2 hover:text-ink 2xl:hidden"
                aria-label="Search symbols and pages"
              >
                <Search size={18} />
              </button>

              <Link
                href="/alerts"
                className="focus-ring relative rounded-full p-2 text-muted transition hover:bg-surface-2 hover:text-ink"
                aria-label={`Alerts${alertsCount ? `, ${alertsCount} triggered in the last 24 hours` : ""}`}
                title="Alerts"
              >
                <BellRing size={18} />
                {alertsCount > 0 ? (
                  <span className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-down px-1 text-[9px] font-bold leading-none text-accent-ink">
                    {alertsCount > 9 ? "9+" : alertsCount}
                  </span>
                ) : null}
              </Link>

              <button
                onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
                className="focus-ring rounded-full p-2 text-muted transition hover:bg-surface-2 hover:text-ink"
                aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
                title={theme === "dark" ? "Light theme" : "Dark theme"}
              >
                {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
              </button>

              <div className="hidden 2xl:block">
                <SyncBadge />
              </div>

              <div className="mx-1 hidden h-5 w-px bg-line sm:block" />
              <UserMenu />
            </div>
          </div>

          <nav className="flex gap-1 overflow-x-auto border-t border-line px-4 py-2 lg:hidden" aria-label="Workspace pages">
            {primaryNav.map((item) => {
              const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cls(
                    "shrink-0 rounded-full px-3 py-1.5 text-[13px] transition",
                    active ? "bg-surface-2 text-ink" : "text-muted hover:bg-surface-2 hover:text-ink",
                  )}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </header>
      </div>

      <main className="mx-auto w-full max-w-[1560px] flex-1 px-4 py-7 sm:px-6 lg:px-7">{children}</main>

      {/* Mobile drawer */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-black/45 backdrop-blur-sm" onClick={() => setMobileOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-[min(86vw,290px)] border-r border-line bg-surface shadow-2xl animate-fade-up">
            <button
              onClick={() => setMobileOpen(false)}
              className="focus-ring absolute right-3 top-3 z-10 rounded-full p-1.5 text-muted hover:bg-surface-2 hover:text-ink"
              aria-label="Close navigation"
            >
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
