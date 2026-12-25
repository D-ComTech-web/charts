import type { CSSProperties } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  BellRing,
  ChartCandlestick,
  Check,
  Database,
  FlaskConical,
  Layers,
  NotebookPen,
  Radar,
  Sparkles,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { CardChart } from "@/components/landing/ChartArt";
import { SectionHeading } from "@/components/landing/SectionHeading";
import { INDICATOR_DEFS } from "@/lib/indicators";
import { INSTRUMENTS } from "@/lib/market/instruments";
import { TIMEFRAMES } from "@/lib/types";

const CARD = "relative flex flex-col overflow-hidden rounded-[22px] border border-line bg-surface p-6 sm:p-7";

const TICKER = INSTRUMENTS.filter((i) => i.assetClass !== "synthetic" && !i.symbol.startsWith("DEMO")).slice(0, 30);
const TICKER_ROWS = [TICKER.slice(0, 10), TICKER.slice(10, 20), TICKER.slice(20, 30)];

const STORE_ROWS = [
  "Layouts & chart tabs",
  "Drawings",
  "Watchlists",
  "Journals",
  "Alert rules",
  "Scanner presets",
];

const STRUCTURE_ROWS = [
  { label: "Last close", value: "104.20" },
  { label: "RSI (14)", value: "58.1" },
  { label: "FVG below", value: "101.80 – 102.60" },
  { label: "Structure", value: "Bullish" },
];

const SURFACES: Array<{ href: string; icon: LucideIcon; title: string; meta: string }> = [
  { href: "/charts", icon: ChartCandlestick, title: "Charts", meta: "Terminal workspace" },
  { href: "/scanner", icon: Radar, title: "Scanner", meta: "Ranked & explained" },
  { href: "/alerts", icon: BellRing, title: "Alerts", meta: "Edge-triggered" },
  { href: "/journal", icon: NotebookPen, title: "Journal", meta: "Trade record" },
  { href: "/assistant", icon: Sparkles, title: "Assistant", meta: "Chart-aware AI" },
  { href: "/backtesting", icon: FlaskConical, title: "Backtesting", meta: "Next-bar fills" },
];

function TickerRow({ items, reverse, duration }: { items: typeof TICKER; reverse?: boolean; duration: string }) {
  const doubled = [...items, ...items];
  return (
    <div
      className="flex overflow-hidden"
      style={{ maskImage: "linear-gradient(to right, transparent, black 8%, black 92%, transparent)" }}
    >
      <div
        className="vt-marquee flex w-max shrink-0"
        data-reverse={reverse ? "true" : undefined}
        style={{ "--vt-marquee-duration": duration } as CSSProperties}
      >
        {doubled.map((instrument, index) => {
          const distinctSymbol = instrument.display.toLowerCase() !== instrument.symbol.toLowerCase();
          return (
            <span
              key={`${instrument.symbol}-${index}`}
              className="mr-2 whitespace-nowrap rounded-full border border-line bg-surface-2 px-3 py-1.5 text-[12px] text-muted"
            >
              <span className="font-medium text-ink">{instrument.display}</span>
              {distinctSymbol ? <span className="text-faint"> {instrument.symbol}</span> : null}
            </span>
          );
        })}
      </div>
    </div>
  );
}

function ReplayArt() {
  const bars = [26, 42, 32, 54, 44, 66, 50, 72, 58, 80, 64, 88];
  return (
    <svg viewBox="0 0 360 190" className="h-auto w-full" aria-hidden="true">
      {[40, 80, 120, 160].map((y) => (
        <line key={y} x1="0" x2="360" y1={y} y2={y} stroke="var(--grid-line)" />
      ))}
      <line x1="212" x2="212" y1="8" y2="182" stroke="var(--c-accent)" strokeDasharray="4 4" opacity="0.8" />
      <rect x="222" y="8" width="62" height="18" rx="9" fill="var(--c-accent)" />
      <text x="253" y="21" textAnchor="middle" fontSize="9.5" fontWeight="700" fill="var(--c-accent-ink)">
        replay
      </text>
      {bars.map((height, index) => {
        const x = 18 + index * 28;
        const past = x < 206;
        const color = index % 3 === 1 ? "var(--c-down)" : "var(--c-up)";
        return (
          <g key={index} opacity={past ? 0.95 : 0.24}>
            <line x1={x} x2={x} y1={176 - height - 14} y2={176 - height + 14} stroke={color} strokeWidth="1.2" />
            <rect x={x - 6} y={176 - height} width="12" height={height * 0.55} rx="1.5" fill={color} />
          </g>
        );
      })}
    </svg>
  );
}

export function WhyBento() {
  return (
    <section id="product" className="scroll-mt-32">
      <div className="mx-auto w-full max-w-[1240px] px-5 py-20 sm:px-6 lg:py-28">
        <SectionHeading
          title="Everything you need to"
          accent="research and review"
          description="One workspace for the whole loop: spot a setup, mark it up, set an alert, log the trade and measure what actually worked."
        />

        <div className="mt-14 grid gap-4 lg:grid-cols-[1fr_1.32fr]">
          <article className={CARD}>
            <p className="flex items-center gap-2 text-[11.5px] font-semibold uppercase tracking-[0.14em] text-info">
              <Database size={13} aria-hidden="true" /> Shared store
            </p>
            <h3 className="mt-3 text-balance text-[26px] font-medium leading-[1.1] tracking-[-0.03em] text-ink">
              One store behind every surface
            </h3>
            <p className="mt-2.5 max-w-[420px] text-[14px] leading-[1.65] text-muted">
              Layouts, drawings, watchlists, journals, alerts and presets read and write the same place — in this browser,
              or in your own Supabase project.
            </p>

            <div className="mt-7 flex flex-1 flex-col justify-end">
              <div className="rounded-[18px] border border-line bg-bg-soft p-4">
                <div className="flex items-center justify-between gap-3 border-b border-line pb-3">
                  <span className="flex items-center gap-2.5 text-[12.5px] font-medium text-ink">
                    <span className="flex h-7 w-7 items-center justify-center rounded-full border border-line bg-surface-2 text-info">
                      <Layers size={13} aria-hidden="true" />
                    </span>
                    Workspace data
                  </span>
                  <span className="rounded-full border border-line bg-surface px-2.5 py-1 text-[10.5px] text-faint">
                    Local or cloud
                  </span>
                </div>
                <ul className="mt-2">
                  {STORE_ROWS.map((row) => (
                    <li
                      key={row}
                      className="flex items-center justify-between gap-3 border-b border-line py-2.5 text-[13px] text-muted last:border-b-0 last:pb-0"
                    >
                      {row}
                      <Check size={13} className="shrink-0 text-up" aria-hidden="true" />
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </article>

          <article className={CARD}>
            <div className="bg-grid pointer-events-none absolute inset-0 opacity-50" aria-hidden="true" />
            <div className="relative grid flex-1 gap-6 sm:grid-cols-[1.05fr_0.95fr] sm:items-center">
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-accent/40 bg-accent/10 px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-info">
                  <Sparkles size={11} aria-hidden="true" /> Deterministic
                </span>
                <h3 className="mt-4 text-balance text-[28px] font-medium leading-[1.06] tracking-[-0.03em] text-ink sm:text-[32px]">
                  Swings, breaks and zones you can audit
                </h3>
                <p className="mt-3 max-w-[400px] text-[14px] leading-[1.65] text-muted">
                  Every label comes from published rules over the candles on your chart — causal pivots, BOS, CHoCH, fair
                  value gaps, order blocks, sweeps and premium/discount zones.
                </p>
                <p className="mt-4 text-[12px] text-faint">
                  {INDICATOR_DEFS.length} indicators · {TIMEFRAMES.length} timeframes · computed on close, no repainting.
                </p>
              </div>

              <div className="rounded-[18px] border border-line bg-bg-soft/90 p-4 backdrop-blur">
                <div className="flex items-center justify-between gap-2 border-b border-line pb-3">
                  <span className="flex items-center gap-2.5">
                    <span className="flex h-8 w-8 items-center justify-center rounded-full bg-info/15 text-info">
                      <ChartCandlestick size={15} aria-hidden="true" />
                    </span>
                    <span className="text-[13px] font-semibold text-ink">BTCUSDT</span>
                  </span>
                  <span className="rounded-full border border-line bg-surface px-2 py-0.5 text-[11px] text-muted">1H</span>
                </div>
                <dl className="mt-2">
                  {STRUCTURE_ROWS.map((row) => (
                    <div
                      key={row.label}
                      className="flex items-center justify-between gap-3 border-b border-line py-2.5 text-[12.5px] last:border-b-0"
                    >
                      <dt className="text-faint">{row.label}</dt>
                      <dd className={row.label === "Structure" ? "font-medium text-up tabular" : "font-medium text-ink tabular"}>
                        {row.value}
                      </dd>
                    </div>
                  ))}
                </dl>
                <p className="pt-3 text-[10.5px] text-faint">Example readout — illustrative values, not live data.</p>
              </div>
            </div>
          </article>
        </div>

        <div className="mt-4 grid gap-4 lg:grid-cols-[1.32fr_1fr]">
          <article className={CARD}>
            <h3 className="text-[26px] font-medium leading-[1.1] tracking-[-0.03em] text-ink sm:text-[30px]">
              One catalog. Every market class.
            </h3>
            <p className="mt-2.5 max-w-[460px] text-[14px] leading-[1.65] text-muted">
              Chart crypto, forex, stocks, indices, commodities and synthetics from one searchable picker — each symbol
              badged with the feed it came from.
            </p>

            <div className="mt-8 flex flex-1 flex-col justify-center gap-2.5">
              {TICKER_ROWS.map((row, index) => (
                <TickerRow
                  key={index}
                  items={row}
                  reverse={index === 1}
                  duration={index === 0 ? "44s" : index === 1 ? "56s" : "50s"}
                />
              ))}
            </div>
            <p className="mt-5 text-[11.5px] text-faint">
              {INSTRUMENTS.length} instruments · Binance spot (live) · Yahoo Finance (delayed) · local sample series.
            </p>
          </article>

          <article className={CARD}>
            <h3 className="text-[26px] font-medium leading-[1.1] tracking-[-0.03em] text-ink sm:text-[30px]">
              Every surface, one click away
            </h3>
            <p className="mt-2.5 text-[14px] leading-[1.65] text-muted">
              Separate screens onto the same store. Open the one that matches the question you are asking.
            </p>

            <div className="mt-7 flex flex-1 flex-col justify-center">
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-2">
                {SURFACES.map((surface) => (
                  <Link
                    key={surface.href}
                    href={surface.href}
                    className="focus-ring group flex items-center gap-3 rounded-[14px] border border-line bg-surface-2/70 px-3.5 py-3 transition hover:border-line-strong hover:bg-surface-2"
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-line bg-surface text-info">
                      <surface.icon size={16} aria-hidden="true" />
                    </span>
                    <span className="min-w-0">
                      <span className="flex items-center gap-1 text-[13.5px] font-medium text-ink transition group-hover:text-info">
                        {surface.title}
                        <ArrowUpRight size={12} className="opacity-0 transition group-hover:opacity-100" aria-hidden="true" />
                      </span>
                      <span className="mt-0.5 block text-[11px] leading-snug text-faint">{surface.meta}</span>
                    </span>
                  </Link>
                ))}
              </div>
            </div>
          </article>
        </div>

        <div className="mt-4 grid gap-4 lg:grid-cols-3">
          <article className="relative flex min-h-[340px] flex-col justify-end overflow-hidden rounded-[22px] border border-line bg-surface p-6">
            <div className="pointer-events-none absolute inset-x-5 top-6">
              <CardChart />
            </div>
            <div
              className="pointer-events-none absolute inset-0 bg-gradient-to-t from-surface via-surface/85 to-surface/10"
              aria-hidden="true"
            />
            <div className="relative pr-12">
              <p className="text-[11.5px] font-semibold uppercase tracking-[0.14em] text-info">Charts</p>
              <h3 className="mt-2 text-[24px] font-medium leading-[1.08] tracking-[-0.03em] text-ink">Engineered in-house</h3>
              <p className="mt-2 max-w-[300px] text-[13.5px] leading-[1.6] text-muted">
                Built on Lightweight Charts with a deep drawing toolkit, eight chart types and bar replay.
              </p>
            </div>
            <Link
              href="/charts"
              aria-label="Open charts"
              className="focus-ring absolute bottom-5 right-5 flex h-10 w-10 items-center justify-center rounded-full border border-line-strong bg-surface text-ink transition hover:bg-surface-2"
            >
              <ArrowUpRight size={17} aria-hidden="true" />
            </Link>
          </article>

          <article className="relative flex min-h-[340px] flex-col justify-end overflow-hidden rounded-[22px] border border-line bg-surface p-6">
            <div className="pointer-events-none absolute inset-x-5 top-7">
              <ReplayArt />
            </div>
            <div
              className="pointer-events-none absolute inset-0 bg-gradient-to-t from-surface via-surface/85 to-surface/10"
              aria-hidden="true"
            />
            <div className="relative pr-12">
              <p className="text-[11.5px] font-semibold uppercase tracking-[0.14em] text-info">Bar replay</p>
              <h3 className="mt-2 text-[24px] font-medium leading-[1.08] tracking-[-0.03em] text-ink">
                Step through history, candle by candle
              </h3>
              <p className="mt-2 max-w-[300px] text-[13.5px] leading-[1.6] text-muted">
                Replay any loaded series, place drawings as you go and keep your indicator readouts in sync.
              </p>
            </div>
            <Link
              href="/charts"
              aria-label="Open charts to try bar replay"
              className="focus-ring absolute bottom-5 right-5 flex h-10 w-10 items-center justify-center rounded-full border border-line-strong bg-surface text-ink transition hover:bg-surface-2"
            >
              <ArrowUpRight size={17} aria-hidden="true" />
            </Link>
          </article>

          <article className="relative flex min-h-[340px] flex-col justify-end overflow-hidden rounded-[22px] border border-line bg-surface p-6">
            <div className="pointer-events-none absolute inset-x-6 top-7 space-y-2.5">
              <p className="ml-auto w-fit max-w-[85%] rounded-[14px] rounded-br-[4px] bg-surface-2 px-3.5 py-2.5 text-[12.5px] text-muted">
                Where did structure break on BTCUSDT 1H?
              </p>
              <p className="w-fit max-w-[94%] rounded-[14px] rounded-bl-[4px] border border-line bg-bg-soft px-3.5 py-3 text-[12.5px] leading-[1.6] text-muted">
                The last close broke the prior swing high at <span className="font-medium text-ink tabular">104.20</span>{" "}
                (BOS). RSI is <span className="font-medium text-ink tabular">58.1</span> with a bullish FVG at{" "}
                <span className="font-medium text-ink tabular">101.80–102.60</span>.
              </p>
            </div>
            <div
              className="pointer-events-none absolute inset-0 bg-gradient-to-t from-surface via-surface/88 to-surface/10"
              aria-hidden="true"
            />
            <div className="relative pr-12">
              <p className="text-[11.5px] font-semibold uppercase tracking-[0.14em] text-info">Assistant</p>
              <h3 className="mt-2 text-[24px] font-medium leading-[1.08] tracking-[-0.03em] text-ink">
                Ask the chart, anytime
              </h3>
              <p className="mt-2 max-w-[300px] text-[13.5px] leading-[1.6] text-muted">
                Answers are built from the computed context that was sent — candles, indicators and zones, never invented
                prices.
              </p>
            </div>
            <Link
              href="/assistant"
              aria-label="Open the AI assistant"
              className="focus-ring absolute bottom-5 right-5 flex h-10 w-10 items-center justify-center rounded-full border border-line-strong bg-surface text-ink transition hover:bg-surface-2"
            >
              <ArrowUpRight size={17} aria-hidden="true" />
            </Link>
          </article>
        </div>

        <div className="relative mt-4 overflow-hidden rounded-[22px] bg-accent p-7 text-accent-ink sm:p-9">
          <div
            className="bg-grid pointer-events-none absolute inset-0 opacity-20"
            aria-hidden="true"
            style={{ "--grid-line": "rgba(255,255,255,0.35)" } as CSSProperties}
          />
          <div className="relative grid gap-8 lg:grid-cols-[auto_1fr_auto] lg:items-center lg:gap-12">
            <div aria-hidden="true">
              <p className="flex items-end gap-2">
                <span className="text-[92px] font-semibold leading-[0.8] tracking-[-0.06em]">{TIMEFRAMES.length}</span>
                <span className="mb-1 text-[15px] font-medium leading-tight">timeframes</span>
              </p>
              <div className="mt-5 flex h-9 items-end gap-[3px]">
                {Array.from({ length: 44 }, (_, index) => (
                  <span
                    key={index}
                    className="w-[3px] rounded-sm bg-accent-ink"
                    style={{
                      height: `${14 + Math.abs(Math.sin(index * 1.7)) * 22}px`,
                      opacity: index % 5 === 0 ? 0.95 : 0.4,
                    }}
                  />
                ))}
              </div>
            </div>

            <div>
              <h3 className="text-balance text-[30px] font-semibold leading-[1.04] tracking-[-0.035em] sm:text-[38px]">
                One keyboard, every timeframe
              </h3>
              <p className="mt-3 max-w-[440px] text-[14px] leading-[1.65] text-accent-ink/85">
                Jump from 1-minute to monthly without losing drawings, alerts or layout — the same store follows you
                across every surface.
              </p>
            </div>

            <ul className="space-y-3 border-accent-ink/25 lg:min-w-[280px] lg:border-l lg:pl-8">
              {[
                { label: "Crypto", value: "Binance spot · live" },
                { label: "Forex, stocks, indices, commodities", value: "Yahoo Finance · delayed" },
                { label: "Development series", value: "Local generator · sample" },
              ].map((source) => (
                <li key={source.label} className="flex items-start gap-3 text-[12.5px] leading-snug">
                  <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent-ink text-accent">
                    <Database size={13} aria-hidden="true" />
                  </span>
                  <span>
                    <span className="block font-medium">{source.label}</span>
                    <span className="text-accent-ink/80">{source.value}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
