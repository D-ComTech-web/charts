import Link from "next/link";
import { ArrowUpRight, BellRing, NotebookPen } from "lucide-react";
import { BrandMark } from "@/components/brand";
import { ALERT_CONDITIONS } from "@/lib/alerts";
import { INSTRUMENTS } from "@/lib/market/instruments";
import { TIMEFRAMES } from "@/lib/types";

const RIBBON = [
  { href: "/charts", title: "Charts", sub: "Candles, structure, replay" },
  { href: "/scanner", title: "Scanner", sub: "Ranked setups, explained" },
  { href: "/journal", title: "Journal", sub: "Your record, measured" },
];

const NAV = [
  { href: "/charts", label: "Charts" },
  { href: "/scanner", label: "Scanner" },
  { href: "/alerts", label: "Alerts" },
  { href: "/journal", label: "Journal" },
  { href: "/backtesting", label: "Backtesting" },
  { href: "/assistant", label: "AI" },
];

export function TopRibbon() {
  return (
    <div className="hidden border-b border-line bg-bg-soft lg:block">
      <div className="mx-auto flex h-12 w-full max-w-[1240px] items-stretch justify-between gap-4 px-5 text-[12px] sm:px-6">
        <nav aria-label="Product surfaces" className="flex items-stretch">
          {RIBBON.map((item, index) => (
            <Link
              key={item.href}
              href={item.href}
              className={`focus-ring group flex flex-col justify-center rounded-sm ${
                index === 0 ? "" : "ml-5 border-l border-line pl-5"
              }`}
            >
              <span className="text-[12.5px] font-medium leading-none text-ink transition group-hover:text-info">
                {item.title}
              </span>
              <span className="mt-1.5 text-[11px] leading-none text-faint">{item.sub}</span>
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          <Link
            href="/journal"
            className="focus-ring hidden items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1.5 text-[11.5px] text-muted transition hover:text-ink lg:inline-flex"
          >
            <NotebookPen size={11} aria-hidden="true" />
            {INSTRUMENTS.length} instruments · {TIMEFRAMES.length} timeframes
          </Link>
          <Link
            href="/alerts"
            className="focus-ring hidden items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1.5 text-[11.5px] text-muted transition hover:text-ink lg:inline-flex"
          >
            <BellRing size={11} aria-hidden="true" />
            {ALERT_CONDITIONS.length} alert conditions
          </Link>
        </div>
      </div>
    </div>
  );
}

export function LandingHeader() {
  return (
    <header className="border-b border-line bg-bg/85 backdrop-blur-xl">
      <div className="mx-auto flex h-[68px] w-full max-w-[1240px] items-center gap-8 px-5 sm:px-6">
        <Link href="/" className="focus-ring flex w-fit shrink-0 items-center gap-2.5 rounded-lg" aria-label="Vantick home">
          <BrandMark size={30} />
          <span className="text-[19px] font-semibold tracking-tight text-ink">Vantick</span>
        </Link>

        <nav className="hidden items-center lg:flex" aria-label="Workspace pages">
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="focus-ring rounded-full px-3.5 py-2 text-[14px] text-muted transition hover:text-ink"
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-2">
          <a
            href="#faq"
            className="focus-ring hidden rounded-full px-3 py-2 text-[14px] text-muted transition hover:text-ink md:inline-flex"
          >
            FAQ
          </a>
          <Link
            href="/login"
            className="focus-ring hidden rounded-full px-3 py-2 text-[14px] text-muted transition hover:text-ink sm:inline-flex"
          >
            Log in
          </Link>
          <Link
            href="/signup"
            className="focus-ring inline-flex h-10 items-center gap-1.5 rounded-full bg-accent px-4 text-[14px] font-medium text-accent-ink transition hover:bg-accent-strong"
          >
            Start free <ArrowUpRight size={15} aria-hidden="true" />
          </Link>
        </div>
      </div>

      <nav className="flex gap-1 overflow-x-auto border-t border-line px-4 py-2 lg:hidden" aria-label="Workspace pages">
        {NAV.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className="shrink-0 rounded-full px-3 py-1.5 text-[13px] text-muted transition hover:bg-surface-2 hover:text-ink"
          >
            {item.label}
          </Link>
        ))}
      </nav>
    </header>
  );
}
