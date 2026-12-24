"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useQueries } from "@tanstack/react-query";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  BellPlus,
  Brain,
  ChartCandlestick,
  Pencil,
  Plus,
  RefreshCw,
  Star,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { InstrumentIcon } from "@/components/instrument-icon";
import { InstrumentPickerModal } from "@/components/instrument-picker";
import { Badge, Button, Callout, Card, CardHeader, EmptyState, Field, Input, Modal, PageHeader, Skeleton, StatusPill, Textarea } from "@/components/ui";
import { fetchQuotes, type QuotesResponse } from "@/lib/client/api";
import { useBinanceMiniTickers } from "@/lib/client/market-stream";
import { quoteRefetchMs, quotesQueryKey } from "@/lib/client/queries";
import { toast } from "@/lib/client/toast";
import { cls, fmtCompact, fmtDateTime, fmtPct, fmtPrice } from "@/lib/format";
import { findInstrument, instrumentLabel } from "@/lib/market/instruments";
import { providerInfo, statusLabel, type ProviderId, type Quote } from "@/lib/types";
import { usePreferences } from "@/store/preferences";
import { useWatchlist, type WatchItem } from "@/store/watchlist";

export default function WatchlistPage() {
  const { configured, user } = useAuth();
  const lists = useWatchlist((s) => s.lists);
  const activeListId = useWatchlist((s) => s.activeListId);
  const setActiveList = useWatchlist((s) => s.setActiveList);
  const quotesPollMs = usePreferences((s) => s.quotesPollMs);

  const [addOpen, setAddOpen] = useState(false);
  const [nameModal, setNameModal] = useState<{ mode: "create" | "rename"; value: string } | null>(null);
  const [noteItem, setNoteItem] = useState<WatchItem | null>(null);
  const [noteDraft, setNoteDraft] = useState("");

  const activeList = lists.find((l) => l.id === activeListId) ?? lists[0];
  const items = activeList?.items ?? [];

  // Group this list's symbols by provider so each poll is a single batched request.
  const groups = useMemo(() => {
    const map = new Map<ProviderId, string[]>();
    for (const it of items) {
      const arr = map.get(it.provider) ?? [];
      if (!arr.includes(it.symbol)) arr.push(it.symbol);
      map.set(it.provider, arr);
    }
    return [...map.entries()].map(([provider, symbols]) => ({ provider, symbols }));
  }, [items]);

  const binanceSymbols = useMemo(() => groups.find((g) => g.provider === "binance")?.symbols ?? [], [groups]);
  useBinanceMiniTickers(binanceSymbols);

  const results = useQueries({
    queries: groups.map((g) => ({
      queryKey: quotesQueryKey(g.provider, g.symbols),
      queryFn: ({ signal }: { signal: AbortSignal }) => fetchQuotes(g.provider, g.symbols, signal),
      staleTime: Math.max(3000, quotesPollMs / 2),
      refetchInterval: quoteRefetchMs(g.provider, quotesPollMs),
      refetchIntervalInBackground: false,
      retry: 1,
    })),
  });

  const quoteMap = useMemo(() => {
    const map = new Map<string, Quote>();
    results.forEach((r, i) => {
      const g = groups[i];
      const data = r.data as QuotesResponse | undefined;
      if (!g || !data) return;
      for (const q of data.quotes) map.set(`${g.provider}:${q.symbol}`, q);
    });
    return map;
  }, [results, groups]);

  const fetching = results.some((r) => r.isFetching);
  const anyError = results.length > 0 && results.every((r) => r.isError);
  const errors = results.filter((r) => r.isError && r.error).map((r) => (r.error instanceof Error ? r.error.message : "Quote request failed."));
  const fetchedAt = results.map((r) => r.data?.fetchedAt).filter((v): v is string => Boolean(v)).sort().pop();

  function refreshAll() {
    for (const r of results) void r.refetch();
  }

  function confirmRemoveList() {
    if (!activeList) return;
    const ok = !usePreferences.getState().confirmDelete || window.confirm(`Delete watchlist “${activeList.name}” with ${activeList.items.length} instrument(s)? This cannot be undone.`);
    if (!ok) return;
    useWatchlist.getState().removeList(activeList.id);
    toast("Watchlist deleted", { kind: "info", message: `“${activeList.name}” was removed.` });
  }

  function submitName() {
    if (!nameModal) return;
    const name = nameModal.value.trim();
    if (!name) return;
    if (nameModal.mode === "create") {
      useWatchlist.getState().addList(name);
      toast("Watchlist created", { kind: "success", message: `“${name}” is now active.` });
    } else if (activeList) {
      useWatchlist.getState().renameList(activeList.id, name);
      toast("Watchlist renamed", { kind: "success", message: `Now called “${name}”.` });
    }
    setNameModal(null);
  }

  function submitNote() {
    if (!noteItem || !activeList) return;
    useWatchlist.getState().updateNote(activeList.id, noteItem.id, noteDraft);
    setNoteItem(null);
    toast("Note saved", { kind: "success" });
  }

  return (
    <div>
      <PageHeader
        eyebrow="Market tracking"
        title="Watchlist"
        description="Track the instruments you care about across Binance crypto, Twelve Data or delayed Yahoo markets and clearly labelled DEMO sample series. Each row links straight to the chart terminal, intelligence report and alert builder."
        actions={
          <>
            <Button variant="secondary" icon={<RefreshCw size={15} className={fetching ? "animate-spin" : undefined} />} onClick={refreshAll} disabled={items.length === 0}>
              Refresh
            </Button>
            <Button variant="primary" icon={<Plus size={15} />} onClick={() => setAddOpen(true)} disabled={!activeList}>
              Add instrument
            </Button>
          </>
        }
      />

      {/* List tabs */}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {lists.map((l) => {
          const isActive = l.id === activeList?.id;
          return (
            <button
              key={l.id}
              type="button"
              onClick={() => setActiveList(l.id)}
              className={cls(
                "focus-ring inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium transition",
                isActive ? "border-accent/40 bg-accent/10 text-accent" : "border-line bg-surface text-muted hover:border-line-strong hover:text-ink",
              )}
            >
              <Star size={13} className={isActive ? "fill-accent/30" : undefined} />
              {l.name}
              <span className={cls("rounded-full px-1.5 py-0.5 text-[10px] font-semibold", isActive ? "bg-accent/15 text-accent" : "bg-surface-2 text-faint")}>{l.items.length}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setNameModal({ mode: "create", value: "" })}
          className="focus-ring inline-flex items-center gap-1.5 rounded-xl border border-dashed border-line-strong px-3 py-2 text-xs font-medium text-muted transition hover:border-accent/40 hover:text-accent"
        >
          <Plus size={13} /> New list
        </button>
      </div>

      {!activeList ? (
        <Card>
          <EmptyState
            icon={<Star size={20} />}
            title="No watchlists yet"
            description="Create a watchlist to start tracking markets with live and delayed quotes."
            action={
              <Button variant="primary" icon={<Plus size={15} />} onClick={() => setNameModal({ mode: "create", value: "" })}>
                Create watchlist
              </Button>
            }
          />
        </Card>
      ) : (
        <Card>
          <CardHeader
            title={
              <span className="flex items-center gap-2">
                {activeList.name}
                <span className="text-xs font-normal text-faint">
                  {items.length} instrument{items.length === 1 ? "" : "s"}
                </span>
              </span>
            }
            subtitle={
              <>
                {fetchedAt ? `Quotes updated ${fmtDateTime(fetchedAt)}` : "Waiting for quotes…"} · refresh interval follows your Settings preference ({Math.round(quotesPollMs / 1000)}s live; Yahoo polls slower because its data is delayed)
                {configured && user ? " · synced to your account" : " · saved in this browser (local mode)"}
              </>
            }
            icon={<Star size={16} />}
            action={
              <>
                <Button variant="ghost" size="icon-sm" title="Rename watchlist" aria-label="Rename watchlist" onClick={() => setNameModal({ mode: "rename", value: activeList.name })}>
                  <Pencil size={14} />
                </Button>
                <Button variant="ghost" size="icon-sm" title="Delete watchlist" aria-label="Delete watchlist" onClick={confirmRemoveList}>
                  <Trash2 size={14} />
                </Button>
              </>
            }
          />

          {anyError ? (
            <div className="p-4">
              <Callout tone="warn" title="Quotes could not be loaded for this list" icon={<TriangleAlert size={15} />}>
                {errors[0] ?? "The quote request failed."}{" "}
                <button type="button" onClick={refreshAll} className="font-semibold text-accent underline-offset-2 hover:underline">
                  Retry
                </button>
              </Callout>
            </div>
          ) : null}

          {items.length === 0 ? (
            <EmptyState
              icon={<Star size={20} />}
              title="This watchlist is empty"
              description="Add crypto pairs, forex, stocks, indices or commodities. Mix providers freely — each group is quoted independently and labelled live, delayed or sample."
              action={
                <Button variant="primary" icon={<Plus size={15} />} onClick={() => setAddOpen(true)}>
                  Add instrument
                </Button>
              }
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] text-left text-sm">
                <thead>
                  <tr className="border-b border-line text-[11px] uppercase tracking-wide text-faint">
                    <th className="w-10 px-4 py-2.5 text-center font-medium sm:px-5">#</th>
                    <th className="px-3 py-2.5 font-medium">Instrument</th>
                    <th className="px-3 py-2.5 font-medium">Provider</th>
                    <th className="px-3 py-2.5 text-right font-medium">Last</th>
                    <th className="px-3 py-2.5 text-right font-medium">24h change</th>
                    <th className="hidden px-3 py-2.5 text-right font-medium lg:table-cell">24h range / volume</th>
                    <th className="px-4 py-2.5 text-right font-medium sm:px-5">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {items.map((item, idx) => {
                    const inst = findInstrument(item.provider, item.symbol);
                    const q = quoteMap.get(`${item.provider}:${item.symbol}`);
                    const meta = providerInfo(q?.provider ?? item.provider);
                    const loading = fetching && !q;
                    const up = q ? q.changePercent >= 0 : true;
                    return (
                      <tr key={item.id} className="align-middle transition-colors hover:bg-surface-2/50">
                        <td className="px-4 py-3 text-center text-[11px] text-faint sm:px-5">{idx + 1}</td>
                        <td className="px-3 py-3">
                          <div className="flex items-center gap-2.5">
                            <InstrumentIcon provider={item.provider} symbol={item.symbol} display={instrumentLabel(item.provider, item.symbol)} size={30} />
                            <div className="min-w-0">
                              <p className="flex items-center gap-2">
                                <span className="truncate text-sm font-semibold text-ink">{instrumentLabel(item.provider, item.symbol)}</span>
                                {inst ? <Badge tone="neutral">{inst.assetClass}</Badge> : null}
                              </p>
                              <p className="truncate text-[11px] text-muted">{inst?.name ?? item.symbol}</p>
                              {item.note ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setNoteItem(item);
                                    setNoteDraft(item.note ?? "");
                                  }}
                                  className="mt-1 block max-w-[260px] truncate text-left text-[11px] italic text-accent/90 hover:underline"
                                  title="Edit note"
                                >
                                  “{item.note}”
                                </button>
                              ) : null}
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          <p className="text-xs font-medium text-ink">{meta.label}</p>
                          <StatusPill status={q?.status ?? meta.status} className="mt-1" />
                        </td>
                        <td className="tabular px-3 py-3 text-right">
                          {loading ? (
                            <Skeleton className="ml-auto h-4 w-20" />
                          ) : q ? (
                            <span className="text-sm font-semibold text-ink">{fmtPrice(q.price)}</span>
                          ) : (
                            <span className="text-xs text-faint">Unavailable</span>
                          )}
                        </td>
                        <td className="px-3 py-3 text-right">
                          {loading ? (
                            <Skeleton className="ml-auto h-4 w-14" />
                          ) : q ? (
                            <span className={cls("tabular inline-flex items-center rounded-md px-1.5 py-0.5 text-xs font-semibold", up ? "bg-up/10 text-up" : "bg-down/10 text-down")}>
                              {fmtPct(q.changePercent)}
                            </span>
                          ) : (
                            <span className="text-xs text-faint">—</span>
                          )}
                        </td>
                        <td className="tabular hidden px-3 py-3 text-right text-[11px] leading-relaxed text-muted lg:table-cell">
                          {q?.low !== undefined && q?.high !== undefined ? (
                            <>
                              <span className="block">
                                {fmtPrice(q.low)} – {fmtPrice(q.high)}
                              </span>
                              <span className="block text-faint">Vol {q.volume !== undefined ? fmtCompact(q.volume) : "—"}</span>
                            </>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="px-4 py-3 sm:px-5">
                          <div className="flex items-center justify-end gap-0.5">
                            <Link
                              href={`/charts?provider=${item.provider}&symbol=${encodeURIComponent(item.symbol)}&timeframe=${usePreferences.getState().defaultTimeframe}`}
                              title="Open chart"
                              aria-label={`Open ${item.symbol} chart`}
                              className="focus-ring rounded-lg p-1.5 text-muted transition hover:bg-surface-2 hover:text-accent"
                            >
                              <ChartCandlestick size={15} />
                            </Link>
                            <Link
                              href={`/intelligence?provider=${item.provider}&symbol=${encodeURIComponent(item.symbol)}&timeframe=1h`}
                              title="Open intelligence report"
                              aria-label={`Open ${item.symbol} intelligence report`}
                              className="focus-ring rounded-lg p-1.5 text-muted transition hover:bg-surface-2 hover:text-accent"
                            >
                              <Brain size={15} />
                            </Link>
                            <Link
                              href={`/alerts?new=1&provider=${item.provider}&symbol=${encodeURIComponent(item.symbol)}`}
                              title="Create alert"
                              aria-label={`Create alert for ${item.symbol}`}
                              className="focus-ring rounded-lg p-1.5 text-muted transition hover:bg-surface-2 hover:text-accent"
                            >
                              <BellPlus size={15} />
                            </Link>
                            <button
                              type="button"
                              title={item.note ? "Edit note" : "Add note"}
                              aria-label={`${item.note ? "Edit" : "Add"} note for ${item.symbol}`}
                              onClick={() => {
                                setNoteItem(item);
                                setNoteDraft(item.note ?? "");
                              }}
                              className="focus-ring rounded-lg p-1.5 text-muted transition hover:bg-surface-2 hover:text-ink"
                            >
                              <Pencil size={14} />
                            </button>
                            <button
                              type="button"
                              title="Move up"
                              aria-label={`Move ${item.symbol} up`}
                              disabled={idx === 0}
                              onClick={() => activeList && useWatchlist.getState().moveItem(activeList.id, item.id, -1)}
                              className="focus-ring rounded-lg p-1.5 text-muted transition hover:bg-surface-2 hover:text-ink disabled:opacity-30"
                            >
                              <ArrowUp size={14} />
                            </button>
                            <button
                              type="button"
                              title="Move down"
                              aria-label={`Move ${item.symbol} down`}
                              disabled={idx === items.length - 1}
                              onClick={() => activeList && useWatchlist.getState().moveItem(activeList.id, item.id, 1)}
                              className="focus-ring rounded-lg p-1.5 text-muted transition hover:bg-surface-2 hover:text-ink disabled:opacity-30"
                            >
                              <ArrowDown size={14} />
                            </button>
                            <button
                              type="button"
                              title="Remove from watchlist"
                              aria-label={`Remove ${item.symbol}`}
                              onClick={() => {
                                if (!activeList) return;
                                if (usePreferences.getState().confirmDelete && !window.confirm(`Remove ${instrumentLabel(item.provider, item.symbol)} from “${activeList.name}”?`)) return;
                                useWatchlist.getState().removeItem(activeList.id, item.id);
                              }}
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

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-2.5 text-[11px] text-faint sm:px-5">
            <span>Prices update automatically. Rows marked Delayed or Sample are never treated as live.</span>
            <Link href="/scanner" className="focus-ring inline-flex items-center gap-1 font-medium text-accent hover:underline">
              Scan these markets for structure <ArrowUpRight size={12} />
            </Link>
          </div>
        </Card>
      )}

      {errors.length > 0 && !anyError ? (
        <p className="mt-3 text-[11px] leading-relaxed text-warn">
          Some provider groups failed to update: {errors.join(" ")}
        </p>
      ) : null}

      {/* Add instrument */}
      <InstrumentPickerModal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        current={null}
        title={`Add to “${activeList?.name ?? "watchlist"}”`}
        subtitle="Pick any instrument from the catalog. You can mix Binance crypto, Twelve Data (server key required), Deriv synthetic indices (server key required), delayed Yahoo markets and DEMO sample data in one list."
        onSelect={(provider, symbol) => {
          if (!activeList) return;
          const added = useWatchlist.getState().addItem(activeList.id, provider, symbol);
          if (!added) {
            toast("Already on this list", { kind: "info", message: `${instrumentLabel(provider, symbol)} is already in “${activeList.name}”.` });
          } else {
            toast("Added to watchlist", { kind: "success", message: `${instrumentLabel(provider, symbol)} · ${statusLabel(providerInfo(provider).status)} data.` });
          }
          setAddOpen(false);
        }}
      />

      {/* Create / rename list */}
      <Modal
        open={nameModal !== null}
        onClose={() => setNameModal(null)}
        title={nameModal?.mode === "create" ? "New watchlist" : "Rename watchlist"}
        subtitle={nameModal?.mode === "create" ? "Give the list a purpose — e.g. “Swing setups” or “US tech”." : "Choose a short, recognisable name."}
        size="sm"
      >
        <Field label="List name">
          <Input
            autoFocus
            value={nameModal?.value ?? ""}
            maxLength={40}
            onChange={(e) => setNameModal((m) => (m ? { ...m, value: e.target.value } : m))}
            onKeyDown={(e) => {
              if (e.key === "Enter") submitName();
            }}
            placeholder="e.g. Swing setups"
          />
        </Field>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setNameModal(null)}>
            Cancel
          </Button>
          <Button variant="primary" onClick={submitName} disabled={!nameModal?.value.trim()}>
            {nameModal?.mode === "create" ? "Create list" : "Save name"}
          </Button>
        </div>
      </Modal>

      {/* Note */}
      <Modal
        open={noteItem !== null}
        onClose={() => setNoteItem(null)}
        title={noteItem ? `Note · ${instrumentLabel(noteItem.provider, noteItem.symbol)}` : "Note"}
        subtitle="Notes stay attached to this watchlist item and sync with your account when signed in."
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setNoteItem(null)}>
              Cancel
            </Button>
            <Button variant="primary" onClick={submitNote}>
              Save note
            </Button>
          </>
        }
      >
        <Field label="Note" hint="Up to 280 characters. Clear the field to remove the note.">
          <Textarea value={noteDraft} maxLength={280} onChange={(e) => setNoteDraft(e.target.value)} placeholder="e.g. Watching daily close above the range high" />
        </Field>
      </Modal>
    </div>
  );
}
