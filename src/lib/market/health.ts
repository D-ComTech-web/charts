import type { ConnectionState, ProviderId } from "../types";
import { PROVIDER_IDS, providerInfo } from "../types";
import { PROVIDER_CAPABILITIES } from "./capabilities";
import { providerConfiguration } from "./config";

/**
 * In-process provider health monitor (per server instance).
 * Tracks connection state, last success/tick/receive timestamps, reconnect attempts, API failures,
 * rate limits, active subscriptions and latency. A delayed or stale provider is never reported LIVE.
 */

export type ProviderHealthState =
  | "connected"
  | "connecting"
  | "disconnected"
  | "authentication_error"
  | "rate_limited"
  | "delayed"
  | "stale"
  | "subscription_error"
  | "not_configured";

export interface ProviderHealthEntry {
  provider: ProviderId;
  label: string;
  configured: boolean;
  state: ProviderHealthState;
  dataStatus: "live" | "delayed" | "sample";
  lastSuccessAt: number | null;
  lastFailureAt: number | null;
  lastError: string | null;
  lastErrorCode: string | null;
  /** Provider timestamp (epoch ms) of the last tick/candle received. */
  lastTickAt: number | null;
  /** Server epoch ms when data was last received. */
  lastReceivedAt: number | null;
  reconnectAttempts: number;
  apiFailures: number;
  rateLimited: number;
  activeSubscriptions: number;
  lastLatencyMs: number | null;
  avgLatencyMs: number | null;
  latencySamples: number;
}

interface MutableHealth {
  lastSuccessAt: number | null;
  lastFailureAt: number | null;
  lastError: string | null;
  lastErrorCode: string | null;
  lastTickAt: number | null;
  lastReceivedAt: number | null;
  reconnectAttempts: number;
  apiFailures: number;
  rateLimited: number;
  activeSubscriptions: number;
  lastLatencyMs: number | null;
  latencyTotalMs: number;
  latencySamples: number;
  streamState: string | null;
}

const registry = new Map<ProviderId, MutableHealth>();

function entryFor(provider: ProviderId): MutableHealth {
  let entry = registry.get(provider);
  if (!entry) {
    entry = {
      lastSuccessAt: null,
      lastFailureAt: null,
      lastError: null,
      lastErrorCode: null,
      lastTickAt: null,
      lastReceivedAt: null,
      reconnectAttempts: 0,
      apiFailures: 0,
      rateLimited: 0,
      activeSubscriptions: 0,
      lastLatencyMs: null,
      latencyTotalMs: 0,
      latencySamples: 0,
      streamState: null,
    };
    registry.set(provider, entry);
  }
  return entry;
}

/** Record a successful REST request (updates latency and last-success timestamps). */
export function recordProviderSuccess(provider: ProviderId, options: { latencyMs?: number; tickAtMs?: number; now?: number } = {}): void {
  const e = entryFor(provider);
  const now = options.now ?? Date.now();
  e.lastSuccessAt = now;
  e.lastReceivedAt = now;
  e.lastError = null;
  e.lastErrorCode = null;
  if (options.tickAtMs !== undefined && Number.isFinite(options.tickAtMs)) e.lastTickAt = options.tickAtMs;
  if (options.latencyMs !== undefined && Number.isFinite(options.latencyMs) && options.latencyMs >= 0) {
    e.lastLatencyMs = Math.round(options.latencyMs);
    e.latencyTotalMs += options.latencyMs;
    e.latencySamples += 1;
  }
  if (e.streamState !== "connected" && e.activeSubscriptions === 0) e.streamState = null;
}

/** Record a failed REST request or provider error. */
export function recordProviderFailure(provider: ProviderId, options: { code?: string | null; message?: string | null; now?: number } = {}): void {
  const e = entryFor(provider);
  e.lastFailureAt = options.now ?? Date.now();
  e.lastError = options.message ?? "Provider request failed";
  e.lastErrorCode = options.code ?? null;
  e.apiFailures += 1;
  if (options.code === "rate_limited") e.rateLimited += 1;
  if (options.code === "authentication_error" || options.code === "subscription_error") {
    e.streamState = options.code === "authentication_error" ? "authentication_error" : "subscription_error";
  }
}

/** Record a live stream message received from a provider. */
export function recordProviderTick(provider: ProviderId, options: { tickAtMs?: number; now?: number } = {}): void {
  const e = entryFor(provider);
  const now = options.now ?? Date.now();
  e.lastReceivedAt = now;
  e.lastSuccessAt = now;
  e.lastTickAt = options.tickAtMs ?? now;
  e.lastError = null;
  e.lastErrorCode = null;
  e.streamState = "connected";
}

/** Track live stream connection state (reconnecting attempts, disconnected, auth errors ...). */
export function recordProviderStreamState(provider: ProviderId, state: string, options: { error?: string | null; now?: number } = {}): void {
  const e = entryFor(provider);
  e.streamState = state;
  if (state === "reconnecting") e.reconnectAttempts += 1;
  if (state === "connected") {
    e.lastSuccessAt = options.now ?? Date.now();
    e.lastReceivedAt = e.lastReceivedAt ?? (options.now ?? Date.now());
    e.lastError = null;
    e.lastErrorCode = null;
  } else if (state === "offline" || state === "degraded" || state === "stale" || state === "authentication_error" || state === "subscription_error") {
    e.lastFailureAt = options.now ?? Date.now();
    e.lastError = options.error ?? e.lastError;
    if (state === "authentication_error" || state === "subscription_error") e.lastErrorCode = state;
  }
}

/** Adjust the number of active provider subscriptions (clamped at zero). */
export function recordProviderSubscription(provider: ProviderId, delta: number): void {
  const e = entryFor(provider);
  e.activeSubscriptions = Math.max(0, e.activeSubscriptions + delta);
}

export function resetProviderHealth(): void {
  registry.clear();
}

export interface ProviderHealthSnapshot extends ProviderHealthEntry {
  /** Honest connection label for UI: never "connected" for delayed or stale data. */
  stateLabel: string;
  stale: boolean;
  lastTickIso: string | null;
  lastSuccessIso: string | null;
}

const STALE_AFTER_MS = 2 * 60_000;

function deriveState(provider: ProviderId, e: MutableHealth, configured: boolean, now: number): { state: ProviderHealthState; stale: boolean } {
  if (!configured) return { state: "not_configured", stale: false };
  const caps = PROVIDER_CAPABILITIES[provider];
  const stale = e.lastReceivedAt !== null && now - e.lastReceivedAt > STALE_AFTER_MS;
  if (e.streamState === "authentication_error") return { state: "authentication_error", stale };
  if (e.streamState === "subscription_error") return { state: "subscription_error", stale };
  if (e.lastErrorCode === "authentication_error") return { state: "authentication_error", stale };
  if (e.lastErrorCode === "rate_limited") return { state: "rate_limited", stale };
  if (e.streamState === "reconnecting") return { state: "connecting", stale };
  // A delayed archive (FXCM) is delayed by definition — it is not "stale" just because it was
  // last polled a few minutes ago. Staleness only applies to live providers.
  if (caps.dataStatus === "delayed") return { state: "delayed", stale: false };
  if (caps.dataStatus === "sample") return { state: "disconnected", stale: false };
  if (stale && e.activeSubscriptions > 0) return { state: "stale", stale };
  if (e.streamState === "connected" || (e.lastSuccessAt !== null && now - e.lastSuccessAt <= STALE_AFTER_MS)) {
    return { state: "connected", stale: false };
  }
  if (e.lastFailureAt !== null) return { state: "disconnected", stale };
  return { state: "connecting", stale };
}

export function providerHealthSnapshot(id: ProviderId, now = Date.now()): ProviderHealthSnapshot {
  const e = entryFor(id);
  const configured = providerConfiguration(id).configured;
  const caps = PROVIDER_CAPABILITIES[id];
  const { state, stale } = deriveState(id, e, configured, now);
  return {
    provider: id,
    label: providerInfo(id).label,
    configured,
    state,
    dataStatus: caps.dataStatus,
    lastSuccessAt: e.lastSuccessAt,
    lastFailureAt: e.lastFailureAt,
    lastError: e.lastError,
    lastErrorCode: e.lastErrorCode,
    lastTickAt: e.lastTickAt,
    lastReceivedAt: e.lastReceivedAt,
    reconnectAttempts: e.reconnectAttempts,
    apiFailures: e.apiFailures,
    rateLimited: e.rateLimited,
    activeSubscriptions: e.activeSubscriptions,
    lastLatencyMs: e.lastLatencyMs,
    avgLatencyMs: e.latencySamples > 0 ? Math.round(e.latencyTotalMs / e.latencySamples) : null,
    latencySamples: e.latencySamples,
    stateLabel: state.replace(/_/g, " ").toUpperCase(),
    stale,
    lastTickIso: e.lastTickAt !== null ? new Date(e.lastTickAt).toISOString() : null,
    lastSuccessIso: e.lastSuccessAt !== null ? new Date(e.lastSuccessAt).toISOString() : null,
  };
}

export function allProviderHealth(now = Date.now()): ProviderHealthSnapshot[] {
  return PROVIDER_IDS.map((id) => providerHealthSnapshot(id, now));
}

/** ConnectionState used by the client status store for a provider error code. */
export function connectionStateForErrorCode(code: string | null | undefined): ConnectionState | null {
  if (code === "authentication_error") return "auth_error";
  if (code === "rate_limited") return "rate_limited";
  if (code === "subscription_error") return "subscription_error";
  return null;
}
