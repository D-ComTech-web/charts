import { NextResponse } from "next/server";
import { isProvider, PROVIDER_IDS } from "@/lib/types";
import { providerConfiguration } from "@/lib/market/config";
import { instrumentsForProvider } from "@/lib/market/instruments";
import { getProvider } from "@/lib/market/providers";
import { clientIp, jsonError, rateLimit, rateLimitResponse } from "@/lib/server/http";
import { marketErrorResponse } from "@/lib/server/market-response";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const rl = rateLimit(`lookup:${clientIp(req)}`, 90, 60_000);
  if (!rl.ok) return rateLimitResponse(rl.retryAfterSec);
  const url = new URL(req.url);
  const providerParam = url.searchParams.get("provider") ?? "all";
  const q = (url.searchParams.get("q") ?? "").trim().slice(0, 40);
  const limit = Math.min(50, Math.max(1, Number(url.searchParams.get("limit") ?? 20) || 20));

  if (providerParam === "all") {
    const needle = q.toLowerCase();
    const results = PROVIDER_IDS.flatMap((id) =>
      instrumentsForProvider(id).filter(
        (i) => !needle || i.symbol.toLowerCase().includes(needle) || i.display.toLowerCase().includes(needle) || i.name.toLowerCase().includes(needle),
      ),
    ).slice(0, limit);
    return NextResponse.json(
      {
        provider: "all",
        results,
        total: results.length,
        providers: PROVIDER_IDS.map((id) => providerConfiguration(id)),
        note: "Catalog lookup across all providers. Select a specific provider to query its live symbol search API.",
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  if (!isProvider(providerParam)) {
    return jsonError("Unknown provider. Use oanda, fxcm, binance, deriv, twelvedata, yahoo, demo or all.", 400);
  }

  try {
    const provider = getProvider(providerParam);
    const config = providerConfiguration(providerParam);
    const results = await provider.searchSymbols(q, limit);
    return NextResponse.json(
      {
        provider: providerParam,
        configured: config.configured,
        missingEnv: config.missingEnv,
        results,
        total: results.length,
        source: config.configured ? `${provider.label} symbol search` : `${provider.label} curated catalog (provider not configured)`,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    return marketErrorResponse(e, providerParam);
  }
}
