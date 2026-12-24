import { NextResponse } from "next/server";
import { getProvider } from "@/lib/market/providers";
import { findInstrument } from "@/lib/market/instruments";
import { isProvider } from "@/lib/types";
import { clientIp, jsonError, rateLimit, rateLimitResponse } from "@/lib/server/http";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const rl = rateLimit(`book:${clientIp(req)}`, 300, 60_000);
  if (!rl.ok) return rateLimitResponse(rl.retryAfterSec);
  const url = new URL(req.url);
  const providerParam = url.searchParams.get("provider") ?? "binance";
  const symbolParam = (url.searchParams.get("symbol") ?? "").trim();
  if (!isProvider(providerParam)) return jsonError("Unknown provider. Use binance, yahoo or demo.", 400);
  if (!symbolParam || symbolParam.length > 40) return jsonError("Missing or invalid symbol.", 400);
  const instrument = findInstrument(providerParam, symbolParam);
  if (!instrument) return jsonError("Unknown symbol for this feed.", 404, { code: "unknown_symbol", provider: providerParam, symbol: symbolParam });
  try {
    const book = await getProvider(providerParam).getBook(instrument.symbol);
    return NextResponse.json({ ...book, fetchedAt: new Date().toISOString() }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return jsonError(e instanceof Error ? e.message : "Book request failed.", 502, { code: "provider_error", provider: providerParam });
  }
}
