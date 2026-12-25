"use client";

import Link from "next/link";

export function BrandMark({ size = 30 }: { size?: number }) {
  return (
    <span
      className="inline-flex items-center justify-center rounded-[10px] bg-gradient-to-br from-[#0072f5] to-[#52a8ff] shadow-[0_6px_20px_-6px_var(--c-accent)]"
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <svg width={size * 0.62} height={size * 0.62} viewBox="0 0 24 24" fill="none">
        <path d="M4 6.5L12 19L20 6.5" stroke="var(--c-accent-ink)" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="12" cy="19" r="2" fill="var(--c-accent-ink)" />
      </svg>
    </span>
  );
}

export function Brand({ compact = false, href = "/" }: { compact?: boolean; href?: string }) {
  return (
    <Link href={href} className="focus-ring flex items-center gap-2.5 rounded-lg" aria-label="Vantick home">
      <BrandMark />
      {!compact ? (
        <span className="flex flex-col leading-none">
          <span className="text-[17px] font-semibold tracking-tight text-ink">Vantick</span>
          <span className="mt-1 text-[10px] font-medium uppercase tracking-[0.18em] text-faint">AI trading workspace</span>
        </span>
      ) : null}
    </Link>
  );
}
