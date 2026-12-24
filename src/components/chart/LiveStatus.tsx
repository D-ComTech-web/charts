"use client";

import { useEffect, useRef, useState } from "react";
import { Clock } from "lucide-react";
import { fmtPrice } from "@/lib/format";
import { formatCountdown, formatSpreadBps, formatSpreadPrice, nextBarClose, spreadInfo, type LiveMarketState } from "@/lib/live";
import { formatChartClock } from "@/lib/chart-format";
import { timeframeLabel, providerInfo, type ProviderId, type Timeframe } from "@/lib/types";
import type { ChartPalette } from "./palette";

export interface LegendBook {
  bid: number | null;
  ask: number | null;
  precision?: number | null;
  basis?: string | null;
}

export function BookQuote({
  provider,
  live,
  pal,
  showSpread = true,
  book,
}: {
  provider: ProviderId;
  live: LiveMarketState;
  pal: ChartPalette;
  showSpread?: boolean;
  /** Bid/ask forwarded from a non-Binance provider's live tick stream (OANDA, Deriv, relay). */
  book?: LegendBook;
}) {
  const fromBinanceBook = provider === "binance";
  const bid = fromBinanceBook ? live.bid : (book?.bid ?? null);
  const ask = fromBinanceBook ? live.ask : (book?.ask ?? null);
  const available = bid !== null || ask !== null;
  const spread = available && showSpread ? spreadInfo(bid, ask) : null;
  const digits = fromBinanceBook ? undefined : (book?.precision ?? undefined);
  const bidText = bid !== null ? fmtPrice(bid, digits) : "—";
  const askText = ask !== null ? fmtPrice(ask, digits) : "—";
  const info = providerInfo(provider);
  const title = fromBinanceBook
    ? "Live best bid and ask from the Binance book ticker WebSocket; spread is shown in price units and basis points."
    : available
      ? `Provider bid/ask from the ${info.label} live tick stream (${book?.basis ?? "mid"} chart price basis). Bid and ask are never swapped for mid.`
      : info.status === "sample"
        ? "Sample data has no bid/ask."
        : `${info.label} is a ${info.status === "delayed" ? "delayed archive" : "polling"} feed here and does not publish a live book on this chart.`;
  const aria = available
    ? `Bid ${bidText}, Ask ${askText}${spread ? `, spread ${formatSpreadPrice(spread.abs)} (${formatSpreadBps(spread.bps)})` : ""}`
    : `Bid and ask unavailable on this ${info.status === "delayed" ? "delayed" : "sample"} feed`;
  return (
    <span
      className="tabular inline-flex flex-wrap items-center gap-x-1.5 rounded-[5px] border border-line/80 bg-surface/70 px-1.5 py-[1px] leading-4 backdrop-blur-sm"
      title={title}
      aria-label={aria}
    >
      <span className="text-[10px] font-semibold uppercase tracking-wide text-faint">Bid</span>
      <span className="font-semibold" style={{ color: bid !== null ? pal.up : pal.faint }}>
        {bidText}
      </span>
      <span className="text-[10px] font-semibold uppercase tracking-wide text-faint">Ask</span>
      <span className="font-semibold" style={{ color: ask !== null ? pal.down : pal.faint }}>
        {askText}
      </span>
      {spread ? (
        <span className="hidden text-[10px] text-faint sm:inline">
          Spread {formatSpreadPrice(spread.abs)} · {formatSpreadBps(spread.bps)}
        </span>
      ) : null}
      {!available && info.status !== "live" ? (
        <span className="hidden text-[10px] text-faint lg:inline">{info.status === "delayed" ? "delayed feed" : "sample feed"}</span>
      ) : null}
      {fromBinanceBook && live.status !== "live" ? (
        <span className="text-[10px] font-medium" style={{ color: live.status === "connecting" || live.status === "idle" ? pal.muted : pal.warn }}>
          {live.status === "connecting" || live.status === "idle" ? "connecting…" : live.status === "reconnecting" ? "reconnecting…" : "no live book"}
        </span>
      ) : null}
    </span>
  );
}

export function BarCloseTimer({
  timeframe,
  barOpenTime,
  pal,
  onExpire,
}: {
  timeframe: Timeframe;
  barOpenTime: number;
  pal: ChartPalette;
  onExpire?: () => void;
}) {
  const [now, setNow] = useState<number | null>(null);
  const firedForRef = useRef<number | null>(null);

  useEffect(() => {
    setNow(Math.floor(Date.now() / 1000));
    const id = window.setInterval(() => setNow(Math.floor(Date.now() / 1000)), 500);
    return () => window.clearInterval(id);
  }, [barOpenTime, timeframe]);

  const closeAt = nextBarClose(timeframe, barOpenTime);
  const remaining = now === null ? 0 : Math.max(0, closeAt - now);
  const closingAtLabel = closeAt > 0 ? new Date(closeAt * 1000).toISOString().slice(11, 19) : null;

  useEffect(() => {
    if (now === null || closeAt <= 0 || remaining > 0) return;
    if (firedForRef.current === closeAt) return;
    firedForRef.current = closeAt;
    onExpire?.();
  }, [closeAt, remaining, now, onExpire]);

  if (now === null) return null;

  return (
    <span
      className="inline-flex items-center gap-1 rounded-[5px] border border-line/80 bg-surface/70 px-1.5 py-[1px] text-[10.5px] leading-4 text-muted backdrop-blur-sm"
      title={closingAtLabel ? `Time until the current ${timeframeLabel(timeframe)} candle closes (${closingAtLabel} UTC)` : "Bar close countdown"}
      aria-label={`${timeframeLabel(timeframe)} candle closes in ${formatCountdown(remaining)}${closingAtLabel ? `, at ${closingAtLabel} UTC` : ""}`}
    >
      <Clock size={11} style={{ color: pal.muted }} aria-hidden="true" />
      <span>{remaining > 0 ? "Closes in" : "Closing"}</span>
      <span className="tabular font-semibold text-ink">{formatCountdown(remaining)}</span>
    </span>
  );
}

export function UtcClock({ timeZone = "utc", hourFormat = "24" }: { timeZone?: "utc" | "local"; hourFormat?: "12" | "24" }) {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);
  if (now === null) return null;
  const clock = formatChartClock(now.getTime(), { timeZone, hourFormat });
  const zoneLabel = timeZone === "utc" ? "UTC" : "Local";
  return (
    <div
      className="pointer-events-none absolute bottom-2 right-2 z-30 flex items-center gap-1 rounded-[4px] border border-line bg-surface/90 px-1.5 py-0.5 text-[10.5px] leading-4 text-muted backdrop-blur-sm"
      title={`Current ${zoneLabel.toLowerCase()} time`}
      aria-label={`Current ${zoneLabel} time ${clock}`}
    >
      <Clock size={10} className="text-faint" aria-hidden="true" />
      <span className="tabular font-medium text-ink">{clock}</span>
      <span className="text-faint">{zoneLabel}</span>
    </div>
  );
}
