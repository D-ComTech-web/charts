"use client";

import { useMemo, useState } from "react";
import { Check, Minus, Radar, X } from "lucide-react";
import { Badge, EmptyState, Select, Spinner } from "@/components/ui";
import { buildBiasAlerts, buildBiasSnapshot, higherTimeframe, type BiasAlert, type BiasPillar, type BiasSnapshot, type PillarState } from "@/lib/bias-alerts";
import { toast } from "@/lib/client/toast";
import { useCandles } from "@/lib/client/queries";
import { cls, fmtDateTime, fmtPrice } from "@/lib/format";
import { instrumentLabel } from "@/lib/market/instruments";
import { timeframeLabel, type Candle } from "@/lib/types";
import { drawingContextKey, useChart, type ChartSlot } from "@/store/chart";

const PERIODS = [
  { value: 30, label: "Last 30 days" },
  { value: 14, label: "Last 14 days" },
  { value: 7, label: "Last 7 days" },
];

const STATE_ICON: Record<PillarState, typeof Check> = { aligned: Check, unclear: Minus, against: X };
const STATE_TONE: Record<PillarState, string> = { aligned: "text-up", unclear: "text-faint", against: "text-down" };

function PillarRow({ pillar, dense = false }: { pillar: BiasPillar; dense?: boolean }) {
  const Icon = STATE_ICON[pillar.state];
  return (
    <li className={cls("flex items-start gap-2", dense ? "gap-1.5" : "gap-2")}>
      <span className={cls("mt-[2px] flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border border-current/30", STATE_TONE[pillar.state])}>
        <Icon size={9} strokeWidth={3} aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className={cls("block text-[11.5px] font-medium leading-4", pillar.state === "aligned" ? "text-ink" : "text-muted")}>{pillar.label}</span>
        {!dense ? <span className="block text-[10.5px] leading-4 text-faint">{pillar.detail}</span> : null}
      </span>
      <span className="sr-only">
        {pillar.label}: {pillar.state}
        {dense ? ` — ${pillar.detail}` : ""}
      </span>
      {dense ? <span className="shrink-0 text-[10.5px] capitalize leading-4 text-faint">{pillar.state}</span> : null}
    </li>
  );
}

function SnapshotCard({ snapshot }: { snapshot: BiasSnapshot }) {
  const tone = snapshot.side === "bullish" ? "up" : snapshot.side === "bearish" ? "down" : "neutral";
  const label = snapshot.side === "neutral" ? "Neutral" : snapshot.side === "bullish" ? "Bullish bias" : "Bearish bias";
  const aligned = snapshot.pillars.filter((p) => p.state === "aligned").length;
  return (
    <section className="rounded-[10px] border border-line bg-surface-2/40 p-3" aria-label="Current money-flow bias">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-faint">Money-flow bias</p>
        <span className="text-[10.5px] font-medium text-faint">{snapshot.chain}</span>
      </div>
      <div className="mt-2 flex items-center gap-2">
        <Badge tone={tone}>{label}</Badge>
        <span className="text-[10.5px] text-muted">{aligned} / 3 pillars aligned</span>
      </div>
      <p className="mt-2 text-[11px] leading-relaxed text-muted">
        {timeframeLabel(snapshot.htf)} structure {snapshot.htfTrend} · {timeframeLabel(snapshot.ltf)} structure {snapshot.ltfTrend}
        {snapshot.lastEvent
          ? ` · last ${snapshot.lastEvent.kind} ${snapshot.lastEvent.direction} at ${fmtPrice(snapshot.lastEvent.price)}`
          : " · no confirmed break yet"}
      </p>
      <ul className="mt-2.5 space-y-1.5">
        {snapshot.pillars.map((p) => (
          <PillarRow key={p.key} pillar={p} />
        ))}
      </ul>
    </section>
  );
}

function AlertCard({ alert, onDraw }: { alert: BiasAlert; onDraw: (alert: BiasAlert) => void }) {
  const tone = alert.side === "bullish" ? "up" : "down";
  const risk = Math.abs(alert.entry - alert.stop);
  return (
    <article className="rounded-[10px] border border-line bg-surface p-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone={tone}>{alert.side === "bullish" ? "Bullish" : "Bearish"}</Badge>
          <Badge tone="neutral">{alert.kind}</Badge>
        </div>
        <span className="tabular shrink-0 text-[10.5px] text-faint">{alert.aligned} / 3</span>
      </div>
      <p className="tabular mt-1.5 text-[11px] text-muted">
        {fmtDateTime(alert.time)} UTC · {alert.chain} · break at {fmtPrice(alert.entry)}
      </p>
      <ul className="mt-2 space-y-1">
        {alert.pillars.map((p) => (
          <PillarRow key={p.key} pillar={p} dense />
        ))}
      </ul>
      <div className="mt-2 flex items-end justify-between gap-2 border-t border-line/70 pt-2">
        <dl className="tabular grid grid-cols-3 gap-2 text-[10.5px] leading-4">
          <div>
            <dt className="text-faint">Entry</dt>
            <dd className="font-medium text-ink">{fmtPrice(alert.entry)}</dd>
          </div>
          <div>
            <dt className="text-faint">Stop</dt>
            <dd className="font-medium text-down">{fmtPrice(alert.stop)}</dd>
          </div>
          <div>
            <dt className="text-faint">Target</dt>
            <dd className="font-medium text-up">{fmtPrice(alert.target)}</dd>
          </div>
        </dl>
        <button
          type="button"
          onClick={() => onDraw(alert)}
          title={`Draw this ${alert.side} bias on the chart (2R position from the break)`}
          className="focus-ring inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-md border border-line bg-surface-2 px-2 text-[11px] font-medium text-ink transition-colors hover:bg-surface-3"
        >
          <Radar size={12} aria-hidden="true" /> Draw
        </button>
      </div>
      <span className="sr-only">
        Risk {fmtPrice(risk)} per unit, reward-to-risk 2.
      </span>
    </article>
  );
}

/**
 * SLK Radar "Bias alerts from the bot" right-rail module.
 * The reference lists the alerts its bot sent over the last 30 days and draws
 * them on the chart with one press. Here the same read is computed on the
 * device from the chart's own candles using the two-timeframe chain
 * (e.g. 4H → 1H) and the three documented pillars — Structure, Liquidity,
 * Key level — so nothing leaves the browser and no history is fabricated.
 */
export function BiasAlertsPanel({
  slot,
  candles,
  onDrawingCreated,
}: {
  slot: ChartSlot;
  candles: Candle[];
  onDrawingCreated?: (drawingId: string) => void;
}) {
  const [periodDays, setPeriodDays] = useState(30);
  const htf = higherTimeframe(slot.timeframe);
  const htfQuery = useCandles({ provider: slot.provider, symbol: slot.symbol, timeframe: htf });
  const htfCandles = htfQuery.data?.candles ?? [];
  const instrument = instrumentLabel(slot.provider, slot.symbol);

  const snapshot = useMemo(() => buildBiasSnapshot(candles, htfCandles, { ltf: slot.timeframe, htf }), [candles, htfCandles, slot.timeframe, htf]);
  const alerts = useMemo(
    () => buildBiasAlerts(candles, htfCandles, { ltf: slot.timeframe, htf, nowMs: Date.now(), lookbackDays: periodDays }),
    [candles, htfCandles, slot.timeframe, htf, periodDays],
  );

  const drawAlert = (alert: BiasAlert) => {
    const store = useChart.getState();
    // A drawn alert belongs to this chart's own timeframe; another pane's timeframe would misplace it.
    if (alert.ltf !== slot.timeframe) return;
    const color = alert.side === "bullish" ? store.appearance.upColor : store.appearance.downColor;
    const id = store.addDrawing(drawingContextKey(slot), {
      kind: alert.side === "bullish" ? "long" : "short",
      points: [
        { time: alert.candleTime, price: alert.entry },
        { time: alert.candleTime, price: alert.stop },
      ],
      color,
      width: 1,
      lineStyle: "solid",
      extra: { rr: 2 },
    });
    onDrawingCreated?.(id);
    toast(`Bias alert drawn · ${alert.kind} ${alert.side}`, {
      kind: "success",
      message: `${instrument} ${timeframeLabel(slot.timeframe)} · entry ${fmtPrice(alert.entry)} · stop ${fmtPrice(alert.stop)} · 2R target ${fmtPrice(alert.target)}`,
    });
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-line px-3 py-2">
        <Select
          aria-label="Bias alert period"
          value={periodDays}
          onChange={(e) => setPeriodDays(Number(e.target.value))}
          className="h-8 w-auto border-transparent bg-transparent pl-0 pr-7 text-[12px] font-medium text-ink hover:bg-surface-2"
        >
          {PERIODS.map((p) => (
            <option key={p.value} value={p.value}>
              {p.label}
            </option>
          ))}
        </Select>
        {htfQuery.isFetching && !htfQuery.data ? <Spinner size={13} /> : null}
      </header>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
        {candles.length === 0 ? (
          <EmptyState icon={<Radar size={18} />} title="Waiting for candles" description="Bias reads appear once this chart's data has loaded." />
        ) : (
          <>
            {snapshot ? <SnapshotCard snapshot={snapshot} /> : null}

            <div className="flex items-center justify-between gap-2 pt-0.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-faint">Bias alerts</p>
              <span className="text-[10.5px] text-faint">
                {alerts.length} {alerts.length === 1 ? "alert" : "alerts"} · {instrument} · {timeframeLabel(slot.timeframe)}
              </span>
            </div>

            {alerts.length === 0 ? (
              <EmptyState
                icon={<Radar size={18} />}
                title="No aligned bias alerts"
                description={`No ${timeframeLabel(slot.timeframe)} structure break inside the last ${periodDays} days lined up with enough of the three pillars on the loaded history.`}
                className="rounded-[10px] border border-dashed border-line py-6"
              />
            ) : (
              <div className="space-y-2">
                {alerts.map((alert) => (
                  <AlertCard key={alert.id} alert={alert} onDraw={drawAlert} />
                ))}
              </div>
            )}

            <p className="text-[10.5px] leading-relaxed text-faint">
              Derived on-device from the loaded {timeframeLabel(slot.timeframe)} candles and the {timeframeLabel(htf)} chain. Deterministic technical
              screen — not a prediction or investment advice. Alerts are recomputed from the visible history, so older ones age out as new bars arrive.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
