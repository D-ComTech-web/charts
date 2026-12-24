import { NextResponse } from "next/server";
import { evaluateAlert, isAlertConditionType, type AlertParams, type AlertState, type AlertConditionType } from "@/lib/alerts";
import { uid } from "@/lib/format";
import { fetchCandlesRouted, fetchQuoteRouted } from "@/lib/market/router";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { serverEnv } from "@/lib/server/http";
import { isProvider, isTimeframe } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

interface AlertRow {
  id: string;
  user_id: string;
  name: string;
  provider: string;
  symbol: string;
  timeframe: string;
  condition_type: string;
  threshold: number | null;
  params: AlertParams | null;
  state: AlertState | null;
  trigger_count: number | null;
  active: boolean;
}

/**
 * Server-side alert evaluator, intended to be triggered by Vercel Cron (see vercel.json).
 * Requires `Authorization: Bearer $CRON_SECRET` (Vercel Cron sends this automatically).
 * Every evaluation is deterministic and uses fresh provider candles; triggered events are
 * written to `alert_events` with the service-role key after checking the shared secret.
 */
async function handle(req: Request) {
  const secret = serverEnv("CRON_SECRET");
  if (!secret) {
    return NextResponse.json(
      { ok: false, code: "cron_not_configured", error: "CRON_SECRET is not configured on the server, so the alert cron endpoint is disabled." },
      { status: 503 },
    );
  }
  const auth = req.headers.get("authorization") ?? "";
  const provided = auth.startsWith("Bearer ") ? auth.slice(7).trim() : (req.headers.get("x-cron-secret") ?? "");
  if (provided !== secret) {
    return NextResponse.json({ ok: false, code: "unauthorized", error: "Invalid cron secret." }, { status: 401 });
  }
  const admin = getSupabaseAdmin();
  if (!admin) {
    return NextResponse.json(
      { ok: false, code: "supabase_not_configured", error: "Supabase service credentials are not configured; server-side alerts are disabled." },
      { status: 503 },
    );
  }

  const { data, error } = await admin
    .from("alerts")
    .select("id,user_id,name,provider,symbol,timeframe,condition_type,threshold,params,state,trigger_count,active")
    .eq("active", true)
    .limit(300);
  if (error) return NextResponse.json({ ok: false, code: "db_error", error: error.message }, { status: 500 });
  const alerts = ((data ?? []) as AlertRow[]).filter(
    (a) => isProvider(a.provider) && isTimeframe(a.timeframe) && isAlertConditionType(a.condition_type),
  );

  const candleCache = new Map<string, Promise<Awaited<ReturnType<typeof fetchCandlesRouted>>>>();
  const getCandles = (provider: AlertRow["provider"], symbol: string, timeframe: AlertRow["timeframe"]) => {
    const key = `${provider}|${symbol}|${timeframe}`;
    const existing = candleCache.get(key);
    if (existing) return existing;
    if (!isProvider(provider) || !isTimeframe(timeframe)) return Promise.reject(new Error("Unsupported provider or timeframe."));
    const p = fetchCandlesRouted(provider, symbol, timeframe, 300, { timeframe });
    candleCache.set(key, p);
    return p;
  };
  const quoteCache = new Map<string, Promise<Awaited<ReturnType<typeof fetchQuoteRouted>>["quote"] | null>>();
  const getQuote = (provider: AlertRow["provider"], symbol: string) => {
    const key = `${provider}|${symbol}`;
    const existing = quoteCache.get(key);
    if (existing) return existing;
    if (!isProvider(provider)) return Promise.resolve(null);
    const p = fetchQuoteRouted(provider, symbol)
      .then((r) => r.quote)
      .catch(() => null);
    quoteCache.set(key, p);
    return p;
  };

  let triggered = 0;
  const failures: Array<{ id: string; error: string }> = [];
  for (const alert of alerts) {
    try {
      if (!isProvider(alert.provider) || !isTimeframe(alert.timeframe) || !isAlertConditionType(alert.condition_type)) continue;
      const [routedCandles, quote] = await Promise.all([getCandles(alert.provider, alert.symbol, alert.timeframe), getQuote(alert.provider, alert.symbol)]);
      const candles = routedCandles.candles;
      const result = evaluateAlert({
        conditionType: alert.condition_type as AlertConditionType,
        threshold: alert.threshold,
        params: alert.params ?? undefined,
        timeframe: alert.timeframe,
        candles,
        quote,
        state: alert.state ?? {},
      });
      if (!result.triggered) continue;
      const now = new Date().toISOString();
      const { error: updErr } = await admin
        .from("alerts")
        .update({
          state: result.nextState,
          last_triggered_at: now,
          last_observed: result.observed,
          last_message: result.message,
          trigger_count: (alert.trigger_count ?? 0) + 1,
          updated_at: now,
        })
        .eq("id", alert.id)
        .eq("user_id", alert.user_id);
      if (updErr) throw new Error(updErr.message);
      const { error: evErr } = await admin.from("alert_events").insert({
        id: uid("ev"),
        user_id: alert.user_id,
        alert_id: alert.id,
        alert_name: alert.name,
        provider: alert.provider,
        symbol: alert.symbol,
        timeframe: alert.timeframe,
        condition_type: alert.condition_type,
        message: result.message,
        observed: result.observed,
        triggered_at: now,
      });
      if (evErr) throw new Error(evErr.message);
      triggered += 1;
    } catch (e) {
      failures.push({ id: alert.id, error: e instanceof Error ? e.message : "Evaluation failed." });
    }
  }

  return NextResponse.json({
    ok: true,
    evaluated: alerts.length,
    triggered,
    failures: failures.length > 0 ? failures : undefined,
    at: new Date().toISOString(),
  });
}

export async function GET(req: Request) {
  return handle(req);
}

export async function POST(req: Request) {
  return handle(req);
}
