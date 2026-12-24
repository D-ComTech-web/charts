export interface FetchJsonOptions {
  timeoutMs?: number;
  headers?: Record<string, string>;
  signal?: AbortSignal;
}

export async function fetchJson(url: string, options: FetchJsonOptions = {}): Promise<unknown> {
  const timeoutMs = options.timeoutMs ?? 9000;
  const signals: AbortSignal[] = [AbortSignal.timeout(timeoutMs)];
  if (options.signal) signals.push(options.signal);
  const res = await fetch(url, {
    headers: { Accept: "application/json", ...options.headers },
    signal: signals.length === 1 ? signals[0] : AbortSignal.any(signals),
    cache: "no-store",
  });
  const text = await res.text().catch(() => "");
  if (!res.ok) {
    const error = new Error(`HTTP ${res.status}${text ? `: ${text.slice(0, 160)}` : ""}`) as Error & { status?: number };
    error.status = res.status;
    throw error;
  }
  try {
    return text ? (JSON.parse(text) as unknown) : null;
  } catch {
    throw new Error("Response was not valid JSON.");
  }
}

export const toNumber = (v: unknown): number => {
  const n = typeof v === "string" ? Number(v) : typeof v === "number" ? v : NaN;
  return Number.isFinite(n) ? n : NaN;
};
