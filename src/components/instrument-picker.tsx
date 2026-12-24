"use client";

import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { InstrumentIcon } from "@/components/instrument-icon";
import { Badge, Input, Modal } from "@/components/ui";
import { cls } from "@/lib/format";
import { useProviderStatus } from "@/lib/client/queries";
import { ASSET_CLASS_LABEL, instrumentLabel, searchInstruments } from "@/lib/market/instruments";
import { PROVIDER_IDS, providerInfo, statusLabel, type ProviderId } from "@/lib/types";

export interface InstrumentPickerModalProps {
  open: boolean;
  onClose: () => void;
  current?: { provider: ProviderId; symbol: string } | null;
  onSelect: (provider: ProviderId, symbol: string) => void;
  title?: string;
  subtitle?: string;
  /** When true, only allow providers passed here (e.g. ["binance", "yahoo"]). */
  allowedProviders?: ProviderId[];
}

/**
 * Shared searchable instrument picker. Used by Charts, Watchlist, Intelligence,
 * Backtesting and the AI Assistant so every surface picks from the same catalog.
 */
export function InstrumentPickerModal({
  open,
  onClose,
  current,
  onSelect,
  title = "Choose an instrument",
  subtitle = "Binance crypto streams over a public WebSocket. Twelve Data (forex, metals, commodities, stocks, indices) and Deriv (synthetic indices) require server-side credentials — if unconfigured, Twelve Data instruments fall back to delayed Yahoo Finance for the same instrument where available. DEMO series are synthetic development data, never real prices.",
  allowedProviders,
}: InstrumentPickerModalProps) {
  const [query, setQuery] = useState("");
  const [provider, setProvider] = useState<ProviderId | "all">("all");
  const providerStatus = useProviderStatus();

  const results = useMemo(() => {
    const list = searchInstruments(provider, query, 200);
    return allowedProviders ? list.filter((i) => allowedProviders.includes(i.provider)) : list;
  }, [provider, query, allowedProviders]);

  const statusById = useMemo(() => {
    const map = new Map<ProviderId, { configured: boolean; missingEnv: string[] }>();
    for (const p of providerStatus.data?.providers ?? []) map.set(p.id, { configured: p.configured, missingEnv: p.missingEnv });
    return map;
  }, [providerStatus.data]);

  const allFilters: Array<{ id: ProviderId | "all"; label: string }> = [
    { id: "all", label: "All" },
    { id: "binance", label: "Binance · stream" },
    { id: "twelvedata", label: "Twelve Data" },
    { id: "deriv", label: "Deriv" },
    { id: "yahoo", label: "Yahoo · delayed" },
    { id: "demo", label: "DEMO" },
  ];
  const filters = allowedProviders ? allFilters.filter((f) => f.id === "all" || allowedProviders.includes(f.id as ProviderId)) : allFilters;

  return (
    <Modal open={open} onClose={onClose} title={title} subtitle={subtitle} size="lg">
      <div className="space-y-3">
        <div className="relative">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
          <Input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search BTC, EURUSD, AAPL, gold, Nasdaq…"
            className="pl-9"
            aria-label="Search instruments"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {filters.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setProvider(f.id)}
              className={cls(
                "focus-ring cursor-pointer rounded-full border px-2.5 py-1 text-[11px] font-medium transition",
                provider === f.id ? "border-accent/40 bg-accent/12 text-accent" : "border-line bg-surface-2 text-muted hover:text-ink",
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
        <div className="max-h-[52vh] min-h-[160px] overflow-y-auto rounded-xl border border-line">
          {results.length === 0 ? (
            <p className="px-4 py-10 text-center text-xs text-muted">
              No instruments match “{query}”{provider !== "all" ? " in this provider" : ""}. Try a symbol like BTC, ETH, EURUSD, XAU or AAPL.
            </p>
          ) : (
            <ul className="divide-y divide-line">
              {results.map((inst) => {
                const active = current?.provider === inst.provider && current?.symbol === inst.symbol;
                const meta = providerInfo(inst.provider);
                const cfg = statusById.get(inst.provider);
                const needsCredentials = PROVIDER_IDS.includes(inst.provider) && (inst.provider === "twelvedata" || inst.provider === "deriv");
                return (
                  <li key={`${inst.provider}:${inst.symbol}`}>
                    <button
                      type="button"
                      onClick={() => onSelect(inst.provider, inst.symbol)}
                      className={cls(
                        "flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition hover:bg-surface-2",
                        active && "bg-accent/[0.07]",
                      )}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <InstrumentIcon provider={inst.provider} symbol={inst.symbol} display={inst.display} size={30} />
                        <span className="min-w-0">
                          <span className="flex items-center gap-2">
                            <span className="truncate text-sm font-semibold text-ink">{instrumentLabel(inst.provider, inst.symbol)}</span>
                            {active ? <Badge tone="accent">Current</Badge> : null}
                          </span>
                          <span className="block truncate text-[11px] text-muted">
                            {inst.name} · {ASSET_CLASS_LABEL[inst.assetClass]}
                          </span>
                        </span>
                      </span>
                      <span className="flex shrink-0 items-center gap-2">
                        <span className="hidden text-[11px] text-faint sm:inline">{meta.label}</span>
                        {needsCredentials && cfg && !cfg.configured ? (
                          <Badge tone="warn">Not configured</Badge>
                        ) : needsCredentials && !cfg ? (
                          <Badge tone="warn">Needs server key</Badge>
                        ) : (
                          <Badge tone={meta.status === "live" ? "up" : meta.status === "delayed" ? "warn" : "purple"}>{statusLabel(meta.status)}</Badge>
                        )}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        <p className="text-[11px] text-faint">
          {results.length} instrument{results.length === 1 ? "" : "s"} shown. Data quality is always labelled on the chart legend and tables.
        </p>
      </div>
    </Modal>
  );
}
