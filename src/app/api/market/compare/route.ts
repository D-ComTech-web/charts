import { NextResponse } from "next/server";
import { compareProviders } from "@/lib/market/compare";
import { isProvider, isTimeframe, PROVIDER_IDS, type ProviderId } from "@/lib/types";
import { clientIp, jsonError, rateLimit, rateLimitResponse } from "@/lib/server/http";
import { marketErrorResponse } from "@/lib/server/market-response";

export const dynamic = "force-dynamic";

/**
 * Data comparison tool: fetches the same canonical instrument from several providers independently
 * (never merged, never substituted) so OANDA and FXCM can be inspected side by side with the
 * source clearly labelled on every row.
 */
export async function GET(req: Request) {
  const rl = rateLimit(`compare:${clientIp(req)}`, 60, 60_000);
  if (!rl.ok) return rateLimitResponse(rl.retryAfterSec);
  const url = new URL(req.url);
  const symbolParam = (url.searchParams.get("symbol") ?? "").trim();
  const providerRaw = (url.searchParams.get("provider") ?? "auto").trim();
  const timeframeParam = url.searchParams.get("timeframe") ?? "1h";
  const limitRaw = Number(url.searchParams.get("limit") ?? 200);
  const limit = Math.min(500, Math.max(20, Number.isFinite(limitRaw) ? Math.round(limitRaw) : 200));
  if (!symbolParam || symbolParam.length > 40) return jsonError("Missing or invalid symbol.", 400);
  if (!isTimeframe(timeframeParam)) return jsonError("Unknown timeframe.", 400);
  if (providerRaw !== "auto" && !isProvider(providerRaw)) {
    return jsonError("Unknown provider. Use oanda, fxcm, auto, or another supported provider id.", 400);
  }
  const providersParam = (url.searchParams.get("providers") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (providersParam.some((p) => !isProvider(p))) {
    return jsonError("Unknown provider in providers list.", 400);
  }
  const provider: ProviderId | "auto" = providerRaw === "auto" ? "auto" : (providerRaw as ProviderId);
  try {
    const result = await compareProviders(provider, symbolParam, timeframeParam, limit, {
      providers: providersParam.length > 0 ? (providersParam as ProviderId[]) : undefined,
    });
    return NextResponse.json({ ...result, supportedProviders: PROVIDER_IDS }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return marketErrorResponse(e, provider === "auto" ? "binance" : provider);
  }
}
