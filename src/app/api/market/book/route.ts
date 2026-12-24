import { NextResponse } from "next/server";
import { findInstrument } from "@/lib/market/instruments";
import { MarketDataError } from "@/lib/market/providers";
import { clientIp, jsonError, rateLimit, rateLimitResponse } from "@/lib/server/http";
import { isProvider, providerInfo, type BookQuote, type ProviderId } from "@/lib/types";

export const dynamic = "force-dynamic";

const BINANCE_BASES = ["https://data-api.binance.vision", "https://api.binance.com"];

async function binanceBook(symbol: string): Promise<BookQuote> {
  let lastErr: unknown;
  for (const base of BINANCE_BASES) {
    try {
      const res = await fetch(`${base}/api/v3/ticker/bookTicker?symbol=${encodeURIComponent(symbol)}`, {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(9000),
        cache: "no-store",
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const raw = (await res.json()) as Record<string, unknown>;
      const bid = Number(raw.bidPrice);
      const ask = Number(raw.askPrice);
      if (!Number.isFinite(bid) || !Number.isFinite(ask)) throw new Error("Invalid book ticker response");
      const bidQty = Number(raw.bidQty);
      const askQty = Number(raw.askQty);
      return {
        symbol,
        provider: "binance",
        bid,
        ask,
        bidQty: Number.isFinite(bidQty) ? bidQty : null,
        askQty: Number.isFinite(askQty) ? askQty : null,
        time: Math.floor(Date.now() / 1000),
        status: "live",
      };
    } catch (e) {
      lastErr = e;
    }
  }
  throw new MarketDataError("binance", `Binance book request failed (${lastErr instanceof Error ? lastErr.message : "network error"}).`, {
    code: "network_error",
  });
}

function unavailableBook(provider: ProviderId, symbol: string): BookQuote {
  const info = providerInfo(provider);
  return {
    symbol,
    provider,
    bid: null,
    ask: null,
    bidQty: null,
    askQty: null,
    time: null,
    status: info.status,
  };
}

export async function GET(req: Request) {
  const rl = rateLimit(`book:${clientIp(req)}`, 300, 60_000);
  if (!rl.ok) return rateLimitResponse(rl.retryAfterSec);
  const url = new URL(req.url);
  const providerParam = url.searchParams.get("provider") ?? "binance";
  const symbolParam = (url.searchParams.get("symbol") ?? "").trim();
  if (!isProvider(providerParam)) return jsonError("Unknown provider.", 400);
  if (!symbolParam || symbolParam.length > 40) return jsonError("Missing or invalid symbol.", 400);
  const instrument = findInstrument(providerParam, symbolParam);
  if (!instrument) return jsonError("Unknown symbol for this feed.", 404, { code: "unknown_symbol", provider: providerParam, symbol: symbolParam });
  try {
    const book =
      providerParam === "binance"
        ? await binanceBook(instrument.symbol)
        : unavailableBook(providerParam, instrument.symbol);
    return NextResponse.json({ ...book, fetchedAt: new Date().toISOString() }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return jsonError(e instanceof Error ? e.message : "Book request failed.", 502, { code: "provider_error", provider: providerParam });
  }
}
