"use client";

import { useEffect, useRef, useState } from "react";
import { Clock } from "lucide-react";
import { fmtPrice } from "@/lib/format";
import { formatCountdown, formatSpreadBps, formatSpreadPrice, nextBarClose, spreadInfo, type LiveMarketState } from "@/lib/live";
import { formatChartClock } from "@/lib/chart-format";
import { timeframeLabel, type ProviderId, type Timeframe } from "@/lib/types";
import type { ChartPalette } from "./palette";

export function BookQuote({
  provider,
  live,
  pal,
  showSpread = true,
}: {
  provider: ProviderId;
  live: LiveMarketState;
  pal: ChartPalette;
  showSpread?: boolean;
}) {
  const available = provider === "binance";
  const spread = available && showSpread ? spreadInfo(live.bid, live.ask) : null;
  const bidText = available && live.bid !== null ? fmtPrice(live.bid) : "—";
  const askText = available && live.ask !== null ? fmtPrice(live.ask) : "—";
  const title = available
    ? "Live best bid and ask from the Binance book ticker WebSocket; spread is shown in price units and basis points."
    : "Live bid/ask comes from the Binance order-book stream. This feed is delayed/sample and does not publish a live book.";
  const aria = available
    ? `Bid ${bidText}, Ask ${askText}${spread ? `, spread ${formatSpreadPrice(spread.abs)} (${formatSpreadBps(spread.bps)})` : ""}`
    : `Bid and ask unavailable on this ${provider === "yahoo" ? "delayed" : "sample"} feed`;
  return (
    <span
      className="tabular inline-flex flex-wrap items-center gap-x-1.5 rounded-[5px] border border-line/80 bg-surface/70 px-1.5 py-[1px] leading-4 backdrop-blur-sm"
      title={title}
      aria-label={aria}
    >
      <span className="text-[10px] font-semibold uppercase tracking-wide text-faint">Bid</span>
      <span className="font-semibold" style={{ color: available && live.bid !== null ? pal.up : pal.faint }}>
        {bidText}
      </span>
      <span className="text-[10px] font-semibold uppercase tracking-wide text-faint">Ask</span>
      <span className="font-semibold" style={{ color: available && live.ask !== null ? pal.down : pal.faint }}>
        {askText}
      </span>
      {spread ? (
        <span className="hidden text-[10px] text-faint sm:inline">
          Spread {formatSpreadPrice(spread.abs)} · {formatSpreadBps(spread.bps)}
        </span>
      ) : null}
      {!available ? <span className="hidden text-[10px] text-faint lg:inline">{provider === "yahoo" ? "delayed feed" : "sample feed"}</span> : null}
      {available && live.status !== "live" ? (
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
