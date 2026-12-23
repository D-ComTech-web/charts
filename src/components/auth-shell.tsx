import Link from "next/link";
import { Brand } from "@/components/brand";

export function AuthShell({ title, subtitle, children, footer }: { title: string; subtitle?: React.ReactNode; children: React.ReactNode; footer?: React.ReactNode }) {
  return (
    <div className="relative flex min-h-screen flex-col overflow-hidden bg-bg">
      <div className="bg-grid pointer-events-none absolute inset-0 opacity-60" aria-hidden="true" />
      <div className="pointer-events-none absolute -top-40 left-1/2 h-[420px] w-[720px] -translate-x-1/2 rounded-full bg-accent/10 blur-3xl" aria-hidden="true" />
      <header className="relative z-10 mx-auto flex h-16 w-full max-w-6xl items-center justify-between px-4 sm:px-6">
        <Brand />
        <Link href="/dashboard" className="text-sm font-medium text-muted transition hover:text-ink">
          Continue in local mode →
        </Link>
      </header>
      <main className="relative z-10 flex flex-1 items-center justify-center px-4 py-10">
        <div className="w-full max-w-md animate-fade-up">
          <div className="rounded-2xl border border-line-strong bg-surface p-6 shadow-[0_30px_80px_-40px_rgba(0,0,0,0.7)] sm:p-8">
            <h1 className="text-xl font-semibold tracking-tight text-ink sm:text-2xl">{title}</h1>
            {subtitle ? <p className="mt-1.5 text-sm leading-relaxed text-muted">{subtitle}</p> : null}
            <div className="mt-6">{children}</div>
          </div>
          {footer ? <div className="mt-5 text-center text-sm text-muted">{footer}</div> : null}
        </div>
      </main>
      <footer className="relative z-10 px-4 pb-6 text-center text-[11px] leading-relaxed text-faint">
        Vantick is an analysis workspace, not a broker. Nothing here is financial advice.
      </footer>
    </div>
  );
}
