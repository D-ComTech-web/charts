import Link from "next/link";
import { ArrowUpRight, BellRing, ChartCandlestick, Check, NotebookPen, Radar } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { CardChart } from "@/components/landing/ChartArt";
import { SectionHeading } from "@/components/landing/SectionHeading";

const CARD = "flex flex-col rounded-[22px] border border-line bg-surface p-6 sm:p-7";
const WIDGET = "rounded-[16px] border border-line bg-bg-soft p-3.5";

const SCAN_ROWS = [
  { symbol: "BTCUSDT", bias: "Long", score: 86, checks: ["BOS", "RSI 58", "FVG below"], up: true },
  { symbol: "EURUSD", bias: "Short", score: 71, checks: ["CHoCH", "SMA20 < SMA50", "Premium"], up: false },
  { symbol: "XAUUSD", bias: "Long", score: 64, checks: ["HL", "Sweep", "Discount"], up: true },
];

const ALERTS = [
  { symbol: "BTCUSDT", condition: "Candle closes above 105,000", state: "Armed", trigger: true },
  { symbol: "EURUSD", condition: "SMA 20 crosses above SMA 50", state: "Armed", trigger: false },
  { symbol: "XAUUSD", condition: "Bullish BOS on 1H", state: "Triggered", trigger: false },
];

const JOURNAL_METRICS = [
  { value: "61%", label: "Win rate" },
  { value: "1.84", label: "Profit factor" },
  { value: "+0.42R", label: "Expectancy" },
];

function CardHeader({
  icon: Icon,
  title,
  subtitle,
}: {
  icon: LucideIcon;
  title: string;
  subtitle: string;
}) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div>
        <h3 className="text-[24px] font-medium leading-[1.08] tracking-[-0.03em] text-ink">{title}</h3>
        <p className="mt-1.5 text-[13.5px] leading-snug text-muted">{subtitle}</p>
      </div>
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] border border-line bg-surface-2 text-info">
        <Icon size={18} aria-hidden="true" />
      </span>
    </div>
  );
}

function Bullets({ items }: { items: string[] }) {
  return (
    <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-1.5">
      {items.map((item) => (
        <li key={item} className="flex items-center gap-1.5 text-[12.5px] text-muted">
          <Check size={12} className="shrink-0 text-info" aria-hidden="true" />
          {item}
        </li>
      ))}
    </ul>
  );
}

function CardFooter({ href, cta, note }: { href: string; cta: string; note: string }) {
  return (
    <div className="mt-5 flex items-center justify-between gap-3">
      <Link
        href={href}
        className="focus-ring inline-flex items-center gap-1.5 rounded-full border border-line-strong px-4 py-2 text-[13px] font-medium text-ink transition hover:bg-surface-2"
      >
        {cta} <ArrowUpRight size={14} aria-hidden="true" />
      </Link>
      <span className="text-[11px] text-faint">{note}</span>
    </div>
  );
}

export function SurfacesSection() {
  return (
    <section id="surfaces" className="scroll-mt-32 border-t border-line">
      <div className="mx-auto w-full max-w-[1240px] px-5 py-20 sm:px-6 lg:py-28">
        <SectionHeading
          title="Four surfaces,"
          accent="one dataset"
          description="Charts, scanner, alerts and journal are separate screens onto the same store — mark it up once and the rest of the workspace already knows about it."
        />

        <div className="mt-14 grid gap-4 md:grid-cols-2">
          <article className={CARD}>
            <CardHeader icon={ChartCandlestick} title="Charts" subtitle="The terminal-grade workspace" />
            <Bullets
              items={["Candles, bars, line, area and more", "1–4 synced layouts", "Structure overlays + bar replay"]}
            />
            <div className={`${WIDGET} mt-6 flex flex-1 flex-col justify-center`}>
              <div className="flex items-center justify-between gap-2 px-1 pb-2 text-[11.5px]">
                <span className="font-mono font-medium text-ink">BTCUSDT · 1H</span>
                <span className="text-faint">illustration</span>
              </div>
              <div className="rounded-[12px] border border-line bg-surface p-2">
                <CardChart />
              </div>
              <div className="mt-2.5 flex flex-wrap gap-1.5 px-1">
                {["Structure overlays", "Indicators", "Drawings"].map((chip) => (
                  <span key={chip} className="rounded-full border border-line bg-surface px-2.5 py-0.5 text-[11px] text-muted">
                    {chip}
                  </span>
                ))}
              </div>
            </div>
            <CardFooter href="/charts" cta="Open charts" note="Free · no sign-up" />
          </article>

          <article className={CARD}>
            <CardHeader icon={Radar} title="Scanner" subtitle="Ranked setups, every one explainable" />
            <Bullets items={["Deterministic scoring", "Checklist on every row", "Open straight into the chart"]} />
            <div className={`${WIDGET} mt-6 flex flex-1 flex-col justify-center gap-2`}>
              {SCAN_ROWS.map((row) => (
                <div key={row.symbol} className="rounded-[12px] border border-line bg-surface px-3.5 py-3">
                  <div className="flex items-center gap-2.5 text-[12.5px]">
                    <span className="font-semibold text-ink">{row.symbol}</span>
                    <span className="text-muted">{row.bias}</span>
                    <span
                      className={
                        row.up
                          ? "ml-auto rounded-full bg-up/15 px-2 py-0.5 text-[11px] font-semibold text-up tabular"
                          : "ml-auto rounded-full bg-down/15 px-2 py-0.5 text-[11px] font-semibold text-down tabular"
                      }
                    >
                      {row.score}
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {row.checks.map((check) => (
                      <span key={check} className="rounded-full border border-line px-2 py-0.5 text-[10.5px] text-faint">
                        {check}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
              <p className="px-1 pt-1 text-[10.5px] text-faint">Example rows — illustrative scores, not a signal service.</p>
            </div>
            <CardFooter href="/scanner" cta="Open scanner" note="Crypto + macro" />
          </article>

          <article className={CARD}>
            <CardHeader icon={BellRing} title="Alerts" subtitle="Logic, not firehoses" />
            <Bullets items={["Price, RSI, crosses", "24h change and BOS / CHoCH", "Full trigger history"]} />
            <div className={`${WIDGET} mt-6 flex flex-1 flex-col justify-center gap-2`}>
              {ALERTS.map((alert) => (
                <div
                  key={alert.condition}
                  className="flex items-center gap-3 rounded-[12px] border border-line bg-surface px-3.5 py-3"
                >
                  <span
                    className={
                      alert.trigger
                        ? "flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent/15 text-info"
                        : "flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-2 text-faint"
                    }
                  >
                    <BellRing size={14} aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-mono text-[11px] text-faint">{alert.symbol}</span>
                    <span className="mt-0.5 block truncate text-[12.5px] text-ink">{alert.condition}</span>
                  </span>
                  <span
                    className={
                      alert.state === "Triggered"
                        ? "shrink-0 rounded-full bg-up/15 px-2 py-0.5 text-[10.5px] font-medium text-up"
                        : "shrink-0 rounded-full border border-line px-2 py-0.5 text-[10.5px] text-muted"
                    }
                  >
                    {alert.state}
                  </span>
                </div>
              ))}
              <p className="px-1 pt-1 text-[10.5px] text-faint">Example alerts — notified once per crossing.</p>
            </div>
            <CardFooter href="/alerts" cta="Open alerts" note="No spam, no firehose" />
          </article>

          <article className={CARD}>
            <CardHeader icon={NotebookPen} title="Journal" subtitle="Your record, turned into statistics" />
            <Bullets items={["Entries, exits, stops, targets", "Screenshots + tags", "Performance from your trades"]} />
            <div className={`${WIDGET} mt-6 flex flex-1 flex-col justify-center`}>
              <div className="grid grid-cols-3 gap-2">
                {JOURNAL_METRICS.map((metric) => (
                  <div key={metric.label} className="rounded-[12px] border border-line bg-surface px-2 py-3 text-center">
                    <p className="text-[19px] font-medium leading-none tracking-tight text-ink tabular">{metric.value}</p>
                    <p className="mt-1.5 text-[10px] font-medium uppercase tracking-[0.08em] text-faint">{metric.label}</p>
                  </div>
                ))}
              </div>
              <div className="mt-2.5 flex items-end gap-1.5 rounded-[12px] border border-line bg-surface px-4 pb-4 pt-5" aria-hidden="true">
                {[34, 52, 40, 66, 48, 78, 58, 84, 70, 92].map((height, index) => (
                  <span key={index} className="flex-1 rounded-t-[3px] bg-up/60" style={{ height: `${height * 0.6}px` }} />
                ))}
              </div>
              <p className="px-1 pt-2 text-[10.5px] text-faint">Sample figures — your numbers come from your own trades.</p>
            </div>
            <CardFooter href="/journal" cta="Open journal" note="Local or synced" />
          </article>
        </div>
      </div>
    </section>
  );
}
