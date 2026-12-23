"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUpRight,
  Camera,
  ChartCandlestick,
  Clock,
  Eye,
  FileJson,
  FileSpreadsheet,
  Image as ImageIcon,
  NotebookPen,
  Pencil,
  Percent,
  Plus,
  Search,
  Target,
  Trash2,
  TrendingDown,
  TrendingUp,
  TriangleAlert,
  Upload,
  X,
} from "lucide-react";
import { useAuth } from "@/components/auth-provider";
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
  Segmented,
  Select,
  StatCard,
  Textarea,
} from "@/components/ui";
import { uploadJournalScreenshot } from "@/lib/cloud/data-service";
import { downloadTextFile, fmtBytes, storageUsage } from "@/lib/client/backup";
import { compressImage } from "@/lib/client/image";
import { journalExportStamp, parseJournalImport, tradesToCsv } from "@/lib/client/journal-io";
import { toast } from "@/lib/client/toast";
import { cls, fmtDateTime, fmtMoney, fmtPrice, uid } from "@/lib/format";
import { findInstrument, instrumentLabel, INSTRUMENTS } from "@/lib/market/instruments";
import { computeMetrics, type JournalTrade, type TradeDirection, type TradeStatus } from "@/lib/performance";
import { isTimeframe, type ProviderId } from "@/lib/types";
import { useJournal } from "@/store/journal";
import { usePreferences } from "@/store/preferences";

const EMOTIONS = ["", "Calm", "Confident", "Disciplined", "Impatient", "FOMO", "Fear", "Greed", "Revenge", "Uncertain", "Tired"];

const SORT_OPTIONS = [
  { value: "newest", label: "Newest first" },
  { value: "oldest", label: "Oldest first" },
  { value: "pnl_desc", label: "Best P&L (closed)" },
  { value: "pnl_asc", label: "Worst P&L (closed)" },
  { value: "rr_desc", label: "Highest R:R" },
] as const;

type SortKey = (typeof SORT_OPTIONS)[number]["value"];
type StatusFilter = "all" | "open" | "closed";
type DirectionFilter = "all" | "long" | "short";

interface TradeFormState {
  id: string | null;
  symbol: string;
  provider: "" | ProviderId;
  direction: TradeDirection;
  status: TradeStatus;
  entryPrice: string;
  exitPrice: string;
  stopLoss: string;
  takeProfit: string;
  size: string;
  fees: string;
  timeframe: string;
  setup: string;
  strategy: string;
  openedAt: string;
  closedAt: string;
  emotions: string;
  tags: string;
  notes: string;
  executionNotes: string;
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

function isoToLocalInput(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function localInputToIso(value: string): string | null {
  if (!value.trim()) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function parsePositive(value: string): number | null {
  if (!value.trim()) return null;
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function parseNonNegative(value: string): number | null {
  if (!value.trim()) return 0;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function defaultForm(): TradeFormState {
  return {
    id: null,
    symbol: "",
    provider: "",
    direction: "long",
    status: "open",
    entryPrice: "",
    exitPrice: "",
    stopLoss: "",
    takeProfit: "",
    size: "",
    fees: "",
    timeframe: "",
    setup: "",
    strategy: "",
    openedAt: isoToLocalInput(new Date().toISOString()),
    closedAt: "",
    emotions: "",
    tags: "",
    notes: "",
    executionNotes: "",
  };
}

function formFromTrade(t: JournalTrade): TradeFormState {
  return {
    id: t.id,
    symbol: t.symbol,
    provider: t.provider ?? "",
    direction: t.direction,
    status: t.status,
    entryPrice: String(t.entryPrice),
    exitPrice: t.exitPrice !== null && t.exitPrice !== undefined ? String(t.exitPrice) : "",
    stopLoss: t.stopLoss !== null && t.stopLoss !== undefined ? String(t.stopLoss) : "",
    takeProfit: t.takeProfit !== null && t.takeProfit !== undefined ? String(t.takeProfit) : "",
    size: String(t.size),
    fees: t.fees !== undefined && t.fees !== null ? String(t.fees) : "",
    timeframe: t.timeframe ?? "",
    setup: t.setup ?? "",
    strategy: t.strategy ?? "",
    openedAt: isoToLocalInput(t.openedAt),
    closedAt: isoToLocalInput(t.closedAt ?? null),
    emotions: t.emotions ?? "",
    tags: (t.tags ?? []).join(", "),
    notes: t.notes ?? "",
    executionNotes: t.executionNotes ?? "",
  };
}

function guessInstrument(symbol: string, provider?: string): { provider: ProviderId; symbol: string } | null {
  const s = symbol.trim();
  if (!s) return null;
  const providers: ProviderId[] = provider === "binance" || provider === "yahoo" || provider === "demo" ? [provider, "binance", "yahoo", "demo"] : ["binance", "yahoo", "demo"];
  for (const p of providers) {
    const inst = findInstrument(p, s);
    if (inst) return { provider: p, symbol: inst.symbol };
  }
  return null;
}

const PROVIDER_LABEL: Record<string, string> = { binance: "Binance", yahoo: "Yahoo", demo: "Sample" };

export default function JournalPage() {
  const { configured: supabaseConfigured, user } = useAuth();
  const searchParams = useSearchParams();
  const trades = useJournal((s) => s.trades);
  const prefs = usePreferences();

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [directionFilter, setDirectionFilter] = useState<DirectionFilter>("all");
  const [sortKey, setSortKey] = useState<SortKey>("newest");

  const [form, setForm] = useState<TradeFormState | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [shotFile, setShotFile] = useState<File | null>(null);
  const [shotPreview, setShotPreview] = useState<string | null>(null);
  const [shotRemoved, setShotRemoved] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);

  const [storage, setStorage] = useState<{ bytes: number; keys: number } | null>(null);
  const importRef = useRef<HTMLInputElement>(null);
  const shotInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setStorage(storageUsage());
  }, [trades.length]);

  // Revoke blob previews when they are replaced or the page unmounts.
  useEffect(() => {
    return () => {
      if (shotPreview && shotPreview.startsWith("blob:")) URL.revokeObjectURL(shotPreview);
    };
  }, [shotPreview]);

  // Deep link support: /journal?new=1[&provider=…&symbol=…&timeframe=…] opens the form,
  // optionally prefilled from a dashboard/performance/intelligence "log this trade" action.
  const deepLinkKey = searchParams.toString();
  const appliedDeepLink = useRef<string | null>(null);
  useEffect(() => {
    if (searchParams.get("new") !== "1") {
      appliedDeepLink.current = null;
      return;
    }
    if (appliedDeepLink.current === deepLinkKey) return;
    appliedDeepLink.current = deepLinkKey;
    openNew();
    const p = searchParams.get("provider") ?? undefined;
    const s = searchParams.get("symbol");
    const tf = searchParams.get("timeframe");
    setForm((f) => {
      if (!f) return f;
      let next = f;
      if (s) {
        const inst = guessInstrument(s, p);
        if (inst) next = { ...next, symbol: inst.symbol, provider: inst.provider };
      }
      if (tf && isTimeframe(tf)) next = { ...next, timeframe: tf };
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deepLinkKey]);

  const metrics = useMemo(() => computeMetrics(trades), [trades]);
  const detail = detailId ? trades.find((t) => t.id === detailId) ?? null : null;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = trades.filter((t) => {
      if (statusFilter !== "all" && t.status !== statusFilter) return false;
      if (directionFilter !== "all" && t.direction !== directionFilter) return false;
      if (!q) return true;
      const hay = [t.symbol, t.setup, t.strategy, t.timeframe, t.emotions, t.notes, t.executionNotes, ...(t.tags ?? [])].filter(Boolean).join(" ").toLowerCase();
      return hay.includes(q);
    });
    const time = (t: JournalTrade) => new Date(t.closedAt ?? t.openedAt).getTime() || 0;
    const pnl = (t: JournalTrade) => (typeof t.pnl === "number" && Number.isFinite(t.pnl) ? t.pnl : -Infinity);
    list.sort((a, b) => {
      switch (sortKey) {
        case "oldest":
          return time(a) - time(b);
        case "pnl_desc":
          return pnl(b) - pnl(a);
        case "pnl_asc":
          return pnl(a) - pnl(b);
        case "rr_desc":
          return (b.rrRealized ?? b.rrPlanned ?? -Infinity) - (a.rrRealized ?? a.rrPlanned ?? -Infinity);
        default:
          return time(b) - time(a);
      }
    });
    return list;
  }, [trades, search, statusFilter, directionFilter, sortKey]);

  function closeForm() {
    if (shotPreview && shotPreview.startsWith("blob:")) URL.revokeObjectURL(shotPreview);
    setForm(null);
    setFormError(null);
    setShotFile(null);
    setShotPreview(null);
    setShotRemoved(false);
    if (shotInputRef.current) shotInputRef.current.value = "";
  }

  function openNew() {
    if (shotPreview && shotPreview.startsWith("blob:")) URL.revokeObjectURL(shotPreview);
    setForm(defaultForm());
    setFormError(null);
    setShotFile(null);
    setShotPreview(null);
    setShotRemoved(false);
    if (shotInputRef.current) shotInputRef.current.value = "";
  }

  function openEdit(t: JournalTrade) {
    if (shotPreview && shotPreview.startsWith("blob:")) URL.revokeObjectURL(shotPreview);
    setForm(formFromTrade(t));
    setFormError(null);
    setShotFile(null);
    setShotPreview(t.screenshotUrl ?? null);
    setShotRemoved(false);
    if (shotInputRef.current) shotInputRef.current.value = "";
  }

  function updateField<K extends keyof TradeFormState>(key: K, value: TradeFormState[K]) {
    setForm((f) => (f ? { ...f, [key]: value } : f));
  }

  function onShotPicked(file: File | null) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast("Unsupported file", { kind: "error", message: "Choose a PNG, JPG or WebP screenshot." });
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      toast("Screenshot too large", { kind: "error", message: "Images must be under 15 MB before compression." });
      return;
    }
    if (shotPreview && shotPreview.startsWith("blob:")) URL.revokeObjectURL(shotPreview);
    setShotFile(file);
    setShotPreview(URL.createObjectURL(file));
    setShotRemoved(false);
  }

  function removeShot() {
    if (shotPreview && shotPreview.startsWith("blob:")) URL.revokeObjectURL(shotPreview);
    setShotFile(null);
    setShotPreview(null);
    setShotRemoved(true);
    if (shotInputRef.current) shotInputRef.current.value = "";
  }

  async function saveForm() {
    if (!form || saving) return;
    setFormError(null);
    const symbol = form.symbol.trim().toUpperCase();
    if (!symbol) {
      setFormError("Symbol is required — e.g. BTCUSDT, EURUSD=X or AAPL.");
      return;
    }
    const entry = parsePositive(form.entryPrice);
    if (entry === null) {
      setFormError("Entry price must be a number greater than 0.");
      return;
    }
    const sizeAmount = parsePositive(form.size);
    if (sizeAmount === null) {
      setFormError("Size must be a number greater than 0 (units / contracts / shares).");
      return;
    }
    let exit: number | null = null;
    if (form.status === "closed") {
      exit = parsePositive(form.exitPrice);
      if (exit === null) {
        setFormError("Closed trades need an exit price greater than 0. Fill it in, or switch status back to Open.");
        return;
      }
    }
    const stop = form.stopLoss.trim() ? parsePositive(form.stopLoss) : null;
    if (form.stopLoss.trim() && stop === null) {
      setFormError("Stop loss must be a positive number, or left blank.");
      return;
    }
    const target = form.takeProfit.trim() ? parsePositive(form.takeProfit) : null;
    if (form.takeProfit.trim() && target === null) {
      setFormError("Take profit must be a positive number, or left blank.");
      return;
    }
    const fees = parseNonNegative(form.fees);
    if (fees === null) {
      setFormError("Fees must be zero or positive, or left blank.");
      return;
    }
    const openedAt = localInputToIso(form.openedAt);
    if (!openedAt) {
      setFormError("Enter a valid open date & time.");
      return;
    }
    let closedAt: string | null = null;
    if (form.status === "closed") {
      closedAt = localInputToIso(form.closedAt) ?? new Date().toISOString();
      if (new Date(closedAt).getTime() < new Date(openedAt).getTime()) {
        setFormError("Close time cannot be earlier than open time.");
        return;
      }
    }

    setSaving(true);
    try {
      const tradeId = form.id ?? uid("tr");
      let screenshotUrl: string | null = shotRemoved ? null : shotFile ? null : shotPreview && !shotPreview.startsWith("blob:") ? shotPreview : null;

      if (shotFile) {
        let compressed;
        try {
          compressed = await compressImage(shotFile, 1400, 0.82);
        } catch (e) {
          setFormError(e instanceof Error ? e.message : "The screenshot could not be processed.");
          return;
        }
        screenshotUrl = compressed.dataUrl;
        if (supabaseConfigured && user) {
          try {
            const up = await uploadJournalScreenshot(user.id, tradeId, compressed.blob, "screenshot.jpg");
            screenshotUrl = up.url;
          } catch (e) {
            toast("Cloud upload failed — stored locally instead", { kind: "warning", message: e instanceof Error ? e.message : "Upload failed" });
          }
        }
      }

      const provider = form.provider || guessInstrument(symbol)?.provider || undefined;
      const tags = [...new Set(form.tags.split(",").map((t) => t.trim()).filter(Boolean))].slice(0, 12);
      const common = {
        symbol,
        provider,
        direction: form.direction,
        entryPrice: entry,
        exitPrice: form.status === "closed" ? exit : null,
        stopLoss: stop,
        takeProfit: target,
        size: sizeAmount,
        fees,
        timeframe: form.timeframe.trim() || undefined,
        strategy: form.strategy.trim() || undefined,
        setup: form.setup.trim() || undefined,
        openedAt,
        closedAt,
        status: form.status,
        emotions: form.emotions || undefined,
        tags,
        notes: form.notes.trim() || undefined,
        executionNotes: form.executionNotes.trim() || undefined,
        screenshotUrl,
      };
      try {
        const store = useJournal.getState();
        if (form.id) store.updateTrade(form.id, common);
        else store.addTrade({ ...common, id: tradeId });
      } catch {
        setFormError("Could not save the trade — browser storage may be full. Remove a screenshot or export/clear old data in Settings.");
        return;
      }
      toast(form.id ? "Trade updated" : "Trade logged", {
        kind: "success",
        message: form.id
          ? `${symbol} saved. P&L and R:R are recalculated from the prices you entered.`
          : `${symbol} ${form.direction} ${form.status === "closed" ? "closed" : "open"} — ${form.status === "closed" ? "included in your performance analytics." : "open risk tracked in your journal."}`,
      });
      closeForm();
    } finally {
      setSaving(false);
    }
  }

  function deleteTrade(t: JournalTrade) {
    if (prefs.confirmDelete && !window.confirm(`Delete the ${t.symbol} ${t.direction} trade logged ${fmtDateTime(t.openedAt)}? This cannot be undone.`)) return;
    useJournal.getState().removeTrade(t.id);
    if (detailId === t.id) setDetailId(null);
    toast("Trade deleted", { kind: "info", message: `${t.symbol} was removed from your journal.` });
  }

  function exportCsv() {
    if (trades.length === 0) {
      toast("Nothing to export", { kind: "info", message: "Log a trade first." });
      return;
    }
    downloadTextFile(`vantick-journal-${journalExportStamp()}.csv`, tradesToCsv(trades), "text/csv");
    toast("CSV exported", { kind: "success", message: `${trades.length} trade${trades.length === 1 ? "" : "s"} downloaded. Screenshot files are not included in CSV.` });
  }

  function exportJson() {
    if (trades.length === 0) {
      toast("Nothing to export", { kind: "info", message: "Log a trade first." });
      return;
    }
    downloadTextFile(`vantick-journal-${journalExportStamp()}.json`, JSON.stringify(trades, null, 2), "application/json");
    toast("JSON exported", { kind: "success", message: `${trades.length} trade${trades.length === 1 ? "" : "s"} with derived P&L and attachment links.` });
  }

  async function onImportFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) {
      toast("File too large", { kind: "error", message: "Journal JSON imports must be under 8 MB." });
      return;
    }
    const text = await file.text();
    const parsed = parseJournalImport(text);
    if (!parsed.ok) {
      toast("Import failed", { kind: "error", message: parsed.error });
      return;
    }
    if (parsed.trades.length === 0) {
      toast("Nothing imported", { kind: "warning", message: parsed.skipped > 0 ? `${parsed.skipped} rows were invalid (need symbol, direction, entry price and size).` : "The file contained no trades." });
      return;
    }
    if (prefs.confirmDelete && !window.confirm(`Import ${parsed.trades.length} trade${parsed.trades.length === 1 ? "" : "s"} from ${file.name}? Existing trades are kept; duplicate IDs get new IDs.`)) return;
    const store = useJournal.getState();
    const existing = new Set(store.trades.map((t) => t.id));
    let added = 0;
    for (const t of parsed.trades) {
      const id = t.id && !existing.has(t.id) ? t.id : undefined;
      try {
        const newId = store.addTrade({ ...t, id });
        existing.add(newId);
        added++;
      } catch {
        /* skip rows that fail storage (e.g. huge embedded screenshots) */
      }
    }
    toast("Journal imported", {
      kind: "success",
      message: `${added} trade${added === 1 ? "" : "s"} added${parsed.skipped > 0 ? ` · ${parsed.skipped} invalid row${parsed.skipped === 1 ? "" : "s"} skipped` : ""}. P&L is re-derived from prices.`,
    });
  }

  const hasFilters = Boolean(search.trim()) || statusFilter !== "all" || directionFilter !== "all";
  const symbolListId = "journal-symbol-list";

  return (
    <div>
      <PageHeader
        eyebrow="Trading log"
        title="Trade Journal"
        description="Log entries with risk, setup, execution notes and chart screenshots. P&L, R:R, win rate, drawdown and expectancy are derived automatically from the prices and size you enter — no broker connection is needed."
        actions={
          <>
            <input ref={importRef} type="file" accept=".json,application/json" className="hidden" onChange={(e) => void onImportFile(e)} />
            <Button variant="ghost" size="sm" icon={<Upload size={14} />} onClick={() => importRef.current?.click()}>
              Import JSON
            </Button>
            <Button variant="secondary" size="sm" icon={<FileSpreadsheet size={14} />} onClick={exportCsv} disabled={trades.length === 0}>
              Export CSV
            </Button>
            <Button variant="secondary" size="sm" icon={<FileJson size={14} />} onClick={exportJson} disabled={trades.length === 0}>
              Export JSON
            </Button>
            <Button variant="primary" icon={<Plus size={15} />} onClick={openNew}>
              Log trade
            </Button>
          </>
        }
      />

      {/* Metrics */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Closed net P&L"
          value={fmtMoney(metrics.netPnl, 2, true)}
          tone={metrics.closedTrades === 0 ? "neutral" : metrics.netPnl > 0 ? "up" : metrics.netPnl < 0 ? "down" : "neutral"}
          icon={<TrendingUp size={16} />}
          sub={`Gross +${fmtMoney(metrics.grossProfit)} / −${fmtMoney(metrics.grossLoss)} · fees ${fmtMoney(metrics.totalFees)}`}
        />
        <StatCard
          label="Win rate"
          value={metrics.winRate !== null ? `${metrics.winRate.toFixed(1)}%` : "—"}
          icon={<Percent size={16} />}
          sub={`${metrics.wins}W · ${metrics.losses}L · ${metrics.breakeven}BE from ${metrics.closedTrades} closed`}
          tone={metrics.winRate !== null && metrics.winRate >= 50 ? "up" : "neutral"}
        />
        <StatCard
          label="Profit factor"
          value={metrics.profitFactor !== null ? metrics.profitFactor.toFixed(2) : metrics.grossProfit > 0 ? "∞" : "—"}
          icon={<Target size={16} />}
          sub={`Expectancy ${metrics.expectancy !== null ? `${fmtMoney(metrics.expectancy, 2, true)} / trade` : "—"} · avg win ${metrics.avgWin !== null ? fmtMoney(metrics.avgWin) : "—"}`}
        />
        <StatCard
          label="Avg realized R:R"
          value={metrics.avgRr !== null ? `${metrics.avgRr.toFixed(2)}R` : "—"}
          icon={<TrendingDown size={16} />}
          sub={`${metrics.openTrades} open · ${metrics.totalTrades} total logged${metrics.maxDrawdown > 0 ? ` · max DD ${fmtMoney(metrics.maxDrawdown)}` : ""}`}
        />
      </div>

      {/* Local storage notice */}
      {!supabaseConfigured || !user ? (
        <Callout tone="neutral" title="Local mode — journal lives in this browser" icon={<NotebookPen size={15} />} className="mt-4">
          Trades and compressed screenshots are stored in your browser&apos;s local storage (roughly 5 MB limit across the workspace — currently{" "}
          <span className="font-medium text-ink">{storage ? `${fmtBytes(storage.bytes)} used` : "calculating…"}</span>). Export a backup from{" "}
          <Link href="/settings" className="font-medium text-accent hover:underline">
            Settings
          </Link>{" "}
          regularly.{" "}
          {supabaseConfigured
            ? "Sign in to sync the journal and upload screenshots to private Supabase storage."
            : "Connect Supabase to sync across devices and store full-size screenshots in private storage."}
        </Callout>
      ) : (
        <div className="mt-4">
          <Callout tone="info" title="Cloud journal — signed in" icon={<NotebookPen size={15} />}>
            Trades sync to Supabase. Screenshots are compressed in your browser, uploaded to the private <code className="font-mono text-[10.5px]">journal-screenshots</code> bucket and
            attached via a signed URL (7-day expiry; re-save the trade or use local mode for permanent embedded images).
          </Callout>
        </div>
      )}

      {/* Filters + table */}
      <Card className="mt-4">
        <CardHeader
          title="Trade log"
          subtitle={`${filtered.length} of ${trades.length} trade${trades.length === 1 ? "" : "s"} shown`}
          icon={<NotebookPen size={16} />}
          action={
            hasFilters ? (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setSearch("");
                  setStatusFilter("all");
                  setDirectionFilter("all");
                }}
              >
                Clear filters
              </Button>
            ) : null
          }
        />
        <div className="flex flex-col gap-2.5 border-b border-line p-3 sm:flex-row sm:items-center sm:p-4">
          <div className="relative min-w-0 flex-1">
            <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search symbol, setup, tag, emotion, notes…" className="h-9 pl-9 text-xs" aria-label="Search trades" />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Segmented<StatusFilter>
              options={[
                { value: "all", label: "All" },
                { value: "open", label: `Open (${metrics.openTrades})` },
                { value: "closed", label: `Closed (${metrics.closedTrades})` },
              ]}
              value={statusFilter}
              onChange={setStatusFilter}
              size="sm"
            />
            <Select value={directionFilter} onChange={(e) => setDirectionFilter(e.target.value as DirectionFilter)} className="h-8 w-[112px] text-xs" aria-label="Filter by direction">
              <option value="all">Both sides</option>
              <option value="long">Long only</option>
              <option value="short">Short only</option>
            </Select>
            <Select value={sortKey} onChange={(e) => setSortKey(e.target.value as SortKey)} className="h-8 w-[148px] text-xs" aria-label="Sort trades">
              {SORT_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </Select>
          </div>
        </div>

        {trades.length === 0 ? (
          <EmptyState
            icon={<NotebookPen size={20} />}
            title="Your journal is empty"
            description="Log your first trade with entry, stop, target, size and a chart screenshot. Every metric on the Performance page builds from these records — nothing is pre-filled or fabricated."
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Button variant="primary" icon={<Plus size={15} />} onClick={openNew}>
                  Log your first trade
                </Button>
                <Button variant="secondary" icon={<Upload size={14} />} onClick={() => importRef.current?.click()}>
                  Import journal JSON
                </Button>
              </div>
            }
          />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<Search size={20} />}
            title="No trades match these filters"
            description="Adjust the search text, status, direction or sort to see more of your journal."
            action={
              <Button
                variant="secondary"
                onClick={() => {
                  setSearch("");
                  setStatusFilter("all");
                  setDirectionFilter("all");
                }}
              >
                Clear filters
              </Button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] text-left text-sm">
              <thead>
                <tr className="border-b border-line text-[11px] uppercase tracking-wide text-faint">
                  <th className="px-4 py-2.5 font-medium sm:px-5">Trade</th>
                  <th className="px-3 py-2.5 font-medium">Status &amp; timing</th>
                  <th className="px-3 py-2.5 text-right font-medium">Entry → exit</th>
                  <th className="px-3 py-2.5 text-right font-medium">Risk (R)</th>
                  <th className="px-3 py-2.5 text-right font-medium">P&amp;L</th>
                  <th className="px-3 py-2.5 font-medium">Setup / tags</th>
                  <th className="px-4 py-2.5 text-right font-medium sm:px-5">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filtered.map((t) => {
                  const pnl = typeof t.pnl === "number" && Number.isFinite(t.pnl) ? t.pnl : null;
                  const planned = t.rrPlanned ?? null;
                  const realized = t.rrRealized ?? null;
                  const dir = t.direction === "long";
                  return (
                    <tr key={t.id} className="align-top transition-colors hover:bg-surface-2/50">
                      <td className="px-4 py-3 sm:px-5">
                        <div className="flex items-start gap-2.5">
                          <span
                            className={cls(
                              "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border text-[10px] font-bold",
                              dir ? "border-up/30 bg-up/10 text-up" : "border-down/30 bg-down/10 text-down",
                            )}
                          >
                            {t.symbol.slice(0, 4).toUpperCase()}
                          </span>
                          <div className="min-w-0">
                            <button type="button" onClick={() => setDetailId(t.id)} className="focus-ring flex items-center gap-1.5 text-sm font-semibold text-ink hover:text-accent">
                              {t.symbol}
                              {t.screenshotUrl ? <ImageIcon size={12} className="text-faint" aria-label="Has screenshot" /> : null}
                            </button>
                            <p className="mt-0.5 flex flex-wrap items-center gap-1">
                              <Badge tone={dir ? "up" : "down"}>{dir ? "Long" : "Short"}</Badge>
                              {t.timeframe ? <Badge tone="neutral">{t.timeframe}</Badge> : null}
                              {t.provider ? <span className="text-[10.5px] text-faint">{PROVIDER_LABEL[t.provider] ?? t.provider}</span> : null}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <Badge tone={t.status === "open" ? "accent" : "neutral"}>{t.status === "open" ? "Open" : "Closed"}</Badge>
                        <p className="mt-1.5 text-[11px] leading-relaxed text-muted">
                          <Clock size={10} className="mr-1 inline" />
                          {fmtDateTime(t.openedAt)}
                        </p>
                        {t.closedAt ? <p className="text-[11px] leading-relaxed text-faint">→ {fmtDateTime(t.closedAt)}</p> : null}
                      </td>
                      <td className="tabular px-3 py-3 text-right text-xs">
                        <p className="font-semibold text-ink">{fmtPrice(t.entryPrice)}</p>
                        <p className="text-muted">→ {t.exitPrice !== null && t.exitPrice !== undefined ? fmtPrice(t.exitPrice) : "—"}</p>
                        <p className="mt-1 text-[10.5px] text-faint">
                          Size {fmtPrice(t.size)} · {t.stopLoss !== null && t.stopLoss !== undefined ? `SL ${fmtPrice(t.stopLoss)}` : "no SL"}
                          {t.takeProfit !== null && t.takeProfit !== undefined ? ` · TP ${fmtPrice(t.takeProfit)}` : ""}
                        </p>
                      </td>
                      <td className="tabular px-3 py-3 text-right text-xs">
                        <p className="text-muted">
                          Plan <span className="font-medium text-ink">{planned !== null ? `${planned.toFixed(2)}R` : "—"}</span>
                        </p>
                        <p className="text-muted">
                          Real <span className={cls("font-medium", realized === null ? "text-faint" : realized > 0 ? "text-up" : realized < 0 ? "text-down" : "text-ink")}>{realized !== null ? `${realized.toFixed(2)}R` : "—"}</span>
                        </p>
                      </td>
                      <td className="tabular px-3 py-3 text-right text-xs">
                        {t.status === "closed" ? (
                          <>
                            <p className={cls("text-sm font-semibold", pnl === null ? "text-faint" : pnl > 0 ? "text-up" : pnl < 0 ? "text-down" : "text-muted")}>{pnl !== null ? fmtMoney(pnl, 2, true) : "—"}</p>
                            <p className="mt-0.5 text-[10.5px] text-faint">Fees {fmtMoney(t.fees ?? 0)}</p>
                          </>
                        ) : (
                          <span className="text-[11px] text-faint">Open</span>
                        )}
                      </td>
                      <td className="max-w-[190px] px-3 py-3">
                        {t.setup ? <p className="truncate text-xs font-medium text-ink" title={t.setup}>{t.setup}</p> : <p className="text-[11px] text-faint">No setup</p>}
                        {(t.tags ?? []).length > 0 ? (
                          <div className="mt-1 flex flex-wrap gap-1">
                            {(t.tags ?? []).slice(0, 3).map((tag) => (
                              <span key={tag} className="rounded-md border border-line bg-surface-2 px-1.5 py-0.5 text-[10px] text-muted">
                                {tag}
                              </span>
                            ))}
                            {(t.tags ?? []).length > 3 ? <span className="text-[10px] text-faint">+{(t.tags ?? []).length - 3}</span> : null}
                          </div>
                        ) : null}
                        {t.emotions ? <p className="mt-1 text-[10.5px] text-faint">Felt: {t.emotions}</p> : null}
                      </td>
                      <td className="px-4 py-3 sm:px-5">
                        <div className="flex items-center justify-end gap-0.5">
                          <button
                            type="button"
                            title="View trade"
                            aria-label={`View ${t.symbol} trade`}
                            onClick={() => setDetailId(t.id)}
                            className="focus-ring rounded-lg p-1.5 text-muted transition hover:bg-surface-2 hover:text-ink"
                          >
                            <Eye size={14} />
                          </button>
                          <button
                            type="button"
                            title="Edit trade"
                            aria-label={`Edit ${t.symbol} trade`}
                            onClick={() => openEdit(t)}
                            className="focus-ring rounded-lg p-1.5 text-muted transition hover:bg-surface-2 hover:text-ink"
                          >
                            <Pencil size={14} />
                          </button>
                          <button
                            type="button"
                            title="Delete trade"
                            aria-label={`Delete ${t.symbol} trade`}
                            onClick={() => deleteTrade(t)}
                            className="focus-ring rounded-lg p-1.5 text-muted transition hover:bg-down/10 hover:text-down"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="border-t border-line px-4 py-2.5 text-[11px] leading-relaxed text-faint sm:px-5">
          P&amp;L = direction × (exit − entry) × size − fees. Realized R uses the initial stop loss distance × size as risk. These are self-reported records for review and education, not broker
          statements or tax documents.
        </p>
      </Card>

      {/* ------------------------------------------------------------------ */}
      {/* Add / edit modal                                                     */}
      {/* ------------------------------------------------------------------ */}
      <Modal
        open={form !== null}
        onClose={closeForm}
        title={form?.id ? "Edit trade" : "Log a trade"}
        subtitle="Everything is optional except symbol, entry price and size. Closed trades also need an exit price — P&L and R:R are calculated from these numbers."
        size="xl"
        footer={
          <>
            <Button variant="ghost" onClick={closeForm} disabled={saving}>
              Cancel
            </Button>
            <Button variant="primary" onClick={() => void saveForm()} loading={saving} icon={form?.id ? undefined : <Plus size={15} />}>
              {form?.id ? "Save changes" : "Add to journal"}
            </Button>
          </>
        }
      >
        {form ? (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              void saveForm();
            }}
          >
            {formError ? (
              <Callout tone="warn" title="Check the form" icon={<TriangleAlert size={15} />}>
                {formError}
              </Callout>
            ) : null}

            {/* Core */}
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Field label="Symbol" hint="Any ticker you track — e.g. BTCUSDT, ETHUSDT, EURUSD=X, AAPL." className="sm:col-span-2">
                <Input
                  value={form.symbol}
                  onChange={(e) => updateField("symbol", e.target.value.toUpperCase())}
                  list={symbolListId}
                  placeholder="BTCUSDT"
                  autoFocus
                  required
                />
                <datalist id={symbolListId}>
                  {INSTRUMENTS.map((i) => (
                    <option key={`${i.provider}:${i.symbol}`} value={i.symbol}>
                      {i.name}
                    </option>
                  ))}
                </datalist>
              </Field>
              <Field label="Direction">
                <Select value={form.direction} onChange={(e) => updateField("direction", e.target.value as TradeDirection)}>
                  <option value="long">Long</option>
                  <option value="short">Short</option>
                </Select>
              </Field>
              <Field label="Status">
                <Select
                  value={form.status}
                  onChange={(e) => {
                    const next = e.target.value as TradeStatus;
                    setForm((f) => {
                      if (!f) return f;
                      return {
                        ...f,
                        status: next,
                        closedAt: next === "closed" && !f.closedAt ? isoToLocalInput(new Date().toISOString()) : f.closedAt,
                      };
                    });
                  }}
                >
                  <option value="open">Open</option>
                  <option value="closed">Closed</option>
                </Select>
              </Field>

              <Field label="Entry price" hint="Fill price per unit.">
                <Input type="number" step="any" inputMode="decimal" value={form.entryPrice} onChange={(e) => updateField("entryPrice", e.target.value)} placeholder="0.00" required />
              </Field>
              <Field label={form.status === "closed" ? "Exit price" : "Exit price (when closed)"} hint={form.status === "closed" ? "Required for closed trades." : "Required once you switch to Closed."}>
                <Input
                  type="number"
                  step="any"
                  inputMode="decimal"
                  value={form.exitPrice}
                  onChange={(e) => updateField("exitPrice", e.target.value)}
                  placeholder={form.status === "closed" ? "0.00" : "—"}
                  disabled={form.status !== "closed"}
                  required={form.status === "closed"}
                />
              </Field>
              <Field label="Size (units)" hint="Coins, contracts or shares.">
                <Input type="number" step="any" inputMode="decimal" value={form.size} onChange={(e) => updateField("size", e.target.value)} placeholder="0.00" required />
              </Field>
              <Field label="Fees (quote currency)" hint="Optional total round-trip fees.">
                <Input type="number" step="any" inputMode="decimal" value={form.fees} onChange={(e) => updateField("fees", e.target.value)} placeholder="0" />
              </Field>

              <Field label="Stop loss" hint="Used to calculate planned and realized R.">
                <Input type="number" step="any" inputMode="decimal" value={form.stopLoss} onChange={(e) => updateField("stopLoss", e.target.value)} placeholder="Optional" />
              </Field>
              <Field label="Take profit" hint="Target price for planned R:R.">
                <Input type="number" step="any" inputMode="decimal" value={form.takeProfit} onChange={(e) => updateField("takeProfit", e.target.value)} placeholder="Optional" />
              </Field>
              <Field label="Opened at">
                <Input type="datetime-local" value={form.openedAt} onChange={(e) => updateField("openedAt", e.target.value)} required />
              </Field>
              <Field label="Closed at" hint={form.status === "closed" ? "Defaults to now if left blank." : "Available once the trade is closed."}>
                <Input type="datetime-local" value={form.closedAt} onChange={(e) => updateField("closedAt", e.target.value)} disabled={form.status !== "closed"} />
              </Field>
            </div>

            {/* Context */}
            <div className="grid gap-3 border-t border-line pt-4 sm:grid-cols-2 lg:grid-cols-4">
              <Field label="Setup" hint="The pattern or trigger, e.g. “4H FVG reclaim”.">
                <Input value={form.setup} maxLength={80} onChange={(e) => updateField("setup", e.target.value)} placeholder="FVG reclaim" />
              </Field>
              <Field label="Strategy" hint="Portfolio / playbook name.">
                <Input value={form.strategy} maxLength={60} onChange={(e) => updateField("strategy", e.target.value)} placeholder="SMC swing" />
              </Field>
              <Field label="Timeframe" hint="Execution chart timeframe, e.g. 15m, 1h, 4h.">
                <Input value={form.timeframe} maxLength={10} onChange={(e) => updateField("timeframe", e.target.value)} placeholder="1h" />
              </Field>
              <Field label="Provider (for chart links)" hint="Optional — inferred from the symbol when known.">
                <Select value={form.provider} onChange={(e) => updateField("provider", e.target.value as TradeFormState["provider"])}>
                  <option value="">Auto-detect</option>
                  <option value="binance">Binance (crypto)</option>
                  <option value="yahoo">Yahoo Finance</option>
                  <option value="demo">Sample data</option>
                </Select>
              </Field>
              <Field label="Emotions" hint="What did you feel managing it?">
                <Select value={form.emotions} onChange={(e) => updateField("emotions", e.target.value)}>
                  {EMOTIONS.map((em) => (
                    <option key={em || "none"} value={em}>
                      {em || "Not recorded"}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Tags" hint="Comma separated, up to 12 — e.g. news, breakout, A+ setup." className="sm:col-span-2 lg:col-span-3">
                <Input value={form.tags} onChange={(e) => updateField("tags", e.target.value)} placeholder="breakout, high conviction, session open" />
              </Field>
            </div>

            <div className="grid gap-3 border-t border-line pt-4 lg:grid-cols-2">
              <Field label="Trade thesis / notes">
                <Textarea value={form.notes} maxLength={4000} onChange={(e) => updateField("notes", e.target.value)} placeholder="Why did you take it? What was the invalidation? Context, confluences, higher-timeframe read…" rows={4} />
              </Field>
              <Field label="Execution & review notes">
                <Textarea value={form.executionNotes} maxLength={4000} onChange={(e) => updateField("executionNotes", e.target.value)} placeholder="How was the entry, management and exit? What would you repeat or change?" rows={4} />
              </Field>
            </div>

            {/* Screenshot */}
            <div className="border-t border-line pt-4">
              <p className="mb-1.5 text-xs font-medium text-muted">Chart screenshot</p>
              <input
                ref={shotInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                className="hidden"
                onChange={(e) => onShotPicked(e.target.files?.[0] ?? null)}
              />
              {shotPreview ? (
                <div className="relative overflow-hidden rounded-xl border border-line bg-black/30">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={shotPreview} alt="Trade screenshot preview" className="max-h-[300px] w-full object-contain" />
                  <div className="flex items-center justify-between gap-2 border-t border-line bg-surface px-3 py-2">
                    <span className="truncate text-[11px] text-muted">
                      {shotFile ? `${shotFile.name} · ${fmtBytes(shotFile.size)} → will be compressed on save` : "Existing attachment"}
                    </span>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <Button variant="secondary" size="sm" icon={<Camera size={13} />} onClick={() => shotInputRef.current?.click()}>
                        Replace
                      </Button>
                      <Button variant="ghost" size="icon-sm" title="Remove screenshot" aria-label="Remove screenshot" onClick={removeShot}>
                        <X size={14} />
                      </Button>
                    </div>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => shotInputRef.current?.click()}
                  className="focus-ring flex w-full flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-line-strong bg-surface-2/40 px-4 py-6 text-center transition hover:border-accent/50 hover:bg-accent/[0.04]"
                >
                  <Camera size={20} className="text-faint" />
                  <span className="text-xs font-medium text-ink">Attach a chart screenshot</span>
                  <span className="max-w-md text-[11px] leading-relaxed text-faint">
                    PNG, JPG, WebP or GIF up to 15 MB. Images are resized to 1400px JPEG in your browser. {supabaseConfigured && user ? "Uploaded to private Supabase storage." : "Embedded in local browser storage (keep images small)."}
                  </span>
                </button>
              )}
            </div>

            {/* Hidden submit so Enter in single-line inputs submits */}
            <button type="submit" className="hidden" aria-hidden="true" tabIndex={-1} />
          </form>
        ) : null}
      </Modal>

      {/* ------------------------------------------------------------------ */}
      {/* Detail modal                                                         */}
      {/* ------------------------------------------------------------------ */}
      <Modal
        open={detail !== null}
        onClose={() => setDetailId(null)}
        title={detail ? `${detail.symbol} · ${detail.direction === "long" ? "Long" : "Short"} · ${detail.status === "closed" ? "Closed" : "Open"}` : "Trade"}
        subtitle={detail ? `Opened ${fmtDateTime(detail.openedAt)}${detail.closedAt ? ` · closed ${fmtDateTime(detail.closedAt)}` : ""}` : undefined}
        size="xl"
        footer={
          detail ? (
            <>
              <Button variant="danger" icon={<Trash2 size={14} />} onClick={() => deleteTrade(detail)}>
                Delete
              </Button>
              <div className="flex-1" />
              <Button variant="ghost" onClick={() => setDetailId(null)}>
                Close
              </Button>
              <Button
                variant="primary"
                icon={<Pencil size={14} />}
                onClick={() => {
                  const t = detail;
                  setDetailId(null);
                  openEdit(t);
                }}
              >
                Edit trade
              </Button>
            </>
          ) : null
        }
      >
        {detail ? <TradeDetail trade={detail} /> : null}
      </Modal>

      <p className="mt-4 text-[11px] leading-relaxed text-faint">
        Journal entries are your own records stored {supabaseConfigured && user ? "in your Supabase account and local cache" : "in this browser only"} — export backups from Settings. Past performance is not
        indicative of future results. Nothing in Vantick is financial advice.
      </p>
    </div>
  );
}

function TradeDetail({ trade: t }: { trade: JournalTrade }) {
  const inst = guessInstrument(t.symbol, t.provider);
  const pnl = typeof t.pnl === "number" && Number.isFinite(t.pnl) ? t.pnl : null;
  const risk = t.stopLoss !== null && t.stopLoss !== undefined ? Math.abs(t.entryPrice - t.stopLoss) * t.size : null;
  const chartHref = inst ? `/charts?provider=${inst.provider}&symbol=${encodeURIComponent(inst.symbol)}` : null;
  const intelHref = inst ? `/intelligence?provider=${inst.provider}&symbol=${encodeURIComponent(inst.symbol)}&timeframe=1h` : null;
  return (
    <div className="space-y-4">
      <div className="grid gap-2.5 sm:grid-cols-4">
        <div className="rounded-xl border border-line bg-surface-2/50 p-3">
          <p className="text-[10.5px] uppercase tracking-wide text-faint">Realized P&amp;L</p>
          <p className={cls("tabular mt-1 text-lg font-semibold", pnl === null ? "text-muted" : pnl > 0 ? "text-up" : pnl < 0 ? "text-down" : "text-ink")}>
            {t.status === "closed" ? (pnl !== null ? fmtMoney(pnl, 2, true) : "—") : "Open"}
          </p>
          <p className="mt-0.5 text-[10.5px] text-faint">Fees {fmtMoney(t.fees ?? 0)} · net of fees</p>
        </div>
        <div className="rounded-xl border border-line bg-surface-2/50 p-3">
          <p className="text-[10.5px] uppercase tracking-wide text-faint">Entry → exit</p>
          <p className="tabular mt-1 text-sm font-semibold text-ink">
            {fmtPrice(t.entryPrice)} → {t.exitPrice !== null && t.exitPrice !== undefined ? fmtPrice(t.exitPrice) : "—"}
          </p>
          <p className="mt-0.5 text-[10.5px] text-faint">Size {fmtPrice(t.size)}</p>
        </div>
        <div className="rounded-xl border border-line bg-surface-2/50 p-3">
          <p className="text-[10.5px] uppercase tracking-wide text-faint">Planned / realized R</p>
          <p className="tabular mt-1 text-sm font-semibold text-ink">
            {t.rrPlanned !== null && t.rrPlanned !== undefined ? `${t.rrPlanned.toFixed(2)}R` : "—"} /{" "}
            <span className={t.rrRealized !== null && t.rrRealized !== undefined ? (t.rrRealized >= 0 ? "text-up" : "text-down") : ""}>
              {t.rrRealized !== null && t.rrRealized !== undefined ? `${t.rrRealized.toFixed(2)}R` : "—"}
            </span>
          </p>
          <p className="mt-0.5 text-[10.5px] text-faint">{risk !== null ? `1R ≈ ${fmtMoney(risk)} at entry stop` : "No stop recorded"}</p>
        </div>
        <div className="rounded-xl border border-line bg-surface-2/50 p-3">
          <p className="text-[10.5px] uppercase tracking-wide text-faint">Levels</p>
          <p className="tabular mt-1 text-xs font-semibold text-ink">
            SL {t.stopLoss !== null && t.stopLoss !== undefined ? fmtPrice(t.stopLoss) : "—"} · TP {t.takeProfit !== null && t.takeProfit !== undefined ? fmtPrice(t.takeProfit) : "—"}
          </p>
          <p className="mt-0.5 text-[10.5px] text-faint">
            {t.timeframe ? `${t.timeframe} · ` : ""}
            {t.provider ? PROVIDER_LABEL[t.provider] ?? t.provider : "Provider not set"}
          </p>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-line p-3.5">
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-faint">Classification</p>
          <dl className="space-y-1.5 text-xs">
            <Row label="Setup" value={t.setup || "—"} />
            <Row label="Strategy" value={t.strategy || "—"} />
            <Row label="Emotions" value={t.emotions || "—"} />
            <Row
              label="Tags"
              value={
                (t.tags ?? []).length > 0 ? (
                  <span className="flex flex-wrap justify-end gap-1">
                    {(t.tags ?? []).map((tag) => (
                      <Badge key={tag} tone="neutral">
                        {tag}
                      </Badge>
                    ))}
                  </span>
                ) : (
                  "—"
                )
              }
            />
            <Row label="Opened" value={fmtDateTime(t.openedAt)} />
            <Row label="Closed" value={t.closedAt ? fmtDateTime(t.closedAt) : "—"} />
          </dl>
        </div>
        <div className="rounded-xl border border-line p-3.5">
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-faint">Notes</p>
          <div className="space-y-3 text-xs leading-relaxed">
            <div>
              <p className="text-[10.5px] font-semibold uppercase tracking-wide text-faint">Thesis</p>
              <p className="mt-0.5 whitespace-pre-wrap text-muted">{t.notes || "No thesis recorded."}</p>
            </div>
            <div>
              <p className="text-[10.5px] font-semibold uppercase tracking-wide text-faint">Execution &amp; review</p>
              <p className="mt-0.5 whitespace-pre-wrap text-muted">{t.executionNotes || "No execution notes recorded."}</p>
            </div>
          </div>
        </div>
      </div>

      {t.screenshotUrl ? (
        <div>
          <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-faint">Chart screenshot</p>
          <a href={t.screenshotUrl} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-xl border border-line bg-black/30 transition hover:border-accent/40">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={t.screenshotUrl} alt={`${t.symbol} trade screenshot`} className="max-h-[460px] w-full object-contain" />
          </a>
          {t.screenshotUrl.startsWith("http") ? <p className="mt-1 text-[10.5px] text-faint">Signed storage links can expire after about 7 days.</p> : null}
        </div>
      ) : null}

      {(chartHref || intelHref) && inst ? (
        <div className="flex flex-wrap gap-2 border-t border-line pt-4">
          {chartHref ? (
            <Link
              href={chartHref}
              className="focus-ring inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-surface-2 px-3 text-xs font-medium text-ink transition hover:border-accent/40 hover:text-accent"
            >
              <ChartCandlestick size={13} /> Open {instrumentLabel(inst.provider, inst.symbol)} chart
            </Link>
          ) : null}
          {intelHref ? (
            <Link
              href={intelHref}
              className="focus-ring inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-surface-2 px-3 text-xs font-medium text-ink transition hover:border-accent/40 hover:text-accent"
            >
              <ArrowUpRight size={13} /> Intelligence report
            </Link>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <dt className="shrink-0 text-faint">{label}</dt>
      <dd className="min-w-0 text-right font-medium text-ink">{value}</dd>
    </div>
  );
}
