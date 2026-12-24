import type { ProviderId } from "../types";
import { PROVIDER_CAPABILITIES } from "./capabilities";

type EnvLike = Record<string, string | undefined>;

/**
 * Server-side credential configuration for market data providers.
 * Only env variable *names* and booleans are ever returned to clients — never values.
 */
export function readEnv(env: EnvLike | undefined, name: string): string | undefined {
  const source = env ?? process.env;
  const value = source[name];
  return value && value.trim().length > 0 ? value.trim() : undefined;
}

export function requiredEnvForProvider(id: ProviderId): string[] {
  return PROVIDER_CAPABILITIES[id].requiresCredentials;
}

export function missingEnvForProvider(id: ProviderId, env?: EnvLike): string[] {
  return requiredEnvForProvider(id).filter((name) => !readEnv(env, name));
}

export function isProviderConfigured(id: ProviderId, env?: EnvLike): boolean {
  return missingEnvForProvider(id, env).length === 0;
}

export interface ProviderConfiguration {
  id: ProviderId;
  configured: boolean;
  missingEnv: string[];
  requiresCredentials: string[];
}

export function providerConfiguration(id: ProviderId, env?: EnvLike): ProviderConfiguration {
  return {
    id,
    configured: isProviderConfigured(id, env),
    missingEnv: missingEnvForProvider(id, env),
    requiresCredentials: requiredEnvForProvider(id),
  };
}

export function notConfiguredMessage(id: ProviderId, label: string, missingEnv: string[]): string {
  const list = missingEnv.join(", ");
  return `${label} is not configured on the server. Add ${list} to the environment to enable it — no demo or synthesized data is substituted.`;
}

// ---------------------------------------------------------------------------
// OANDA v20 (server-only credentials)
// ---------------------------------------------------------------------------

export type OandaEnvironment = "practice" | "live";

export const OANDA_HOSTS: Record<OandaEnvironment, { api: string; stream: string }> = {
  practice: { api: "https://api-fxpractice.oanda.com", stream: "https://stream-fxpractice.oanda.com" },
  live: { api: "https://api-fxtrade.oanda.com", stream: "https://stream-fxtrade.oanda.com" },
};

export interface OandaConfig {
  token: string;
  accountId: string;
  environment: OandaEnvironment;
  apiHost: string;
  streamHost: string;
}

export function oandaEnvironment(env?: EnvLike): OandaEnvironment | null {
  const raw = readEnv(env, "OANDA_ENVIRONMENT")?.toLowerCase();
  if (raw === "practice" || raw === "live") return raw;
  return null;
}

/** Returns the OANDA connection settings, or null when any required variable is missing/invalid. */
export function oandaConfig(env?: EnvLike): OandaConfig | null {
  const token = readEnv(env, "OANDA_API_TOKEN");
  const accountId = readEnv(env, "OANDA_ACCOUNT_ID");
  const environment = oandaEnvironment(env);
  if (!token || !accountId || !environment) return null;
  const hosts = OANDA_HOSTS[environment];
  return {
    token,
    accountId,
    environment,
    apiHost: readEnv(env, "OANDA_API_HOST") ?? hosts.api,
    streamHost: readEnv(env, "OANDA_STREAM_HOST") ?? hosts.stream,
  };
}

// ---------------------------------------------------------------------------
// FXCM (public archive by default; optional operator-configured stream relay)
// ---------------------------------------------------------------------------

export const FXCM_DEFAULT_REST_BASE = "https://candledata.fxcorporate.com";

export function fxcmRestBase(env?: EnvLike): string {
  return (readEnv(env, "FXCM_REST_BASE") ?? FXCM_DEFAULT_REST_BASE).replace(/\/+$/, "");
}

/** WebSocket relay that speaks the documented normalized stream frames. Unset = no FXCM streaming. */
export function fxcmStreamRelayUrl(env?: EnvLike): string | undefined {
  return readEnv(env, "FXCM_STREAM_WS_URL");
}
