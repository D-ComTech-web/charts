import Link from "next/link";
import { ArrowLeft, ChartCandlestick, LayoutDashboard, Radar } from "lucide-react";

export const metadata = {
  title: "Page not found",
};

export default function NotFound() {
  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-bg px-4 py-16">
      {/* Ambient background */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div className="absolute left-1/2 top-1/3 h-[420px] w-[420px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent/10 blur-3xl" />
        <div
          className="absolute inset-0 opacity-[0.35]"
          style={{
            backgroundImage:
              "linear-gradient(var(--color-line) 1px, transparent 1px), linear-gradient(90deg, var(--color-line) 1px, transparent 1px)",
            backgroundSize: "44px 44px",
            maskImage: "radial-gradient(ellipse at center, black 20%, transparent 72%)",
            WebkitMaskImage: "radial-gradient(ellipse at center, black 20%, transparent 72%)",
          }}
        />
      </div>

      <div className="relative w-full max-w-lg text-center">
        <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl border border-accent/30 bg-accent/10 text-accent shadow-[0_0_50px_-12px_var(--color-accent)]">
          <Radar size={26} />
        </div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-accent">Vantick · 404</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-ink sm:text-4xl">This level isn&apos;t on the chart</h1>
        <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-muted">
          The page you were looking for doesn&apos;t exist, moved, or the link is incomplete. Your workspace data is safe — nothing was changed. Use one of the routes below to get back to the markets.
        </p>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
          <Link
            href="/dashboard"
            className="focus-ring inline-flex h-10 items-center gap-2 rounded-lg bg-accent px-4 text-sm font-semibold text-accent-ink shadow-sm transition hover:bg-accent-strong"
          >
            <LayoutDashboard size={15} /> Dashboard
          </Link>
          <Link
            href="/charts"
            className="focus-ring inline-flex h-10 items-center gap-2 rounded-lg border border-line bg-surface-2 px-4 text-sm font-medium text-ink transition hover:bg-surface-3"
          >
            <ChartCandlestick size={15} /> Open charts
          </Link>
          <Link
            href="/"
            className="focus-ring inline-flex h-10 items-center gap-2 rounded-lg border border-line bg-surface-2 px-4 text-sm font-medium text-ink transition hover:bg-surface-3"
          >
            <ArrowLeft size={15} /> Home
          </Link>
        </div>

        <div className="mx-auto mt-8 grid max-w-md grid-cols-2 gap-2 text-left sm:grid-cols-4">
          {[
            ["Watchlist", "/watchlist"],
            ["Scanner", "/scanner"],
            ["Intelligence", "/intelligence"],
            ["Assistant", "/assistant"],
          ].map(([label, href]) => (
            <Link
              key={href}
              href={href!}
              className="focus-ring rounded-lg border border-line bg-surface/60 px-3 py-2 text-center text-xs font-medium text-muted transition hover:border-accent/30 hover:text-ink"
            >
              {label}
            </Link>
          ))}
        </div>

        <p className="mt-6 text-[11px] leading-relaxed text-faint">Tip: press <kbd className="rounded border border-line bg-surface-2 px-1 py-0.5 font-mono text-[10px]">Ctrl / ⌘ + K</kbd> anywhere in the workspace to jump to a page, instrument or action.</p>
      </div>
    </main>
  );
}
