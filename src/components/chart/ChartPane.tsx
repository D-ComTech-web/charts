"use client";

import { useCandles } from "@/lib/client/queries";
import { useMarketStream } from "@/lib/client/market-stream";
import { cls } from "@/lib/format";
import type { ChartSlot } from "@/store/chart";
import { usePreferences } from "@/store/preferences";
import { PriceChart } from "./PriceChart";

export interface ChartPaneProps {
  slot: ChartSlot;
  paneIndex: number;
  isActive: boolean;
  onActivate: () => void;
  selectedDrawingId: string | null;
  onSelectDrawing: (id: string | null) => void;
  replayIndex?: number;
  activeRing?: boolean;
  onOpenObjects?: () => void;
  onOpenChartSettings?: () => void;
}

/**
 * One chart slot: fetches its own candles (deduplicated by TanStack Query across panes)
 * and hands them to the Lightweight Charts (Dcom-Tech fork) renderer.
 */
export function ChartPane({
  slot,
  paneIndex,
  isActive,
  onActivate,
  selectedDrawingId,
  onSelectDrawing,
  replayIndex = 0,
  activeRing = true,
  onOpenObjects,
  onOpenChartSettings,
}: ChartPaneProps) {
  const quotesPollMs = usePreferences((s) => s.quotesPollMs);
  const query = useCandles(slot, quotesPollMs);
  // Opens the resolved provider's live subscription (Binance WS directly, Deriv/OANDA relayed over
  // the same-origin SSE proxy) and merges tick/candle updates into this pane's candle cache.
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
        selectedDrawingId={isActive ? selectedDrawingId : null}
        onSelectDrawing={(id) => {
          onSelectDrawing(id);
          if (id) onActivate();
        }}
        replay={replaying}
        loading={loading}
        error={error}
        onRetry={() => void query.refetch()}
        onOpenObjects={onOpenObjects}
        onOpenChartSettings={onOpenChartSettings}
      />
    </div>
  );
}
