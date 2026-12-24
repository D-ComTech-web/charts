import { NextResponse } from "next/server";
import { isProvider } from "@/lib/types";
import { fetchTicksRouted } from "@/lib/market/router";
import { clientIp, jsonError, rateLimit, rateLimitResponse } from "@/lib/server/http";
import { marketErrorResponse } from "@/lib/server/market-response";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const rl = rateLimit(`ticks:${clientIp(req)}`, 60, 60_000);
  if (!rl.ok) return rateLimitResponse(rl.retryAfterSec);
  const url = new URL(req.url);
  const providerParam = url.searchParams.get("provider") ?? "deriv";
  const symbolParam = (url.searchParams.get("symbol") ?? "").trim();
  if (!isProvider(providerParam)) {
    return jsonError("Unknown provider. Use binance, twelvedata, deriv, yahoo or demo.", 400);
  }
  if (!symbolParam || symbolParam.length > 40) return jsonError("Missing or invalid symbol.", 400);
  const countRaw = Number(url.searchParams.get("count") ?? 100);
  const count = Math.min(5000, Math.max(1, Number.isFinite(countRaw) ? Math.round(countRaw) : 100));
  try {
    const result = await fetchTicksRouted(providerParam, symbolParam, count, { allowFallback: false });
    return NextResponse.json(
      {
        provider: result.provider,
        requestedProvider: result.requestedProvider,
        symbol: result.symbol,
        requestedSymbol: result.requestedSymbol,
        count: result.ticks.length,
        ticks: result.ticks,
        routing: result.routing,
        fetchedAt: new Date().toISOString(),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    return marketErrorResponse(e, providerParam);
  }
}
