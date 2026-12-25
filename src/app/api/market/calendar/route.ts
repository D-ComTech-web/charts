import { NextResponse } from "next/server";
import { cached } from "@/lib/market/cache";
import { fetchEconomicCalendar } from "@/lib/market/economic-calendar";
import { clientIp, jsonError, rateLimit, rateLimitResponse } from "@/lib/server/http";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const rl = rateLimit(`calendar:${clientIp(req)}`, 30, 60_000);
  if (!rl.ok) return rateLimitResponse(rl.retryAfterSec);
  try {
    const feed = await cached("calendar:forex-factory:week", 15 * 60_000, fetchEconomicCalendar);
    return NextResponse.json(feed, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return jsonError(e instanceof Error ? e.message : "Economic calendar unavailable.", 502, { code: "calendar_error" });
  }
}
