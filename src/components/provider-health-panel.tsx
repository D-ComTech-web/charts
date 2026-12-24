"use client";

import { useQuery } from "@tanstack/react-query";
import { Activity, RefreshCw } from "lucide-react";
import { Badge, Button, Card, CardHeader } from "@/components/ui";
import { fetchProviderHealth, type ProviderHealthEntry } from "@/lib/client/api";
import { cls } from "@/lib/format";

function toneFor(state: ProviderHealthEntry["state"]): "up" | "warn" | "down" | "neutral" {
  if (state === "connected") return "up";
  if (state === "delayed" || state === "stale") return "warn";
  if (state === "connecting") return "neutral";
  return "down";
}

function timeOrDash(epochMs: number | null): string {
  if (!epochMs || !Number.isFinite(epochMs)) return "—";
  return new Date(epochMs).toLocaleTimeString("en-GB", { hour12: false });
}

/**
 * Provider health monitor: connection state, last successful update, last tick timestamp, last
 * received timestamp, reconnection attempts, API failures, active subscriptions and latency.
 * A delayed or stale provider is never shown as connected/live.
 */
export function ProviderHealthPanel() {
  const query = useQuery({
    queryKey: ["market-health"],
    queryFn: ({ signal }) => fetchProviderHealth(signal),
    refetchInterval: 10_000,
    staleTime: 5000,
    retry: 0,
  });

  return (
    <Card>
      <CardHeader
        title="Provider health monitor"
        subtitle="Live view of each market-data provider connection, freshness and failures (per server instance)."
        icon={<Activity size={16} />}
        action={
          <Button variant="ghost" size="sm" onClick={() => void query.refetch()} loading={query.isFetching}>
            <RefreshCw size={13} /> Refresh
          </Button>
        }
      />
      <div className="overflow-x-auto">
        <table className="w-full min-w-[820px] text-left text-[12px]">
          <thead className="border-y border-line bg-surface-2/50 text-[10.5px] uppercase tracking-wider text-faint">
            <tr>
              <th className="px-4 py-2 font-semibold sm:px-5">Provider</th>
              <th className="px-3 py-2 font-semibold">State</th>
              <th className="px-3 py-2 font-semibold">Last success</th>
              <th className="px-3 py-2 font-semibold">Last tick</th>
              <th className="px-3 py-2 font-semibold">Last received</th>
              <th className="px-3 py-2 text-right font-semibold">Reconnects</th>
              <th className="px-3 py-2 text-right font-semibold">API failures</th>
              <th className="px-3 py-2 text-right font-semibold">Subs</th>
              <th className="px-3 py-2 text-right font-semibold">Latency</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {(query.data?.providers ?? []).map((p) => (
              <tr key={p.provider}>
                <td className="px-4 py-2.5 align-top sm:px-5">
                  <span className="block font-semibold text-ink">{p.label}</span>
                  <span className="block text-[10.5px] text-faint">
                    {p.dataStatus === "delayed" ? "delayed feed" : p.dataStatus === "sample" ? "sample data" : "live feed"}
                    {p.configured ? "" : " · not configured"}
                  </span>
                </td>
                <td className="px-3 py-2.5 align-top">
                  <Badge tone={toneFor(p.state)} className="!px-1.5 !py-0 !text-[10px]">
                    {p.stateLabel}
                  </Badge>
                  {p.lastError ? (
                    <span className="mt-1 block max-w-[200px] truncate text-[10.5px] text-faint" title={p.lastError}>
                      {p.lastError}
                    </span>
                  ) : null}
                </td>
                <td className="tabular px-3 py-2.5 align-top">{timeOrDash(p.lastSuccessAt)}</td>
                <td className="tabular px-3 py-2.5 align-top">{timeOrDash(p.lastTickAt)}</td>
                <td className="tabular px-3 py-2.5 align-top">{timeOrDash(p.lastReceivedAt)}</td>
                <td className="tabular px-3 py-2.5 text-right align-top">{p.reconnectAttempts}</td>
                <td className={cls("tabular px-3 py-2.5 text-right align-top", p.apiFailures > 0 && "text-warn")}>
                  {p.apiFailures}
                  {p.rateLimited > 0 ? <span className="block text-[10.5px] text-faint">{p.rateLimited} rate-limited</span> : null}
                </td>
                <td className="tabular px-3 py-2.5 text-right align-top">{p.activeSubscriptions}</td>
                <td className="tabular px-3 py-2.5 text-right align-top">{p.lastLatencyMs !== null ? `${p.lastLatencyMs} ms` : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {query.isError ? <p className="border-t border-line px-4 py-3 text-[11px] text-warn sm:px-5">Health monitor unavailable: could not reach the server.</p> : null}
      <div className="border-t border-line px-4 py-3 text-[11px] leading-relaxed text-faint sm:px-5">
        States: connected · connecting · disconnected · authentication error · rate limited · delayed · stale · subscription error · not configured.
        Times are UTC from the server clock. Delayed (FXCM archive) and stale feeds are never labelled live.
      </div>
    </Card>
  );
}
