import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { serverEnv } from "./http";

/**
 * Server-only Supabase client using the service role key.
 * Used exclusively by trusted background jobs (alert evaluation cron).
 * Never import this from a client component.
 */
export function getSupabaseAdmin(): SupabaseClient | null {
  const url = serverEnv("NEXT_PUBLIC_SUPABASE_URL") ?? serverEnv("SUPABASE_URL");
  const key = serverEnv("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key || !url.startsWith("https://")) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

export function isServerSupabaseConfigured(): boolean {
  const url = serverEnv("NEXT_PUBLIC_SUPABASE_URL") ?? serverEnv("SUPABASE_URL");
  return Boolean(url && serverEnv("SUPABASE_SERVICE_ROLE_KEY"));
}
