import Link from "next/link";
import { ArrowUpRight, Cloud, Download, HardDrive, ShieldCheck } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { SectionHeading } from "@/components/landing/SectionHeading";

const POINTS: Array<{ icon: LucideIcon; title: string; body: string }> = [
  {
    icon: HardDrive,
    title: "Local-first",
    body: "Layouts, drawings, watchlists, journals and presets save in this browser with no account at all.",
  },
  {
    icon: Cloud,
    title: "Optional accounts",
    body: "Email sign-up, sign-in and password reset when you connect your own Supabase project.",
  },
  {
    icon: ShieldCheck,
    title: "Row-level security",
    body: "Every synced table is scoped to the signed-in user, so accounts only ever read their own rows.",
  },
  {
    icon: Download,
    title: "Export anytime",
    body: "Take your workspace out as JSON and bring it back later — no vendor lock-in.",
  },
];

const ROWS: Array<{ icon: LucideIcon; label: string; value: string }> = [
  { icon: HardDrive, label: "Local browser storage", value: "Always on" },
  { icon: Cloud, label: "Supabase sync", value: "Optional" },
  { icon: ShieldCheck, label: "Row-level security", value: "Per user" },
  { icon: Download, label: "Export as JSON", value: "Anytime" },
];

export function AccessSplit() {
  return (
    <section id="access" className="scroll-mt-24 border-y border-line bg-bg-soft">
      <div className="mx-auto grid w-full max-w-[1240px] items-center gap-12 px-5 py-20 sm:px-6 lg:grid-cols-[1.15fr_1fr] lg:gap-16 lg:py-28">
        <div>
          <SectionHeading
            align="left"
            eyebrow="Access"
            title="Chart for free."
            accent="Sync when you want."
            description="Pick how you want to run Vantick: entirely in your browser with no account, or connected to your own Supabase project for accounts and multi-device sync. No paid tier, no brokerage connection."
          />

          <ul className="mt-9 grid gap-5 sm:grid-cols-2">
            {POINTS.map((point) => (
              <li key={point.title}>
                <div className="flex items-center gap-2.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] border border-line bg-surface text-info">
                    <point.icon size={15} aria-hidden="true" />
                  </span>
                  <h3 className="text-[15px] font-medium text-ink">{point.title}</h3>
                </div>
                <p className="mt-2.5 text-[13.5px] leading-[1.65] text-muted">{point.body}</p>
              </li>
            ))}
          </ul>

          <div className="mt-9 flex flex-wrap items-center gap-3">
            <Link
              href="/signup"
              className="focus-ring inline-flex h-12 items-center gap-2 rounded-full bg-accent px-6 text-[15px] font-medium text-accent-ink transition hover:bg-accent-strong"
            >
              Create free account <ArrowUpRight size={16} aria-hidden="true" />
            </Link>
            <Link
              href="/dashboard"
              className="focus-ring inline-flex h-12 items-center gap-2 rounded-full border border-line-strong px-6 text-[15px] font-medium text-ink transition hover:bg-surface-2"
            >
              Open the workspace
            </Link>
          </div>
          <p className="mt-4 text-[12.5px] leading-relaxed text-faint">
            AI chat needs a server-side <span className="font-mono text-[11.5px] text-muted">GROQ_API_KEY</span>. Without it, every deterministic chart,
            structure, alert, journal and backtesting feature still works.
          </p>
        </div>

        <div className="mx-auto w-full max-w-[380px]">
          <div className="rounded-[38px] border border-line-strong bg-surface p-2.5 shadow-[0_40px_90px_-40px_rgba(0,0,0,0.9)]">
            <div className="rounded-[30px] border border-line bg-bg-soft p-5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-faint">Workspace data</p>
                  <p className="mt-1 text-[17px] font-medium tracking-[-0.015em] text-ink">Yours, with real access control</p>
                </div>
                <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-up" aria-hidden="true" />
              </div>

              <ul className="mt-5 space-y-2">
                {ROWS.map((row) => (
                  <li key={row.label} className="flex items-center gap-3 rounded-[14px] border border-line bg-surface px-3.5 py-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] border border-line bg-surface-2 text-info">
                      <row.icon size={14} aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1 truncate text-[13px] text-ink">{row.label}</span>
                    <span className="shrink-0 text-[11.5px] text-faint">{row.value}</span>
                  </li>
                ))}
              </ul>

              <div className="mt-5 rounded-[16px] border border-line bg-surface p-4">
                <p className="text-[12.5px] leading-[1.6] text-muted">
                  Without Supabase credentials the whole workspace runs locally — no silent fallbacks, and data labels are always visible.
                </p>
                <Link
                  href="/settings"
                  className="focus-ring mt-3 inline-flex items-center gap-1.5 text-[13px] font-medium text-info transition hover:text-ink"
                >
                  Data and sync settings <ArrowUpRight size={13} aria-hidden="true" />
                </Link>
              </div>
            </div>
          </div>
          <p className="mt-4 text-center text-[11.5px] text-faint">Illustration of the access model, not a live account screen.</p>
        </div>
      </div>
    </section>
  );
}
