import { NextResponse } from "next/server";
import { isProvider, isTimeframe, type ProviderId } from "@/lib/types";
import { fetchCandlesRouted, resolveAutoInstrument } from "@/lib/market/router";
import { clientIp, jsonError, rateLimit, rateLimitResponse } from "@/lib/server/http";
import { marketErrorResponse } from "@/lib/server/market-response";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const rl = rateLimit(`candles:${clientIp(req)}`, 180, 60_000);
  if (!rl.ok) return rateLimitResponse(rl.retryAfterSec);
  const url = new URL(req.url);
  const providerRaw = (url.searchParams.get("provider") ?? "").trim();
  const symbolParam = (url.searchParams.get("symbol") ?? "").trim();
  const timeframeParam = url.searchParams.get("timeframe") ?? "1h";
  if (!isTimeframe(timeframeParam)) return jsonError("Unknown timeframe.", 400);
  if (!symbolParam || symbolParam.length > 40) return jsonError("Missing or invalid symbol.", 400);
  const limitRaw = Number(url.searchParams.get("limit") ?? 500);
  const limit = Math.min(1000, Math.max(20, Number.isFinite(limitRaw) ? Math.round(limitRaw) : 500));

  let providerParam: ProviderId;
  let routedSymbol = symbolParam;
  if (!providerRaw || providerRaw === "auto") {
    try {
      const inst = resolveAutoInstrument(symbolParam, { timeframe: timeframeParam });
      providerParam = inst.provider;
      routedSymbol = inst.symbol;
    } catch (e) {
      return marketErrorResponse(e, "binance", { timeframe: timeframeParam, requestedSymbol: symbolParam });
    }
  } else if (isProvider(providerRaw)) {
    providerParam = providerRaw;
  } else {
    return jsonError("Unknown provider. Use oanda, fxcm, binance, deriv, twelvedata, yahoo, demo or auto.", 400);
  }

  try {
    const result = await fetchCandlesRouted(providerParam, routedSymbol, timeframeParam, limit, { timeframe: timeframeParam });
    return NextResponse.json(
      {
        provider: result.provider,
        requestedProvider: result.requestedProvider,
        symbol: result.symbol,
        requestedSymbol: result.requestedSymbol,
        display: result.display,
        name: result.name,
        assetClass: result.assetClass,
        timeframe: result.timeframe,
        limit,
        status: result.status,
        delayed: result.delayed,
        synthetic: result.synthetic,
        source: result.source,
        fetchedAt: result.fetchedAt,
        lastUpdate: result.lastUpdate,
        streaming: result.streaming,
        volume: result.volume,
        marketStatus: result.marketStatus,
        routing: result.routing,
        quality: result.quality,
        candles: result.candles,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    return marketErrorResponse(e, providerParam, { timeframe: timeframeParam, requestedSymbol: symbolParam });
  }
}
