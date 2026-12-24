import { NextResponse } from "next/server";
import { isProvider } from "@/lib/types";
import { fetchQuotesRouted } from "@/lib/market/router";
import { clientIp, jsonError, rateLimit, rateLimitResponse } from "@/lib/server/http";
import { marketErrorResponse } from "@/lib/server/market-response";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const rl = rateLimit(`quotes:${clientIp(req)}`, 180, 60_000);
  if (!rl.ok) return rateLimitResponse(rl.retryAfterSec);
  const url = new URL(req.url);
  const providerParam = url.searchParams.get("provider") ?? "binance";
  if (!isProvider(providerParam)) {
    return jsonError("Unknown provider. Use binance, twelvedata, deriv, yahoo or demo.", 400);
  }
  const rawSymbols = (url.searchParams.get("symbols") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (rawSymbols.length === 0) return jsonError("Provide at least one symbol.", 400);
  if (rawSymbols.length > 40) return jsonError("At most 40 symbols per request.", 400);

  try {
    const result = await fetchQuotesRouted(providerParam, rawSymbols);
    return NextResponse.json(
      {
        provider: result.provider,
        requestedProvider: result.requestedProvider,
        providers: result.providers,
        status: result.status,
        source: result.source,
        fetchedAt: new Date().toISOString(),
        quotes: result.quotes,
        rejected: result.rejected,
        unavailable: result.unavailable,
        routing: result.routing,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    return marketErrorResponse(e, providerParam, { labels: rawSymbols });
  }
}
