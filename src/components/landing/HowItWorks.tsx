"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, BellRing, ChartCandlestick, Check, NotebookPen, Radar } from "lucide-react";
import type { LucideIcon } from "lucide-react";

interface Step {
  id: string;
  label: string;
  meta: string;
  body: string;
  href: string;
  cta: string;
  icon: LucideIcon;
}

const STEPS: Step[] = [
  {
    id: "scan",
    label: "Scan",
    meta: "Ranked setups",
    body: "Run the deterministic scanner on crypto or macro instruments, filtered by bias and minimum score. Every row lists the checklist that produced it.",
    href: "/scanner",
    cta: "Open the scanner",
    icon: Radar,
  },
  {
    id: "investigate",
    label: "Investigate",
    meta: "Structure + drawings",
    body: "Open any row straight into the chart with structure overlays, indicators and your drawings already in place — no re-plotting.",
    href: "/charts",
    cta: "Open charts",
    icon: ChartCandlestick,
  },
  {
    id: "alert",
    label: "Alert",
    meta: "Edge-triggered",
    body: "Set conditions on price, RSI, moving-average crosses, BOS or CHoCH. Each alert fires once per crossing and keeps a trigger history.",
    href: "/alerts",
    cta: "Open alerts",
    icon: BellRing,
  },
  {
    id: "review",
    label: "Review",
    meta: "Journal → statistics",
    body: "Log entries, exits, stops and targets, then read win rate, profit factor and expectancy computed from your own record.",
    href: "/journal",
    cta: "Open the journal",
    icon: NotebookPen,
  },
];

const NODE_CENTERS = [16, 39, 62, 85];
const CURVES = NODE_CENTERS.map((center) => {
  const y = (center / 100) * 460;
  return `M 324 ${y.toFixed(0)} C 380 ${y.toFixed(0)}, 378 230, 432 230`;
});

function cx(...parts: Array<string | false | undefined>) {
  return parts.filter(Boolean).join(" ");
}

export function HowItWorks() {
  const [active, setActive] = useState(0);
  const baseId = useId();

  return (
    <section id="workflow" className="scroll-mt-32 border-t border-line">
      <div className="mx-auto grid w-full max-w-[1240px] items-center gap-10 px-5 py-20 sm:px-6 lg:grid-cols-2 lg:gap-16 lg:py-28">
        <div className="relative overflow-hidden rounded-[26px] border border-line bg-surface p-5 sm:p-6">
          <div className="bg-grid pointer-events-none absolute inset-0 opacity-60" aria-hidden="true" />

          <div className="relative h-[420px] sm:h-[460px]">
            <svg
              viewBox="0 0 600 460"
              preserveAspectRatio="none"
              className="pointer-events-none absolute inset-0 h-full w-full"
              aria-hidden="true"
            >
              {CURVES.map((path, index) => (
                <path
                  key={path}
                  d={path}
                  fill="none"
                  stroke={index === active ? "var(--c-accent)" : "var(--c-line-strong)"}
                  strokeWidth={index === active ? 2 : 1.25}
                  opacity={index === active ? 1 : 0.65}
                  vectorEffect="non-scaling-stroke"
                />
              ))}
              <circle cx="432" cy="230" r="4" fill="var(--c-accent)" opacity="0.9" />
            </svg>

            {STEPS.map((step, index) => {
              const isActive = index === active;
              const Icon = step.icon;
              return (
                <button
                  key={step.id}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => setActive(index)}
                  style={{ top: `${NODE_CENTERS[index]}%` }}
                  className={cx(
                    "focus-ring absolute left-[4%] flex w-[50%] -translate-y-1/2 items-center gap-3 rounded-[14px] border px-3 py-3 text-left backdrop-blur transition",
                    isActive
                      ? "border-accent bg-surface-2 shadow-[0_14px_40px_-20px_var(--c-accent)]"
                      : "border-line bg-surface/85 hover:border-line-strong",
                  )}
                >
                  <span
                    className={cx(
                      "flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border",
                      isActive ? "border-accent/40 bg-accent/15 text-info" : "border-line bg-bg-soft text-faint",
                    )}
                  >
                    <Icon size={16} aria-hidden="true" />
                  </span>
                  <span className="min-w-0">
                    <span
                      className={cx(
                        "block truncate text-[13.5px] font-medium leading-tight sm:text-[14.5px]",
                        isActive ? "text-ink" : "text-muted",
                      )}
                    >
                      {step.label}
                    </span>
                    <span className="mt-0.5 hidden text-[11px] leading-tight text-faint sm:block">{step.meta}</span>
                  </span>
                </button>
              );
            })}

            <div className="absolute right-[3%] top-1/2 w-[25%] -translate-y-1/2 rounded-[18px] border border-accent/60 bg-accent/10 p-3 text-center backdrop-blur sm:p-4">
              <span className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-accent text-accent-ink">
                <Check size={18} aria-hidden="true" />
              </span>
              <p className="mt-2.5 text-[13px] font-medium leading-tight text-ink sm:text-[14px]">One dataset</p>
              <p className="mt-1 text-[10.5px] leading-tight text-faint">read + written by every step</p>
            </div>
          </div>

          <p className="relative mt-4 text-[11px] leading-relaxed text-faint">
            Illustrative flow — each move reads and writes the same store, so nothing needs re-entering.
          </p>
        </div>

        <div>
          <h2 className="text-balance text-[40px] font-semibold leading-[0.95] tracking-[-0.045em] text-ink sm:text-[56px] lg:text-[64px]">
            How it works
          </h2>
          <p className="mt-4 max-w-[440px] text-[15.5px] leading-[1.65] text-muted">
            Four moves, one dataset. Each step hands its context to the next — the setup you scanned is the chart you mark
            up, the alert you set and the trade you review.
          </p>

          <ul className="mt-9 border-t border-line">
            {STEPS.map((step, index) => {
              const isActive = index === active;
              const panelId = `${baseId}-panel-${step.id}`;
              return (
                <li key={step.id} className="border-b border-line">
                  <button
                    type="button"
                    aria-expanded={isActive}
                    aria-controls={panelId}
                    onClick={() => setActive(index)}
                    className="focus-ring flex w-full items-center justify-between gap-4 rounded-sm py-5 text-left"
                  >
                    <span className="flex items-baseline gap-4">
                      <span className={cx("font-mono text-[12px]", isActive ? "text-info" : "text-faint")}>
                        {String(index + 1).padStart(2, "0")}
                      </span>
                      <span
                        className={cx(
                          "text-[24px] font-medium leading-none tracking-[-0.025em] transition sm:text-[28px]",
                          isActive ? "text-ink" : "text-faint",
                        )}
                      >
                        {step.label}
                      </span>
                    </span>
                    <span className="hidden text-[12px] text-faint sm:block">{step.meta}</span>
                  </button>

                  {isActive ? (
                    <div id={panelId} className="pb-6 pl-9 sm:pl-10">
                      <p className="max-w-[460px] text-[14.5px] leading-[1.7] text-muted">{step.body}</p>
                      <Link
                        href={step.href}
                        className="focus-ring mt-4 inline-flex items-center gap-1.5 rounded-sm text-[13.5px] font-medium text-info transition hover:text-ink"
                      >
                        {step.cta} <ArrowUpRight size={14} aria-hidden="true" />
                      </Link>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </section>
  );
}
