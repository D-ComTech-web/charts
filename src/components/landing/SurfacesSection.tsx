import Link from "next/link";
import { ArrowUpRight, BellRing, ChartCandlestick, Check, NotebookPen, Radar } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { SectionHeading } from "@/components/landing/SectionHeading";

const SURFACES: Array<{ href: string; icon: LucideIcon; title: string; subtitle: string; cta: string; bullets: string[] }> = [
  {
    href: "/charts",
    icon: ChartCandlestick,
    title: "Charts",
    subtitle: "The terminal-grade workspace",
    cta: "Open charts",
    bullets: [
      "Candles, bars, line, area and baseline on 10 timeframes",
      "1–4 chart layouts with synced crosshairs and volume",
      "14 drawing tools, indicators and SMC structure overlays",
      "Bar replay to step through history candle by candle",
    ],
  },
  {
    href: "/scanner",
    icon: Radar,
    title: "Scanner",
    subtitle: "Ranked setups, every one explainable",
    cta: "Open scanner",
    bullets: [
      "Deterministic scoring across crypto and macro instruments",
      "Each row lists the checklist that produced its score",
      "Filter by bias and minimum score, then save presets",
      "Open any result straight into the chart",
    ],
  },
  {
    href: "/alerts",
    icon: BellRing,
    title: "Alerts",
    subtitle: "Logic, not firehoses",
    cta: "Open alerts",
    bullets: [
      "Price, candle close, 24h change and RSI conditions",
      "Moving-average crosses plus BOS and CHoCH events",
      "Edge-triggered — notified once per crossing",
      "Full trigger history so you can audit each one",
    ],
  },
  {
    href: "/journal",
    icon: NotebookPen,
    title: "Journal",
    subtitle: "Your record, turned into statistics",
    cta: "Open journal",
    bullets: [
      "Log entries, exits, stops, targets, tags and notes",
      "Win rate, profit factor, expectancy, average R and drawdown",
      "Attach screenshots to each trade",
      "Performance charts computed from your actual entries",
    ],
  },
];

const PANEL_POINTS = [
  "Same instruments and timeframes on every surface",
  "Fully usable offline in local mode",
  "Nothing leaves this browser unless you sign in",
];

export function SurfacesSection() {
  return (
    <section id="surfaces" className="scroll-mt-24 border-y border-line bg-bg-soft">
      <div className="mx-auto w-full max-w-[1240px] px-5 py-20 sm:px-6 lg:py-28">
        <SectionHeading
          eyebrow="Surfaces"
          title="Every surface runs on"
          accent="one dataset"
          description="Charts, scanner, alerts and journal are separate screens onto the same store — mark it up once and the rest of the workspace already knows about it."
        />

        <div className="mt-12 grid gap-4 lg:grid-cols-[0.85fr_1.6fr]">
          <aside className="flex flex-col justify-between overflow-hidden rounded-[22px] bg-accent p-7 text-accent-ink sm:p-8">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-accent-ink/75">Vantick surfaces</p>
              <h3 className="mt-3 text-balance text-[28px] font-medium leading-[1.12] tracking-[-0.025em]">
                One store behind every screen.
              </h3>
              <p className="mt-4 text-[14px] leading-[1.65] text-accent-ink/85">
                Layouts, drawings, watchlists, journals and alert rules read and write the same place — in this browser, or
                in your own Supabase project.
              </p>
              <ul className="mt-6 space-y-2.5">
                {PANEL_POINTS.map((point) => (
                  <li key={point} className="flex items-start gap-2.5 text-[13.5px] leading-relaxed text-accent-ink/90">
                    <Check size={15} className="mt-0.5 shrink-0" aria-hidden="true" /> {point}
                  </li>
                ))}
              </ul>
              <div className="mt-7 rounded-[16px] border border-accent-ink/25 bg-accent-ink/10 p-4">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-accent-ink/75">Shared store</p>
                <ul className="mt-3 space-y-2">
                  {["Layouts & charts", "Drawings", "Watchlists", "Journals", "Alert rules", "Scanner presets"].map((item) => (
                    <li key={item} className="flex items-center justify-between gap-3 text-[13px] text-accent-ink/90">
                      {item}
                      <Check size={13} className="shrink-0" aria-hidden="true" />
                    </li>
                  ))}
                </ul>
              </div>
            </div>
            <Link
              href="/dashboard"
              className="focus-ring mt-8 inline-flex h-11 w-fit items-center gap-2 rounded-full bg-accent-ink px-5 text-[14px] font-medium text-accent transition hover:bg-accent-ink/90"
            >
              Open the workspace <ArrowUpRight size={15} aria-hidden="true" />
            </Link>
          </aside>

          <div className="grid gap-4 sm:grid-cols-2">
            {SURFACES.map((surface) => (
              <article key={surface.title} className="flex flex-col rounded-[22px] border border-line bg-surface p-6">
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] border border-line bg-surface-2 text-info">
                    <surface.icon size={18} aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <h3 className="text-[17px] font-medium tracking-[-0.015em] text-ink">{surface.title}</h3>
                    <p className="truncate text-[12.5px] text-faint">{surface.subtitle}</p>
                  </div>
                </div>
                <ul className="mt-5 flex-1 space-y-2.5">
                  {surface.bullets.map((bullet) => (
                    <li key={bullet} className="flex items-start gap-2.5 text-[13.5px] leading-[1.55] text-muted">
                      <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-info" aria-hidden="true" />
                      {bullet}
                    </li>
                  ))}
                </ul>
                <Link
                  href={surface.href}
                  className="focus-ring mt-6 inline-flex h-10 w-fit items-center gap-1.5 rounded-full border border-line-strong px-4 text-[13.5px] font-medium text-ink transition hover:bg-surface-2"
                >
                  {surface.cta} <ArrowUpRight size={14} aria-hidden="true" />
                </Link>
              </article>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
