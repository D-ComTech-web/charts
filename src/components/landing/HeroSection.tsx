import Link from "next/link";
import { ArrowUpRight, Sparkles } from "lucide-react";
import { HeroChart } from "@/components/landing/ChartArt";

export function HeroSection() {
  return (
    <section className="relative isolate overflow-hidden border-b border-line">
      <div className="pointer-events-none absolute inset-0" aria-hidden="true">
        <HeroChart />
        <div className="absolute inset-0 bg-gradient-to-b from-bg/90 via-bg/70 to-bg" />
      </div>

      <div className="relative mx-auto flex w-full max-w-[1240px] flex-col items-center px-5 pb-20 pt-20 text-center sm:px-6 sm:pt-24 lg:pb-24 lg:pt-28">
        <span className="inline-flex items-center gap-2 rounded-full border border-line bg-surface/80 px-3.5 py-1.5 text-[12.5px] text-muted backdrop-blur">
          <Sparkles size={12} className="text-info" aria-hidden="true" />
          New: favourites bar, SLK tool glyphs and structure overlays
        </span>

        <h1 className="mt-7 max-w-[900px] text-balance text-[40px] font-medium leading-[1.04] tracking-[-0.035em] text-ink sm:text-[56px] lg:text-[68px]">
          Your charts, your alerts, <span className="block text-info">your journal. One app.</span>
        </h1>

        <p className="mt-6 max-w-[640px] text-pretty text-[16px] leading-[1.6] text-muted sm:text-[17px]">
          Vantick is a free charting workspace with drawing tools, bar replay, deterministic market structure and price
          alerts.{" "}
          <a href="#setup" className="text-ink underline decoration-line-strong underline-offset-4 transition hover:decoration-info">
            Set up your workspace
          </a>{" "}
          in four clicks, or create an account to sync it across devices.
        </p>

        <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/signup"
            className="focus-ring inline-flex h-12 items-center gap-2 rounded-full bg-accent px-6 text-[15px] font-medium text-accent-ink transition hover:bg-accent-strong"
          >
            Start free <ArrowUpRight size={16} aria-hidden="true" />
          </Link>
          <Link
            href="#product"
            className="focus-ring inline-flex h-12 items-center gap-2 rounded-full border border-line-strong px-6 text-[15px] font-medium text-ink transition hover:bg-surface-2"
          >
            See how it works
          </Link>
        </div>

        <p className="mt-5 text-[13px] text-faint">Free, with no card. Works in your browser before you ever sign up.</p>
      </div>
    </section>
  );
}
