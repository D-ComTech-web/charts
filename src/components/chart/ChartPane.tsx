"use client";

import { useMarketStream } from "@/lib/client/market-stream";
import { useCandles } from "@/lib/client/queries";
import { cls } from "@/lib/format";
import type { ChartSlot } from "@/store/chart";
import { usePreferences } from "@/store/preferences";
import { PriceChart } from "./PriceChart";

export interface ChartPaneProps {
  slot: ChartSlot;
  paneIndex: number;
  isActive: boolean;
  onActivate: () => void;
  selectedDrawingIds: string[];
  onSelectDrawings: (ids: string[]) => void;
  replayIndex?: number;
  activeRing?: boolean;
}

/**
 * One chart slot: fetches its own candles (deduplicated by TanStack Query across panes)
 * and hands them to the Lightweight Charts renderer.
 */
export function ChartPane({
  slot,
  paneIndex,
  isActive,
  onActivate,
  selectedDrawingIds,
  onSelectDrawings,
  replayIndex = 0,
  activeRing = true,
}: ChartPaneProps) {
  const quotesPollMs = usePreferences((s) => s.quotesPollMs);
  const query = useCandles(slot, quotesPollMs);
  useMarketStream(slot, query);
  const all = query.data?.candles ?? [];
  const replaying = replayIndex > 0;
  const candles = replaying ? all.slice(0, Math.max(1, Math.min(replayIndex, all.length))) : all;
  const loading = query.isPending || (query.isFetching && all.length === 0);
  const error = query.isError ? (query.error instanceof Error ? query.error.message : "Market data request failed.") : null;

  return (
    <div className={cls("h-full w-full overflow-hidden bg-surface transition-shadow", activeRing ? (isActive ? "shadow-[inset_0_0_0_1px_var(--c-accent)]" : "") : "")}>
      <PriceChart
        slot={slot}
        candles={candles}
        paneIndex={paneIndex}
        isActive={isActive}
        onActivate={onActivate}
        selectedDrawingIds={isActive ? selectedDrawingIds : []}
        onSelectDrawings={(ids) => {
          onSelectDrawings(ids);
          if (ids.length > 0) onActivate();
        }}
        replay={replaying}
        loading={loading}
        error={error}
        onRetry={() => void query.refetch()}
      />
    </div>
  );
}
