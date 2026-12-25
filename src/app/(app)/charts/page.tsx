import { Suspense } from "react";
import { ChartPageClient } from "@/components/chart/ChartPageClient";
import { Skeleton } from "@/components/ui";

export const metadata = {
  title: "Chart Terminal",
};

const RAIL_BUTTONS = Array.from({ length: 9 });
const PANEL_TABS = Array.from({ length: 8 });
const WATCHLIST_ROWS = Array.from({ length: 9 });
const CANDLE_BARS = Array.from({ length: 34 });

function barHeight(index: number) {
  const wave = 0.5 + 0.5 * Math.sin(index * 0.62 + 0.8);
  const drift = 0.72 + 0.28 * Math.cos(index * 0.27);
  return `${26 + Math.round(48 * wave * drift)}%`;
}

/**
 * Upcomers skeleton for the full-bleed chart workspace: SLK Radar's tab strip,
 * toolbar, drawing rail, side dock and right rail rendered as shimmer pills and
 * blocks while the client bundle hydrates.
 */
function ChartWorkspaceSkeleton() {
  return (
    <div role="status" aria-label="Loading chart workspace" className="flex h-[100dvh] w-full flex-col overflow-hidden bg-surface">
      <span className="sr-only">Loading chart workspace…</span>

      {/* Tab strip */}
      <div className="flex h-10 shrink-0 items-center gap-2 border-b border-line bg-bg-soft px-3" aria-hidden="true">
        <Skeleton className="h-[30px] w-32 rounded-full" />
        <Skeleton className="h-[30px] w-24 rounded-full" />
        <Skeleton className="h-7 w-7 rounded-full" />
        <div className="flex-1" />
        <Skeleton className="h-8 w-14 rounded-full" />
        <Skeleton className="h-8 w-24 rounded-full" />
      </div>

      {/* Main toolbar */}
      <div className="hidden h-[46px] shrink-0 items-center gap-2 border-b border-line bg-surface px-3 md:flex" aria-hidden="true">
        <Skeleton className="h-9 w-[140px] rounded-full" />
        <Skeleton className="h-9 w-9 rounded-full" />
        <Skeleton className="hidden h-9 w-24 rounded-full xl:block" />
        <Skeleton className="hidden h-9 w-24 rounded-full xl:block" />
        <Skeleton className="h-9 w-9 rounded-full xl:hidden" />
        <Skeleton className="h-9 w-24 rounded-full" />
        <div className="flex-1" />
        <Skeleton className="h-9 w-9 rounded-full" />
        <Skeleton className="h-9 w-9 rounded-full" />
        <Skeleton className="h-9 w-9 rounded-full" />
        <Skeleton className="h-9 w-9 rounded-full" />
        <Skeleton className="hidden h-9 w-16 rounded-full lg:block" />
        <Skeleton className="hidden h-9 w-28 rounded-full lg:block" />
      </div>

      {/* Workspace body: drawing rail, chart column, dock, right rail */}
      <div className="flex min-h-0 flex-1">
        <div className="hidden w-12 shrink-0 flex-col items-center gap-2 border-r border-line bg-surface py-3 md:flex" aria-hidden="true">
          {RAIL_BUTTONS.map((_, i) => (
            <Skeleton key={i} className="h-9 w-9 rounded-full" />
          ))}
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-5 bg-surface p-4 sm:p-6" aria-hidden="true">
          <div className="flex items-center gap-2.5">
            <Skeleton className="h-7 w-7 rounded-full" />
            <Skeleton className="h-3.5 w-32 rounded-full" />
            <Skeleton className="h-3.5 w-16 rounded-full" />
          </div>
          <div className="flex flex-1 items-end gap-1.5 sm:gap-2.5">
            {CANDLE_BARS.map((_, i) => (
              <div key={i} className="skeleton flex-1" style={{ height: barHeight(i) }} />
            ))}
          </div>
        </div>

        <div className="hidden w-[316px] shrink-0 flex-col border-l border-line bg-surface lg:flex" aria-hidden="true">
          <div className="flex h-9 items-center gap-2 border-b border-line px-3">
            <Skeleton className="h-4 w-28 rounded-full" />
            <div className="flex-1" />
            <Skeleton className="h-7 w-7 rounded-full" />
            <Skeleton className="h-7 w-7 rounded-full" />
          </div>
          <div className="space-y-3 p-3">
            {WATCHLIST_ROWS.map((_, i) => (
              <div key={i} className="flex items-center gap-2.5">
                <Skeleton className="h-6 w-6 rounded-full" />
                <Skeleton className="h-3.5 flex-1 rounded-full" />
                <Skeleton className="h-3.5 w-12 rounded-full" />
                <Skeleton className="h-3.5 w-10 rounded-full" />
              </div>
            ))}
          </div>
        </div>

        <div className="hidden w-10 shrink-0 flex-col items-center gap-2 border-l border-line bg-surface py-3 md:flex" aria-hidden="true">
          {PANEL_TABS.map((_, i) => (
            <Skeleton key={i} className="h-9 w-9 rounded-full" />
          ))}
        </div>
      </div>
    </div>
  );
}

export default function ChartsPage() {
  return (
    <Suspense fallback={<ChartWorkspaceSkeleton />}>
      <ChartPageClient />
    </Suspense>
  );
}
