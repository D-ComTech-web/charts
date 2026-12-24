import type { ConnectionHandlers, ConnectionTransport } from "./connection";

/**
 * Transport for providers that stream over HTTP chunked responses (newline-delimited JSON), such
 * as the OANDA v20 pricing stream. Adapts fetch + ReadableStream into the same handlers the
 * MarketStreamConnection state machine uses for WebSockets.
 */
export function createHttpLineTransport(url: string, headers: Record<string, string>, handlers: ConnectionHandlers): ConnectionTransport {
  const controller = new AbortController();
  let closed = false;

  fetch(url, {
    headers: { Accept: "application/json", ...headers },
    signal: controller.signal,
    cache: "no-store",
  })
    .then(async (res) => {
      if (closed) return;
      if (!res.ok || !res.body) {
        let body = "";
        try {
          body = await res.text();
        } catch {
          /* body is best-effort */
        }
        const err = new Error(`HTTP ${res.status}${body ? `: ${body.slice(0, 160)}` : ""}`) as Error & { status?: number };
        err.status = res.status;
        handlers.onError(err);
        handlers.onClose({ reason: `stream HTTP ${res.status}` });
        return;
      }
      handlers.onOpen();
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      try {
        while (!closed) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          let index = buffer.indexOf("\n");
          while (index >= 0) {
            const line = buffer.slice(0, index).trim();
            buffer = buffer.slice(index + 1);
            index = buffer.indexOf("\n");
            if (!line) continue;
            let parsed: unknown;
            try {
              parsed = JSON.parse(line);
            } catch {
              continue;
            }
            handlers.onMessage(parsed);
          }
        }
        if (!closed) handlers.onClose({ reason: "stream ended" });
      } catch (e) {
        if (!closed) {
          handlers.onError(e);
          handlers.onClose({ reason: "stream interrupted" });
        }
      }
    })
    .catch((e) => {
      if (closed || controller.signal.aborted) return;
      handlers.onError(e);
      handlers.onClose({ reason: "stream connection failed" });
    });

  return {
    close() {
      if (closed) return;
      closed = true;
      controller.abort();
    },
  };
}
