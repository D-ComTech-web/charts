import Link from "next/link";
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
      { href: "#setup", label: "Choose your workspace" },
      { href: "#workflow", label: "How it works" },
      { href: "#surfaces", label: "Surfaces" },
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
      <div className="mx-auto w-full max-w-[1240px] px-5 py-16 sm:px-6">
        <div className="grid gap-12 lg:grid-cols-[1fr_2.1fr]">
          <div className="max-w-[320px]">
            <Link href="/" className="focus-ring inline-flex items-center gap-2.5 rounded-lg" aria-label="Vantick home">
              <BrandMark size={28} />
              <span className="text-[19px] font-semibold tracking-tight text-ink">Vantick</span>
            </Link>
            <p className="mt-5 text-[13.5px] leading-[1.7] text-muted">
              A free, browser-first trading workspace: charts, market structure, scanner, alerts, journal, backtesting and
              chart-aware AI on one dataset.
            </p>
            <p className="mt-4 text-[12px] leading-relaxed text-faint">
              Market data: Binance spot (live) · Yahoo Finance (delayed) · local sample generator.
            </p>
          </div>

          <nav className="grid grid-cols-2 gap-8 sm:grid-cols-4" aria-label="Footer">
            {COLUMNS.map((column) => (
              <div key={column.title}>
                <h3 className="text-[15px] font-medium text-ink">{column.title}</h3>
                <ul className="mt-4 space-y-3">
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
        </div>

        <div className="mt-14 border-t border-line pt-8">
          <div className="space-y-3.5 text-[12px] leading-[1.75] text-faint">
            <p>
              <span className="font-medium text-muted">Educational workspace.</span> Vantick is a research and review tool.
              Nothing in it is financial advice, a recommendation, or a solicitation to buy or sell any instrument. Markets
              involve risk; historical and simulated results never guarantee future performance.
            </p>
            <p>
              <span className="font-medium text-muted">No brokerage connection.</span> Vantick does not connect to a broker,
              hold funds, or place orders. It never asks for trading account credentials.
            </p>
            <p>
              <span className="font-medium text-muted">Illustrations.</span> Chart art, readouts, scan rows, alert examples
              and journal figures shown on this page use simulated values and are labelled as illustrations wherever they
              appear.
            </p>
            <p>
              <span className="font-medium text-muted">Your data.</span> In local mode, layouts, drawings, journals and
              presets stay in this browser. With an optional Supabase account, synced rows are scoped to the signed-in user
              with row-level security, and you can export your workspace as JSON at any time.
            </p>
          </div>

          <div className="mt-8 flex flex-col gap-2 border-t border-line pt-6 text-[12px] text-faint sm:flex-row sm:items-center sm:justify-between">
            <p>© {new Date().getFullYear()} Vantick. Research and review only — no brokerage connection.</p>
            <p>Built with Next.js, Lightweight Charts and Supabase.</p>
          </div>
        </div>
      </div>
    </footer>
  );
}
