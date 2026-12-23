"use client";

import type { Candle, DataStatus, Instrument, ProviderId, Quote, Timeframe } from "@/lib/types";
import type { ScanResult } from "@/lib/scanner";

export class ApiError extends Error {
  status: number;
  code?: string;
  extra?: Record<string, unknown>;
  constructor(message: string, status: number, code?: string, extra?: Record<string, unknown>) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}

async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { signal, cache: "no-store", headers: { Accept: "application/json" } });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    throw new ApiError("Network error — could not reach the Vantick server. Check your connection and try again.", 0, "network_error");
  }
  const text = await res.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = null;
  }
  if (!res.ok) {
    const rec = (body ?? {}) as { error?: string; code?: string };
    throw new ApiError(rec.error ?? `Request failed (HTTP ${res.status}).`, res.status, rec.code, (body ?? undefined) as Record<string, unknown> | undefined);
  }
  return body as T;
}

export interface CandleResponse {
  provider: ProviderId;
  symbol: string;
  display: string;
  name: string;
  assetClass: Instrument["assetClass"];
  timeframe: Timeframe;
  limit: number;
  status: DataStatus;
  source: string;
  fetchedAt: string;
  candles: Candle[];
}

export function fetchCandles(provider: ProviderId, symbol: string, timeframe: Timeframe, limit = 500, signal?: AbortSignal): Promise<CandleResponse> {
  const q = new URLSearchParams({ provider, symbol, timeframe, limit: String(limit) });
  return getJson<CandleResponse>(`/api/market/candles?${q.toString()}`, signal);
}

export interface QuotesResponse {
  provider: ProviderId;
  status: DataStatus;
  source: string;
  fetchedAt: string;
  quotes: Quote[];
  rejected: string[];
}

export function fetchQuotes(provider: ProviderId, symbols: string[], signal?: AbortSignal): Promise<QuotesResponse> {
  const q = new URLSearchParams({ provider, symbols: symbols.join(",") });
  return getJson<QuotesResponse>(`/api/market/quotes?${q.toString()}`, signal);
}

export interface InstrumentsResponse {
  instruments: Instrument[];
  total: number;
}

export function fetchInstruments(provider: ProviderId | "all" = "all", query = "", signal?: AbortSignal): Promise<InstrumentsResponse> {
  const q = new URLSearchParams({ provider, q: query, limit: "200" });
  return getJson<InstrumentsResponse>(`/api/market/instruments?${q.toString()}`, signal);
}

export interface ScannerResponse {
  provider: ProviderId;
  timeframe: Timeframe;
  bias: string;
  minScore: number;
  status: DataStatus;
  source: string;
  scanned: number;
  generatedAt: string;
  methodology: string;
  results: ScanResult[];
}

export function fetchScanner(
  params: { provider: ProviderId; timeframe: Timeframe; bias?: string; minScore?: number; symbols?: string[] },
  signal?: AbortSignal,
): Promise<ScannerResponse> {
  const q = new URLSearchParams({ provider: params.provider, timeframe: params.timeframe });
  if (params.bias) q.set("bias", params.bias);
  if (params.minScore !== undefined) q.set("minScore", String(params.minScore));
  if (params.symbols && params.symbols.length > 0) q.set("symbols", params.symbols.join(","));
  return getJson<ScannerResponse>(`/api/scanner?${q.toString()}`, signal);
}

export interface AiStatus {
  configured: boolean;
  provider: string;
  model: string;
  note: string;
}

export async function fetchAiStatus(signal?: AbortSignal): Promise<AiStatus> {
  return getJson<AiStatus>("/api/ai", signal);
}

/** Stream plain-text AI output from /api/ai. Calls onDelta for each chunk; returns the full text. */
export async function streamAi(
  body: { messages: Array<{ role: "user" | "assistant"; content: string }>; context: Record<string, unknown> },
  onDelta: (chunk: string) => void,
  signal?: AbortSignal,
): Promise<{ ok: true; text: string } | { ok: false; error: string; code?: string; status: number }> {
  let res: Response;
  try {
    res = await fetch("/api/ai", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal,
    });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    return { ok: false, error: "Network error — could not reach the AI endpoint.", code: "network_error", status: 0 };
  }
  if (!res.ok) {
    let message = `AI request failed (HTTP ${res.status}).`;
    let code: string | undefined;
    try {
      const j = (await res.json()) as { error?: string; code?: string };
      if (j.error) message = j.error;
      code = j.code;
    } catch {
      /* ignore */
    }
    return { ok: false, error: message, code, status: res.status };
  }
  if (!res.body) return { ok: false, error: "The AI response was empty.", status: 502 };
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let text = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = decoder.decode(value, { stream: true });
      if (chunk) {
        text += chunk;
        onDelta(chunk);
      }
    }
    const tail = decoder.decode();
    if (tail) {
      text += tail;
      onDelta(tail);
    }
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    return { ok: false, error: `The AI stream was interrupted: ${e instanceof Error ? e.message : "connection error"}`, code: "stream_error", status: 502 };
  }
  return { ok: true, text };
}
