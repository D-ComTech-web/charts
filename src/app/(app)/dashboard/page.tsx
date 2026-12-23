"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  ArrowUpRight,
  BellRing,
  Bot,
  Brain,
  ChartCandlestick,
  CheckCircle2,
  Circle,
  Cloud,
  FlaskConical,
  Gauge,
  LayoutDashboard,
  NotebookPen,
  Radar,
  Sparkles,
  Star,
  TriangleAlert,
} from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { Badge, Callout, Card, CardHeader, EmptyState, PageHeader, Skeleton, StatCard, StatusPill } from "@/components/ui";
import { fetchAiStatus } from "@/lib/client/api";
import { useQuotes } from "@/lib/client/queries";
import { cls, fmtCompact, fmtDateTime, fmtMoney, fmtPct, fmtPrice, toLocalDateKey } from "@/lib/format";
import { instrumentLabel, instrumentsForProvider } from "@/lib/market/instruments";
import { computeMetrics } from "@/lib/performance";
import { isSupabaseConfigured } from "@/lib/cloud/supabase";
import { providerInfo, statusLabel, type ProviderId } from "@/lib/types";
import { useAlerts } from "@/store/alerts";
import { useJournal } from "@/store/journal";
import { usePreferences } from "@/store/preferences";
import { useWatchlist } from "@/store/watchlist";

function greeting(): string {
  const h = new Date().getHours();
  if (h < 5) return "Working late";
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}

const LINKS = [
  { href: "/charts", label: "Chart terminal", desc: "Multi-chart workspace, drawings & replay", icon: ChartCandlestick },
  { href: "/scanner", label: "Structure scanner", desc: "Rank markets with a deterministic checklist", icon: Radar },
  { href: "/intelligence", label: "Intelligence report", desc: "Structure, MTF alignment and key levels", icon: Brain },
  { href: "/alerts", label: "Alert rules", desc: "Price, RSI and structure alerts", icon: BellRing },
  { href: "/journal", label: "Trade journal", desc: "Log setups, screenshots and reviews", icon: NotebookPen },
  { href: "/backtesting", label: "Backtesting lab", desc: "Simulate rules on historical candles", icon: FlaskConical },
];

export default function DashboardPage() {
  const { configured, user, displayName } = useAuth();
  const prefs = usePreferences();
  const lists = useWatchlist((s) => s.lists);
  const activeListId = useWatchlist((s) => s.activeListId);
  const trades = useJournal((s) => s.trades);
  const alerts = useAlerts((s) => s.alerts);
  const events = useAlerts((s) => s.events);

  const [provider, setProvider] = useState<ProviderId>(prefs.defaultProvider);

  const activeList = lists.find((l) => l.id === activeListId) ?? lists[0];
  const watchSymbols = useMemo(() => {
    const fromList = (activeList?.items ?? []).filter((i) => i.provider === provider).map((i) => i.symbol);
    if (fromList.length > 0) return fromList.slice(0, 10);
    const defaults = instrumentsForProvider(provider).map((i) => i.symbol);
    return defaults.includes(prefs.defaultSymbol) ? [prefs.defaultSymbol, ...defaults.filter((s) => s !== prefs.defaultSymbol)].slice(0, 8) : defaults.slice(0, 8);
  }, [activeList, provider, prefs.defaultSymbol]);

  const quotes = useQuotes(provider, watchSymbols, prefs.quotesPollMs, watchSymbols.length > 0);
  const quoteMap = useMemo(() => new Map((quotes.data?.quotes ?? []).map((q) => [q.symbol, q])), [quotes.data]);
  const providerMeta = providerInfo(provider);

  const ai = useQuery({ queryKey: ["ai-status"], queryFn: ({ signal }) => fetchAiStatus(signal), staleTime: 120_000, retry: 0 });
  const metrics = useMemo(() => computeMetrics(trades), [trades]);
  const activeAlerts = alerts.filter((a) => a.active).length;
  const today = toLocalDateKey(new Date());
  const triggeredToday = events.filter((e) => toLocalDateKey(e.triggeredAt) === today).length;
  const watchedTotal = lists.reduce((s, l) => s + l.items.length, 0);

  const checklist = [
    {
      label: "Market data adapters",
      ok: !quotes.isError,
      pending: quotes.isPending,
      detail: quotes.isError ? "Quote request failed — market data may be unreachable from this network." : "Binance live and Yahoo delayed adapters are served through /api/market/*.",
      href: "/charts",
      cta: "Open charts",
    },
    {
      label: "AI analyst (Groq)",
      ok: ai.data?.configured === true,
      pending: ai.isPending,
      detail: ai.data?.configured
        ? `Key detected on the server · model ${ai.data.model}.`
        : ai.isError
          ? "Could not read AI status from the server."
          : "GROQ_API_KEY is not set. Deterministic insights still work everywhere; add the key to .env.local to enable streaming AI.",
      href: "/assistant",
      cta: "Open assistant",
    },
    {
      label: "Accounts & cloud sync",
      ok: configured && Boolean(user),
      pending: false,
      detail: !configured
        ? "Supabase env vars are absent. Everything is saved in this browser (local mode)."
        : user
          ? `Signed in as ${user.email ?? displayName}. Workspace data syncs to Supabase.`
          : "Supabase is configured. Sign in to sync watchlists, journal, alerts and layouts.",
      href: user ? "/profile" : "/login",
      cta: user ? "Account" : "Sign in",
    },
    {
      label: "Alert monitor",
      ok: true,
      pending: false,
      detail: activeAlerts > 0 ? `${activeAlerts} active rule${activeAlerts === 1 ? "" : "s"} checked every 30s while the app is open.` : "No active rules yet. The monitor runs every 30s while the app is open.",
      href: "/alerts",
      cta: "Manage alerts",
    },
  ];

  return (
    <div>
      <PageHeader
        eyebrow="Workspace overview"
        title={`${greeting()}, ${user ? displayName : "Trader"}`}
        description="One screen for market pulse, deterministic structure, journal performance and your AI research desk. All readings are technical analysis for education — not financial advice."
        actions={
          <>
            <Link href="/charts" className="focus-ring inline-flex h-9 items-center gap-2 rounded-lg border border-line bg-surface-2 px-3.5 text-sm font-medium text-ink transition hover:bg-surface-3">
              <ChartCandlestick size={15} /> Open charts
            </Link>
            <Link href="/assistant" className="focus-ring inline-flex h-9 items-center gap-2 rounded-lg bg-accent px-3.5 text-sm font-semibold text-accent-ink shadow-sm transition hover:bg-accent-strong">
              <Sparkles size={15} /> Ask the AI analyst
            </Link>
          </>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Journal net P&L (closed)"
          value={fmtMoney(metrics.netPnl, 2, true)}
          tone={metrics.closedTrades === 0 ? "neutral" : metrics.netPnl > 0 ? "up" : metrics.netPnl < 0 ? "down" : "neutral"}
          icon={<Gauge size={16} />}
          sub={
            metrics.closedTrades === 0
              ? "No closed trades logged yet"
              : `${metrics.closedTrades} closed · win rate ${metrics.winRate !== null ? `${metrics.winRate.toFixed(1)}%` : "—"} · PF ${metrics.profitFactor !== null ? metrics.profitFactor.toFixed(2) : "∞"}`
          }
        />
        <StatCard
          label="Active alerts"
          value={activeAlerts}
          icon={<BellRing size={16} />}
          sub={`${triggeredToday} triggered today · ${events.length} events stored`}
        />
        <StatCard
          label="Watchlist coverage"
          value={watchedTotal}
          icon={<Star size={16} />}
          sub={`${lists.length} list${lists.length === 1 ? "" : "s"} · ${activeList ? `active: ${activeList.name}` : "no list yet"}`}
        />
        <StatCard
          label="AI analyst"
          value={ai.isPending ? "…" : ai.data?.configured ? "Connected" : "Not configured"}
          tone={ai.data?.configured ? "accent" : "warn"}
          icon={<Bot size={16} />}
          sub={ai.data?.configured ? `Groq · ${ai.data.model}` : "Add GROQ_API_KEY on the server to enable"}
        />
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        {/* Left column ------------------------------------------------------ */}
        <div className="space-y-4 xl:col-span-2">
          <Card>
            <CardHeader
              title="Markets at a glance"
              subtitle={`Quotes from ${providerMeta.label} · ${providerMeta.note}`}
              icon={<Activity size={16} />}
              action={
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <div className="inline-flex items-center gap-0.5 rounded-lg border border-line bg-surface-2 p-0.5">
                    {(["binance", "yahoo", "demo"] as ProviderId[]).map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setProvider(p)}
                        className={cls(
                          "focus-ring rounded-md px-2 py-1 text-[11px] font-semibold transition",
                          provider === p ? "bg-surface text-ink shadow-sm ring-1 ring-line" : "text-muted hover:text-ink",
                        )}
                      >
                        {p === "binance" ? "Crypto" : p === "yahoo" ? "Macro & stocks" : "Sample"}
                      </button>
                    ))}
                  </div>
                  <StatusPill status={quotes.data?.status ?? providerMeta.status} />
                </div>
              }
            />
            {quotes.isError ? (
              <div className="p-4">
                <Callout tone="warn" title="Quotes could not be loaded" icon={<TriangleAlert size={15} />}>
                  {quotes.error instanceof Error ? quotes.error.message : "The quote request failed."}{" "}
                  <button type="button" onClick={() => void quotes.refetch()} className="font-semibold text-accent underline-offset-2 hover:underline">
                    Retry
                  </button>
                </Callout>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[520px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-line text-[11px] uppercase tracking-wide text-faint">
                      <th className="px-4 py-2.5 font-medium sm:px-5">Instrument</th>
                      <th className="px-3 py-2.5 text-right font-medium">Last price</th>
                      <th className="px-3 py-2.5 text-right font-medium">24h change</th>
                      <th className="hidden px-3 py-2.5 text-right font-medium md:table-cell">24h range</th>
                      <th className="hidden px-3 py-2.5 text-right font-medium lg:table-cell">Volume</th>
                      <th className="px-4 py-2.5 text-right font-medium sm:px-5">Open</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {watchSymbols.map((symbol) => {
                      const q = quoteMap.get(symbol);
                      const loading = quotes.isPending;
                      const up = q ? q.changePercent >= 0 : true;
                      return (
                        <tr key={symbol} className="transition-colors hover:bg-surface-2/60">
                          <td className="px-4 py-2.5 sm:px-5">
                            <div className="flex items-center gap-2.5">
                              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-line bg-surface-2 text-[10px] font-bold text-accent">
                                {instrumentLabel(provider, symbol).slice(0, 4).toUpperCase()}
                              </span>
                              <div className="min-w-0">
                                <p className="truncate text-sm font-semibold text-ink">{instrumentLabel(provider, symbol)}</p>
                                <p className="truncate text-[10.5px] text-faint">{symbol}</p>
                              </div>
                            </div>
                          </td>
                          <td className="tabular px-3 py-2.5 text-right font-medium text-ink">
                            {loading ? <Skeleton className="ml-auto h-4 w-20" /> : q ? fmtPrice(q.price) : <span className="text-faint">—</span>}
                          </td>
                          <td className="px-3 py-2.5 text-right">
                            {loading ? (
                              <Skeleton className="ml-auto h-4 w-14" />
                            ) : q ? (
                              <span className={cls("tabular inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-xs font-semibold", up ? "bg-up/10 text-up" : "bg-down/10 text-down")}>
                                {fmtPct(q.changePercent)}
                              </span>
                            ) : (
                              <span className="text-faint">—</span>
                            )}
                          </td>
                          <td className="tabular hidden px-3 py-2.5 text-right text-xs text-muted md:table-cell">
                            {q?.low !== undefined && q?.high !== undefined ? `${fmtPrice(q.low)} – ${fmtPrice(q.high)}` : "—"}
                          </td>
                          <td className="tabular hidden px-3 py-2.5 text-right text-xs text-muted lg:table-cell">{q?.volume !== undefined ? fmtCompact(q.volume, prefs.compactNumbers) : "—"}</td>
                          <td className="px-4 py-2.5 text-right sm:px-5">
                            <div className="flex items-center justify-end gap-1">
                              <Link
                                href={`/charts?provider=${provider}&symbol=${encodeURIComponent(symbol)}&timeframe=${prefs.defaultTimeframe}`}
                                className="focus-ring inline-flex items-center gap-1 rounded-lg border border-line bg-surface-2 px-2 py-1 text-[11px] font-medium text-ink transition hover:border-accent/40 hover:text-accent"
                                title="Open in chart terminal"
                              >
                                Chart <ArrowUpRight size={12} />
                              </Link>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-2.5 text-[11px] text-faint sm:px-5">
              <span>
                Showing {watchSymbols.length} symbol{watchSymbols.length === 1 ? "" : "s"} · source: {quotes.data?.source ?? providerMeta.label} ·{" "}
                {quotes.data?.fetchedAt ? `updated ${fmtDateTime(quotes.data.fetchedAt)}` : "waiting for first quote"}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className={cls("h-1.5 w-1.5 rounded-full", providerMeta.status === "live" ? "bg-up animate-dot" : providerMeta.status === "delayed" ? "bg-warn" : "bg-purple")} />
                {statusLabel(providerMeta.status)} data
              </span>
            </div>
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader
                title="Recent alert activity"
                subtitle="Edge-triggered notifications from your rules"
                icon={<BellRing size={16} />}
                action={
                  <Link href="/alerts" className="focus-ring rounded-md px-2 py-1 text-xs font-medium text-accent hover:bg-accent/10">
                    All alerts
                  </Link>
                }
              />
              {events.length === 0 ? (
                <EmptyState
                  icon={<BellRing size={18} />}
                  title="No alerts have fired yet"
                  description="Create price, indicator or structure alerts and the monitor will watch them while the workspace is open."
                  action={
                    <Link href="/alerts?new=1" className="focus-ring inline-flex h-8 items-center gap-1.5 rounded-lg bg-accent px-3 text-xs font-semibold text-accent-ink hover:bg-accent-strong">
                      Create alert
                    </Link>
                  }
                  className="py-8"
                />
              ) : (
                <ul className="divide-y divide-line">
                  {events.slice(0, 5).map((e) => (
                    <li key={e.id} className="flex items-start gap-3 px-4 py-2.5 sm:px-5">
                      <span className="mt-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-warn/30 bg-warn/10 text-warn">
                        <BellRing size={12} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="flex flex-wrap items-center gap-x-2 text-xs">
                          <span className="font-semibold text-ink">{e.alertName}</span>
                          <Badge tone="neutral">{instrumentLabel(e.provider, e.symbol)}</Badge>
                          <span className="text-faint">{fmtDateTime(e.triggeredAt)}</span>
                        </p>
                        <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-muted">{e.message}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card>
              <CardHeader
                title="Latest journal entries"
                subtitle="Closed results and open risk from your log"
                icon={<NotebookPen size={16} />}
                action={
                  <Link href="/journal" className="focus-ring rounded-md px-2 py-1 text-xs font-medium text-accent hover:bg-accent/10">
                    Open journal
                  </Link>
                }
              />
              {trades.length === 0 ? (
                <EmptyState
                  icon={<NotebookPen size={18} />}
                  title="Your journal is empty"
                  description="Log entries with setup, risk, screenshots and notes. Performance analytics build automatically from closed trades."
                  action={
                    <Link href="/journal?new=1" className="focus-ring inline-flex h-8 items-center gap-1.5 rounded-lg bg-accent px-3 text-xs font-semibold text-accent-ink hover:bg-accent-strong">
                      Log a trade
                    </Link>
                  }
                  className="py-8"
                />
              ) : (
                <ul className="divide-y divide-line">
                  {trades.slice(0, 5).map((t) => {
                    const pnl = t.status === "closed" && typeof t.pnl === "number" ? t.pnl : null;
                    return (
                      <li key={t.id} className="flex items-center justify-between gap-3 px-4 py-2.5 sm:px-5">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <Badge tone={t.direction === "long" ? "up" : "down"}>{t.direction === "long" ? "Long" : "Short"}</Badge>
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-ink">{t.symbol}</p>
                            <p className="truncate text-[10.5px] text-faint">
                              {t.status === "open" ? "Open" : "Closed"} · {t.setup || "No setup tagged"} · {fmtDateTime(t.closedAt ?? t.openedAt)}
                            </p>
                          </div>
                        </div>
                        <span className={cls("tabular shrink-0 text-xs font-semibold", pnl === null ? "text-muted" : pnl >= 0 ? "text-up" : "text-down")}>
                          {pnl !== null ? fmtMoney(pnl, 2, true) : fmtPrice(t.entryPrice)}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>
          </div>
        </div>

        {/* Right column ----------------------------------------------------- */}
        <div className="space-y-4">
          <Card>
            <CardHeader title="Workspace readiness" subtitle="What is connected in this environment" icon={<CheckCircle2 size={16} />} />
            <ul className="divide-y divide-line">
              {checklist.map((item) => (
                <li key={item.label} className="px-4 py-3 sm:px-5">
                  <div className="flex items-start gap-2.5">
                    {item.pending ? (
                      <Circle size={16} className="mt-0.5 shrink-0 animate-pulse text-faint" />
                    ) : item.ok ? (
                      <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-up" />
                    ) : (
                      <Circle size={16} className="mt-0.5 shrink-0 text-faint" />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-ink">{item.label}</p>
                        {item.pending ? <Badge tone="neutral">Checking</Badge> : item.ok ? <Badge tone="up">Ready</Badge> : <Badge tone="warn">Setup</Badge>}
                      </div>
                      <p className="mt-1 text-[11px] leading-relaxed text-muted">{item.detail}</p>
                      <Link href={item.href} className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-accent hover:underline">
                        {item.cta} <ArrowUpRight size={11} />
                      </Link>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </Card>

          <Card>
            <CardHeader title="Jump back in" subtitle="Shortcuts into the trading workflow" icon={<LayoutDashboard size={16} />} />
            <div className="grid gap-1.5 p-3 sm:grid-cols-2 xl:grid-cols-1">
              {LINKS.map((l) => (
                <Link
                  key={l.href}
                  href={l.href}
                  className="focus-ring group flex items-center gap-3 rounded-xl border border-transparent px-2.5 py-2 transition hover:border-line hover:bg-surface-2"
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line bg-surface-2 text-muted transition group-hover:border-accent/30 group-hover:text-accent">
                    <l.icon size={15} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs font-semibold text-ink">{l.label}</span>
                    <span className="block truncate text-[11px] text-muted">{l.desc}</span>
                  </span>
                  <ArrowUpRight size={14} className="shrink-0 text-faint transition group-hover:text-accent" />
                </Link>
              ))}
            </div>
          </Card>

          {!configured ? (
            <Callout tone="neutral" title="Local mode" icon={<Cloud size={15} />}>
              Accounts and cloud sync are optional. Your watchlists, journal, drawings, alerts and AI chats are saved in this browser. See{" "}
              <Link href="/settings" className="font-medium text-accent hover:underline">
                Settings
              </Link>{" "}
              for backup export/import and{" "}
              <Link href="/profile" className="font-medium text-accent hover:underline">
                Profile
              </Link>{" "}
              for account setup.
            </Callout>
          ) : null}

          <p className="px-1 text-[11px] leading-relaxed text-faint">
            Vantick is an analysis and journaling workspace. It does not place orders or connect to a broker. Nothing here is financial advice.
          </p>
        </div>
      </div>
    </div>
  );
}
