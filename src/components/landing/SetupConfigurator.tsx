"use client";

import { useId, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  ChartCandlestick,
  Check,
  Clock,
  Cloud,
  Columns2,
  FlaskConical,
  LayoutGrid,
  NotebookPen,
  Radar,
  Square,
  Waves,
  Zap,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { SectionHeading } from "@/components/landing/SectionHeading";

type Mode = "local" | "cloud";
type Feed = "crypto" | "macro" | "sample";
type Layout = "one" | "two" | "four";
type Surface = "charts" | "scanner" | "journal";

interface Choice<T extends string> {
  value: T;
  title: string;
  subtitle: string;
  icon: LucideIcon;
  /** Extra label used in the summary rows. */
  summary?: string;
}

const MODES: Choice<Mode>[] = [
  { value: "local", title: "Local workspace", subtitle: "Instant, no account", icon: Zap, summary: "Local (this browser)" },
  { value: "cloud", title: "Cloud account", subtitle: "Synced across devices", icon: Cloud, summary: "Cloud (Supabase sync)" },
];

const FEEDS: Choice<Feed>[] = [
  { value: "crypto", title: "Crypto live", subtitle: "Binance spot", icon: Waves, summary: "Binance spot · live" },
  { value: "macro", title: "Delayed macro", subtitle: "Yahoo, labelled delayed", icon: Clock, summary: "Yahoo Finance · delayed" },
  { value: "sample", title: "Sample data", subtitle: "Local generator", icon: FlaskConical, summary: "Local generator · sample" },
];

const LAYOUTS: Choice<Layout>[] = [
  { value: "one", title: "Single chart", subtitle: "One full-width panel", icon: Square, summary: "1 chart" },
  { value: "two", title: "Two charts", subtitle: "Side by side", icon: Columns2, summary: "2 charts" },
  { value: "four", title: "Four charts", subtitle: "2 × 2 grid", icon: LayoutGrid, summary: "4 charts" },
];

const SURFACES: Array<Choice<Surface> & { href: string }> = [
  { value: "charts", title: "Charts", subtitle: "Open a symbol immediately", icon: ChartCandlestick, summary: "Charts", href: "/charts" },
  { value: "scanner", title: "Scanner", subtitle: "Start from ranked setups", icon: Radar, summary: "Scanner", href: "/scanner" },
  { value: "journal", title: "Journal", subtitle: "Start from your trade log", icon: NotebookPen, summary: "Journal", href: "/journal" },
];

function cx(...parts: Array<string | false | undefined>) {
  return parts.filter(Boolean).join(" ");
}

function OptionGroup<T extends string>({
  label,
  hint,
  value,
  options,
  onChange,
  columns = 3,
}: {
  label: string;
  hint: string;
  value: T;
  options: Choice<T>[];
  onChange: (next: T) => void;
  columns?: 2 | 3;
}) {
  const labelId = useId();
  return (
    <div className="border-t border-line pt-6" role="group" aria-labelledby={labelId}>
      <p id={labelId} className="text-[17px] font-medium tracking-[-0.01em] text-ink">
        {label}
      </p>
      <p className="mt-1 text-[13.5px] leading-relaxed text-muted">{hint}</p>
      <div className={cx("mt-4 grid gap-2.5 sm:grid-cols-2", columns === 3 && "lg:grid-cols-3")}>
        {options.map((option) => {
          const active = option.value === value;
          const Icon = option.icon;
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(option.value)}
              className={cx(
                "focus-ring flex items-center gap-3 rounded-[14px] border px-4 py-3.5 text-left transition",
                active
                  ? "border-accent bg-accent text-accent-ink shadow-[0_12px_40px_-18px_var(--c-accent)]"
                  : "border-line bg-surface-2/50 text-ink hover:border-line-strong hover:bg-surface-2",
              )}
            >
              <span
                className={cx(
                  "flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border",
                  active ? "border-accent-ink/25 bg-accent-ink/15" : "border-line bg-surface text-info",
                )}
              >
                <Icon size={16} aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block text-[14px] font-medium leading-tight">{option.title}</span>
                <span className={cx("mt-0.5 block text-[12px] leading-snug", active ? "text-accent-ink/80" : "text-faint")}>
                  {option.subtitle}
                </span>
              </span>
              {active ? <Check size={16} className="ml-auto shrink-0" aria-hidden="true" /> : null}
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

  const modeChoice = MODES.find((m) => m.value === mode)!;
  const feedChoice = FEEDS.find((f) => f.value === feed)!;
  const layoutChoice = LAYOUTS.find((l) => l.value === layout)!;
  const surfaceChoice = SURFACES.find((s) => s.value === surface)!;
  const href = mode === "cloud" ? "/signup" : surfaceChoice.href;

  const rows = [
    { label: "Workspace", value: modeChoice.summary },
    { label: "Data", value: feedChoice.summary },
    { label: "Default layout", value: layoutChoice.summary },
    { label: "Start on", value: surfaceChoice.summary },
  ];

  return (
    <section id="setup" className="scroll-mt-24 border-y border-line bg-bg-soft">
      <div className="mx-auto w-full max-w-[1240px] px-5 py-20 sm:px-6 lg:py-28">
        <SectionHeading
          eyebrow="Set up"
          title="Build your workspace"
          accent="in four choices"
          description="Pick how Vantick should start up for you. Nothing is billed and nothing is locked in — you can change every one of these later in settings."
        />

        <div className="mt-12 grid gap-5 lg:grid-cols-[1.6fr_1fr] lg:items-start">
          <div className="rounded-[22px] border border-line bg-surface p-6 sm:p-8">
            <ol className="flex items-center gap-4 border-b border-line pb-6">
              <li className="flex items-center gap-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent text-[13px] font-semibold text-accent-ink">
                  1
                </span>
                <span className="flex flex-col leading-tight">
                  <span className="text-[11.5px] text-muted">Step 1</span>
                  <span className="text-[13.5px] font-medium text-ink">Set up</span>
                </span>
              </li>
              <li className="h-px flex-1 bg-line-strong" aria-hidden="true" />
              <li className="flex items-center gap-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-line-strong text-[13px] font-semibold text-muted">
                  2
                </span>
                <span className="flex flex-col leading-tight">
                  <span className="text-[11.5px] text-muted">Step 2</span>
                  <span className="text-[13.5px] font-medium text-muted">Open it</span>
                </span>
              </li>
            </ol>

            <div className="mt-7 space-y-7">
              <OptionGroup
                label="Workspace"
                hint="Run everything in this browser with no account, or connect a Supabase account for sync."
                value={mode}
                options={MODES}
                onChange={setMode}
                columns={2}
              />
              <OptionGroup
                label="Market data"
                hint="Choose which feed loads first. Every chart and quote is badged with the feed it came from."
                value={feed}
                options={FEEDS}
                onChange={setFeed}
              />
              <OptionGroup
                label="Default layout"
                hint="How many chart panels open when you launch the workspace."
                value={layout}
                options={LAYOUTS}
                onChange={setLayout}
              />
              <OptionGroup
                label="Start on"
                hint="The first surface you land on after setup."
                value={surface}
                options={SURFACES}
                onChange={setSurface}
              />
            </div>
          </div>

          <aside className="rounded-[22px] border border-line bg-surface p-6 sm:p-7 lg:sticky lg:top-24">
            <h3 className="text-[19px] font-medium tracking-[-0.015em] text-ink">Your setup</h3>
            <p className="mt-1 text-[13px] text-muted">A summary of the choices on the left.</p>

            <dl className="mt-5 border-t border-line">
              {rows.map((row) => (
                <div key={row.label} className="flex items-start justify-between gap-4 border-b border-line py-3 text-[13.5px]">
                  <dt className="text-faint">{row.label}</dt>
                  <dd className="text-right font-medium text-ink">{row.value}</dd>
                </div>
              ))}
            </dl>

            <div className="mt-5 flex items-center justify-between gap-3 rounded-[14px] bg-ink px-4 py-3.5">
              <div>
                <p className="text-[13px] font-medium text-bg">Total due</p>
                <p className="text-[11.5px] text-bg/65">No card required</p>
              </div>
              <p className="text-[30px] font-medium leading-none tracking-[-0.03em] text-accent tabular">$0</p>
            </div>

            <Link
              href={href}
              className="focus-ring mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-accent text-[15px] font-medium text-accent-ink transition hover:bg-accent-strong"
            >
              {mode === "cloud" ? "Create a cloud account" : `Open ${surfaceChoice.title.toLowerCase()}`}
              <ArrowUpRight size={16} aria-hidden="true" />
            </Link>

            <p className="mt-3 text-center text-[12px] leading-relaxed text-faint">
              {mode === "cloud"
                ? "Email sign-up only. Each user’s rows are protected with row-level security."
                : "Local mode keeps layouts, drawings and journals in this browser."}
              {feed === "sample" ? " Sample data is synthetic and clearly labelled." : ""}
            </p>
          </aside>
        </div>
      </div>
    </section>
  );
}
