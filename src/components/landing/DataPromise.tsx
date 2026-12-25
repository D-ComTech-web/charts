import Link from "next/link";
import { ArrowUpRight } from "lucide-react";

const MOSAIC = [
  { symbol: "BTCUSDT", price: "104.20", badge: "+1.18%", tone: "up" },
  { symbol: "EURUSD", price: "1.0871", badge: "+0.42%", tone: "up" },
  { symbol: "XAUUSD", price: "3,412.6", badge: "+0.41%", tone: "up" },
  { symbol: "SPX500", price: "5,214.3", badge: "-0.12%", tone: "down" },
  { symbol: "ETHUSDT", price: "3,205.4", badge: "+2.05%", tone: "up" },
  { symbol: "AAPL", price: "228.14", badge: "+0.63%", tone: "up" },
  { symbol: "GBPUSD", price: "1.2712", badge: "-0.18%", tone: "down" },
  { symbol: "US100", price: "18,432.0", badge: "+0.87%", tone: "up" },
  { symbol: "TSLA", price: "246.90", badge: "-0.44%", tone: "down" },
  { symbol: "USOIL", price: "71.42", badge: "+0.31%", tone: "up" },
  { symbol: "SOLUSDT", price: "184.72", badge: "+1.64%", tone: "up" },
  { symbol: "DE40", price: "18,204.5", badge: "+0.22%", tone: "up" },
];

const SOURCES = [
  { label: "Binance spot", status: "Live crypto", tone: "text-up" },
  { label: "Yahoo Finance", status: "Delayed macro", tone: "text-warn" },
  { label: "Local generator", status: "Sample data", tone: "text-info" },
];

export function DataPromise() {
  return (
    <section id="data" className="relative isolate scroll-mt-32 overflow-hidden border-y border-line">
      <div className="pointer-events-none absolute inset-0 select-none" aria-hidden="true">
        <div
          className="absolute inset-[-14%] grid grid-cols-2 gap-3 p-6 opacity-60 blur-[2px] sm:grid-cols-3 lg:grid-cols-4"
          style={{ transform: "rotate(-3deg)" }}
        >
          {[...MOSAIC, ...MOSAIC].map((item, index) => (
            <div key={`${item.symbol}-${index}`} className="rounded-[16px] border border-line bg-surface p-4">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="font-mono text-muted">{item.symbol}</span>
                <span className={item.tone === "up" ? "text-up" : "text-down"}>{item.badge}</span>
              </div>
              <p className="mt-3 text-[20px] font-medium leading-none tracking-tight text-ink tabular">{item.price}</p>
              <div className="mt-3 flex h-9 items-end gap-1">
                {[36, 58, 44, 72, 52, 84, 64, 92].map((height, barIndex) => (
                  <span
                    key={barIndex}
                    className={item.tone === "up" ? "flex-1 rounded-sm bg-up/45" : "flex-1 rounded-sm bg-down/45"}
                    style={{ height: `${height}%` }}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
        <div className="absolute inset-0 bg-bg/72" />
        <div className="absolute inset-0 bg-gradient-to-b from-bg via-bg/40 to-bg" />
      </div>

      <div className="relative mx-auto max-w-[1160px] px-5 py-28 text-center sm:px-6 sm:py-36 lg:py-44">
        <p className="text-[12px] font-semibold uppercase tracking-[0.18em] text-muted">Data trust</p>
        <h2 className="mx-auto mt-5 max-w-[1080px] text-balance text-[44px] font-semibold leading-[0.92] tracking-[-0.055em] text-ink sm:text-[68px] lg:text-[84px]">
          Live, delayed, sample —
          <span className="block text-info">always labelled.</span>
        </h2>
        <p className="mx-auto mt-7 max-w-[600px] text-pretty text-[15.5px] leading-[1.65] text-muted sm:text-[17px]">
          Every chart, quote, scan row and AI answer carries its data status. If a source is unavailable, Vantick tells you
          instead of quietly showing something else.
        </p>

        <ul className="mt-7 flex flex-wrap items-center justify-center gap-2">
          {SOURCES.map((source) => (
            <li
              key={source.label}
              className="flex items-center gap-2 rounded-full border border-line bg-surface/80 px-3.5 py-1.5 text-[12.5px] text-muted backdrop-blur"
            >
              <span className="font-medium text-ink">{source.label}</span>
              <span className="text-faint">·</span>
              <span className={source.tone}>{source.status}</span>
            </li>
          ))}
        </ul>

        <div className="mt-9 flex flex-col items-center gap-4">
          <Link
            href="/charts"
            className="focus-ring inline-flex h-13 items-center gap-2 rounded-full bg-accent px-7 py-3.5 text-[15px] font-medium text-accent-ink transition hover:bg-accent-strong"
          >
            Open the workspace <ArrowUpRight size={16} aria-hidden="true" />
          </Link>
          <p className="max-w-[480px] text-center text-[12.5px] leading-relaxed text-faint">
            No brokerage connection and no order placement. Vantick is a research and review workspace, not financial advice.
          </p>
        </div>
      </div>
    </section>
  );
}
