import Link from "next/link";
import { ArrowUpRight, GitBranch, Layers, ShieldCheck, Timer } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { EquityCurve, StructureDiagram } from "@/components/landing/ChartArt";
import { SectionHeading } from "@/components/landing/SectionHeading";

function MiniFeature({ icon: Icon, title, body }: { icon: LucideIcon; title: string; body: string }) {
  return (
    <div>
      <div className="flex items-center gap-2.5">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] border border-line bg-surface-2 text-info">
          <Icon size={15} aria-hidden="true" />
        </span>
        <h4 className="text-[14.5px] font-medium text-ink">{title}</h4>
      </div>
      <p className="mt-2.5 text-[13.5px] leading-[1.65] text-muted">{body}</p>
    </div>
  );
}

export function EngineSplit() {
  return (
    <section id="engine" className="scroll-mt-24">
      <div className="mx-auto w-full max-w-[1240px] px-5 py-20 sm:px-6 lg:py-28">
        <SectionHeading
          eyebrow="The engine"
          title="Deterministic by design,"
          accent="honest about its limits"
          description="Structure labels and backtests are computed from the candles you can see — no repainting pivots, no hidden fills, no claims the data cannot support."
        />

        <div className="mt-12 grid gap-4 lg:grid-cols-2">
          <article className="flex flex-col rounded-[22px] border border-line bg-surface p-6 sm:p-8">
            <div className="flex items-center gap-2 text-[11.5px] font-semibold uppercase tracking-[0.14em] text-info">
              <Layers size={13} aria-hidden="true" /> Structure engine
            </div>
            <h3 className="mt-3 text-balance text-[26px] font-medium leading-[1.15] tracking-[-0.025em] text-ink">
              Swings, breaks and zones you can audit
            </h3>
            <p className="mt-3 max-w-[460px] text-[14px] leading-[1.65] text-muted">
              Every label comes from published rules over the same candles on your chart, so you can check each one by hand.
            </p>

            <div className="mt-7 grid flex-1 gap-6 sm:grid-cols-2">
              <MiniFeature
                icon={GitBranch}
                title="Causal pivots"
                body="Swings (HH/HL/LH/LL) confirm once the pivot bar closes, then breaks of structure and CHoCH follow from those swings — no repainting tricks."
              />
              <MiniFeature
                icon={ShieldCheck}
                title="Zones that matter"
                body="Fair value gaps, inverse FVGs, order blocks, breakers, liquidity sweeps and premium/discount zones, each drawn where the rules put them."
              />
            </div>

            <div className="mt-8 overflow-hidden rounded-[16px] border border-line bg-bg-soft">
              <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-2.5 text-[11.5px]">
                <span className="font-semibold text-ink">BTCUSDT · 1H</span>
                <span className="text-faint">structure overlays</span>
              </div>
              <div className="px-2 pb-1 pt-3">
                <StructureDiagram />
              </div>
            </div>
          </article>

          <article className="flex flex-col rounded-[22px] border border-line bg-surface p-6 sm:p-8">
            <div className="flex items-center gap-2 text-[11.5px] font-semibold uppercase tracking-[0.14em] text-info">
              <Timer size={13} aria-hidden="true" /> Backtesting
            </div>
            <h3 className="mt-3 text-balance text-[26px] font-medium leading-[1.15] tracking-[-0.025em] text-ink">
              Honest frictions, bar by bar
            </h3>
            <p className="mt-3 max-w-[460px] text-[14px] leading-[1.65] text-muted">
              Strategy presets run over historical candles with the costs you would actually pay, and the full trade log stays open for inspection.
            </p>

            <div className="mt-7 grid flex-1 gap-6 sm:grid-cols-2">
              <MiniFeature
                icon={Timer}
                title="Next-bar fills"
                body="A signal fills at the next bar’s open; stops and targets are resolved intrabar instead of assuming the friendliest price."
              />
              <MiniFeature
                icon={Layers}
                title="Costs included"
                body="Fees and slippage in basis points are subtracted from every simulated trade, with the equity curve and trade log shown in full."
              />
            </div>

            <div className="mt-8 overflow-hidden rounded-[16px] border border-line bg-bg-soft">
              <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-2.5 text-[11.5px]">
                <span className="font-semibold text-ink">Strategy preset · 1 year</span>
                <span className="text-faint">simulated</span>
              </div>
              <div className="px-2 pb-1 pt-3">
                <EquityCurve />
              </div>
            </div>
          </article>
        </div>

        <div className="mt-10 flex justify-center">
          <Link
            href="/backtesting"
            className="focus-ring inline-flex h-12 items-center gap-2 rounded-full border border-line-strong px-6 text-[15px] font-medium text-ink transition hover:bg-surface-2"
          >
            Open backtesting <ArrowUpRight size={16} aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  );
}
