import { NextResponse } from "next/server";
import { cached } from "@/lib/market/cache";
import { instrumentsForProvider } from "@/lib/market/instruments";
import { ROUTING_POLICY } from "@/lib/market/router";
import { scanSymbols } from "@/lib/scanner";
import { isProvider, isTimeframe, providerInfo, type DataStatus, type ProviderId } from "@/lib/types";
import { clientIp, jsonError, rateLimit, rateLimitResponse } from "@/lib/server/http";

export const dynamic = "force-dynamic";

function summarizeStatus(results: Array<{ dataStatus: DataStatus }>): DataStatus {
  if (results.length === 0) return "live";
  if (results.every((r) => r.dataStatus === "live")) return "live";
  if (results.every((r) => r.dataStatus === "sample")) return "sample";
  return "delayed";
}

export async function GET(req: Request) {
  const rl = rateLimit(`scanner:${clientIp(req)}`, 30, 60_000);
  if (!rl.ok) return rateLimitResponse(rl.retryAfterSec);
  const url = new URL(req.url);
  const providerParam = url.searchParams.get("provider") ?? "binance";
  const timeframeParam = url.searchParams.get("timeframe") ?? "1h";
  if (!isProvider(providerParam)) return jsonError("Unknown provider.", 400);
  if (!isTimeframe(timeframeParam)) return jsonError("Unknown timeframe.", 400);
  const biasParam = url.searchParams.get("bias") ?? "all";
  const bias = biasParam === "bullish" || biasParam === "bearish" || biasParam === "neutral" ? biasParam : "all";
  const minScore = Math.min(10, Math.max(0, Number(url.searchParams.get("minScore") ?? 0) || 0));
  const requested = (url.searchParams.get("symbols") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const catalog = instrumentsForProvider(providerParam);
  const allowed = new Set(catalog.map((i) => i.symbol));
  const symbols = requested.length > 0 ? requested.filter((s) => allowed.has(s)) : catalog.map((i) => i.symbol);
  if (symbols.length === 0) return jsonError("No valid symbols for this provider.", 400);
  const selected = symbols.slice(0, 30);

  try {
    const results = await cached(`scanner:${providerParam}:${timeframeParam}:${selected.slice().sort().join(",")}`, 25_000, async () => {
      return scanSymbols({ provider: providerParam, timeframe: timeframeParam, symbols: selected, bias: "all", minScore: 0 });
    });
    const filtered = bias === "all" && minScore === 0 ? results : results.filter(
      (r) =>
        Math.abs(r.score) >= minScore &&
        (bias === "all" || (bias === "bullish" ? r.score > 0 : bias === "bearish" ? r.score < 0 : r.score === 0)),
    );
    const sourceProviders = [...new Set(results.map((r) => r.sourceProvider ?? providerParam))] as ProviderId[];
    return NextResponse.json(
      {
        provider: providerParam,
        sourceProviders,
        timeframe: timeframeParam,
        bias,
        minScore,
        status: summarizeStatus(results),
        source: sourceProviders.map((p) => providerInfo(p).label).join(" + "),
        scanned: selected.length,
        generatedAt: new Date().toISOString(),
        routingPolicy: ROUTING_POLICY,
        methodology:
          "Deterministic additive checklist: structure event, trend, SMA20/50, RSI(14), active FVGs, premium/discount and recent liquidity sweeps. Technical screen only — not a prediction or investment advice.",
        results: filtered,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    return jsonError(e instanceof Error ? e.message : "Scan failed.", 502, { code: "scanner_error" });
  }
}
