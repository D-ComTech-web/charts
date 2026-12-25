import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { EquityCurve, StructureDiagram } from "@/components/landing/ChartArt";
import { SectionHeading } from "@/components/landing/SectionHeading";

const CARDS = [
  {
    label: "Structure engine",
    title: "Swings, breaks and zones you can audit",
    body: "Causal pivots, BOS, CHoCH, fair value gaps, order blocks, breakers, sweeps and premium/discount — computed by published rules from closed candles.",
    href: "/charts",
    cta: "See structure overlays",
  },
  {
    label: "Backtesting",
    title: "Honest fills, costs included",
    body: "Signals fill at the next bar’s open, stops and targets resolve intrabar, and fees plus slippage come off every simulated trade.",
    href: "/backtesting",
    cta: "Open backtesting",
  },
  {
    label: "AI assistant",
    title: "Reads the chart, not the news",
    body: "The assistant only receives the computed context that was sent — candles, indicators, zones and your drawings — and is told not to invent prices.",
    href: "/assistant",
    cta: "Open the assistant",
  },
];

const CARD = "relative flex min-h-[480px] flex-col justify-end overflow-hidden rounded-[22px] border border-line bg-surface p-6 sm:min-h-[520px] sm:p-7";

function CardText({ card }: { card: (typeof CARDS)[number] }) {
  return (
    <div className="relative">
      <p className="text-[11.5px] font-semibold uppercase tracking-[0.14em] text-info">{card.label}</p>
      <h3 className="mt-2 text-balance text-[26px] font-medium leading-[1.06] tracking-[-0.03em] text-ink">{card.title}</h3>
      <p className="mt-2.5 max-w-[330px] text-[13.5px] leading-[1.65] text-muted">{card.body}</p>
      <Link
        href={card.href}
        className="focus-ring mt-4 inline-flex items-center gap-1.5 rounded-sm text-[13px] font-medium text-info transition hover:text-ink"
      >
        {card.cta} <ArrowUpRight size={14} aria-hidden="true" />
      </Link>
    </div>
  );
}

export function BuiltShowcase() {
  return (
    <section id="built" className="scroll-mt-32 border-t border-line">
      <div className="mx-auto w-full max-w-[1240px] px-5 py-20 sm:px-6 lg:py-28">
        <SectionHeading
          title="Built in-house,"
          accent="from the candles up"
          description="The structure engine, backtests and assistant all run on the same closed-candle data — no repainting pivots, no hidden fills, no invented prices."
        />

        <div className="mt-14 grid gap-4 lg:grid-cols-3">
          <article className={CARD}>
            <div className="pointer-events-none absolute inset-x-4 top-5 select-none sm:inset-x-6" aria-hidden="true">
              <div className="rounded-[16px] border border-line bg-bg-soft/85 p-3">
                <div className="flex items-center justify-between px-1 pb-2 text-[11px]">
                  <span className="font-mono text-muted">BTCUSDT · 1H</span>
                  <span className="text-faint">structure overlays</span>
                </div>
                <div className="rounded-[10px] border border-line bg-surface p-2">
                  <StructureDiagram />
                </div>
                <div className="mt-2.5 flex flex-wrap gap-1.5 px-1">
                  {["BOS", "CHoCH", "FVG", "Order block"].map((chip) => (
                    <span key={chip} className="rounded-full border border-line bg-surface px-2 py-0.5 text-[10.5px] text-muted">
                      {chip}
                    </span>
                  ))}
                </div>
              </div>
            </div>
            <div
              className="pointer-events-none absolute inset-0"
              aria-hidden="true"
              style={{
                backgroundImage:
                  "linear-gradient(to top, var(--c-surface) 26%, color-mix(in srgb, var(--c-surface) 86%, transparent) 44%, transparent 70%)",
              }}
            />
            <CardText card={CARDS[0]!} />
          </article>

          <article className={CARD}>
            <div className="pointer-events-none absolute inset-x-4 top-5 select-none sm:inset-x-6" aria-hidden="true">
              <div className="rounded-[16px] border border-line bg-bg-soft/85 p-3">
                <div className="flex items-center justify-between px-1 pb-2 text-[11px]">
                  <span className="font-mono text-muted">Strategy preset · 1 year</span>
                  <span className="text-faint">simulated</span>
                </div>
                <div className="rounded-[10px] border border-line bg-surface p-2">
                  <EquityCurve />
                </div>
                <div className="mt-2.5 flex flex-wrap gap-1.5 px-1">
                  {["Next-bar fills", "Fees + slippage", "Open trade log"].map((chip) => (
                    <span key={chip} className="rounded-full border border-line bg-surface px-2 py-0.5 text-[10.5px] text-muted">
                      {chip}
                    </span>
                  ))}
                </div>
              </div>
            </div>
            <div
              className="pointer-events-none absolute inset-0"
              aria-hidden="true"
              style={{
                backgroundImage:
                  "linear-gradient(to top, var(--c-surface) 26%, color-mix(in srgb, var(--c-surface) 86%, transparent) 44%, transparent 70%)",
              }}
            />
            <CardText card={CARDS[1]!} />
          </article>

          <article className={CARD}>
            <div className="pointer-events-none absolute inset-x-4 top-5 select-none sm:inset-x-6" aria-hidden="true">
              <div className="rounded-[16px] border border-line bg-bg-soft/85 p-3.5">
                <div className="flex items-center justify-between px-1 pb-3 text-[11px]">
                  <span className="font-mono text-muted">Assistant · BTCUSDT 1H</span>
                  <span className="text-faint">context: 120 candles</span>
                </div>
                <div className="space-y-2.5">
                  <p className="ml-auto w-fit max-w-[88%] rounded-[14px] rounded-br-[4px] bg-surface-2 px-3.5 py-2.5 text-[12.5px] text-muted">
                    Where did structure last break, and what sits below price?
                  </p>
                  <div className="w-fit max-w-[94%] rounded-[14px] rounded-bl-[4px] border border-line bg-surface px-3.5 py-3">
                    <p className="text-[12.5px] leading-[1.65] text-muted">
                      The last close broke the prior swing high at{" "}
                      <span className="font-medium text-ink tabular">104.20</span> (BOS). RSI(14) is{" "}
                      <span className="font-medium text-ink tabular">58.1</span>. Below price there is a bullish FVG
                      between <span className="font-medium text-ink tabular">101.80</span> and{" "}
                      <span className="font-medium text-ink tabular">102.60</span>.
                    </p>
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {["BOS 104.20", "RSI 58.1", "FVG 101.80–102.60"].map((chip) => (
                        <span key={chip} className="rounded-full border border-line bg-bg-soft px-2.5 py-0.5 text-[10.5px] text-muted">
                          {chip}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
            <div
              className="pointer-events-none absolute inset-0"
              aria-hidden="true"
              style={{
                backgroundImage:
                  "linear-gradient(to top, var(--c-surface) 26%, color-mix(in srgb, var(--c-surface) 86%, transparent) 44%, transparent 70%)",
              }}
            />
            <CardText card={CARDS[2]!} />
          </article>
        </div>

        <p className="mx-auto mt-7 max-w-[560px] text-center text-[12px] leading-relaxed text-faint">
          Diagrams on this page are illustrations built from simulated values — they never represent live quotes or a
          performance claim.
        </p>
      </div>
    </section>
  );
}
