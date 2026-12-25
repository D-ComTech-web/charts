"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  BellRing,
  BellPlus,
  ChartCandlestick,
  Clock,
  Cloud,
  Pencil,
  Plus,
  Radio,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { observedText } from "@/components/alert-monitor";
import {
  Badge,
  Button,
  Callout,
  Card,
  CardHeader,
  EmptyState,
  Field,
  Input,
  Modal,
  PageHeader,
  Select,
  StatCard,
  StatusPill,
} from "@/components/ui";
import {
  ALERT_CONDITIONS,
  alertConditionDef,
  isAlertConditionType,
  type AlertConditionType,
  type AlertParams,
} from "@/lib/alerts";
import { isSupabaseConfigured } from "@/lib/cloud/supabase";
import { toast } from "@/lib/client/toast";
import { cls, fmtDateTime, fmtPrice, toLocalDateKey } from "@/lib/format";
import { findInstrument, instrumentLabel, INSTRUMENTS } from "@/lib/market/instruments";
import { isProvider, isTimeframe, providerInfo, TIMEFRAMES, timeframeLabel, type ProviderId, type Timeframe } from "@/lib/types";
import { useAlerts, type AlertRule } from "@/store/alerts";
import { usePreferences } from "@/store/preferences";

interface AlertFormState {
  id: string | null;
  name: string;
  provider: ProviderId;
  symbol: string;
  timeframe: Timeframe;
  conditionType: AlertConditionType;
  threshold: string;
  rsiPeriod: string;
  fastPeriod: string;
  slowPeriod: string;
  swingLength: string;
}

const GROUPS: Array<"Price" | "Candle patterns" | "Momentum" | "Moving averages" | "Market structure"> = [
  "Price",
  "Candle patterns",
  "Momentum",
  "Moving averages",
  "Market structure",
];

function parseNum(s: string): number | null {
  if (s.trim() === "") return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function parseIntAtLeast(s: string, fallback: number, min: number): number {
  const n = Math.round(Number(s));
  return Number.isFinite(n) && n >= min ? n : fallback;
}

function isRsiCondition(t: AlertConditionType): boolean {
  return t === "rsi_above" || t === "rsi_below";
}
function isMaCondition(t: AlertConditionType): boolean {
  return t === "ma_cross_above" || t === "ma_cross_below";
}
function isStructureCondition(t: AlertConditionType): boolean {
  return t.startsWith("bos_") || t.startsWith("choch_");
}

function conditionDescription(type: AlertConditionType, timeframe: Timeframe): string {
  const def = alertConditionDef(type);
  if (isStructureCondition(type)) {
    return `Computed from ${timeframe} candles with the deterministic structure engine. Fires once when a new confirmed ${def.label.toLowerCase()} event appears — never repeatedly on the same event. Needs at least 20 closed candles.`;
  }
  if (type.startsWith("ma_cross")) {
    return `Evaluated on ${timeframe} closes. Fires when the fast SMA crosses the slow SMA in the chosen direction, once per crossing.`;
  }
  if (isRsiCondition(type)) {
    return `Wilder RSI on ${timeframe} closes. Edge-triggered: fires when RSI crosses the level from the other side, not every poll while it stays beyond it.`;
  }
  if (type === "pct_change_above" || type === "pct_change_below") {
    return "Uses the 24h change percentage from the live quote (or last-24h candle change when a quote is unavailable). Edge-triggered on crossing the threshold.";
  }
  if (type === "candle_close_above" || type === "candle_close_below") {
    return `Checks the most recent closed ${timeframe} candle close. Edge-triggered when the close condition flips to true.`;
  }
  return "Checks the latest price from the quote endpoint. Edge-triggered: fires once when price crosses the level and re-arms after it moves back.";
}

function defaultForm(provider: ProviderId, symbol: string, timeframe: Timeframe, preferStructure: boolean): AlertFormState {
  return {
    id: null,
    name: "",
    provider,
    symbol,
    timeframe,
    conditionType: preferStructure ? "bos_bullish" : "price_above",
    threshold: "",
    rsiPeriod: "14",
    fastPeriod: "20",
    slowPeriod: "50",
    swingLength: "3",
  };
}

function formFromRule(rule: AlertRule): AlertFormState {
  return {
    id: rule.id,
    name: rule.name,
    provider: rule.provider,
    symbol: rule.symbol,
    timeframe: rule.timeframe,
    conditionType: rule.conditionType,
    threshold: rule.threshold !== null ? String(rule.threshold) : "",
    rsiPeriod: String(rule.params.rsiPeriod ?? 14),
    fastPeriod: String(rule.params.fastPeriod ?? 20),
    slowPeriod: String(rule.params.slowPeriod ?? 50),
    swingLength: String(rule.params.swingLength ?? 3),
  };
}

function Switch({ checked, onChange, label }: { checked: boolean; onChange: () => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      title={label}
      onClick={onChange}
      className={cls(
        "focus-ring relative h-5 w-9 shrink-0 cursor-pointer rounded-full border transition-colors",
        checked ? "border-accent bg-accent" : "border-line-strong bg-surface-3",
      )}
    >
      <span className={cls("absolute top-0.5 h-3.5 w-3.5 rounded-full bg-white shadow transition-transform", checked ? "translate-x-[18px]" : "translate-x-[3px]")} />
    </button>
  );
}

export function AlertsClient() {
  const searchParams = useSearchParams();
  const { configured: supabaseConfigured, user } = useAuth();
  const alerts = useAlerts((s) => s.alerts);
  const events = useAlerts((s) => s.events);
  const prefs = usePreferences();

  const [form, setForm] = useState<AlertFormState | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [perm, setPerm] = useState<NotificationPermission | "unsupported">("default");
  const appliedRef = useRef("");

  const groupedInstruments = useMemo(() => {
    const map = new Map<ProviderId, typeof INSTRUMENTS>();
    for (const inst of INSTRUMENTS) {
      const list = map.get(inst.provider) ?? [];
      list.push(inst);
      map.set(inst.provider, list);
    }
    return map;
  }, []);

  useEffect(() => {
    if (typeof window === "undefined" || !("Notification" in window)) {
      setPerm("unsupported");
      return;
    }
    setPerm(Notification.permission);
  }, []);

  // Deep link: /alerts?new=1&provider=binance&symbol=BTCUSDT&timeframe=1h[&conditionType=...&threshold=...]
  const queryKey = searchParams.toString();
  useEffect(() => {
    if (appliedRef.current === queryKey) return;
    const isNew = searchParams.get("new");
    if (isNew !== "1") {
      appliedRef.current = queryKey;
      return;
    }
    appliedRef.current = queryKey;
    const p = searchParams.get("provider");
    const s = searchParams.get("symbol");
    const tf = searchParams.get("timeframe");
    const provider: ProviderId = isProvider(p) ? p : prefs.defaultProvider;
    const symbol = s && findInstrument(provider, s) ? findInstrument(provider, s)!.symbol : prefs.defaultSymbol;
    const timeframe: Timeframe = isTimeframe(tf) ? tf : prefs.defaultTimeframe;
    let f = defaultForm(provider, symbol, timeframe, prefs.smcAlertsDefault);
    const ct = searchParams.get("conditionType");
    if (isAlertConditionType(ct)) {
      const def = alertConditionDef(ct);
      f = {
        ...f,
        conditionType: ct,
        threshold: def.defaultThreshold !== null ? String(def.defaultThreshold) : "",
      };
    }
    const th = searchParams.get("threshold");
    if (th !== null && Number.isFinite(Number(th))) f = { ...f, threshold: th };
    setForm(f);
    setFormError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryKey]);

  const activeCount = alerts.filter((a) => a.active).length;
  const today = toLocalDateKey(new Date());
  const firedToday = events.filter((e) => toLocalDateKey(e.triggeredAt) === today).length;
  const serverReady = supabaseConfigured && Boolean(user);

  async function enableNotifications() {
    if (perm === "unsupported") {
      toast("Notifications not supported", { kind: "warning", message: "This browser does not expose the Notification API. In-app alerts still appear." });
      return;
    }
    try {
      const result = await Notification.requestPermission();
      setPerm(result);
      if (result === "granted") {
        toast("Browser notifications enabled", { kind: "success", message: "Keep the workspace open and allow notifications when an alert triggers." });
        if (!usePreferences.getState().alertNotifications) usePreferences.getState().update({ alertNotifications: true });
      } else {
        toast("Notifications not granted", { kind: "info", message: "You can still receive in-app toasts when alerts fire." });
      }
    } catch {
      toast("Could not request notification permission", { kind: "error" });
    }
  }

  function openNew() {
    setForm(defaultForm(prefs.defaultProvider, prefs.defaultSymbol, prefs.defaultTimeframe, prefs.smcAlertsDefault));
    setFormError(null);
  }

  function openEdit(rule: AlertRule) {
    setForm(formFromRule(rule));
    setFormError(null);
  }

  function updateField<K extends keyof AlertFormState>(key: K, value: AlertFormState[K]) {
    setForm((f) => (f ? { ...f, [key]: value } : f));
  }

  function changeCondition(next: AlertConditionType) {
    const def = alertConditionDef(next);
    setForm((f) => (f ? { ...f, conditionType: next, threshold: def.defaultThreshold !== null ? String(def.defaultThreshold) : "" } : f));
    setFormError(null);
  }

  function submitForm() {
    if (!form) return;
    const inst = findInstrument(form.provider, form.symbol);
    if (!inst) {
      setFormError("Choose a valid instrument from the catalog.");
      return;
    }
    const def = alertConditionDef(form.conditionType);
    const needsThreshold = def.thresholdLabel !== null;
    const threshold = needsThreshold ? parseNum(form.threshold) : null;
    if (needsThreshold && threshold === null) {
      setFormError(`${def.thresholdLabel ?? "Threshold"} is required for “${def.label}”. Enter a number.`);
      return;
    }
    const params: AlertParams = {};
    if (isRsiCondition(form.conditionType)) params.rsiPeriod = parseIntAtLeast(form.rsiPeriod, 14, 2);
    if (isMaCondition(form.conditionType)) {
      const fast = parseIntAtLeast(form.fastPeriod, 20, 2);
      const slow = parseIntAtLeast(form.slowPeriod, 50, 3);
      if (slow <= fast) {
        setFormError("The slow SMA period must be larger than the fast SMA period.");
        return;
      }
      params.fastPeriod = fast;
      params.slowPeriod = slow;
    }
    if (isStructureCondition(form.conditionType)) params.swingLength = parseIntAtLeast(form.swingLength, 3, 2);

    const autoName = `${instrumentLabel(form.provider, form.symbol)} · ${def.label}${threshold !== null ? ` ${threshold}${def.type.startsWith("pct_") ? "%" : ""}` : ""}`.slice(0, 70);
    const name = form.name.trim() || autoName;

    if (form.id) {
      useAlerts.getState().updateAlert(form.id, {
        name,
        provider: form.provider,
        symbol: form.symbol,
        timeframe: form.timeframe,
        conditionType: form.conditionType,
        threshold,
        params,
        state: {},
        lastMessage: null,
      });
      toast("Alert updated", { kind: "success", message: `“${name}” — edge state reset for the new rule.` });
    } else {
      useAlerts.getState().addAlert({
        name,
        provider: form.provider,
        symbol: form.symbol,
        timeframe: form.timeframe,
        conditionType: form.conditionType,
        threshold,
        params,
        active: true,
      });
      toast("Alert created", {
        kind: "success",
        message: `Watching ${instrumentLabel(form.provider, form.symbol)} ${timeframeLabel(form.timeframe)} · local monitor checks every 30s while the app is open.`,
      });
    }
    setForm(null);
  }

  function removeRule(rule: AlertRule) {
    const ok = !prefs.confirmDelete || window.confirm(`Delete alert “${rule.name}” and its stored events? This cannot be undone.`);
    if (!ok) return;
    useAlerts.getState().removeAlert(rule.id);
    toast("Alert deleted", { kind: "info", message: `“${rule.name}” was removed.` });
  }

  function clearLog() {
    if (events.length === 0) return;
    if (usePreferences.getState().confirmDelete && !window.confirm(`Clear all ${events.length} stored alert events? Active rules stay in place.`)) return;
    useAlerts.getState().clearEvents();
    toast("Event log cleared", { kind: "info" });
  }

  const editing = form?.id ? alerts.find((a) => a.id === form.id) : null;
  const activeDef = form ? alertConditionDef(form.conditionType) : null;

  return (
    <div>
      <PageHeader
        eyebrow="Automation"
        title="Alerts,"
        accent="triggered by structure."
        description="Edge-triggered price, indicator and market-structure alerts evaluated by a shared deterministic engine — locally every 30 seconds while the workspace is open, and server-side via cron when Supabase is connected."
        actions={
          <>
            {perm !== "granted" ? (
              <Button variant="secondary" icon={<BellRing size={15} />} onClick={() => void enableNotifications()}>
                Enable notifications
              </Button>
            ) : (
              <Badge tone="up" className="h-9 rounded-lg px-3">
                Notifications on
              </Badge>
            )}
            <Button variant="primary" icon={<Plus size={15} />} onClick={openNew}>
              New alert
            </Button>
          </>
        }
      />

      {/* Setup status */}
      <div className="mb-4 grid gap-3 lg:grid-cols-2">
        <Callout tone="up" title="Local monitor — active in this browser" icon={<Radio size={15} />}>
          Every active rule is re-evaluated every 30 seconds using the same <code className="font-mono text-[10.5px]">evaluateAlert</code> function described below. Drawings, state and events are saved locally and
          sync to your account when signed in. Quotes and candles follow each provider&apos;s live / delayed / sample status.
        </Callout>
        {serverReady ? (
          <Callout tone="info" title="Server-side monitor — Supabase connected" icon={<Cloud size={15} />}>
            With the Supabase schema applied and <code className="font-mono text-[10.5px]">CRON_SECRET</code> set, the scheduled route{" "}
            <code className="font-mono text-[10.5px]">/api/alerts/evaluate</code> evaluates your active rules when this tab is closed and writes to <code className="font-mono text-[10.5px]">alert_events</code>.
            Events produced server-side are pulled on your next sync.
          </Callout>
        ) : (
          <Callout
            tone={supabaseConfigured ? "info" : "warn"}
            title={supabaseConfigured ? "Server-side monitor — sign in to enable" : "Server-side monitor — requires Supabase"}
            icon={<Cloud size={15} />}
          >
            {supabaseConfigured
              ? "Supabase is configured. Sign in so a cron job can evaluate your rules while the workspace is closed, then sync events back to this account."
              : "Supabase env vars and CRON_SECRET are not set, so alerts only run while this tab is open. Add SUPABASE_SERVICE_ROLE_KEY, NEXT_PUBLIC_SUPABASE_* and CRON_SECRET on the server to enable the scheduled route."}
          </Callout>
        )}
      </div>

      {/* Stats */}
      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Active rules" value={activeCount} icon={<BellRing size={16} />} sub={`${alerts.length - activeCount} paused · ${alerts.length} total`} />
        <StatCard label="Triggered today" value={firedToday} icon={<Clock size={16} />} sub={`Since local midnight (${new Date().toLocaleDateString()})`} tone={firedToday > 0 ? "accent" : "neutral"} />
        <StatCard label="Events stored" value={events.length} icon={<Radio size={16} />} sub="Latest 200 kept in your workspace" />
        <StatCard
          label="Browser notifications"
          value={perm === "granted" ? "Allowed" : perm === "denied" ? "Blocked" : perm === "unsupported" ? "Unsupported" : "Not requested"}
          tone={perm === "granted" ? "up" : perm === "denied" ? "warn" : "neutral"}
          icon={<BellRing size={16} />}
          sub={prefs.alertNotifications ? "Preference: notify on trigger" : "Preference: in-app toast only (Settings)"}
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        {/* Rules */}
        <div className="xl:col-span-2">
          <Card>
            <CardHeader
              title="Alert rules"
              subtitle="Rules trigger once per crossing or new structure event, then re-arm automatically."
              icon={<BellRing size={16} />}
              action={<Badge tone="neutral">{alerts.length} rule{alerts.length === 1 ? "" : "s"}</Badge>}
            />
            {alerts.length === 0 ? (
              <EmptyState
                icon={<BellRing size={20} />}
                title="No alerts yet"
                description="Create a price, RSI, moving-average cross or market-structure alert. You can also start one from a watchlist row, scanner result or chart."
                action={
                  <div className="flex flex-wrap justify-center gap-2">
                    <Button variant="primary" icon={<Plus size={15} />} onClick={openNew}>
                      New alert
                    </Button>
                    <Link
                      href="/scanner"
                      className="focus-ring inline-flex h-9 items-center gap-2 rounded-lg border border-line bg-surface-2 px-3.5 text-sm font-medium text-ink transition hover:bg-surface-3"
                    >
                      Find setups in Scanner
                    </Link>
                  </div>
                }
              />
            ) : (
              <ul className="divide-y divide-line">
                {alerts.map((rule) => {
                  const def = alertConditionDef(rule.conditionType);
                  const meta = providerInfo(rule.provider);
                  const unit = rule.conditionType.startsWith("pct_") ? "%" : "";
                  return (
                    <li key={rule.id} className={cls("p-4 transition-colors sm:px-5", !rule.active && "bg-surface-2/30")}>
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="text-sm font-semibold text-ink">{rule.name}</p>
                            <Badge tone={rule.active ? "accent" : "neutral"}>{rule.active ? "Active" : "Paused"}</Badge>
                            {rule.state.conditionMet ? <Badge tone="warn">Condition currently met</Badge> : null}
                          </div>
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
                            <Badge tone={def.group === "Market structure" ? "purple" : def.group === "Momentum" || def.group === "Candle patterns" ? "info" : "neutral"}>{def.label}</Badge>
                            {rule.threshold !== null ? (
                              <span className="tabular font-semibold text-ink">
                                {rule.threshold}
                                {unit}
                              </span>
                            ) : null}
                            <span className="text-muted">
                              · {instrumentLabel(rule.provider, rule.symbol)} · {timeframeLabel(rule.timeframe)} via {meta.label}
                            </span>
                            <StatusPill status={meta.status} className="ml-0.5" />
                          </div>
                          {isRsiCondition(rule.conditionType) ? <p className="mt-1 text-[11px] text-faint">RSI period {rule.params.rsiPeriod ?? 14}</p> : null}
                          {isMaCondition(rule.conditionType) ? (
                            <p className="mt-1 text-[11px] text-faint">
                              SMA {rule.params.fastPeriod ?? 20} / SMA {rule.params.slowPeriod ?? 50}
                            </p>
                          ) : null}
                          {isStructureCondition(rule.conditionType) ? <p className="mt-1 text-[11px] text-faint">Swing length {rule.params.swingLength ?? 3}</p> : null}

                          <div className="mt-2 space-y-0.5 text-[11px] leading-relaxed text-muted">
                            <p>
                              Last observed: <span className="tabular font-medium text-ink">{rule.lastObserved !== null ? observedText(rule.lastObserved) : "—"}</span>
                              {isRsiCondition(rule.conditionType) && rule.lastObserved !== null ? " (RSI)" : ""}
                              {rule.conditionType.startsWith("pct_") && rule.lastObserved !== null ? " (%)" : ""}
                              {" "}· Triggered {rule.triggerCount} time{rule.triggerCount === 1 ? "" : "s"}
                              {rule.lastTriggeredAt ? ` · last ${fmtDateTime(rule.lastTriggeredAt)}` : ""}
                            </p>
                            {rule.lastMessage ? <p className="text-faint">“{rule.lastMessage}”</p> : null}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <Switch
                            checked={rule.active}
                            onChange={() => useAlerts.getState().toggleAlert(rule.id)}
                            label={rule.active ? `Pause alert ${rule.name}` : `Activate alert ${rule.name}`}
                          />
                          <button
                            type="button"
                            title="Edit alert"
                            aria-label={`Edit alert ${rule.name}`}
                            onClick={() => openEdit(rule)}
                            className="focus-ring rounded-lg p-1.5 text-muted transition hover:bg-surface-2 hover:text-ink"
                          >
                            <Pencil size={14} />
                          </button>
                          <button
                            type="button"
                            title="Delete alert"
                            aria-label={`Delete alert ${rule.name}`}
                            onClick={() => removeRule(rule)}
                            className="focus-ring rounded-lg p-1.5 text-muted transition hover:bg-down/10 hover:text-down"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                        <Link
                          href={`/charts?provider=${rule.provider}&symbol=${encodeURIComponent(rule.symbol)}&timeframe=${rule.timeframe}`}
                          className="focus-ring inline-flex items-center gap-1 rounded-lg border border-line bg-surface-2 px-2 py-1 text-[11px] font-medium text-muted transition hover:border-accent/40 hover:text-accent"
                        >
                          <ChartCandlestick size={12} /> Chart
                        </Link>
                        <Link
                          href={`/intelligence?provider=${rule.provider}&symbol=${encodeURIComponent(rule.symbol)}&timeframe=${rule.timeframe}`}
                          className="focus-ring inline-flex items-center gap-1 rounded-lg border border-line bg-surface-2 px-2 py-1 text-[11px] font-medium text-muted transition hover:border-accent/40 hover:text-accent"
                        >
                          Intelligence report
                        </Link>
                        <span className="ml-auto text-[10.5px] text-faint">{conditionDescription(rule.conditionType, rule.timeframe)}</span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </div>

        {/* Event log */}
        <div className="space-y-4">
          <Card>
            <CardHeader
              title="Event log"
              subtitle="Newest first. Only edge-triggered events are recorded — not every 30s poll."
              icon={<Clock size={16} />}
              action={
                <Button variant="ghost" size="sm" icon={<Trash2 size={13} />} onClick={clearLog} disabled={events.length === 0}>
                  Clear
                </Button>
              }
            />
            {events.length === 0 ? (
              <EmptyState
                icon={<Radio size={20} />}
                title="No events yet"
                description={activeCount > 0 ? "The monitor is watching your active rules. Events appear here the moment a rule triggers." : "Create an alert rule to start receiving events here."}
                className="py-8"
              />
            ) : (
              <ul className="max-h-[560px] divide-y divide-line overflow-y-auto">
                {events.slice(0, 40).map((e) => (
                  <li key={e.id} className="flex items-start gap-2.5 px-4 py-3 sm:px-5">
                    <span className="mt-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-warn/30 bg-warn/10 text-warn">
                      <BellRing size={12} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs">
                        <span className="font-semibold text-ink">{e.alertName}</span>
                        <span className="text-faint">·</span>
                        <Link
                          href={`/charts?provider=${e.provider}&symbol=${encodeURIComponent(e.symbol)}&timeframe=${e.timeframe}`}
                          className="font-medium text-accent hover:underline"
                        >
                          {instrumentLabel(e.provider, e.symbol)} {timeframeLabel(e.timeframe)}
                        </Link>
                      </p>
                      <p className="mt-1 text-[11px] leading-relaxed text-muted">{e.message}</p>
                      <p className="mt-1 flex flex-wrap items-center gap-x-2 text-[10.5px] text-faint">
                        <span>{fmtDateTime(e.triggeredAt)}</span>
                        {e.observed !== null ? (
                          <span className="tabular">
                            · observed {e.observed}
                            {e.conditionType.startsWith("pct_") ? "%" : ""}
                          </span>
                        ) : null}
                        <Badge tone="neutral" className="text-[10px]">
                          {alertConditionDef(e.conditionType).label}
                        </Badge>
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card>
            <CardHeader title="How evaluation works" subtitle="Deterministic rules — no AI, no guessing" icon={<Radio size={16} />} />
            <ul className="space-y-2.5 p-4 text-[11px] leading-relaxed text-muted sm:p-5">
              <li>
                <strong className="text-ink">Price & close levels</strong> trigger once when the condition flips from false to true. If it stays true on the next poll, nothing repeats; it re-arms after flipping back.
              </li>
              <li>
                <strong className="text-ink">RSI and SMA crosses</strong> are computed on the same candle history the chart shows. Crosses are strict transitions between the last two bars.
              </li>
              <li>
                <strong className="text-ink">Market structure</strong> (BOS / CHoCH) triggers once per new confirmed event timestamp from the causal structure engine. A rule needs at least 20 closed candles.
              </li>
              <li>
                <strong className="text-ink">Missing data never triggers.</strong> If candles or the quote are unavailable, the rule simply waits and reports “Price or threshold unavailable.”
              </li>
              <li>
                <strong className="text-ink">Data quality matters.</strong> Delayed Yahoo data and synthetic sample series behave differently from live Binance prices; each rule shows its provider status.
              </li>
            </ul>
            <p className="border-t border-line px-4 py-2.5 text-[11px] leading-relaxed text-faint sm:px-5">
              Alerts are technical notifications for education, not trade instructions or guaranteed fills. Vantick never places orders.
            </p>
          </Card>
        </div>
      </div>

      {/* Create / edit modal */}
      <Modal
        open={form !== null}
        onClose={() => setForm(null)}
        title={editing ? "Edit alert" : "New alert"}
        subtitle={
          editing
            ? "Changing the condition or threshold resets the rule's edge state so it can fire cleanly on the new definition."
            : "Choose an instrument, timeframe and deterministic condition. You can pause, edit or delete rules at any time."
        }
        size="lg"
        footer={
          <>
            <Button variant="ghost" onClick={() => setForm(null)}>
              Cancel
            </Button>
            <Button variant="primary" icon={<BellPlus size={15} />} onClick={submitForm}>
              {editing ? "Save changes" : "Create alert"}
            </Button>
          </>
        }
      >
        {form && activeDef ? (
          <div className="space-y-4">
            {formError ? (
              <Callout tone="warn" title="Check the form" icon={<TriangleAlert size={15} />}>
                {formError}
              </Callout>
            ) : null}

            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Instrument" className="sm:col-span-2" hint={providerInfo(form.provider).note}>
                <Select
                  aria-label="Instrument"
                  value={`${form.provider}:${form.symbol}`}
                  onChange={(e) => {
                    const [prov, ...rest] = e.target.value.split(":");
                    const sym = rest.join(":");
                    const p = isProvider(prov) ? prov : form.provider;
                    updateField("provider", p);
                    updateField("symbol", sym);
                  }}
                >
                  {(["binance", "yahoo", "demo"] as ProviderId[]).map((p) => {
                    const list = groupedInstruments.get(p) ?? [];
                    if (list.length === 0) return null;
                    return (
                      <optgroup key={p} label={`${providerInfo(p).label} · ${providerInfo(p).status === "live" ? "live" : providerInfo(p).status === "delayed" ? "delayed" : "sample"}`}>
                        {list.map((inst) => (
                          <option key={`${p}:${inst.symbol}`} value={`${p}:${inst.symbol}`}>
                            {instrumentLabel(p, inst.symbol)} — {inst.name}
                          </option>
                        ))}
                      </optgroup>
                    );
                  })}
                </Select>
              </Field>
              <Field label="Timeframe" hint="Candle interval used for indicators and structure.">
                <Select aria-label="Timeframe" value={form.timeframe} onChange={(e) => updateField("timeframe", e.target.value as Timeframe)}>
                  {TIMEFRAMES.map((tf) => (
                    <option key={tf.id} value={tf.id}>
                      {tf.label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Alert name" hint="Optional — a descriptive name is generated when left blank.">
                <Input value={form.name} maxLength={70} onChange={(e) => updateField("name", e.target.value)} placeholder="e.g. BTC reclaim of range high" />
              </Field>
              <Field label="Condition" className="sm:col-span-2">
                <Select aria-label="Condition" value={form.conditionType} onChange={(e) => changeCondition(e.target.value as AlertConditionType)}>
                  {GROUPS.map((g) => (
                    <optgroup key={g} label={g}>
                      {ALERT_CONDITIONS.filter((c) => c.group === g).map((c) => (
                        <option key={c.type} value={c.type}>
                          {c.label}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </Select>
              </Field>

              {activeDef.thresholdLabel ? (
                <Field
                  label={activeDef.thresholdLabel}
                  hint={
                    form.conditionType.startsWith("pct_")
                      ? "Percentage change over roughly 24 hours (negative values allowed)."
                      : isRsiCondition(form.conditionType)
                        ? "RSI level between 0 and 100, e.g. 70 overbought or 30 oversold."
                        : "Price level in the instrument's quote currency."
                  }
                >
                  <div className="relative">
                    <Input
                      type="number"
                      step="any"
                      inputMode="decimal"
                      value={form.threshold}
                      onChange={(e) => updateField("threshold", e.target.value)}
                      placeholder={form.conditionType.startsWith("pct_") ? "2" : isRsiCondition(form.conditionType) ? "70" : "e.g. 95000"}
                    />
                    {form.conditionType.startsWith("pct_") ? <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-faint">%</span> : null}
                  </div>
                </Field>
              ) : null}

              {isRsiCondition(form.conditionType) ? (
                <Field label="RSI period" hint="Wilder RSI lookback on closes (default 14).">
                  <Input type="number" min={2} max={100} value={form.rsiPeriod} onChange={(e) => updateField("rsiPeriod", e.target.value)} />
                </Field>
              ) : null}
              {isMaCondition(form.conditionType) ? (
                <>
                  <Field label="Fast SMA period">
                    <Input type="number" min={2} max={200} value={form.fastPeriod} onChange={(e) => updateField("fastPeriod", e.target.value)} />
                  </Field>
                  <Field label="Slow SMA period" hint="Must be larger than the fast period.">
                    <Input type="number" min={3} max={400} value={form.slowPeriod} onChange={(e) => updateField("slowPeriod", e.target.value)} />
                  </Field>
                </>
              ) : null}
              {isStructureCondition(form.conditionType) ? (
                <Field label="Swing length" hint="Bars on each side needed to confirm a pivot (default 3).">
                  <Input type="number" min={2} max={10} value={form.swingLength} onChange={(e) => updateField("swingLength", e.target.value)} />
                </Field>
              ) : null}
            </div>

            <div className="rounded-xl border border-line bg-surface-2/50 p-3 text-[11px] leading-relaxed text-muted">
              <p className="font-semibold text-ink">{activeDef.label} · {timeframeLabel(form.timeframe)} · {instrumentLabel(form.provider, form.symbol)}</p>
              <p className="mt-1">{conditionDescription(form.conditionType, form.timeframe)}</p>
              <p className="mt-1 text-faint">
                Checked every 30s while the workspace is open (local) and by the scheduled route when Supabase + CRON_SECRET are configured. {prefs.smcAlertsDefault ? "New alerts start on a structure condition by default (Settings)." : "New alerts start on a price condition by default (Settings)."}
              </p>
            </div>
          </div>
        ) : null}
      </Modal>

    </div>
  );
}
