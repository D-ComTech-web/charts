import type { ConnectionState } from "../types";

/** Internal transport state machine states. */
export type SocketState = "idle" | "connecting" | "connected" | "reconnecting" | "degraded" | "stale" | "offline";

export function socketToConnectionState(state: SocketState): ConnectionState {
  if (state === "connected") return "live";
  if (state === "idle") return "connecting";
  return state;
}

export interface ConnectionSnapshot {
  state: SocketState;
  attempts: number;
  lastMessageAt: number | null;
  lastError: string | null;
  openedAt: number | null;
  pollingOk: boolean;
}

export interface BackoffOptions {
  baseDelayMs?: number;
  maxDelayMs?: number;
  maxAttempts?: number;
}

export const DEFAULT_BACKOFF: Required<BackoffOptions> = {
  baseDelayMs: 1000,
  maxDelayMs: 30_000,
  maxAttempts: 6,
};

/** Deterministic exponential backoff with an upper bound. */
export function nextRetryDelayMs(attempts: number, options: BackoffOptions = {}): number {
  const base = options.baseDelayMs ?? DEFAULT_BACKOFF.baseDelayMs;
  const max = options.maxDelayMs ?? DEFAULT_BACKOFF.maxDelayMs;
  const exponent = Math.max(0, attempts - 1);
  return Math.min(max, base * 2 ** exponent);
}

export type ConnectionEvent =
  | { type: "connect"; at: number }
  | { type: "open"; at: number }
  | { type: "message"; at: number }
  | { type: "heartbeat"; at: number }
  | { type: "error"; at: number; message?: string }
  | { type: "close"; at: number; reason?: string }
  | { type: "retryExhausted"; at: number }
  | { type: "pollSuccess"; at: number }
  | { type: "pollError"; at: number; message?: string };

export interface ReduceOptions extends BackoffOptions {
  staleAfterMs?: number;
}

export const DEFAULT_STALE_AFTER_MS = 20_000;

export function initialConnectionState(pollingOk = false): ConnectionSnapshot {
  return {
    state: "idle",
    attempts: 0,
    lastMessageAt: null,
    lastError: null,
    openedAt: null,
    pollingOk,
  };
}

function exhaustedState(pollingOk: boolean): SocketState {
  return pollingOk ? "degraded" : "offline";
}

/** Pure connection state machine reducer. */
export function reduceConnection(
  state: ConnectionSnapshot,
  event: ConnectionEvent,
  options: ReduceOptions = {},
): ConnectionSnapshot {
  const maxAttempts = options.maxAttempts ?? DEFAULT_BACKOFF.maxAttempts;
  const staleAfterMs = options.staleAfterMs ?? DEFAULT_STALE_AFTER_MS;

  switch (event.type) {
    case "connect":
      if (state.state === "connected") return state;
      return { ...state, state: "connecting", attempts: 0, lastError: null };

    case "open":
      return { ...state, state: "connected", attempts: 0, openedAt: event.at, lastError: null };

    case "message": {
      const nextState = state.state === "connected" ? "connected" : "connected";
      return {
        ...state,
        state: nextState,
        lastMessageAt: event.at,
        lastError: null,
        openedAt: state.openedAt ?? event.at,
        attempts: 0,
      };
    }

    case "heartbeat": {
      if (state.state !== "connected" && state.state !== "stale") return state;
      if (state.lastMessageAt === null) return state;
      const age = event.at - state.lastMessageAt;
      if (age > staleAfterMs && state.state === "connected") return { ...state, state: "stale" };
      return state;
    }

    case "error":
    case "close": {
      const reason = event.type === "error" ? (event.message ?? "connection error") : (event.reason ?? "connection closed");
      const attempts = Math.min(maxAttempts, state.attempts + 1);
      if (state.state === "connected" || state.state === "connecting" || state.state === "stale") {
        return {
          ...state,
          state: attempts >= maxAttempts ? exhaustedState(state.pollingOk) : "reconnecting",
          attempts,
          lastError: reason,
        };
      }
      if (state.state === "reconnecting") {
        return {
          ...state,
          state: attempts >= maxAttempts ? exhaustedState(state.pollingOk) : "reconnecting",
          attempts,
          lastError: reason,
        };
      }
      if (state.state === "degraded" || state.state === "offline") {
        // A retry attempt failed while already degraded/offline: stay in the honest state.
        return { ...state, attempts: Math.min(maxAttempts, attempts + 1), lastError: reason };
      }
      return { ...state, attempts, lastError: reason };
    }

    case "retryExhausted":
      return { ...state, state: exhaustedState(state.pollingOk) };

    case "pollSuccess":
      if (state.pollingOk && state.state !== "offline") return state;
      return {
        ...state,
        pollingOk: true,
        state: state.state === "offline" ? "degraded" : state.state,
      };

    case "pollError":
      if (!state.pollingOk && state.state !== "degraded") return state;
      return {
        ...state,
        pollingOk: false,
        lastError: event.message ?? state.lastError,
        state: state.state === "degraded" ? "offline" : state.state,
      };

    default:
      return state;
  }
}

export interface ConnectionHandlers {
  onOpen(): void;
  onMessage(data: unknown): void;
  onError(error: unknown): void;
  onClose(info?: { code?: number; reason?: string }): void;
}

export interface ConnectionTransport {
  send?(data: string): void;
  close(): void;
}

export type ConnectFn = (handlers: ConnectionHandlers) => ConnectionTransport;

type TimerHandle = unknown;

export interface MarketStreamConnectionOptions extends BackoffOptions {
  connect: ConnectFn;
  onMessage?: (data: unknown) => void;
  onStateChange?: (snapshot: ConnectionSnapshot) => void;
  /** Interval for stale checks and optional application heartbeats. */
  heartbeatMs?: number;
  staleAfterMs?: number;
  now?: () => number;
  setTimeoutFn?: (fn: () => void, ms: number) => TimerHandle;
  clearTimeoutFn?: (handle: TimerHandle) => void;
  initialPollingOk?: boolean;
  /** Called on every heartbeat tick while the transport exists (e.g. Twelve Data heartbeat frame). */
  onHeartbeat?: (transport: ConnectionTransport) => void;
  /** Optional jitter function applied to the retry delay. */
  jitter?: (delayMs: number) => number;
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  return "Connection error";
}

/**
 * Reconnecting transport wrapper shared by browser and server streams.
 * Handles exponential backoff, stale detection, heartbeats and full cleanup on stop().
 */
export class MarketStreamConnection {
  private readonly opts: MarketStreamConnectionOptions;
  private readonly now: () => number;
  private readonly setTimer: (fn: () => void, ms: number) => TimerHandle;
  private readonly clearTimer: (handle: TimerHandle) => void;
  private snapshot: ConnectionSnapshot;
  private transport: ConnectionTransport | null = null;
  private retryTimer: TimerHandle | null = null;
  private heartbeatTimer: TimerHandle | null = null;
  private activeToken = 0;
  private tokenSeq = 0;
  private started = false;
  private stopped = false;

  constructor(options: MarketStreamConnectionOptions) {
    this.opts = options;
    this.now = options.now ?? (() => Date.now());
    this.setTimer = options.setTimeoutFn ?? ((fn, ms) => setTimeout(fn, ms));
    this.clearTimer = options.clearTimeoutFn ?? ((handle) => clearTimeout(handle as ReturnType<typeof setTimeout>));
    this.snapshot = initialConnectionState(options.initialPollingOk ?? false);
  }

  getSnapshot(): ConnectionSnapshot {
    return this.snapshot;
  }

  getTransport(): ConnectionTransport | null {
    return this.transport;
  }

  start(): void {
    if (this.stopped || this.started) return;
    this.started = true;
    this.dispatch({ type: "connect", at: this.now() });
    this.openAttempt(true);
    this.scheduleHeartbeat();
  }

  stop(): void {
    if (this.stopped) return;
    this.stopped = true;
    this.activeToken = 0;
    if (this.retryTimer !== null) {
      this.clearTimer(this.retryTimer);
      this.retryTimer = null;
    }
    if (this.heartbeatTimer !== null) {
      this.clearTimer(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    const transport = this.transport;
    this.transport = null;
    try {
      transport?.close();
    } catch {
      /* ignore cleanup errors */
    }
  }

  isStopped(): boolean {
    return this.stopped;
  }

  setPolling(ok: boolean): void {
    if (this.stopped) return;
    this.dispatch(ok ? { type: "pollSuccess", at: this.now() } : { type: "pollError", at: this.now() });
  }

  send(data: string): void {
    try {
      this.transport?.send?.(data);
    } catch {
      /* transport send failures are surfaced via onError */
    }
  }

  private dispatch(event: ConnectionEvent): void {
    const before = this.snapshot;
    const next = reduceConnection(before, event, {
      baseDelayMs: this.opts.baseDelayMs,
      maxDelayMs: this.opts.maxDelayMs,
      maxAttempts: this.opts.maxAttempts,
      staleAfterMs: this.opts.staleAfterMs,
    });
    if (
      next.state === before.state &&
      next.attempts === before.attempts &&
      next.lastError === before.lastError &&
      next.lastMessageAt === before.lastMessageAt &&
      next.openedAt === before.openedAt &&
      next.pollingOk === before.pollingOk
    ) {
      return;
    }
    this.snapshot = next;
    this.opts.onStateChange?.({ ...next });
  }

  private openAttempt(initial: boolean): void {
    if (this.stopped) return;
    const token = ++this.tokenSeq;
    this.activeToken = token;
    if (initial) this.dispatch({ type: "connect", at: this.now() });
    let transport: ConnectionTransport | null = null;
    try {
      transport = this.opts.connect({
        onOpen: () => {
          if (this.activeToken !== token || this.stopped) return;
          this.dispatch({ type: "open", at: this.now() });
        },
        onMessage: (data) => {
          if (this.activeToken !== token || this.stopped) return;
          this.dispatch({ type: "message", at: this.now() });
          this.opts.onMessage?.(data);
        },
        onError: (error) => {
          this.failAttempt(token, { type: "error", at: this.now(), message: errorMessage(error) });
        },
        onClose: (info) => {
          this.failAttempt(token, {
            type: "close",
            at: this.now(),
            reason: info?.reason || (info?.code !== undefined ? `closed (${info.code})` : "connection closed"),
          });
        },
      });
      this.transport = transport;
    } catch (error) {
      this.failAttempt(token, { type: "error", at: this.now(), message: errorMessage(error) });
    }
  }

  private failAttempt(token: number, event: ConnectionEvent): void {
    if (this.stopped || this.activeToken !== token) return;
    this.activeToken = 0;
    this.dispatch(event);
    const transport = this.transport;
    this.transport = null;
    try {
      transport?.close();
    } catch {
      /* ignore */
    }
    if (this.snapshot.state === "reconnecting" || this.snapshot.state === "degraded" || this.snapshot.state === "offline") {
      this.scheduleRetry();
    }
  }

  private scheduleRetry(): void {
    if (this.stopped || this.retryTimer !== null) return;
    const base = nextRetryDelayMs(this.snapshot.attempts, {
      baseDelayMs: this.opts.baseDelayMs,
      maxDelayMs: this.opts.maxDelayMs,
    });
    const delay = this.opts.jitter ? Math.max(0, Math.round(this.opts.jitter(base))) : base;
    this.retryTimer = this.setTimer(() => {
      this.retryTimer = null;
      if (this.stopped) return;
      this.openAttempt(false);
    }, delay);
  }

  private scheduleHeartbeat(): void {
    if (this.stopped) return;
    const ms = this.opts.heartbeatMs ?? 5000;
    this.heartbeatTimer = this.setTimer(() => {
      this.heartbeatTimer = null;
      if (this.stopped) return;
      this.dispatch({ type: "heartbeat", at: this.now() });
      if (this.transport && this.snapshot.state === "connected") {
        this.opts.onHeartbeat?.(this.transport);
      }
      this.scheduleHeartbeat();
    }, ms);
  }
}
