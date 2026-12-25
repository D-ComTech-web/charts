import { NextResponse } from "next/server";
import { PROVIDER_IDS, providerInfo } from "@/lib/types";
import { providerCapabilities } from "@/lib/market/capabilities";
import { providerConfiguration } from "@/lib/market/config";
import { providerHealthSnapshot } from "@/lib/market/health";
import { ROUTING_POLICY } from "@/lib/market/router";
import { clientIp, rateLimit, rateLimitResponse } from "@/lib/server/http";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const rl = rateLimit(`providers:${clientIp(req)}`, 120, 60_000);
  if (!rl.ok) return rateLimitResponse(rl.retryAfterSec);
  const providers = PROVIDER_IDS.map((id) => {
    const info = providerInfo(id);
    const config = providerConfiguration(id);
    return {
      id,
      label: info.label,
      status: info.status,
      note: info.note,
      configured: config.configured,
      missingEnv: config.missingEnv,
      requiresCredentials: config.requiresCredentials,
      capabilities: providerCapabilities(id),
      health: providerHealthSnapshot(id),
    };
  });
  return NextResponse.json(
    { providers, routingPolicy: ROUTING_POLICY, generatedAt: new Date().toISOString() },
    { headers: { "Cache-Control": "no-store" } },
  );
}
