import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { BrandMark } from "@/components/brand";

export function AuthShell({
  title,
  subtitle,
  eyebrow = "Vantick account",
  children,
  footer,
}: {
  title: string;
  subtitle?: React.ReactNode;
  eyebrow?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <div className="relative flex min-h-screen flex-col overflow-hidden bg-bg">
      <div className="bg-grid pointer-events-none absolute inset-0 opacity-60" aria-hidden="true" />
      <header className="relative z-10 mx-auto flex h-[68px] w-full max-w-[1240px] items-center justify-between gap-4 px-5 sm:px-6">
        <Link href="/" className="focus-ring flex items-center gap-2.5 rounded-lg" aria-label="Vantick home">
          <BrandMark size={30} />
          <span className="text-[19px] font-semibold tracking-tight text-ink">Vantick</span>
        </Link>
        <Link
          href="/dashboard"
          className="focus-ring inline-flex h-10 items-center gap-1.5 rounded-full border border-line bg-surface/60 px-4 text-[14px] text-muted backdrop-blur transition hover:bg-surface-2 hover:text-ink"
        >
          Continue in local mode <ArrowUpRight size={15} aria-hidden="true" />
        </Link>
      </header>

      <main className="relative z-10 flex flex-1 items-center justify-center px-4 py-10 sm:py-14">
        <div className="w-full max-w-[460px] animate-fade-up">
          <div className="text-center">
            <p className="inline-flex items-center gap-1.5 rounded-full border border-accent/40 bg-accent/10 px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-info">
              <span className="h-1.5 w-1.5 rounded-full bg-info" aria-hidden="true" />
              {eyebrow}
            </p>
            <h1 className="mt-4 text-balance text-[32px] font-semibold leading-[1] tracking-[-0.04em] text-ink sm:text-[38px]">{title}</h1>
            {subtitle ? <p className="mx-auto mt-3 max-w-[380px] text-pretty text-[14.5px] leading-[1.65] text-muted">{subtitle}</p> : null}
          </div>

          <div className="mt-7 rounded-[26px] border border-line bg-surface/85 p-5 shadow-[var(--c-shadow)] backdrop-blur-xl sm:p-7">{children}</div>
          {footer ? <div className="mt-5 text-center text-[13.5px] text-muted">{footer}</div> : null}
        </div>
      </main>

      <footer className="relative z-10 px-4 pb-6 text-center text-[11.5px] leading-relaxed text-faint">
        Vantick is an analysis workspace, not a broker. Nothing here is financial advice.
      </footer>
    </div>
  );
}
