import { NextResponse } from "next/server";
import { allProviderHealth } from "@/lib/market/health";
import { clientIp, rateLimit, rateLimitResponse } from "@/lib/server/http";

export const dynamic = "force-dynamic";

/**
 * Provider health monitor snapshot (per server instance). Reports connection state, last
 * successful update, last tick/receive timestamps, reconnect attempts, API failures, rate limits,
 * active subscriptions and latency. Delayed or stale providers are never reported as connected/live.
 */
export async function GET(req: Request) {
  const rl = rateLimit(`health:${clientIp(req)}`, 120, 60_000);
  if (!rl.ok) return rateLimitResponse(rl.retryAfterSec);
  const providers = allProviderHealth();
  return NextResponse.json(
    {
      providers,
      generatedAt: new Date().toISOString(),
      notes: [
        "Health is tracked per server instance from real adapter calls and stream activity.",
        "A delayed provider (FXCM archive) or stale stream is never labelled LIVE.",
        "No credential values are exposed — only configured/unconfigured and missing variable names.",
      ],
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
