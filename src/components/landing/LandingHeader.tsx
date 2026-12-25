import Link from "next/link";
import { ArrowRight, ArrowUpRight, Sparkles } from "lucide-react";
import { BrandMark } from "@/components/brand";

const NAV = [
  { href: "#product", label: "Product" },
  { href: "#setup", label: "Workspace" },
  { href: "#engine", label: "Engine" },
  { href: "#data", label: "Data" },
  { href: "#ai", label: "AI" },
  { href: "#faq", label: "FAQ" },
];

export function AnnouncementBar() {
  return (
    <div className="border-b border-line bg-surface">
      <div className="mx-auto flex h-11 w-full max-w-[1240px] items-center justify-center gap-2.5 px-4 text-[13px] text-muted">
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-accent/15 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-info">
          <Sparkles size={11} aria-hidden="true" /> New
        </span>
        <span className="hidden truncate sm:inline">Charts, structure, alerts, journal and chart-aware AI are live in Vantick.</span>
        <span className="min-w-0 truncate sm:hidden">Charts, structure &amp; AI are live.</span>
        <a href="#product" className="inline-flex shrink-0 items-center gap-1 font-medium text-ink transition hover:text-info">
          See what&apos;s new <ArrowRight size={13} aria-hidden="true" />
        </a>
      </div>
    </div>
  );
}

export function LandingHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-bg/85 backdrop-blur-xl">
      <div className="mx-auto grid h-[68px] w-full max-w-[1240px] grid-cols-[1fr_auto_1fr] items-center gap-4 px-5 sm:px-6">
        <Link href="/" className="focus-ring flex w-fit items-center gap-2.5 rounded-lg" aria-label="Vantick home">
          <BrandMark size={32} />
          <span className="text-[19px] font-semibold tracking-tight text-ink">Vantick</span>
        </Link>

        <nav className="hidden items-center gap-1 lg:flex" aria-label="Landing sections">
          {NAV.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="rounded-full px-3.5 py-2 text-[14px] text-muted transition hover:bg-surface-2 hover:text-ink"
            >
              {item.label}
            </a>
          ))}
        </nav>

        <div className="flex items-center justify-end gap-2.5">
          <Link
            href="/login"
            className="focus-ring hidden h-10 items-center rounded-full border border-line-strong px-4 text-[14px] font-medium text-ink transition hover:bg-surface-2 sm:inline-flex"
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

      <nav className="flex gap-1 overflow-x-auto border-t border-line px-4 py-2 lg:hidden" aria-label="Landing sections">
        {NAV.map((item) => (
          <a
            key={item.href}
            href={item.href}
            className="shrink-0 rounded-full px-3 py-1.5 text-[13px] text-muted transition hover:bg-surface-2 hover:text-ink"
          >
            {item.label}
          </a>
        ))}
      </nav>
    </header>
  );
}
