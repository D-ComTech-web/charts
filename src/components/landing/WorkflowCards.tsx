import Link from "next/link";
import { ArrowUpRight, BellRing, ChartCandlestick, NotebookPen, Radar } from "lucide-react";
import { SectionHeading } from "@/components/landing/SectionHeading";

const STEPS = [
  {
    n: "01",
    icon: Radar,
    title: "Scan",
    foot: "crypto + macro",
    body: "Run the deterministic scanner on crypto or macro instruments, filtered by bias and minimum score.",
  },
  {
    n: "02",
    icon: ChartCandlestick,
    title: "Investigate",
    foot: "structure overlays on",
    body: "Open any row straight into the chart with structure overlays, indicators and your drawings in place.",
  },
  {
    n: "03",
    icon: BellRing,
    title: "Alert",
    foot: "edge-triggered",
    body: "Set edge-triggered alerts on price, RSI, moving-average crosses or BOS/CHoCH — notified once per crossing.",
  },
  {
    n: "04",
    icon: NotebookPen,
    title: "Review",
    foot: "your own stats",
    body: "Log the trade in the journal, then read win rate, profit factor and expectancy from your own record.",
  },
];

export function WorkflowCards() {
  return (
    <section id="workflow" className="scroll-mt-24">
      <div className="mx-auto w-full max-w-[1240px] px-5 py-20 sm:px-6 lg:py-28">
        <SectionHeading
          eyebrow="The loop"
          title="A session in"
          accent="four moves"
          description="Each step writes to the same store, so the context you hand the AI is the same context you review later."
        />

        <ol className="mt-12 grid gap-x-4 gap-y-9 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((step) => (
            <li key={step.n}>
              <div className="relative flex aspect-[4/5] items-center justify-center overflow-hidden rounded-[22px] border border-line bg-surface">
                <div className="bg-grid absolute inset-0 opacity-70" aria-hidden="true" />
                <span className="absolute left-4 top-4 rounded-full border border-line bg-bg px-2.5 py-1 font-mono text-[11px] text-faint">
                  {step.n}
                </span>
                <span className="absolute bottom-4 left-4 rounded-full border border-line bg-bg px-2.5 py-1 text-[10.5px] font-medium uppercase tracking-[0.12em] text-faint">
                  {step.foot}
                </span>
                <span className="relative flex h-24 w-24 items-center justify-center rounded-full border border-line-strong bg-bg text-info">
                  <step.icon size={34} strokeWidth={1.5} aria-hidden="true" />
                </span>
              </div>
              <h3 className="mt-5 text-[18px] font-medium tracking-[-0.015em] text-ink">{step.title}</h3>
              <p className="mt-2 text-[13.5px] leading-[1.65] text-muted">{step.body}</p>
            </li>
          ))}
        </ol>

        <div className="mt-11 flex justify-center">
          <Link
            href="/charts"
            className="focus-ring inline-flex h-12 items-center gap-2 rounded-full bg-accent px-6 text-[15px] font-medium text-accent-ink transition hover:bg-accent-strong"
          >
            Try the loop <ArrowUpRight size={16} aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  );
}
