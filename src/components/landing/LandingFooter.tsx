import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { BrandMark } from "@/components/brand";

const COLUMNS: Array<{ title: string; links: Array<{ href: string; label: string }> }> = [
  {
    title: "Product",
    links: [
      { href: "/charts", label: "Charts" },
      { href: "/scanner", label: "Scanner" },
      { href: "/alerts", label: "Alerts" },
      { href: "/journal", label: "Journal" },
      { href: "/backtesting", label: "Backtesting" },
      { href: "/assistant", label: "AI assistant" },
    ],
  },
  {
    title: "Workspace",
    links: [
      { href: "/dashboard", label: "Dashboard" },
      { href: "/watchlist", label: "Watchlist" },
      { href: "/intelligence", label: "Intelligence" },
      { href: "/performance", label: "Performance" },
      { href: "/settings", label: "Settings" },
    ],
  },
  {
    title: "Learn",
    links: [
      { href: "#product", label: "Why Vantick" },
      { href: "#setup", label: "Set up" },
      { href: "#engine", label: "Engine" },
      { href: "#data", label: "Data trust" },
      { href: "#faq", label: "FAQ" },
    ],
  },
  {
    title: "Account",
    links: [
      { href: "/login", label: "Log in" },
      { href: "/signup", label: "Create account" },
      { href: "/reset-password", label: "Reset password" },
    ],
  },
];

export function LandingFooter() {
  return (
    <footer className="border-t border-line bg-bg-soft">
      <div className="mx-auto w-full max-w-[1240px] px-5 py-14 sm:px-6">
        <div className="grid gap-10 lg:grid-cols-[1fr_1.8fr_1fr]">
          <div className="max-w-[340px]">
            <Link href="/" className="focus-ring inline-flex items-center gap-2.5 rounded-lg" aria-label="Vantick home">
              <BrandMark size={28} />
              <span className="text-[17px] font-semibold tracking-tight text-ink">Vantick</span>
            </Link>
            <p className="mt-4 text-[12.5px] leading-relaxed text-faint">
              Vantick is an educational market-analysis workspace. Nothing here is financial advice or a solicitation to trade.
              Markets involve risk; simulated and historical results do not guarantee future performance.
            </p>
            <p className="mt-4 text-[12.5px] leading-relaxed text-faint">
              Market data: Binance spot (live) · Yahoo Finance (delayed) · local sample generator.
            </p>
          </div>

          <nav className="grid grid-cols-2 gap-8 sm:grid-cols-4" aria-label="Footer">
            {COLUMNS.map((column) => (
              <div key={column.title}>
                <h3 className="text-[11.5px] font-semibold uppercase tracking-[0.14em] text-faint">{column.title}</h3>
                <ul className="mt-4 space-y-2.5">
                  {column.links.map((link) => (
                    <li key={link.label}>
                      <Link href={link.href} className="text-[13.5px] text-muted transition hover:text-ink">
                        {link.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>

          <div className="rounded-[22px] border border-line bg-surface p-6">
            <p className="text-[11.5px] font-semibold uppercase tracking-[0.14em] text-info">Start free</p>
            <h3 className="mt-2.5 text-balance text-[20px] font-medium leading-[1.2] tracking-[-0.02em] text-ink">
              Open the charts, or sync them across devices.
            </h3>
            <p className="mt-2 text-[13px] leading-relaxed text-muted">No card, no brokerage connection, no paid tier.</p>
            <div className="mt-5 flex flex-col gap-2.5">
              <Link
                href="/signup"
                className="focus-ring inline-flex h-11 items-center justify-center gap-2 rounded-full bg-accent px-5 text-[14px] font-medium text-accent-ink transition hover:bg-accent-strong"
              >
                Create free account <ArrowUpRight size={15} aria-hidden="true" />
              </Link>
              <Link
                href="/charts"
                className="focus-ring inline-flex h-11 items-center justify-center rounded-full border border-line-strong px-5 text-[14px] font-medium text-ink transition hover:bg-surface-2"
              >
                Open the charts
              </Link>
            </div>
          </div>
        </div>

        <div className="mt-12 flex flex-col gap-2 border-t border-line pt-6 text-[12px] text-faint sm:flex-row sm:items-center sm:justify-between">
          <p>© {new Date().getFullYear()} Vantick. Research and review only — no brokerage connection.</p>
          <p>Illustrations on this page use simulated values and are not live market data.</p>
        </div>
      </div>
    </footer>
  );
}
