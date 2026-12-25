import type { CSSProperties } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { INSTRUMENTS } from "@/lib/market/instruments";
import { TIMEFRAMES } from "@/lib/types";

const ITEMS = [
  ...INSTRUMENTS.filter((instrument) => instrument.assetClass !== "synthetic" && !instrument.symbol.startsWith("DEMO"))
    .slice(0, 22)
    .map((instrument) => instrument.display),
  `${TIMEFRAMES.length} timeframes`,
  "Bar replay",
  "Structure overlays",
  "Scanner",
  "Alerts",
  "Journal",
  "Backtesting",
  "AI assistant",
  "Local-first",
  "Optional cloud sync",
  "No brokerage link",
];

function NameRow({ items, reverse, duration }: { items: string[]; reverse?: boolean; duration: string }) {
  const doubled = [...items, ...items];
  return (
    <div
      className="flex overflow-hidden"
      style={{ maskImage: "linear-gradient(to right, transparent, black 12%, black 88%, transparent)" }}
    >
      <div
        className="vt-marquee flex w-max shrink-0"
        data-reverse={reverse ? "true" : undefined}
        style={{ "--vt-marquee-duration": duration } as CSSProperties}
      >
        {doubled.map((item, index) => (
          <span key={`${item}-${index}`} className="mr-7 whitespace-nowrap text-[14px] text-faint sm:mr-9">
            {item}
          </span>
        ))}
      </div>
    </div>
  );
}

export function CtaBand() {
  const reversed = [...ITEMS].reverse();

  return (
    <section className="relative isolate overflow-hidden border-t border-line">
      <div
        className="bg-grid pointer-events-none absolute inset-0 opacity-60"
        aria-hidden="true"
        style={{ maskImage: "radial-gradient(ellipse at center, black 20%, transparent 74%)" }}
      />

      <div className="relative flex flex-col gap-3 pt-16 sm:pt-20" aria-hidden="true">
        <NameRow items={ITEMS.slice(0, 18)} duration="58s" />
        <NameRow items={reversed.slice(0, 18)} reverse duration="72s" />
      </div>

      <div className="relative mx-auto w-full max-w-[1100px] px-5 pb-24 pt-12 text-center sm:px-6 sm:pb-32 sm:pt-16">
        <h2 className="mx-auto max-w-[1000px] text-balance text-[46px] font-semibold leading-[0.9] tracking-[-0.055em] text-ink sm:text-[80px] lg:text-[100px]">
          Your workspace
          <span className="block text-info">is waiting.</span>
        </h2>
        <p className="mx-auto mt-6 max-w-[540px] text-pretty text-[15.5px] leading-[1.65] text-muted sm:text-[17px]">
          Open the charts, scan a market, set an alert or log a trade — nothing asks for a card, and nothing asks for a
          brokerage link.
        </p>

        <div className="mt-9 flex flex-col items-center gap-4">
          <Link
            href="/signup"
            className="focus-ring inline-flex h-14 items-center gap-2 rounded-full bg-accent px-8 text-[16px] font-medium text-accent-ink transition hover:bg-accent-strong"
          >
            Start free <ArrowUpRight size={17} aria-hidden="true" />
          </Link>
          <Link
            href="/charts"
            className="focus-ring inline-flex items-center gap-1.5 rounded-sm text-[13.5px] text-muted underline decoration-line-strong underline-offset-4 transition hover:text-ink"
          >
            Not ready yet? Open the workspace in your browser <ArrowUpRight size={13} aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  );
}
