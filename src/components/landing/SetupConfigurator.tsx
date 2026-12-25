"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowUpRight,
  BellRing,
  ChartCandlestick,
  Clock,
  Cloud,
  Columns2,
  FlaskConical,
  Info,
  LayoutGrid,
  NotebookPen,
  PenTool,
  Play,
  Radar,
  Sparkles,
  Square,
  Waves,
  Zap,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { SectionHeading } from "@/components/landing/SectionHeading";
import { ALERT_CONDITIONS } from "@/lib/alerts";
import { INDICATOR_DEFS } from "@/lib/indicators";
import { INSTRUMENTS } from "@/lib/market/instruments";
import { TIMEFRAMES } from "@/lib/types";

type Mode = "local" | "cloud";
type Feed = "crypto" | "macro" | "sample";
type Layout = "one" | "two" | "four";
type Surface = "charts" | "scanner" | "journal";

interface Choice<T extends string> {
  value: T;
  title: string;
  subtitle: string;
  icon: LucideIcon;
  summary: string;
  badge?: string;
}

const MODES: Choice<Mode>[] = [
  {
    value: "local",
    title: "Local workspace",
    subtitle: "No account needed — instant",
    icon: Zap,
    summary: "Local (this browser)",
    badge: "Instant",
  },
  {
    value: "cloud",
    title: "Cloud account",
    subtitle: "Synced across your devices",
    icon: Cloud,
    summary: "Cloud (Supabase sync)",
    badge: "Optional",
  },
];

const FEEDS: Choice<Feed>[] = [
  { value: "crypto", title: "Crypto", subtitle: "Binance spot", icon: Waves, summary: "Crypto live · Binance" },
  { value: "macro", title: "Macro", subtitle: "Yahoo, delayed", icon: Clock, summary: "Macro delayed · Yahoo" },
  { value: "sample", title: "Sample", subtitle: "Local generator", icon: FlaskConical, summary: "Sample · local generator" },
];

const LAYOUTS: Choice<Layout>[] = [
  { value: "one", title: "Single", subtitle: "One panel", icon: Square, summary: "1 chart" },
  { value: "two", title: "Two", subtitle: "Side by side", icon: Columns2, summary: "2 charts" },
  { value: "four", title: "Four", subtitle: "2 × 2 grid", icon: LayoutGrid, summary: "4 charts" },
];

const SURFACES: Array<Choice<Surface> & { href: string }> = [
  {
    value: "charts",
    title: "Charts",
    subtitle: "Open a symbol immediately",
    icon: ChartCandlestick,
    summary: "Charts",
    href: "/charts",
  },
  {
    value: "scanner",
    title: "Scanner",
    subtitle: "Start from ranked setups",
    icon: Radar,
    summary: "Scanner",
    href: "/scanner",
  },
  {
    value: "journal",
    title: "Journal",
    subtitle: "Start from your trade log",
    icon: NotebookPen,
    summary: "Journal",
    href: "/journal",
  },
];

interface Preset {
  id: string;
  name: string;
  meta: string;
  feed: Feed;
  layout: Layout;
  surface: Surface;
  popular?: boolean;
}

const PRESETS: Preset[] = [
  { id: "scalper", name: "Scalper", meta: "5m · 1 chart", feed: "crypto", layout: "one", surface: "charts" },
  { id: "intraday", name: "Intraday", meta: "15m · 2 charts", feed: "crypto", layout: "two", surface: "charts" },
  { id: "swing", name: "Swing", meta: "4H · 2 charts", feed: "macro", layout: "two", surface: "charts", popular: true },
  { id: "position", name: "Position", meta: "1D · 1 chart", feed: "macro", layout: "one", surface: "charts" },
  { id: "scan", name: "Scan", meta: "Scanner first", feed: "crypto", layout: "four", surface: "scanner" },
  { id: "review", name: "Review", meta: "Journal first", feed: "crypto", layout: "two", surface: "journal" },
];

const DETAIL_ROWS: Array<{ icon: LucideIcon; label: string; value: string; accent?: boolean }> = [
  { icon: PenTool, label: "Drawing tools", value: "Full toolkit" },
  { icon: Activity, label: "Indicators", value: String(INDICATOR_DEFS.length) },
  { icon: BellRing, label: "Alert conditions", value: String(ALERT_CONDITIONS.length) },
  { icon: ChartCandlestick, label: "Instruments", value: String(INSTRUMENTS.length) },
  { icon: Play, label: "Bar replay", value: "Included" },
  { icon: FlaskConical, label: "Backtesting", value: "Included" },
  { icon: Sparkles, label: "AI assistant", value: "Chart-aware", accent: true },
];

function cx(...parts: Array<string | false | undefined>) {
  return parts.filter(Boolean).join(" ");
}

function PillRow<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (next: T) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-line py-2.5 last:border-b-0">
      <span className="flex items-center gap-2 text-[13px] text-muted">
        <Info size={13} className="shrink-0 text-faint" aria-hidden="true" />
        {label}
      </span>
      <div className="flex rounded-full border border-line bg-surface p-0.5" role="group" aria-label={label}>
        {options.map((option) => {
          const active = option.value === value;
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(option.value)}
              className={cx(
                "focus-ring rounded-full px-2.5 py-1 text-[12px] font-medium transition sm:px-3",
                active ? "bg-accent text-accent-ink" : "text-muted hover:text-ink",
              )}
            >
              {option.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function SetupConfigurator() {
  const [mode, setMode] = useState<Mode>("local");
  const [feed, setFeed] = useState<Feed>("crypto");
  const [layout, setLayout] = useState<Layout>("two");
  const [surface, setSurface] = useState<Surface>("charts");

  const activePreset = PRESETS.find((p) => p.feed === feed && p.layout === layout && p.surface === surface);
  const modeChoice = MODES.find((m) => m.value === mode)!;
  const feedChoice = FEEDS.find((f) => f.value === feed)!;
  const layoutChoice = LAYOUTS.find((l) => l.value === layout)!;
  const surfaceChoice = SURFACES.find((s) => s.value === surface)!;
  const href = mode === "cloud" ? "/signup" : surfaceChoice.href;

  const summaryRows = [
    { label: "Workspace", value: modeChoice.summary },
    { label: "Market data", value: feedChoice.summary },
    { label: "Default layout", value: layoutChoice.summary },
    { label: "Start on", value: surfaceChoice.title },
  ];

  const accessRows: Array<{ label: string; value: string; good?: boolean }> = [
    { label: "Account", value: mode === "cloud" ? "Email + password" : "Not required" },
    { label: "Data saved", value: mode === "cloud" ? "Synced via Supabase" : "This browser" },
    { label: "Brokerage link", value: "None", good: true },
    { label: "Price", value: "Free", good: true },
  ];

  return (
    <section id="setup" className="scroll-mt-32 border-t border-line">
      <div className="mx-auto w-full max-w-[1240px] px-5 py-20 sm:px-6 lg:py-28">
        <SectionHeading
          title="Choose your"
          accent="workspace"
          description="Pick a preset, fine-tune the details, then open it. Nothing is locked in — every choice can change later in settings."
        />

        <div className="mt-12">
          <div className="flex items-end justify-between gap-4">
            <p className="flex items-center gap-2 text-[13px] font-medium text-ink">
              <Info size={13} className="text-faint" aria-hidden="true" />
              Preset
              <span className="font-normal text-faint">— a starting point</span>
            </p>
            <p className="hidden text-[12px] text-faint sm:block" aria-live="polite">
              {activePreset ? `${activePreset.name} preset active` : "Custom setup"}
            </p>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-x-2.5 gap-y-4 sm:grid-cols-3 lg:grid-cols-6">
            {PRESETS.map((preset) => {
              const active = activePreset?.id === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setFeed(preset.feed);
                    setLayout(preset.layout);
                    setSurface(preset.surface);
                  }}
                  className={cx(
                    "focus-ring relative flex flex-col items-center rounded-[14px] border px-3 pb-3.5 pt-4 text-center transition",
                    active
                      ? "border-accent bg-accent/10 shadow-[0_10px_36px_-16px_var(--c-accent)]"
                      : "border-line bg-surface hover:border-line-strong hover:bg-surface-2",
                  )}
                >
                  {preset.popular ? (
                    <span className="absolute -top-2.5 left-1/2 -translate-x-1/2 rounded-full bg-accent px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.06em] text-accent-ink">
                      Popular
                    </span>
                  ) : null}
                  <span className={cx("text-[18px] font-semibold leading-tight tracking-[-0.02em]", active ? "text-ink" : "text-ink")}>
                    {preset.name}
                  </span>
                  <span className="mt-1 text-[11.5px] leading-none text-faint">{preset.meta}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-6 rounded-[26px] border border-line bg-surface p-3 sm:p-4">
          <div className="grid gap-2.5 sm:grid-cols-2" role="group" aria-label="Workspace mode">
            {MODES.map((option) => {
              const active = option.value === mode;
              const Icon = option.icon;
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setMode(option.value)}
                  className={cx(
                    "focus-ring relative flex flex-col items-center justify-center gap-0.5 rounded-[16px] border px-4 py-3.5 text-center transition",
                    active ? "border-accent bg-accent/10" : "border-line bg-bg-soft hover:border-line-strong",
                  )}
                >
                  <span className="flex items-center gap-2 text-[14.5px] font-medium text-ink">
                    <Icon size={15} className={active ? "text-info" : "text-faint"} aria-hidden="true" />
                    {option.title}
                  </span>
                  <span className="text-[12px] text-faint">{option.subtitle}</span>
                  {option.badge ? (
                    <span className="absolute right-3 top-1/2 hidden -translate-y-1/2 rounded-full border border-line bg-surface px-2 py-0.5 text-[10px] text-muted sm:block">
                      {option.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          <div className="mt-3 grid gap-3 lg:grid-cols-[1.06fr_1.1fr_0.92fr]">
            <div className="rounded-[18px] border border-line bg-bg-soft p-5">
              <h3 className="text-[15.5px] font-medium text-ink">Workspace rules</h3>
              <div className="mt-2">
                <PillRow
                  label="Market data"
                  value={feed}
                  options={FEEDS.map((f) => ({ value: f.value, label: f.title }))}
                  onChange={setFeed}
                />
                <PillRow
                  label="Chart layout"
                  value={layout}
                  options={LAYOUTS.map((l) => ({ value: l.value, label: l.title }))}
                  onChange={setLayout}
                />
                <PillRow
                  label="Start on"
                  value={surface}
                  options={SURFACES.map((s) => ({ value: s.value, label: s.title }))}
                  onChange={setSurface}
                />
              </div>

              <div className="mt-4 border-t border-line pt-4">
                <h4 className="text-[12px] font-semibold uppercase tracking-[0.12em] text-faint">Access</h4>
                <ul className="mt-2">
                  {accessRows.map((row) => (
                    <li
                      key={row.label}
                      className="flex items-center justify-between gap-3 border-b border-line py-2.5 text-[13px] last:border-b-0 last:pb-0"
                    >
                      <span className="text-muted">{row.label}</span>
                      <span className={row.good ? "font-medium text-up" : "font-medium text-ink"}>{row.value}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="rounded-[18px] border border-line bg-bg-soft p-5">
              <h3 className="text-[15.5px] font-medium text-ink">Workspace details</h3>

              <div className="mt-4 grid grid-cols-2 gap-2.5">
                <div className="rounded-[12px] border border-line bg-surface px-4 py-3 text-center">
                  <p className="text-[21px] font-semibold leading-none tracking-[-0.03em] text-ink tabular">
                    {TIMEFRAMES.length}
                  </p>
                  <p className="mt-1.5 text-[11px] text-faint">Timeframes</p>
                </div>
                <div className="rounded-[12px] border border-line bg-surface px-4 py-3 text-center">
                  <p className="text-[21px] font-semibold leading-none tracking-[-0.03em] text-ink tabular">8</p>
                  <p className="mt-1.5 text-[11px] text-faint">Chart types</p>
                </div>
              </div>

              <ul className="mt-4">
                {DETAIL_ROWS.map((row) => (
                  <li
                    key={row.label}
                    className="flex items-center justify-between gap-3 border-b border-line py-2.5 text-[13px] last:border-b-0 last:pb-0"
                  >
                    <span className="flex items-center gap-2 text-muted">
                      <row.icon size={13} className="shrink-0 text-faint" aria-hidden="true" />
                      {row.label}
                    </span>
                    <span className={cx("font-medium tabular", row.accent ? "text-info" : "text-ink")}>{row.value}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="flex flex-col rounded-[18px] border border-line bg-surface-2/60 p-5">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-[15.5px] font-medium text-ink">Your setup</h3>
                <span className="rounded-full border border-line bg-surface px-2.5 py-0.5 text-[11px] text-muted">
                  {mode === "cloud" ? "Cloud" : "Local"}
                </span>
              </div>

              <p className="mt-4 flex flex-wrap items-center gap-2">
                <span className="text-[58px] font-semibold leading-[0.8] tracking-[-0.055em] text-ink">$0</span>
                <span className="rounded-full bg-up/15 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-up">
                  Always free
                </span>
              </p>
              <p className="mt-3 text-[12.5px] leading-relaxed text-muted">No trial, no card, no brokerage link.</p>

              <dl className="mt-4 border-t border-line text-[12.5px]">
                {summaryRows.map((row) => (
                  <div key={row.label} className="flex items-start justify-between gap-3 border-b border-line py-2.5">
                    <dt className="text-faint">{row.label}</dt>
                    <dd className="text-right font-medium text-ink">{row.value}</dd>
                  </div>
                ))}
              </dl>

              <Link
                href={href}
                className="focus-ring mt-5 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-accent text-[15px] font-medium text-accent-ink transition hover:bg-accent-strong"
              >
                {mode === "cloud" ? "Create a cloud account" : `Open ${surfaceChoice.title.toLowerCase()}`}
                <ArrowUpRight size={16} aria-hidden="true" />
              </Link>

              <p className="mt-3 text-center text-[11.5px] leading-relaxed text-faint">
                {mode === "cloud"
                  ? "Email sign-up only. Each user’s rows are protected with row-level security."
                  : "Local mode keeps layouts, drawings and journals in this browser."}
              </p>

              <ul className="mt-auto flex flex-wrap justify-center gap-1.5 pt-4">
                {[mode === "cloud" ? "Email only" : "Works in browser", "No card", "Change anytime"].map((chip) => (
                  <li key={chip} className="rounded-full border border-line bg-surface px-2.5 py-1 text-[11px] text-muted">
                    {chip}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
