import { NextResponse } from "next/server";
import { isProvider, type ProviderId } from "@/lib/types";
import { fetchQuotesRouted, resolveAutoInstrument } from "@/lib/market/router";
import { clientIp, jsonError, rateLimit, rateLimitResponse } from "@/lib/server/http";
import { marketErrorResponse } from "@/lib/server/market-response";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const rl = rateLimit(`quotes:${clientIp(req)}`, 180, 60_000);
  if (!rl.ok) return rateLimitResponse(rl.retryAfterSec);
  const url = new URL(req.url);
  const providerRaw = (url.searchParams.get("provider") ?? "").trim();
  const rawSymbols = (url.searchParams.get("symbols") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (rawSymbols.length === 0) return jsonError("Provide at least one symbol.", 400);
  if (rawSymbols.length > 40) return jsonError("At most 40 symbols per request.", 400);

  let providerParam: ProviderId;
  let routedSymbols = rawSymbols;
  if (!providerRaw || providerRaw === "auto") {
    try {
      routedSymbols = rawSymbols.map((s) => {
        const inst = resolveAutoInstrument(s);
        return inst.symbol;
      });
      providerParam = resolveAutoInstrument(rawSymbols[0]!).provider;
      // When symbols resolve to different providers, route each symbol with its own provider.
      if (rawSymbols.some((s) => resolveAutoInstrument(s).provider !== providerParam)) {
        const groups = new Map<ProviderId, string[]>();
        for (const s of rawSymbols) {
          const inst = resolveAutoInstrument(s);
          const list = groups.get(inst.provider) ?? [];
          list.push(inst.symbol);
          groups.set(inst.provider, list);
        }
        const quotes = [];
        const providers = new Set<ProviderId>();
        const unavailable = [];
        const rejected: string[] = [];
        for (const [pid, syms] of groups) {
          try {
            const r = await fetchQuotesRouted(pid, syms);
            quotes.push(...r.quotes);
            for (const p of r.providers) providers.add(p);
            rejected.push(...r.rejected);
            unavailable.push(...r.unavailable);
          } catch (e) {
            unavailable.push({ symbol: syms.join(","), error: e instanceof Error ? e.message : "Quote request failed." });
          }
        }
        return NextResponse.json(
          {
            provider: providers.size === 1 ? [...providers][0] : providerParam,
            requestedProvider: providerParam,
            providers: [...providers],
            status: quotes.every((q) => q.status === "live") ? "live" : quotes.every((q) => q.status === "delayed") ? "delayed" : quotes.every((q) => q.status === "sample") ? "sample" : "delayed",
            source: [...providers].map((p) => p).join("+") || providerParam,
            fetchedAt: new Date().toISOString(),
            quotes,
            rejected,
            unavailable,
          },
          { headers: { "Cache-Control": "no-store" } },
        );
      }
    } catch (e) {
      return marketErrorResponse(e, "binance", { labels: rawSymbols });
    }
  } else if (isProvider(providerRaw)) {
    providerParam = providerRaw;
  } else {
    return jsonError("Unknown provider. Use oanda, fxcm, binance, deriv, twelvedata, yahoo, demo or auto.", 400);
  }

  try {
    const result = await fetchQuotesRouted(providerParam, routedSymbols);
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
