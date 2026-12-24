import { isProvider, isTimeframe } from "@/lib/types";
import { providerSupportsStreaming } from "@/lib/market/capabilities";
import { getProvider, MarketDataError } from "@/lib/market/providers";
import { resolveInstrumentRoute } from "@/lib/market/router";
import { marketStreamHub, type StreamEvent, type HubSubscription } from "@/lib/market/stream-hub";
import { clientIp, jsonError, rateLimit, rateLimitResponse } from "@/lib/server/http";
import { marketErrorResponse } from "@/lib/server/market-response";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Server-Sent Events proxy for providers whose credentials or transport must stay server-side
 * (OANDA v20 pricing stream, Deriv public WebSocket, legacy Twelve Data, optional FXCM relay).
 * Binance uses a direct public WebSocket from the browser instead.
 *
 * On serverless platforms the SSE response lives for the platform's function duration; the
 * client reconnects with exponential backoff and the hub tears down the upstream socket when
 * the request aborts.
 */
export async function GET(req: Request) {
  const rl = rateLimit(`stream:${clientIp(req)}`, 60, 60_000);
  if (!rl.ok) return rateLimitResponse(rl.retryAfterSec);
  const url = new URL(req.url);
  const providerParam = url.searchParams.get("provider") ?? "";
  const symbolParam = (url.searchParams.get("symbol") ?? "").trim();
  const timeframeParam = url.searchParams.get("timeframe") ?? "1h";
  if (!isProvider(providerParam)) return jsonError("Unknown provider for streaming.", 400);
  if (!isTimeframe(timeframeParam)) return jsonError("Unknown timeframe.", 400);
  if (!symbolParam || symbolParam.length > 40) return jsonError("Missing or invalid symbol.", 400);
  if (providerParam === "binance") {
    return jsonError("Binance streams connect directly over the public WebSocket; use provider twelvedata or deriv through this proxy.", 400);
  }

  let decision;
  try {
    decision = resolveInstrumentRoute(providerParam, symbolParam, { timeframe: timeframeParam, allowFallback: false });
    if (!providerSupportsStreaming(decision.provider, timeframeParam)) {
      const provider = getProvider(decision.provider);
      throw new MarketDataError(decision.provider, `${provider.label} live streaming is not available for ${timeframeParam}.`, {
        code: "unsupported_operation",
      });
    }
  } catch (e) {
    return marketErrorResponse(e, providerParam);
  }

  const encoder = new TextEncoder();
  const pending: string[] = [];
  let write: ((event: string, data: unknown) => void) | null = null;
  const queueWrite = (event: string, data: unknown) => {
    if (write) write(event, data);
    else pending.push(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  const listener = {
    onEvent: (event: StreamEvent) => {
      if (event.type === "candle") {
        queueWrite("candle", { candle: event.candle, closed: Boolean(event.closed) });
      } else if (event.type === "tick") {
        const t = event.tick;
        // Forward every normalized book field so the client can show live bid/ask/spread/precision/basis.
        queueWrite("tick", {
          price: t.price,
          time: t.time,
          ...(t.provider ? { provider: t.provider } : {}),
          ...(t.symbol ? { symbol: t.symbol } : {}),
          ...(t.bid !== undefined ? { bid: t.bid } : {}),
          ...(t.ask !== undefined ? { ask: t.ask } : {}),
          ...(t.mid !== undefined ? { mid: t.mid } : {}),
          ...(t.last !== undefined ? { last: t.last } : {}),
          ...(t.spread !== undefined ? { spread: t.spread } : {}),
          ...(t.precision !== undefined ? { precision: t.precision } : {}),
          ...(t.basis ? { basis: t.basis } : {}),
        });
      } else if (event.type === "quote") queueWrite("quote", event.quote);
    },
    onState: (snapshot: { state: string; attempts: number; lastError: string | null; lastMessageAt: number | null; openedAt: number | null; pollingOk: boolean }) => {
      queueWrite("status", snapshot);
    },
  };

  let subscription: HubSubscription;
  try {
    subscription = marketStreamHub.subscribe(decision.provider, decision.instrument.symbol, timeframeParam, listener);
  } catch (e) {
    return marketErrorResponse(e, providerParam);
  }

  let pingTimer: ReturnType<typeof setInterval> | null = null;
  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    if (pingTimer) clearInterval(pingTimer);
    try {
      subscription.close();
    } catch {
      /* ignore */
    }
  };

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      write = (event, data) => {
        try {
          controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        } catch {
          cleanup();
        }
      };
      for (const raw of pending.splice(0)) controller.enqueue(encoder.encode(raw));
      pingTimer = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(": ping\n\n"));
        } catch {
          cleanup();
        }
      }, 15_000);
      req.signal.addEventListener("abort", () => {
        cleanup();
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      });
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-store, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
