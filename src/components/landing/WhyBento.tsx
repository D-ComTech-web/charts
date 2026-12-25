import type { LucideIcon } from "lucide-react";
import { ChartCandlestick, NotebookPen, Radar, Sparkles } from "lucide-react";
import { CardChart } from "@/components/landing/ChartArt";
import { SectionHeading } from "@/components/landing/SectionHeading";
import { ALERT_CONDITIONS } from "@/lib/alerts";
import { INDICATOR_DEFS } from "@/lib/indicators";
import { INSTRUMENTS } from "@/lib/market/instruments";

const ASSET_LABELS: Record<string, string> = {
  crypto: "Crypto",
  forex: "Forex",
  stocks: "Stocks",
  indices: "Indices",
  commodities: "Commodities",
  synthetic: "Synthetic",
};

const ASSET_BREAKDOWN = Object.entries(
  INSTRUMENTS.reduce<Record<string, number>>((acc, instrument) => {
    acc[instrument.assetClass] = (acc[instrument.assetClass] ?? 0) + 1;
    return acc;
  }, {}),
)
  .map(([assetClass, count]) => ({ label: ASSET_LABELS[assetClass] ?? assetClass, count }))
  .sort((a, b) => b.count - a.count);

const MARKET_PILLS = INSTRUMENTS.filter((i) => i.assetClass !== "synthetic" && !i.symbol.startsWith("DEMO"))
  .slice(0, 20)
  .map((i) => i.display);

const SCAN_ROWS = [
  { symbol: "BTCUSDT", bias: "Long", score: 86, checks: ["BOS", "RSI 58", "FVG below"], up: true },
  { symbol: "EURUSD", bias: "Short", score: 71, checks: ["CHoCH", "SMA20 < SMA50", "Premium"], up: false },
  { symbol: "XAUUSD", bias: "Long", score: 64, checks: ["HL", "Sweep", "Discount"], up: true },
];

const JOURNAL_METRICS = [
  { value: "61%", label: "Win rate" },
  { value: "1.84", label: "Profit factor" },
  { value: "+0.42R", label: "Expectancy" },
];

const CARD = "relative flex flex-col overflow-hidden rounded-[22px] border border-line bg-surface p-6 sm:p-7";

function CardTitle({ icon: Icon, title, subtitle }: { icon: LucideIcon; title: string; subtitle: string }) {
  return (
    <div className="text-center">
      <span className="mx-auto mb-4 flex h-10 w-10 items-center justify-center rounded-[12px] border border-line bg-surface-2 text-info">
        <Icon size={18} aria-hidden="true" />
      </span>
      <h3 className="text-balance text-[21px] font-medium leading-[1.18] tracking-[-0.02em] text-ink">{title}</h3>
      <p className="mx-auto mt-2 max-w-[320px] text-pretty text-[13.5px] leading-[1.6] text-muted">{subtitle}</p>
    </div>
  );
}

export function WhyBento() {
  return (
    <section id="product" className="scroll-mt-24">
      <div className="mx-auto w-full max-w-[1240px] px-5 py-20 sm:px-6 lg:py-28">
        <SectionHeading
          eyebrow="Why Vantick"
          title="One workspace for"
          accent="the whole research loop"
          description="Most tools stop at a chart. Vantick closes the loop — spot a setup, mark it up, set an alert, log the trade and measure what actually worked."
        />

        <div className="mt-12 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {/* Chart workspace */}
          <article className={CARD}>
            <CardTitle
              icon={ChartCandlestick}
              title="A terminal-grade chart workspace"
              subtitle="10 timeframes, 5 chart types, 1–4 chart layouts and bar replay."
            />
            <div className="mt-6 flex flex-1 flex-col justify-end">
              <div className="rounded-[16px] border border-line bg-bg-soft p-2.5">
                <div className="flex items-center justify-between px-1.5 pb-2 text-[11px]">
                  <span className="flex items-center gap-2 font-semibold text-ink">
                    BTCUSDT <span className="font-normal text-muted">1H</span>
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-accent/15 px-2 py-0.5 text-[10.5px] font-medium text-info">
                    14 drawing tools
                  </span>
                </div>
                <CardChart />
              </div>
              <p className="mt-2 px-1 text-[10.5px] text-faint">Illustration — simulated series, not live market data.</p>
            </div>
          </article>

          {/* Catalog of instruments */}
          <article className={CARD}>
            <div className="text-center">
              <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-info">{INSTRUMENTS.length} instruments</p>
              <h3 className="mt-3 text-balance text-[24px] font-medium leading-[1.15] tracking-[-0.02em] text-ink">
                One catalog, {ASSET_BREAKDOWN.length} asset classes
              </h3>
              <p className="mx-auto mt-2 max-w-[300px] text-[13.5px] leading-[1.6] text-muted">
                Crypto, forex, stocks, indices, commodities and synthetics — all searchable from the same picker.
              </p>
            </div>
            <ul className="mt-6 grid flex-1 grid-cols-2 content-center gap-2">
              {ASSET_BREAKDOWN.map((asset) => (
                <li key={asset.label} className="rounded-[14px] border border-line bg-bg-soft px-4 py-3">
                  <p className="text-[20px] font-medium leading-none tracking-tight text-ink tabular">{asset.count}</p>
                  <p className="mt-1.5 text-[11px] font-medium uppercase tracking-[0.12em] text-faint">{asset.label}</p>
                </li>
              ))}
            </ul>
          </article>

          {/* Scanner */}
          <article className={CARD}>
            <CardTitle
              icon={Radar}
              title="A scanner with a paper trail"
              subtitle="Every row shows the exact checklist that produced its score — no black-box ratings."
            />
            <div className="mt-6 flex flex-1 flex-col justify-center gap-2">
              {SCAN_ROWS.map((row) => (
                <div key={row.symbol} className="rounded-[14px] border border-line bg-bg-soft px-3.5 py-3">
                  <div className="flex items-center justify-between gap-2 text-[12.5px]">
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
          </article>

          {/* Journal analytics */}
          <article className={CARD}>
            <CardTitle
              icon={NotebookPen}
              title="Journal → analytics"
              subtitle="Log entries, exits, stops and targets; win rate, profit factor and expectancy are computed from your trades."
            />
            <div className="mt-6 flex flex-1 flex-col justify-center">
              <div className="grid grid-cols-3 gap-2">
                {JOURNAL_METRICS.map((metric) => (
                  <div key={metric.label} className="rounded-[14px] border border-line bg-bg-soft px-2 py-4 text-center">
                    <p className="text-[19px] font-medium leading-none tracking-tight text-ink tabular">{metric.value}</p>
                    <p className="mt-2 text-[10px] font-medium uppercase tracking-[0.1em] text-faint">{metric.label}</p>
                  </div>
                ))}
              </div>
              <div className="mt-3 flex items-end gap-1.5 rounded-[14px] border border-line bg-bg-soft px-4 pb-4 pt-5" aria-hidden="true">
                {[34, 52, 40, 66, 48, 78, 58, 84, 70, 92].map((h, i) => (
                  <span key={i} className="flex-1 rounded-t-[3px] bg-up/60" style={{ height: `${h * 0.6}px` }} />
                ))}
              </div>
              <p className="mt-2 px-1 text-[10.5px] text-faint">Sample journal figures — your numbers come from your own trades.</p>
            </div>
          </article>

          {/* Markets */}
          <article className={CARD}>
            <CardTitle
              icon={Sparkles}
              title="Wide market access"
              subtitle="Live crypto, delayed macro and local sample series — each labelled wherever it appears."
            />
            <div className="mt-6 flex flex-1 flex-col justify-center overflow-hidden">
              <div
                className="flex flex-wrap justify-center gap-2"
                style={{ maskImage: "linear-gradient(to right, transparent, black 14%, black 86%, transparent)" }}
              >
                {MARKET_PILLS.map((label) => (
                  <span key={label} className="rounded-full border border-line bg-surface-2 px-3 py-1.5 text-[12px] text-muted">
                    {label}
                  </span>
                ))}
              </div>
              <p className="mt-4 text-center text-[12px] text-faint">
                {INDICATOR_DEFS.length} indicators · {ALERT_CONDITIONS.length} alert conditions included
              </p>
            </div>
          </article>

          {/* AI accent card */}
          <article className="relative flex flex-col overflow-hidden rounded-[22px] bg-accent p-6 text-accent-ink sm:p-7">
            <div className="text-center">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-accent-ink/30 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.14em]">
                <Sparkles size={11} aria-hidden="true" /> AI assistant
              </span>
              <h3 className="mt-4 text-balance text-[23px] font-medium leading-[1.15] tracking-[-0.02em]">
                AI that only knows what it was given
              </h3>
              <p className="mx-auto mt-2 max-w-[300px] text-[13.5px] leading-[1.6] text-accent-ink/85">
                Answers are built from computed chart context — candles, indicators, structure zones — never invented prices.
              </p>
            </div>
            <div className="mt-6 flex flex-1 flex-col justify-center gap-2.5">
              <p className="ml-auto max-w-[85%] rounded-[14px] rounded-br-[4px] bg-accent-ink/15 px-3.5 py-2.5 text-[12.5px]">
                What&apos;s the structure on BTCUSDT 1H?
              </p>
              <p className="max-w-[92%] rounded-[14px] rounded-bl-[4px] bg-accent-ink px-3.5 py-3 text-[12.5px] leading-relaxed text-accent">
                Last close broke the prior swing high at 104.20. RSI is 58.1 and a bullish FVG sits between 101.80 and 102.60.
              </p>
            </div>
          </article>
        </div>
      </div>
    </section>
  );
}
