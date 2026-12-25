"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, ChevronDown, GitCompareArrows, Radio } from "lucide-react";
import { Badge, Modal } from "@/components/ui";
import { cls, fmtPrice, fmtTime } from "@/lib/format";
import { ApiError, fetchCompare, type CandleResponse, type CompareProviderRow } from "@/lib/client/api";
import { useProviderStatus, useQuotes } from "@/lib/client/queries";
import { findInstrument, instrumentLabel } from "@/lib/market/instruments";
import { isLegacyForexProvider, isManualOnlyFor, selectableSourcesFor } from "@/lib/market/routing-priority";
import {
  CONNECTION_STATE_LABEL,
  providerInfo,
  type AssetClass,
  type ConnectionState,
  type Instrument,
  type ProviderId,
  type Timeframe,
} from "@/lib/types";
import { useMarketStatusEntry } from "@/store/market-status";

const POP = "absolute left-0 top-full z-50 mt-1.5 w-[350px] max-w-[calc(100vw-1.5rem)] rounded-[10px] border border-line bg-surface p-2 shadow-[var(--c-shadow)] animate-fade-up";

function stateTone(state: ConnectionState | undefined, fallbackStatus: "live" | "delayed" | "sample"): "up" | "warn" | "down" | "neutral" | "purple" {
  if (!state) return fallbackStatus === "live" ? "up" : fallbackStatus === "delayed" ? "warn" : "purple";
  if (state === "live") return "up";
  if (state === "delayed" || state === "stale" || state === "degraded") return "warn";
  if (state === "demo") return "purple";
  if (state === "auth_error" || state === "rate_limited" || state === "subscription_error" || state === "offline" || state === "not_configured") return "down";
  return "neutral";
}

function clockLabel(epochMs: number | null | undefined): string {
  if (!epochMs || !Number.isFinite(epochMs)) return "—";
  return new Date(epochMs).toLocaleTimeString("en-GB", { hour12: false, timeZone: "UTC" });
}

export interface ProviderSourceBarProps {
  slot: { provider: ProviderId; symbol: string; timeframe: Timeframe };
  data?: CandleResponse;
  onSelect: (provider: ProviderId, symbol: string) => void;
}

/**
 * Chart data-source selector. Shows which provider actually supplies the chart, its honest
 * connection/data status, latest bid/ask/spread/price basis, lets the user switch provider for
 * the same instrument (which reloads that provider's full history) and opens the comparison tool.
 */
export function ProviderSourceBar({ slot, data, onSelect }: ProviderSourceBarProps) {
  const [open, setOpen] = useState(false);
  const [compareOpen, setCompareOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  const resolvedProvider = data?.provider ?? slot.provider;
  const resolvedSymbol = data?.symbol ?? slot.symbol;
  const slotKey = `${slot.provider}:${slot.symbol}:${slot.timeframe}`;
  const entry = useMarketStatusEntry(slotKey);
  const providersQ = useProviderStatus();

  const instrument = findInstrument(resolvedProvider, resolvedSymbol);
  const assetClass: AssetClass = instrument?.assetClass ?? data?.assetClass ?? (resolvedProvider === "deriv" ? "synthetic" : resolvedProvider === "binance" ? "crypto" : "forex");
  const routeKey = instrument?.routeKey;

  const sources = useMemo<Instrument[]>(() => {
    const list = selectableSourcesFor(routeKey, assetClass);
    if (list.length > 0) return list;
    // Discovered-but-not-catalogued instruments still show the active provider.
    return [
      {
        symbol: resolvedSymbol,
        display: instrumentLabel(resolvedProvider, resolvedSymbol),
        name: instrument?.name ?? resolvedSymbol,
        provider: resolvedProvider,
        assetClass,
        status: providerInfo(resolvedProvider).status,
      },
    ];
  }, [routeKey, assetClass, resolvedProvider, resolvedSymbol, instrument?.name]);

  const providerMap = useMemo(() => new Map((providersQ.data?.providers ?? []).map((p) => [p.id, p])), [providersQ.data]);
  const readySources = useMemo(
    () => sources.filter((src) => providerMap.get(src.provider)?.configured !== false),
    [sources, providerMap],
  );
  const canSwitch = readySources.length > 1;

  const quotesQ = useQuotes(resolvedProvider, [resolvedSymbol], 8000, sources.length > 0);
  const quote = quotesQ.data?.quotes.find((q) => q.symbol === resolvedSymbol) ?? quotesQ.data?.quotes[0];

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const bid = entry?.bid ?? quote?.bid ?? null;
  const ask = entry?.ask ?? quote?.ask ?? null;
  const spread = entry?.spread ?? quote?.spread ?? null;
  const precision = entry?.precision ?? quote?.precision ?? undefined;
  const basis = entry?.priceBasis ?? quote?.basis ?? "mid";
  const state = entry?.state;
  const providerStatus = providerInfo(resolvedProvider).status;
  const stateText = state ? CONNECTION_STATE_LABEL[state] : providerStatus === "live" ? "LIVE" : providerStatus === "delayed" ? "DELAYED" : "DEMO";
  const showBook = resolvedProvider !== "demo" && (bid !== null || ask !== null);
  const activeHealth = providerMap.get(resolvedProvider)?.health;

  return (
    <div ref={rootRef} className="relative flex shrink-0 items-center gap-1.5">
      {canSwitch ? (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-haspopup="menu"
          aria-expanded={open}
          aria-label={`Data source: ${providerInfo(resolvedProvider).label}, ${stateText}. Change data source`}
          title={`Data source: ${providerInfo(resolvedProvider).label} (${providerInfo(resolvedProvider).id}). ${readySources.length} sources available for ${instrumentLabel(slot.provider, slot.symbol)}. History and live updates for this chart come only from the source shown.`}
          className="focus-ring flex h-9 cursor-pointer items-center gap-1.5 rounded-[9px] border border-line bg-surface px-2.5 text-[12.5px] font-medium text-ink transition-colors hover:bg-surface-2"
        >
          <Radio size={13} className="shrink-0 text-muted" aria-hidden="true" />
          <span className="hidden truncate sm:inline">{providerInfo(resolvedProvider).label}</span>
          <Badge tone={stateTone(state, providerStatus)} className="!px-1.5 !py-0 !text-[10px]">
            {stateText}
          </Badge>
          <ChevronDown size={13} className="shrink-0 text-muted" aria-hidden="true" />
        </button>
      ) : (
        <span
          title={`Data source: ${providerInfo(resolvedProvider).label} (${providerInfo(resolvedProvider).id}) — the only source for ${instrumentLabel(slot.provider, slot.symbol)}. History and live updates for this chart come only from it.`}
          className="flex h-9 items-center gap-1.5 rounded-[9px] border border-line bg-surface px-2.5 text-[12.5px] font-medium text-ink"
        >
          <Radio size={13} className="shrink-0 text-muted" aria-hidden="true" />
          <span className="hidden truncate sm:inline">{providerInfo(resolvedProvider).label}</span>
          <Badge tone={stateTone(state, providerStatus)} className="!px-1.5 !py-0 !text-[10px]">
            {stateText}
          </Badge>
        </span>
      )}

      {showBook ? (
        <span
          className="tabular hidden items-center gap-x-1.5 rounded-[6px] border border-line/80 bg-surface/70 px-1.5 py-[2px] text-[10.5px] leading-4 text-muted xl:inline-flex"
          title={`${providerInfo(resolvedProvider).label} latest book: bid ${fmtPrice(bid, precision)}, ask ${fmtPrice(ask, precision)}${spread !== null ? `, spread ${fmtPrice(spread, precision)}` : ""}. Price basis: ${basis}.`}
        >
          <span className="font-semibold uppercase tracking-wide text-faint">Bid</span>
          <span className="font-semibold text-up">{fmtPrice(bid, precision)}</span>
          <span className="font-semibold uppercase tracking-wide text-faint">Ask</span>
          <span className="font-semibold text-down">{fmtPrice(ask, precision)}</span>
          {spread !== null ? (
            <span className="hidden 2xl:inline">
              Spread {fmtPrice(spread, precision)} · basis {basis}
            </span>
          ) : null}
        </span>
      ) : null}

      <span
        className="tabular hidden rounded-[6px] border border-line/80 bg-surface/70 px-1.5 py-[2px] text-[10.5px] leading-4 text-muted 2xl:inline"
        title="Time of the last data update received for this chart (UTC)."
      >
        Last update {clockLabel(entry?.lastUpdate)}
      </span>

      {data?.routing?.fallback && data.routing.reason ? (
        <span className="hidden max-w-[220px] truncate text-[10.5px] text-warn 2xl:inline" title={data.routing.reason}>
          Auto-fallback from {providerInfo(data.routing.requestedProvider).label}
        </span>
      ) : null}

      {open && canSwitch ? (
        <div role="menu" aria-label="Data sources" className={POP}>
          <div className="flex items-center justify-between gap-2 px-2 pb-1.5 pt-1">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-faint">Data source · {instrumentLabel(slot.provider, slot.symbol)}</p>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                setCompareOpen(true);
              }}
              className="focus-ring inline-flex cursor-pointer items-center gap-1 rounded-md border border-line px-1.5 py-0.5 text-[11px] font-medium text-muted transition-colors hover:bg-surface-2 hover:text-ink"
            >
              <GitCompareArrows size={12} aria-hidden="true" /> Compare
            </button>
          </div>
          <div className="max-h-[320px] overflow-y-auto">
            {sources.map((src) => {
              const active = src.provider === resolvedProvider && src.symbol === resolvedSymbol;
              const info = providerInfo(src.provider);
              const config = providerMap.get(src.provider);
              const configured = config?.configured !== false;
              const manualOnly = isManualOnlyFor(assetClass, src.provider);
              const legacy = assetClass === "forex" && isLegacyForexProvider(src.provider);
              return (
                <button
                  key={`${src.provider}:${src.symbol}`}
                  type="button"
                  role="menuitemradio"
                  aria-checked={active}
                  disabled={!configured}
                  aria-disabled={!configured}
                  title={
                    configured
                      ? undefined
                      : `Not available yet — set ${config?.missingEnv.join(", ") || "the provider credentials"} to use ${info.label}.`
                  }
                  onClick={() => {
                    setOpen(false);
                    if (!active) onSelect(src.provider, src.symbol);
                  }}
                  className={cls(
                    "flex w-full items-center justify-between gap-2 rounded-md px-2 py-2 text-left transition-colors",
                    configured ? "cursor-pointer hover:bg-surface-2" : "cursor-not-allowed opacity-55",
                    active && "bg-accent/[0.08]",
                  )}
                >
                  <span className="min-w-0">
                    <span className="flex items-center gap-1.5">
                      <span className="truncate text-[13px] font-semibold text-ink">{info.label}</span>
                      <Badge tone={info.status === "live" ? "up" : info.status === "delayed" ? "warn" : "purple"} className="!px-1.5 !py-0 !text-[10px]">
                        {info.status === "live" ? "Live" : info.status === "delayed" ? "Delayed" : "Sample"}
                      </Badge>
                      {active ? <Check size={13} className="shrink-0 text-accent" aria-hidden="true" /> : null}
                    </span>
                    <span className="block truncate text-[11px] text-muted">
                      {src.symbol}
                      {legacy ? " · legacy · manual only" : manualOnly ? " · manual only" : ""}
                      {!configured ? ` · needs ${config?.missingEnv.join(", ") || "configuration"}` : ""}
                    </span>
                  </span>
                  <span className="shrink-0 text-right text-[10.5px] text-faint">{configured ? "ready" : "not configured"}</span>
                </button>
              );
            })}
          </div>
          <div className="mt-1 border-t border-line px-2 pb-1 pt-2 text-[11px] leading-relaxed text-muted">
            <p>
              Active series: <span className="font-medium text-ink">{providerInfo(resolvedProvider).label}</span> · {resolvedSymbol} · {fmtTime(quote?.time ?? Math.floor((entry?.lastUpdate ?? Date.now()) / 1000))}
            </p>
            <p className="mt-0.5">
              Price basis: <span className="font-medium text-ink">{basis}</span>
              {precision !== undefined ? ` · precision ${precision}` : ""}
              {state ? ` · ${stateText}` : ""}
            </p>
            {resolvedProvider !== "demo" ? (
              <p className="tabular mt-0.5">
                Bid <span className="font-medium text-ink">{fmtPrice(bid, precision)}</span> · Ask{" "}
                <span className="font-medium text-ink">{fmtPrice(ask, precision)}</span>
                {spread !== null ? (
                  <>
                    {" "}
                    · Spread <span className="font-medium text-ink">{fmtPrice(spread, precision)}</span>
                  </>
                ) : null}
              </p>
            ) : null}
            {entry?.error ? <p className="mt-0.5 text-warn">{entry.error}</p> : null}
            {activeHealth ? (
              <p className="mt-0.5">
                Health: {activeHealth.stateLabel}
                {activeHealth.lastLatencyMs !== null ? ` · ${activeHealth.lastLatencyMs} ms` : ""}
                {activeHealth.apiFailures > 0 ? ` · ${activeHealth.apiFailures} API failures` : ""}
              </p>
            ) : null}
            <p className="mt-0.5 text-faint">Switching provider reloads the full history from the new source — prices from two providers are never mixed.</p>
          </div>
        </div>
      ) : null}

      {compareOpen ? (
        <CompareSourcesModal
          provider={resolvedProvider}
          symbol={resolvedSymbol}
          display={instrumentLabel(slot.provider, slot.symbol)}
          timeframe={slot.timeframe}
          providers={readySources.map((src) => src.provider)}
          onClose={() => setCompareOpen(false)}
        />
      ) : null}
    </div>
  );
}

function fmtNumer(value: number | null | undefined, precision?: number | null): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return precision !== undefined && precision !== null ? fmtPrice(value, precision) : fmtPrice(value);
}

function CompareSourcesModal({
  provider,
  symbol,
  display,
  timeframe,
  providers,
  onClose,
}: {
  provider: ProviderId;
  symbol: string;
  display: string;
  timeframe: Timeframe;
  providers: ProviderId[];
  onClose: () => void;
}) {
  const query = useQuery({
    queryKey: ["market-compare", provider, symbol, timeframe, providers.join(",")],
    queryFn: ({ signal }) => fetchCompare({ provider, symbol, timeframe, limit: 200, providers }, signal),
    staleTime: 15_000,
    retry: 0,
  });
  const rows: CompareProviderRow[] = query.data?.providers ?? [];

  return (
    <Modal open onClose={onClose} title={`Compare data sources — ${display}`} subtitle={`${timeframe} candles fetched independently from each provider. Nothing is merged or substituted.`} size="lg">
      <div className="space-y-3">
        {query.isPending ? <p className="py-8 text-center text-xs text-muted">Fetching the same instrument from each configured provider…</p> : null}
        {query.isError ? (
          <p className="rounded-lg border border-line bg-surface-2 px-3 py-2 text-xs text-warn">
            {query.error instanceof ApiError ? query.error.message : "Comparison request failed."}
          </p>
        ) : null}
        {rows.length > 0 ? (
          <div className="overflow-x-auto rounded-xl border border-line">
            <table className="w-full min-w-[640px] text-left text-[12px]">
              <thead className="bg-surface-2/60 text-[10.5px] uppercase tracking-wider text-faint">
                <tr>
                  <th className="px-3 py-2 font-semibold">Source</th>
                  <th className="px-3 py-2 font-semibold">Status</th>
                  <th className="px-3 py-2 text-right font-semibold">Bid</th>
                  <th className="px-3 py-2 text-right font-semibold">Ask</th>
                  <th className="px-3 py-2 text-right font-semibold">Spread</th>
                  <th className="px-3 py-2 text-right font-semibold">Last close</th>
                  <th className="px-3 py-2 text-right font-semibold">Last bar (UTC)</th>
                  <th className="px-3 py-2 text-right font-semibold">Bars</th>
                  <th className="px-3 py-2 text-right font-semibold">Latency</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((row) => (
                  <tr key={row.provider} className={cls(!row.ok && "bg-surface-2/30")}>
                    <td className="px-3 py-2 align-top">
                      <span className="block font-semibold text-ink">{row.label}</span>
                      <span className="block text-[10.5px] text-faint">{row.symbol}</span>
                    </td>
                    <td className="px-3 py-2 align-top">
                      {row.ok ? (
                        <Badge tone={row.delayed ? "warn" : "up"} className="!px-1.5 !py-0 !text-[10px]">
                          {row.delayed ? "Delayed" : "Live"}
                        </Badge>
                      ) : (
                        <Badge tone={row.configured ? "down" : "neutral"} className="!px-1.5 !py-0 !text-[10px]">
                          {row.configured ? "Error" : "Not configured"}
                        </Badge>
                      )}
                      {row.basis ? <span className="mt-1 block text-[10.5px] text-faint">basis {row.basis}</span> : null}
                    </td>
                    <td className="tabular px-3 py-2 text-right align-top">{fmtNumer(row.quote?.bid, row.precision)}</td>
                    <td className="tabular px-3 py-2 text-right align-top">{fmtNumer(row.quote?.ask, row.precision)}</td>
                    <td className="tabular px-3 py-2 text-right align-top">{fmtNumer(row.quote?.spread ?? row.lastSpreadAtClose, row.precision)}</td>
                    <td className="tabular px-3 py-2 text-right align-top">{fmtNumer(row.lastClose, row.precision)}</td>
                    <td className="tabular px-3 py-2 text-right align-top">{row.lastCandleTime ? fmtTime(row.lastCandleTime) : "—"}</td>
                    <td className="tabular px-3 py-2 text-right align-top">{row.ok ? row.candleCount : "—"}</td>
                    <td className="tabular px-3 py-2 text-right align-top">{row.latencyMs ? `${row.latencyMs} ms` : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
        {rows.some((r) => !r.ok && r.error) ? (
          <ul className="space-y-1 text-[11px] text-muted">
            {rows
              .filter((r) => !r.ok && r.error)
              .map((r) => (
                <li key={r.provider}>
                  <span className="font-medium text-ink">{r.label}:</span> {r.error}
                </li>
              ))}
          </ul>
        ) : null}
        {query.data ? (
          <div className="rounded-lg border border-line bg-surface-2/40 px-3 py-2 text-[11px] leading-relaxed text-muted">
            <p>{query.data.alignment.note}</p>
            {query.data.alignment.closeDiffAbs !== null ? (
              <p className="mt-1">
                Last close difference: <span className="tabular font-medium text-ink">{fmtNumer(query.data.alignment.closeDiffAbs)}</span>
                {query.data.alignment.closeDiffPct !== null ? ` (${query.data.alignment.closeDiffPct.toFixed(4)}%)` : ""} between {query.data.alignment.comparedProviders.map((p) => providerInfo(p).label).join(" and ")}.
              </p>
            ) : null}
            <ul className="mt-1 list-disc space-y-0.5 pl-4 text-faint">
              {query.data.notes.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </Modal>
  );
}
