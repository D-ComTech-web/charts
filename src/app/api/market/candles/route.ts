import { NextResponse } from "next/server";
import { getProvider, MarketDataError } from "@/lib/market/providers";
import { findInstrument } from "@/lib/market/instruments";
import { isProvider, isTimeframe, providerInfo } from "@/lib/types";
import { clientIp, jsonError, rateLimit, rateLimitResponse } from "@/lib/server/http";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const rl = rateLimit(`candles:${clientIp(req)}`, 180, 60_000);
  if (!rl.ok) return rateLimitResponse(rl.retryAfterSec);
  const url = new URL(req.url);
  const providerParam = url.searchParams.get("provider") ?? "binance";
  const symbolParam = (url.searchParams.get("symbol") ?? "").trim();
  const timeframeParam = url.searchParams.get("timeframe") ?? "1h";
  if (!isProvider(providerParam)) return jsonError("Unknown provider. Use binance, yahoo or demo.", 400);
  if (!isTimeframe(timeframeParam)) return jsonError("Unknown timeframe.", 400);
  if (!symbolParam || symbolParam.length > 40) return jsonError("Missing or invalid symbol.", 400);
  const limitRaw = Number(url.searchParams.get("limit") ?? 500);
  const limit = Math.min(1000, Math.max(20, Number.isFinite(limitRaw) ? Math.round(limitRaw) : 500));
  const instrument = findInstrument(providerParam, symbolParam);
  if (!instrument) {
    const note =
      providerParam === "binance"
        ? "This symbol is not in the supported Binance list."
        : providerParam === "yahoo"
          ? "This symbol is not in the supported Yahoo list."
          : "This symbol is not in the sample data list.";
    return jsonError(note, 404, { code: "unknown_symbol", provider: providerParam, symbol: symbolParam });
  }
  const provider = getProvider(providerParam);
  try {
    const candles = await provider.getCandles(instrument.symbol, timeframeParam, limit);
    if (candles.length === 0) {
      return jsonError(`No candles returned for ${instrument.display} ${timeframeParam} from ${providerInfo(providerParam).label}.`, 502, {
        code: "empty_data",
        provider: providerParam,
        symbol: instrument.symbol,
        timeframe: timeframeParam,
      });
    }
    return NextResponse.json(
      {
        provider: providerParam,
        symbol: instrument.symbol,
        display: instrument.display,
        name: instrument.name,
        assetClass: instrument.assetClass,
        timeframe: timeframeParam,
        limit,
        status: provider.status,
        source: provider.label,
        fetchedAt: new Date().toISOString(),
        candles,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    const message = e instanceof MarketDataError ? e.message : e instanceof Error ? e.message : "Market data request failed.";
    return jsonError(message, 502, { code: "provider_error", provider: providerParam, symbol: instrument.symbol, timeframe: timeframeParam });
  }
}
