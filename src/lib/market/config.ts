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
