import type { WebSocketFactory, WebSocketLike } from "./provider-types";

/**
 * Default server-side WebSocket factory. Node 22+ (and Next.js route handlers on the
 * Node runtime) expose a standards-compatible global WebSocket; no dependency is needed.
 */
export const defaultWebSocketFactory: WebSocketFactory = (url: string): WebSocketLike => {
  const Ctor = (globalThis as { WebSocket?: new (url: string) => unknown }).WebSocket;
  if (!Ctor) throw new Error("WebSocket is not available in this runtime.");
  return new Ctor(url) as WebSocketLike;
};

export function socketFactoryOrDefault(factory?: WebSocketFactory): WebSocketFactory {
  return factory ?? defaultWebSocketFactory;
}

/** Build a WS transport wrapper that adapts a browser/Node WebSocket into provider-types handlers. */
export function createSocketTransport(
  url: string,
  factory: WebSocketFactory,
  handlers: {
    onOpen: () => void;
    onMessage: (data: unknown) => void;
    onError: (error: unknown) => void;
    onClose: (info?: { code?: number; reason?: string }) => void;
  },
): { send(data: string): void; close(): void } {
  let socket: WebSocketLike;
  try {
    socket = factory(url);
  } catch (e) {
    handlers.onError(e);
    return { send: () => {}, close: () => {} };
  }
  let closed = false;
  socket.onopen = () => {
    if (!closed) handlers.onOpen();
  };
  socket.onmessage = (event) => {
    if (closed) return;
    let data: unknown = event.data;
    if (typeof data === "string") {
      try {
        data = JSON.parse(data);
      } catch {
        return;
      }
    }
    handlers.onMessage(data);
  };
  socket.onerror = (event) => {
    if (!closed) handlers.onError(event);
  };
  socket.onclose = (event) => {
    if (closed) return;
    closed = true;
    handlers.onClose({ code: event?.code, reason: event?.reason });
  };
  return {
    send(data: string) {
      if (!closed) socket.send(data);
    },
    close() {
      if (closed) return;
      closed = true;
      socket.onopen = null;
      socket.onmessage = null;
      socket.onerror = null;
      socket.onclose = null;
      try {
        socket.close();
      } catch {
        /* ignore */
      }
    },
  };
}
