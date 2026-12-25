import Link from "next/link";
import { ArrowUpRight, MessageSquare, Sparkles } from "lucide-react";
import { SectionHeading } from "@/components/landing/SectionHeading";

const SAVED_CHATS = [
  { symbol: "BTCUSDT", time: "1H", line: "Where did structure break?" },
  { symbol: "EURUSD", time: "4H", line: "Is price in premium or discount?" },
  { symbol: "XAUUSD", time: "1D", line: "What do the active FVGs say?" },
];

export function AiBento() {
  return (
    <section id="ai" className="scroll-mt-24">
      <div className="mx-auto w-full max-w-[1240px] px-5 py-20 sm:px-6 lg:py-28">
        <SectionHeading
          eyebrow="AI assistant"
          title="An analyst that reads"
          accent="the chart in front of you"
          description="The assistant receives a computed JSON context — recent candles, indicator values, structure zones and multi-timeframe reads — and is instructed not to invent prices."
        />

        <div className="mt-12 grid gap-4 lg:grid-cols-[1.55fr_1fr]">
          <article className="flex flex-col rounded-[22px] border border-line bg-surface p-6 sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-5">
              <span className="flex items-center gap-2.5 text-[13px] font-medium text-ink">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-accent text-accent-ink">
                  <Sparkles size={14} aria-hidden="true" />
                </span>
                Assistant · BTCUSDT 1H
              </span>
              <span className="rounded-full border border-line px-2.5 py-1 text-[11px] text-muted">Context: 120 candles · 3 indicators · 2 zones</span>
            </div>

            <div className="mt-6 flex flex-1 flex-col justify-center gap-3">
              <p className="ml-auto max-w-[80%] rounded-[16px] rounded-br-[5px] bg-surface-2 px-4 py-3 text-[13.5px] leading-relaxed text-ink">
                Where did structure last break, and what sits below price?
              </p>
              <div className="max-w-[88%] rounded-[16px] rounded-bl-[5px] border border-line bg-bg-soft px-4 py-3.5">
                <p className="text-[13.5px] leading-[1.65] text-muted">
                  The last close broke the prior swing high at <span className="font-medium text-ink tabular">104.20</span> (BOS). RSI(14) on 1H is{" "}
                  <span className="font-medium text-ink tabular">58.1</span>. Below price there is a bullish FVG between{" "}
                  <span className="font-medium text-ink tabular">101.80</span> and <span className="font-medium text-ink tabular">102.60</span>.
                </p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {["BOS 104.20", "RSI 58.1", "FVG 101.80–102.60"].map((chip) => (
                    <span key={chip} className="rounded-full border border-line bg-surface px-2.5 py-0.5 text-[11px] text-muted">
                      {chip}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <p className="mt-6 text-[12px] leading-relaxed text-faint">
              Illustration of a real response shape. The model only sees the context that was sent, and answers stream into the panel beside your chart.
            </p>
          </article>

          <div className="grid gap-4">
            <article className="rounded-[22px] border border-line bg-surface p-6">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-[10px] border border-line bg-surface-2 text-info">
                  <MessageSquare size={15} aria-hidden="true" />
                </span>
                <h3 className="text-[17px] font-medium tracking-[-0.015em] text-ink">Saved conversations</h3>
              </div>
              <ul className="mt-5 space-y-2.5">
                {SAVED_CHATS.map((chat) => (
                  <li key={chat.symbol} className="flex items-center gap-3 rounded-[12px] border border-line bg-bg-soft px-3.5 py-2.5">
                    <span className="rounded-[6px] bg-surface-2 px-2 py-1 font-mono text-[11px] font-semibold text-ink">{chat.symbol}</span>
                    <span className="min-w-0 flex-1 truncate text-[12.5px] text-muted">{chat.line}</span>
                    <span className="text-[11px] text-faint">{chat.time}</span>
                  </li>
                ))}
              </ul>
            </article>

            <article className="flex flex-1 flex-col justify-between rounded-[22px] bg-accent p-6 text-accent-ink">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-accent-ink/75">On-demand context</p>
                <h3 className="mt-3 text-balance text-[21px] font-medium leading-[1.2] tracking-[-0.02em]">
                  Ask about the chart you&apos;re already looking at
                </h3>
                <p className="mt-2 text-[13.5px] leading-[1.6] text-accent-ink/85">
                  Chat history is saved per chart context when you are signed in.
                </p>
              </div>
              <Link
                href="/assistant"
                className="focus-ring mt-6 inline-flex h-11 w-fit items-center gap-2 rounded-full bg-accent-ink px-5 text-[14px] font-medium text-accent transition hover:bg-accent-ink/90"
              >
                Open the assistant <ArrowUpRight size={15} aria-hidden="true" />
              </Link>
            </article>
          </div>
        </div>
      </div>
    </section>
  );
}
