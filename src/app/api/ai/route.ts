import { NextResponse } from "next/server";
import { z } from "zod";
import { AI_SYSTEM_PROMPT, contextToPromptText } from "@/lib/ai-context";
import { clientIp, jsonError, rateLimit, rateLimitResponse, serverEnv } from "@/lib/server/http";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";

const BodySchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().min(1).max(6000),
      }),
    )
    .min(1)
    .max(24),
  context: z.record(z.string(), z.unknown()),
});

function aiModel(): string {
  return serverEnv("GROQ_MODEL") ?? "llama-3.3-70b-versatile";
}

export async function GET() {
  return NextResponse.json({
    configured: Boolean(serverEnv("GROQ_API_KEY")),
    provider: "Groq",
    model: aiModel(),
    note: serverEnv("GROQ_API_KEY")
      ? "Groq is configured on the server. Keys are never sent to the browser."
      : "GROQ_API_KEY is not set on the server. Add it to .env.local and restart to enable streaming AI responses. Deterministic workspace insights remain available.",
  });
}

export async function POST(req: Request) {
  const ip = clientIp(req);
  const rl = rateLimit(`ai:${ip}`, 20, 60_000);
  if (!rl.ok) return rateLimitResponse(rl.retryAfterSec);

  let parsed: z.infer<typeof BodySchema>;
  try {
    const raw = await req.json();
    parsed = BodySchema.parse(raw);
  } catch {
    return jsonError("Invalid request body. Expected `messages` and a `context` object.", 400, { code: "bad_request" });
  }

  const contextText = contextToPromptText(parsed.context);
  if (contextText.length > 45_000) return jsonError("Context too large.", 413, { code: "context_too_large" });

  const apiKey = serverEnv("GROQ_API_KEY");
  if (!apiKey) {
    return jsonError(
      "AI is not configured on this server yet. Add GROQ_API_KEY to .env.local (see .env.example) and restart the app. Deterministic insights are still available in the Insights tab.",
      503,
      { code: "ai_not_configured" },
    );
  }

  const model = aiModel();
  const messages = [
    { role: "system", content: AI_SYSTEM_PROMPT },
    { role: "system", content: contextText },
    ...parsed.messages.map((m) => ({ role: m.role, content: m.content })),
  ];

  let upstream: Response;
  try {
    upstream = await fetch(GROQ_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        Accept: "text/event-stream",
      },
      body: JSON.stringify({
        model,
        messages,
        stream: true,
        temperature: 0.3,
        max_tokens: 1200,
        top_p: 0.9,
      }),
      signal: req.signal,
    });
  } catch (e) {
    if (req.signal.aborted) return new Response(null, { status: 499 });
    return jsonError(`Could not reach Groq: ${e instanceof Error ? e.message : "network error"}.`, 502, { code: "upstream_unreachable" });
  }

  if (!upstream.ok || !upstream.body) {
    let detail = "";
    try {
      const txt = await upstream.text();
      const j = JSON.parse(txt) as { error?: { message?: string } };
      detail = j.error?.message ?? txt.slice(0, 200);
    } catch {
      detail = `HTTP ${upstream.status}`;
    }
    if (upstream.status === 401 || upstream.status === 403) {
      return jsonError("Groq rejected the configured API key. Check GROQ_API_KEY in .env.local.", 502, { code: "ai_auth_failed", detail });
    }
    if (upstream.status === 429) {
      return jsonError("Groq rate limit reached. Wait a moment and retry, or switch GROQ_MODEL.", 429, { code: "ai_rate_limited", detail });
    }
    return jsonError(`Groq request failed: ${detail || `HTTP ${upstream.status}`}`, 502, { code: "ai_upstream_error", detail });
  }

  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const reader = upstream.body.getReader();

  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      let buffer = "";
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) {
            if (buffer.trim().startsWith("data:")) {
              const line = buffer.trim().slice(5).trim();
              const piece = parseGroqChunk(line);
              if (piece) controller.enqueue(encoder.encode(piece));
            }
            controller.close();
            return;
          }
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split(/\r?\n/);
          buffer = lines.pop() ?? "";
          let out = "";
          for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line.startsWith("data:")) continue;
            const payload = line.slice(5).trim();
            if (payload === "[DONE]") {
              if (out) controller.enqueue(encoder.encode(out));
              controller.close();
              return;
            }
            const piece = parseGroqChunk(payload);
            if (piece) out += piece;
          }
          if (out) {
            controller.enqueue(encoder.encode(out));
            return;
          }
        }
      } catch (e) {
        if (req.signal.aborted) {
          controller.close();
          return;
        }
        controller.enqueue(encoder.encode(`\n\n[Stream interrupted: ${e instanceof Error ? e.message : "connection error"}]`));
        controller.close();
      }
    },
    cancel() {
      reader.cancel().catch(() => {});
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store, no-transform",
      "X-Accel-Buffering": "no",
      "X-AI-Model": model,
      "X-Content-Type-Options": "nosniff",
    },
  });
}

function parseGroqChunk(payload: string): string {
  if (!payload) return "";
  try {
    const json = JSON.parse(payload) as {
      choices?: Array<{ delta?: { content?: string }; message?: { content?: string } }>;
    };
    const choice = json.choices?.[0];
    return choice?.delta?.content ?? choice?.message?.content ?? "";
  } catch {
    return "";
  }
}
