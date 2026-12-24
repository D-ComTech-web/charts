"use client";

import { Activity, AlertTriangle, Database, Radio, RefreshCw, ShieldCheck } from "lucide-react";
import { MarketStatusBadge } from "@/components/market-status-badge";
import { Badge } from "@/components/ui";
import type { CandleResponse } from "@/lib/client/api";
import { useProviderStatus } from "@/lib/client/queries";
import { fmtDateTime } from "@/lib/format";
import { providerCapabilities } from "@/lib/market/capabilities";
import { providerInfo, timeframeLabel, TIMEFRAMES } from "@/lib/types";
import type { ChartSlot } from "@/store/chart";
import { defaultConnectionState, slotStatusKey, useMarketStatusEntry } from "@/store/market-status";

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 py-1.5 text-[11.5px] leading-relaxed">
      <span className="shrink-0 text-faint">{label}</span>
      <span className="min-w-0 break-words text-right text-ink">{children}</span>
    </div>
  );
}

function Section({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-[10px] border border-line bg-surface p-3">
      <h3 className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted">
        {icon}
        {title}
      </h3>
      <div className="divide-y divide-line/70">{children}</div>
    </section>
  );
}

function formatMs(ms: number | null | undefined): string {
  if (!ms || !Number.isFinite(ms)) return "—";
  return fmtDateTime(ms);
}

/** Data feed diagnostics: routing, connection state, quality report and provider capabilities. */
export function MarketDataPanel({ slot, marketData }: { slot: ChartSlot; marketData?: CandleResponse }) {
  const entry = useMarketStatusEntry(slotStatusKey(slot));
  const providersQuery = useProviderStatus();
  const resolvedProvider = entry?.provider ?? marketData?.provider ?? slot.provider;
  const serverConfig = providersQuery.data?.providers.find((p) => p.id === resolvedProvider);
  const requestedConfig = providersQuery.data?.providers.find((p) => p.id === slot.provider);
  const caps = serverConfig?.capabilities ?? providerCapabilities(resolvedProvider);
  const state = entry?.state ?? defaultConnectionState(resolvedProvider);
  const quality = marketData?.quality;
  const routing = marketData?.routing;
  const lastCandleTime = marketData?.candles?.length ? marketData.candles[marketData.candles.length - 1]!.time * 1000 : null;
  const missing = serverConfig?.missingEnv ?? [];
  const volumeNote =
    caps.volume === "native"
      ? "Native volume reported"
      : caps.volume === "partial"
        ? "Partial — omitted bars are flagged volumeAvailable=false"
        : caps.volume === "synthetic"
          ? "Synthetic DEMO volume"
          : "Not reported — volume is never fabricated (stored as 0 with volumeAvailable=false)";

  return (
    <div className="space-y-3">
      <div className="rounded-[10px] border border-line bg-surface-2/60 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-[13px] font-semibold text-ink">
              {marketData?.display ?? slot.symbol} · {timeframeLabel(slot.timeframe)}
            </p>
            <p className="mt-0.5 text-[11px] text-muted">
              Requested {providerInfo(slot.provider).label}
              {resolvedProvider !== slot.provider ? ` → routed to ${providerInfo(resolvedProvider).label}` : ""}
            </p>
          </div>
          <MarketStatusBadge
            state={state}
            provider={resolvedProvider}
            lastUpdate={entry?.lastUpdate ?? null}
            note={entry?.routingReason ?? entry?.error ?? null}
          />
        </div>
        {!entry ? (
          <p className="mt-2 flex items-center gap-1.5 text-[11px] text-muted">
            <Activity size={12} className="text-accent" /> Waiting for the first market request…
          </p>
        ) : null}
      </div>

      {resolvedProvider === "demo" ? (
        <div className="flex items-start gap-2 rounded-[10px] border border-purple/30 bg-purple/10 p-3 text-[11.5px] leading-relaxed text-ink">
          <AlertTriangle size={14} className="mt-0.5 shrink-0 text-purple" />
          <p>
            <strong>DEMO sample data.</strong> These candles and quotes are generated deterministically and are not real market prices. DEMO is only used when
            you explicitly select it and is never substituted for a failed real-data request.
          </p>
        </div>
      ) : null}

      {resolvedProvider === "yahoo" ? (
        <div className="flex items-start gap-2 rounded-[10px] border border-warn/30 bg-warn/10 p-3 text-[11.5px] leading-relaxed text-ink">
          <AlertTriangle size={14} className="mt-0.5 shrink-0 text-warn" />
          <p>
            <strong>Delayed / unofficial source.</strong> Yahoo Finance data may be delayed and has no SLA. Polling is clearly labelled DELAYED, never LIVE.
          </p>
        </div>
      ) : null}

      {serverConfig && !serverConfig.configured ? (
        <div className="flex items-start gap-2 rounded-[10px] border border-down/30 bg-down/10 p-3 text-[11.5px] leading-relaxed text-ink">
          <AlertTriangle size={14} className="mt-0.5 shrink-0 text-down" />
          <p>
            <strong>{serverConfig.label} is not configured.</strong> Add{" "}
            <code className="font-mono text-[10.5px]">{missing.join(", ")}</code> to the server environment (never in client code) to enable it. No demo or
            synthesized data is substituted for a missing credential.
          </p>
        </div>
      ) : null}

      <Section icon={<Radio size={12} />} title="Connection">
        <Row label="Feed state">
          <span className="font-semibold">{state.toUpperCase()}</span>
        </Row>
        <Row label="Transport">
          {entry?.transport === "websocket"
            ? "WebSocket (direct)"
            : entry?.transport === "sse"
              ? "SSE proxy → provider WebSocket"
              : entry?.transport === "polling"
                ? "REST polling"
                : "—"}
        </Row>
        <Row label="Provider">
          {providerInfo(resolvedProvider).label}
          {serverConfig ? (
            <Badge tone={serverConfig.configured ? "up" : "warn"} className="ml-1.5">
              {serverConfig.configured ? "Configured" : "Not configured"}
            </Badge>
          ) : null}
        </Row>
        <Row label="Last update">{formatMs(entry?.lastUpdate)}</Row>
        <Row label="Last stream message">{formatMs(entry?.lastMessageAt)}</Row>
        <Row label="Reconnect attempts">{entry?.attempt ?? 0}</Row>
        {entry?.error ? (
          <Row label="Error">
            <span className="text-down">{entry.error}</span>
          </Row>
        ) : null}
        {entry?.routingReason ? (
          <Row label="Routing note">
            <span className="text-warn">{entry.routingReason}</span>
          </Row>
        ) : null}
        {marketData?.marketStatus ? (
          <Row label="Market session">
            <span className={marketData.marketStatus.open ? "text-up" : "text-warn"}>
              {marketData.marketStatus.open ? "Open" : "Closed"} · {marketData.marketStatus.session}
            </span>
          </Row>
        ) : null}
        {requestedConfig && !requestedConfig.configured && slot.provider !== resolvedProvider ? (
          <Row label="Requested provider">
            <span className="text-warn">
              {requestedConfig.label} not configured (missing {requestedConfig.missingEnv.join(", ")})
            </span>
          </Row>
        ) : null}
      </Section>

      {routing ? (
        <Section icon={<RefreshCw size={12} />} title="Provider routing">
          <Row label="Policy">
            {routing.fallback ? (
              <span className="text-warn">Fallback used — same instrument, annotated source</span>
            ) : (
              <span className="text-up">Primary provider served the request</span>
            )}
          </Row>
          {routing.skips.length > 0 ? (
            <div className="py-1.5 text-[11px] leading-relaxed text-muted">
              <p className="mb-1 text-faint">Skipped providers</p>
              <ul className="space-y-0.5">
                {routing.skips.map((s, i) => (
                  <li key={`${s.provider}-${i}`}>
                    <span className="font-medium text-ink">{providerInfo(s.provider).label}</span>: {s.reason}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <p className="pt-2 text-[10.5px] leading-relaxed text-faint">Fallback only ever uses the same canonical instrument and never uses DEMO. Failed real-data requests return an error.</p>
        </Section>
      ) : null}

      <Section icon={<ShieldCheck size={12} />} title="Data quality">
        <Row label="Candles loaded">
          {marketData?.candles?.length ?? 0}
          {quality ? ` · ${quality.outputCount} valid / ${quality.inputCount} received` : ""}
        </Row>
        <Row label="Last candle">{formatMs(lastCandleTime)}</Row>
        {quality ? (
          <>
            <Row label="Checks">
              <span className={quality.invalidDropped > 0 || quality.gapsDetected > 0 ? "text-warn" : "text-up"}>{quality.checks.join("; ")}</span>
            </Row>
            <Row label="Dropped / duplicates / gaps">
              {quality.invalidDropped} / {quality.duplicatesRemoved} / {quality.gapsDetected}
            </Row>
            <Row label="Out-of-order fixed">{quality.outOfOrderFixed}</Row>
            <Row label="Volume">
              <span className={quality.volumeAvailable ? "text-ink" : "text-warn"}>{quality.volumeAvailable ? "Reported by source" : "Not available from source"}</span>
            </Row>
            <Row label="Stale">
              <span className={quality.isStale ? "text-warn" : "text-up"}>{quality.isStale ? "Last bar is older than expected" : "Recent"}</span>
            </Row>
          </>
        ) : (
          <Row label="Checks">No response metadata yet</Row>
        )}
      </Section>

      <Section icon={<Database size={12} />} title="Provider capabilities">
        <Row label="Asset classes">{caps.assetClasses.join(", ")}</Row>
        <Row label="Timeframes">{caps.timeframes.map((t) => TIMEFRAMES.find((d) => d.id === t)?.label ?? t).join(" ")}</Row>
        <Row label="Historical candles">{caps.historicalCandles.note}</Row>
        <Row label="Live streaming">
          {caps.liveStreaming.available ? caps.liveStreaming.note : "Not available"}
          {caps.liveStreaming.available && caps.liveStreaming.timeframes ? ` · ${caps.liveStreaming.timeframes.join(", ")}` : ""}
        </Row>
        <Row label="Quotes">{caps.quotes.available ? caps.quotes.note : "Not available"}</Row>
        <Row label="Historical ticks">{caps.historicalTicks.available ? caps.historicalTicks.note : "Not available"}</Row>
        <Row label="Volume">{volumeNote}</Row>
        <Row label="Market hours">{caps.marketHours}</Row>
        <Row label="Rate limit">{caps.rateLimit.requestsPerMinute}/min · {caps.rateLimit.note}</Row>
        <Row label="Subscription limit">
          {caps.subscriptionLimit.symbols > 0 ? `${caps.subscriptionLimit.symbols} · ` : ""}
          {caps.subscriptionLimit.note}
        </Row>
        <Row label="Credentials">
          {caps.requiresCredentials.length === 0 ? (
            "None required"
          ) : (
            <span className="font-mono text-[10.5px]">{caps.requiresCredentials.join(", ")}</span>
          )}
        </Row>
        {caps.aggregation ? <Row label="Aggregation">{caps.aggregation}</Row> : null}
        <Row label="Licensing">{caps.licensing}</Row>
      </Section>

      <p className="text-[10.5px] leading-relaxed text-faint">
        Provider credentials are read only on the server. Twelve Data and Deriv live streams are proxied through the server so API keys never reach the
        browser. Data quality is annotated per candle (<code className="font-mono">source</code>, <code className="font-mono">delayed</code>,{" "}
        <code className="font-mono">volumeAvailable</code>, <code className="font-mono">closed</code>) — the chart never fabricates candles or volume.
      </p>
    </div>
  );
}
