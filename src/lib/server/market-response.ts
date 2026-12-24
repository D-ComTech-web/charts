import { NextResponse } from "next/server";
import type { ProviderId } from "@/lib/types";
import { MarketDataError } from "@/lib/market/providers";
import { httpStatusForMarketError } from "@/lib/market/router";

export function marketErrorResponse(error: unknown, fallbackProvider?: ProviderId, extra: Record<string, unknown> = {}) {
  if (error instanceof MarketDataError) {
    const status = httpStatusForMarketError(error);
    const headers: Record<string, string> = { "Cache-Control": "no-store" };
    if (status === 429 && error.retryAfterSec) headers["Retry-After"] = String(error.retryAfterSec);
    return NextResponse.json(
      {
        error: error.message,
        code: error.code,
        provider: error.provider ?? fallbackProvider,
        ...(error.missingEnv ? { missingEnv: error.missingEnv } : {}),
        ...(error.retryAfterSec ? { retryAfterSec: error.retryAfterSec } : {}),
        ...extra,
      },
      { status, headers },
    );
  }
  const message = error instanceof Error ? error.message : "Market data request failed.";
  return NextResponse.json(
    { error: message, code: "provider_error", ...(fallbackProvider ? { provider: fallbackProvider } : {}), ...extra },
    { status: 502, headers: { "Cache-Control": "no-store" } },
  );
}
