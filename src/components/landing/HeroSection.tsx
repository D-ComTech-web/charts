import Link from "next/link";
import { ArrowUpRight, ChartCandlestick, Sparkles } from "lucide-react";
import { CardChart, HeroChart } from "@/components/landing/ChartArt";
import { INDICATOR_DEFS } from "@/lib/indicators";
import { INSTRUMENTS } from "@/lib/market/instruments";
import { TIMEFRAMES } from "@/lib/types";

const ASSET_CLASSES = new Set(INSTRUMENTS.map((instrument) => instrument.assetClass)).size;

const TRUST = [
  { value: String(INSTRUMENTS.length), label: `instruments across ${ASSET_CLASSES} asset classes` },
  { value: String(TIMEFRAMES.length), label: "timeframes, from 1m to 1M" },
  { value: String(INDICATOR_DEFS.length), label: "indicators, plus custom scripts" },
  { value: "$0", label: "free forever — no card required" },
];

const PANEL_POINTS = ["Local-first", "Optional cloud sync", "No brokerage link"];

export function HeroSection() {
  return (
    <section className="relative isolate overflow-hidden">
      <div className="pointer-events-none absolute inset-0" aria-hidden="true">
        <HeroChart />
        <div className="absolute inset-0 bg-gradient-to-b from-bg/95 via-bg/85 to-bg" />
      </div>

      <div className="relative mx-auto w-full max-w-[1240px] px-5 pb-14 pt-14 text-center sm:px-6 sm:pt-20 lg:pt-24">
        <p className="inline-flex items-center gap-2 rounded-full border border-line bg-surface/70 px-3.5 py-1.5 text-[12.5px] text-muted backdrop-blur">
          <span className="h-1.5 w-1.5 rounded-full bg-up" aria-hidden="true" />
          Free trading workspace · no account needed to start
        </p>

        <h1 className="mx-auto mt-7 max-w-[1100px] text-balance text-[54px] font-semibold leading-[0.9] tracking-[-0.055em] text-ink sm:text-[84px] md:text-[104px] lg:text-[122px]">
          Charts, alerts,
          <span className="block text-info">journal. Free.</span>
        </h1>

        <p className="mx-auto mt-7 max-w-[640px] text-pretty text-[16px] leading-[1.65] text-muted sm:text-[17.5px]">
          Vantick is a browser-first trading workspace: drawing tools, bar replay, deterministic market structure, a
          scanner, alerts and a trade journal — all reading and writing one dataset.
        </p>

        <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/signup"
            className="focus-ring inline-flex h-12 items-center gap-2 rounded-full bg-accent px-7 text-[15px] font-medium text-accent-ink transition hover:bg-accent-strong"
          >
            Start free <ArrowUpRight size={16} aria-hidden="true" />
          </Link>
          <Link
            href="/charts"
            className="focus-ring inline-flex h-12 items-center gap-2 rounded-full border border-line-strong bg-surface/60 px-7 text-[15px] font-medium text-ink backdrop-blur transition hover:bg-surface-2"
          >
            Open the workspace <ChartCandlestick size={16} className="text-info" aria-hidden="true" />
          </Link>
        </div>

        <div className="mx-auto mt-12 max-w-[880px] rounded-[26px] border border-line bg-surface/80 p-2 text-left shadow-[var(--c-shadow)] backdrop-blur-xl">
          <div className="relative overflow-hidden rounded-[19px] border border-line bg-bg-soft/90">
            <div className="bg-grid pointer-events-none absolute inset-0 opacity-60" aria-hidden="true" />
            <div className="relative grid gap-6 p-5 sm:grid-cols-[1.15fr_0.85fr] sm:p-7">
              <div className="flex flex-col justify-center">
                <span className="inline-flex w-fit items-center gap-1.5 rounded-full border border-accent/40 bg-accent/10 px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-info">
                  <Sparkles size={11} aria-hidden="true" /> One workspace
                </span>
                <h2 className="mt-3 text-balance text-[24px] font-medium leading-[1.1] tracking-[-0.025em] text-ink sm:text-[30px]">
                  Everything you need to research a trade
                </h2>
                <p className="mt-2.5 max-w-[420px] text-[13.5px] leading-[1.6] text-muted">
                  Scan, investigate, set alerts, log the trade and read your own statistics — without switching tabs.
                </p>
                <div className="mt-4 flex flex-wrap gap-1.5">
                  {PANEL_POINTS.map((point) => (
                    <span
                      key={point}
                      className="rounded-full border border-line bg-surface/80 px-2.5 py-1 text-[11.5px] text-muted"
                    >
                      {point}
                    </span>
                  ))}
                </div>
              </div>

              <div className="flex flex-col justify-between gap-3 rounded-[16px] border border-line bg-surface/85 p-4">
                <div className="flex items-center justify-between text-[11.5px] text-faint">
                  <span className="font-mono text-muted">BTCUSDT · 1H</span>
                  <span>illus.</span>
                </div>
                <div className="-mx-1">
                  <CardChart />
                </div>
                <div className="flex items-center justify-between border-t border-line pt-3 text-[12px]">
                  <span className="text-muted">Structure readout</span>
                  <span className="font-medium text-up">BOS · RSI 58 · FVG below</span>
                </div>
              </div>
            </div>
            <div className="relative flex flex-wrap items-center justify-center gap-x-6 gap-y-2 border-t border-line px-5 py-3 text-[12px] text-muted sm:justify-between sm:px-7">
              <span>No sign-up wall</span>
              <span>No card</span>
              <span>Works offline in local mode</span>
              <span>Export as JSON</span>
            </div>
          </div>
        </div>
      </div>

      <div className="relative border-t border-line bg-bg-soft/70 backdrop-blur">
        <dl className="mx-auto grid w-full max-w-[1240px] grid-cols-2 gap-y-6 px-5 py-7 sm:px-6 lg:grid-cols-4 lg:gap-y-0 lg:divide-x lg:divide-line">
          {TRUST.map((item) => (
            <div key={item.label} className="lg:px-7 lg:first:pl-0 lg:last:pr-0">
              <dt className="sr-only">{item.label}</dt>
              <dd>
                <span className="block text-[26px] font-semibold leading-none tracking-[-0.03em] text-ink tabular">
                  {item.value}
                </span>
                <span className="mt-2 block text-[12px] leading-snug text-faint">{item.label}</span>
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
