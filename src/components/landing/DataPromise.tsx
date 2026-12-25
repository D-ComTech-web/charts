import Link from "next/link";
import { ArrowUpRight, Cloud, FlaskConical, Waves } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { SectionHeading } from "@/components/landing/SectionHeading";
import { StatusPill } from "@/components/ui";

const DATA_CARDS: Array<{ status: "live" | "delayed" | "sample"; icon: LucideIcon; title: string; body: string }> = [
  {
    status: "live",
    icon: Waves,
    title: "Binance spot",
    body: "Public exchange data for crypto pairs, clearly badged as live wherever it appears.",
  },
  {
    status: "delayed",
    icon: Cloud,
    title: "Yahoo Finance",
    body: "Forex, indices, commodities and stocks via an unofficial, delayed endpoint — always labelled delayed.",
  },
  {
    status: "sample",
    icon: FlaskConical,
    title: "Local generator",
    body: "Deterministic synthetic series for development and demos, marked as sample data and never shown as real prices.",
  },
];

export function DataPromise() {
  return (
    <section id="data" className="scroll-mt-24 border-y border-line bg-bg-soft">
      <div className="mx-auto w-full max-w-[1240px] px-5 py-20 sm:px-6 lg:py-28">
        <SectionHeading
          eyebrow="Data trust"
          title="Live, delayed or sample —"
          accent="always labelled."
          description="Every chart, quote, scan row and AI answer carries its data status. If a source is unavailable, Vantick tells you instead of quietly showing something else."
        />

        <div className="mt-12 overflow-hidden rounded-[26px] border border-line bg-surface">
          <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3.5 text-[12px] sm:px-6">
            <span className="flex items-center gap-2 font-medium text-ink">
              <span className="flex gap-1.5" aria-hidden="true">
                <span className="h-2 w-2 rounded-full bg-line-strong" />
                <span className="h-2 w-2 rounded-full bg-line-strong" />
                <span className="h-2 w-2 rounded-full bg-line-strong" />
              </span>
              Data sources
            </span>
            <span className="text-faint">Each value carries its status</span>
          </div>
          <div className="grid gap-3 p-4 sm:p-6 md:grid-cols-3">
            {DATA_CARDS.map((card) => (
              <article key={card.title} className="rounded-[18px] border border-line bg-bg-soft p-5 sm:p-6">
                <div className="flex items-center justify-between gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-[12px] border border-line bg-surface text-info">
                    <card.icon size={18} aria-hidden="true" />
                  </span>
                  <StatusPill status={card.status} label={card.status === "live" ? "Live" : card.status === "delayed" ? "Delayed" : "Sample data"} />
                </div>
                <h3 className="mt-5 text-[18px] font-medium tracking-[-0.015em] text-ink">{card.title}</h3>
                <p className="mt-2 text-[13.5px] leading-[1.65] text-muted">{card.body}</p>
              </article>
            ))}
          </div>
        </div>

        <div className="mt-9 flex flex-col items-center gap-3">
          <Link
            href="/charts"
            className="focus-ring inline-flex h-12 items-center gap-2 rounded-full bg-accent px-6 text-[15px] font-medium text-accent-ink transition hover:bg-accent-strong"
          >
            Open the workspace <ArrowUpRight size={16} aria-hidden="true" />
          </Link>
          <p className="max-w-[460px] text-center text-[12.5px] leading-relaxed text-faint">
            No brokerage connection and no order placement. Vantick is a research and review workspace, not financial advice.
          </p>
        </div>
      </div>
    </section>
  );
}
