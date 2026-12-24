import { describe, expect, it, vi } from "vitest";
import {
  MarketStreamConnection,
  initialConnectionState,
  nextRetryDelayMs,
  reduceConnection,
  socketToConnectionState,
  type ConnectionEvent,
  type ConnectionHandlers,
  type ConnectionSnapshot,
  type ConnectionTransport,
} from "./connection";

describe("connection reducer", () => {
  it("moves connecting → connected → stale → connected", () => {
    let s: ConnectionSnapshot = initialConnectionState(false);
    s = reduceConnection(s, { type: "connect", at: 0 });
    expect(s.state).toBe("connecting");
    s = reduceConnection(s, { type: "open", at: 100 });
    expect(s).toMatchObject({ state: "connected", attempts: 0, openedAt: 100 });
    s = reduceConnection(s, { type: "message", at: 500 });
    expect(s.state).toBe("connected");
    s = reduceConnection(s, { type: "heartbeat", at: 500 + 25_000 }, { staleAfterMs: 20_000 });
    expect(s.state).toBe("stale");
    s = reduceConnection(s, { type: "message", at: 30_000 });
    expect(s.state).toBe("connected");
  });

  it("enters reconnecting on close and marks degraded when polling still works", () => {
    let s: ConnectionSnapshot = { ...initialConnectionState(true), state: "connected", openedAt: 0 };
    s = reduceConnection(s, { type: "close", at: 1000, reason: "closed (1006)" }, { maxAttempts: 2 });
    expect(s).toMatchObject({ state: "reconnecting", attempts: 1, lastError: "closed (1006)" });
    s = reduceConnection(s, { type: "close", at: 2000, reason: "closed (1006)" }, { maxAttempts: 2 });
    expect(s.state).toBe("degraded");
    s = reduceConnection(s, { type: "pollError", at: 3000, message: "REST down" });
    expect(s).toMatchObject({ state: "offline", pollingOk: false });
  });

  it("marks offline when retries are exhausted without a working poll", () => {
    let s: ConnectionSnapshot = { ...initialConnectionState(false), state: "connected", openedAt: 0 };
    s = reduceConnection(s, { type: "error", at: 1000, message: "socket error" }, { maxAttempts: 1 });
    expect(s.state).toBe("offline");
    expect(s.lastError).toBe("socket error");
  });

  it("recovers from offline to degraded when polling succeeds", () => {
    const s: ConnectionSnapshot = { ...initialConnectionState(false), state: "offline", attempts: 6 };
    expect(reduceConnection(s, { type: "pollSuccess", at: 100 }).state).toBe("degraded");
  });

  it("maps connected to LIVE and never maps polling states to live", () => {
    expect(socketToConnectionState("connected")).toBe("live");
    expect(socketToConnectionState("reconnecting")).toBe("reconnecting");
    expect(socketToConnectionState("degraded")).toBe("degraded");
    expect(socketToConnectionState("offline")).toBe("offline");
  });
});

describe("nextRetryDelayMs", () => {
  it("grows exponentially and caps at maxDelayMs", () => {
    const opts = { baseDelayMs: 1000, maxDelayMs: 10_000 };
    expect(nextRetryDelayMs(1, opts)).toBe(1000);
    expect(nextRetryDelayMs(2, opts)).toBe(2000);
    expect(nextRetryDelayMs(3, opts)).toBe(4000);
    expect(nextRetryDelayMs(5, opts)).toBe(10_000);
    expect(nextRetryDelayMs(10, opts)).toBe(10_000);
  });
});

function createClock() {
  let now = 0;
  let nextId = 0;
  const timers = new Map<number, { at: number; fn: () => void }>();
  return {
    now: () => now,
    setTimeoutFn: (fn: () => void, ms: number) => {
      const id = ++nextId;
      timers.set(id, { at: now + ms, fn });
      return id;
    },
    clearTimeoutFn: (handle: unknown) => {
      timers.delete(handle as number);
    },
    advance(ms: number) {
      const target = now + ms;
      for (;;) {
        let earliest: { id: number; at: number; fn: () => void } | null = null;
        for (const [id, timer] of timers) {
          if (timer.at <= target && (!earliest || timer.at < earliest.at)) earliest = { id, ...timer };
        }
        if (!earliest) break;
        timers.delete(earliest.id);
        now = earliest.at;
        earliest.fn();
      }
      now = target;
    },
    pending: () => timers.size,
  };
}

interface FakeTransport extends ConnectionTransport {
  closed: boolean;
  sent: string[];
}

function setupConnection(clock: ReturnType<typeof createClock>) {
  const connections: Array<{ handlers: ConnectionHandlers; transport: FakeTransport }> = [];
  const states: ConnectionSnapshot[] = [];
  const messages: unknown[] = [];
  const connect = (handlers: ConnectionHandlers): ConnectionTransport => {
    const transport: FakeTransport = {
      closed: false,
      sent: [],
      send(d: string) {
        this.sent.push(d);
      },
      close() {
        transport.closed = true;
      },
    };
    connections.push({ handlers, transport });
    return transport;
  };
  const conn = new MarketStreamConnection({
    connect,
    onMessage: (d) => messages.push(d),
    onStateChange: (s) => states.push(s),
    baseDelayMs: 1000,
    maxDelayMs: 8000,
    maxAttempts: 3,
    heartbeatMs: 5000,
    staleAfterMs: 12000,
    now: clock.now,
    setTimeoutFn: clock.setTimeoutFn,
    clearTimeoutFn: clock.clearTimeoutFn,
    initialPollingOk: true,
  });
  return { conn, connections, states, messages };
}

describe("MarketStreamConnection lifecycle", () => {
  it("reconnects with exponential backoff after failures and resets attempts on open", () => {
    const clock = createClock();
    const { conn, connections, states } = setupConnection(clock);
    conn.start();
    expect(connections).toHaveLength(1);
    expect(conn.getSnapshot().state).toBe("connecting");
    connections[0]!.handlers.onOpen();
    expect(conn.getSnapshot().state).toBe("connected");
    connections[0]!.handlers.onClose({ code: 1006, reason: "dropped" });
    expect(conn.getSnapshot().state).toBe("reconnecting");
    expect(connections[0]!.transport.closed).toBe(true);

    // First retry after 1000ms
    clock.advance(999);
    expect(connections).toHaveLength(1);
    clock.advance(1);
    expect(connections).toHaveLength(2);
    connections[1]!.handlers.onError(new Error("connect failed"));
    expect(conn.getSnapshot().attempts).toBe(2);

    // Second retry after 2000ms
    clock.advance(1999);
    expect(connections).toHaveLength(2);
    clock.advance(1);
    expect(connections).toHaveLength(3);
    connections[2]!.handlers.onOpen();
    expect(conn.getSnapshot()).toMatchObject({ state: "connected", attempts: 0 });

    // A later drop starts backoff at 1000ms again.
    connections[2]!.handlers.onClose({ reason: "gone" });
    clock.advance(1000);
    expect(connections).toHaveLength(4);
    expect(states.some((s) => s.state === "reconnecting")).toBe(true);
    conn.stop();
  });

  it("reports degraded after max attempts when REST polling is healthy", () => {
    const clock = createClock();
    const { conn, connections } = setupConnection(clock);
    conn.start();
    connections[0]!.handlers.onError(new Error("fail 1"));
    clock.advance(1000);
    connections[1]!.handlers.onError(new Error("fail 2"));
    clock.advance(2000);
    connections[2]!.handlers.onError(new Error("fail 3"));
    expect(conn.getSnapshot().state).toBe("degraded");
    // It keeps retrying slowly in the background.
    clock.advance(8000);
    expect(connections).toHaveLength(4);
    conn.stop();
  });

  it("marks the stream stale when no message arrives, and recovers on the next message", () => {
    const clock = createClock();
    const { conn, connections, messages } = setupConnection(clock);
    conn.start();
    connections[0]!.handlers.onOpen();
    connections[0]!.handlers.onMessage({ hello: 1 });
    expect(messages).toEqual([{ hello: 1 }]);
    clock.advance(5000);
    clock.advance(5000);
    clock.advance(5000); // heartbeat at 15s with last message at 0 → > 12s
    expect(conn.getSnapshot().state).toBe("stale");
    connections[0]!.handlers.onMessage({ hello: 2 });
    expect(conn.getSnapshot().state).toBe("connected");
    conn.stop();
  });

  it("cleans up timers and closes the transport on stop", () => {
    const clock = createClock();
    const { conn, connections } = setupConnection(clock);
    conn.start();
    connections[0]!.handlers.onOpen();
    connections[0]!.handlers.onClose({ reason: "drop" });
    expect(clock.pending()).toBeGreaterThan(0);
    conn.stop();
    expect(connections[0]!.transport.closed).toBe(true);
    const countBefore = connections.length;
    clock.advance(60_000);
    expect(connections).toHaveLength(countBefore);
    expect(clock.pending()).toBe(0);
  });

  it("sends application heartbeats through the active transport", () => {
    const clock = createClock();
    const heartbeats = vi.fn();
    const connections: Array<{ handlers: ConnectionHandlers; transport: FakeTransport }> = [];
    const conn = new MarketStreamConnection({
      connect: (handlers) => {
        const transport: FakeTransport = { closed: false, sent: [], send(d) { this.sent.push(d); }, close() { transport.closed = true; } };
        connections.push({ handlers, transport });
        return transport;
      },
      heartbeatMs: 1000,
      now: clock.now,
      setTimeoutFn: clock.setTimeoutFn,
      clearTimeoutFn: clock.clearTimeoutFn,
      onHeartbeat: (t) => {
        heartbeats(t);
        t.send?.("ping");
      },
    });
    conn.start();
    connections[0]!.handlers.onOpen();
    clock.advance(1000);
    expect(heartbeats).toHaveBeenCalledTimes(1);
    expect(connections[0]!.transport.sent).toEqual(["ping"]);
    conn.stop();
  });
});

// Ensure the event union stays usable for typed callers.
const _eventCheck: ConnectionEvent = { type: "retryExhausted", at: 0 };
void _eventCheck;
