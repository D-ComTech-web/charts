import { NextResponse } from "next/server";
import { INSTRUMENTS, instrumentsForProvider, searchInstruments } from "@/lib/market/instruments";
import { isProvider, PROVIDER_IDS, PROVIDERS } from "@/lib/types";
import { providerCapabilities } from "@/lib/market/capabilities";
import { providerConfiguration } from "@/lib/market/config";
import { ROUTING_POLICY } from "@/lib/market/router";
import { jsonError, rateLimit, rateLimitResponse, clientIp } from "@/lib/server/http";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const rl = rateLimit(`instruments:${clientIp(req)}`, 120, 60_000);
  if (!rl.ok) return rateLimitResponse(rl.retryAfterSec);
  const url = new URL(req.url);
  const providerParam = url.searchParams.get("provider");
  let provider: "all" | (typeof PROVIDER_IDS)[number] = "all";
  if (providerParam && providerParam !== "all") {
    if (!isProvider(providerParam)) {
      return jsonError("Unknown provider. Use oanda, fxcm, binance, deriv, twelvedata, yahoo, demo or all.", 400);
    }
    provider = providerParam;
  }
  const q = url.searchParams.get("q") ?? "";
  const limit = Math.min(200, Math.max(1, Number(url.searchParams.get("limit") ?? 100) || 100));
  const instruments = searchInstruments(provider, q, limit);
  return NextResponse.json({
    instruments,
    total: provider === "all" ? INSTRUMENTS.length : instrumentsForProvider(provider).length,
    providers: PROVIDERS,
    providerStatus: PROVIDER_IDS.map((id) => ({
      id,
      configured: providerConfiguration(id).configured,
      missingEnv: providerConfiguration(id).missingEnv,
      capabilities: providerCapabilities(id),
    })),
    routingPolicy: ROUTING_POLICY,
  });
}
