import { NextResponse } from "next/server";
import { getProvider } from "@/lib/market/providers";
import { findInstrument, instrumentLabel } from "@/lib/market/instruments";
import { isProvider, providerInfo } from "@/lib/types";
import { clientIp, jsonError, rateLimit, rateLimitResponse } from "@/lib/server/http";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const rl = rateLimit(`quotes:${clientIp(req)}`, 180, 60_000);
  if (!rl.ok) return rateLimitResponse(rl.retryAfterSec);
  const url = new URL(req.url);
  const providerParam = url.searchParams.get("provider") ?? "binance";
  if (!isProvider(providerParam)) return jsonError("Unknown provider. Use binance, yahoo or demo.", 400);
  const rawSymbols = (url.searchParams.get("symbols") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  if (rawSymbols.length === 0) return jsonError("Provide at least one symbol.", 400);
  if (rawSymbols.length > 40) return jsonError("At most 40 symbols per request.", 400);
  const provider = getProvider(providerParam);
  const known: string[] = [];
  const rejected: string[] = [];
  for (const s of rawSymbols) {
    const inst = findInstrument(providerParam, s);
    if (inst) known.push(inst.symbol);
    else rejected.push(s);
  }
  try {
    const quotes = known.length > 0 ? await provider.getQuotes(known) : [];
    return NextResponse.json(
      {
        provider: providerParam,
        status: provider.status,
        source: provider.label,
        fetchedAt: new Date().toISOString(),
        quotes,
        rejected,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    return jsonError(e instanceof Error ? e.message : "Quote request failed.", 502, {
      code: "provider_error",
      provider: providerParam,
      labels: Object.fromEntries(known.map((s) => [s, instrumentLabel(providerParam, s)])),
      statusLabel: providerInfo(providerParam).label,
    });
  }
}
