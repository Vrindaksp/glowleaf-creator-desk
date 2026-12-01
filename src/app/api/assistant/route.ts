import { askAssistant } from "@/lib/assistant/ask";
import type { ChatTurn } from "@/lib/assistant/ask";
import { apiError, handle, json } from "@/lib/http";
import { getRunDetail } from "@/lib/runs/service";
import { isUuid } from "@/lib/runs/repo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

// Best-effort per-instance throttle so the open endpoint can't be used as a free Gemini proxy.
const hits = new Map<string, number[]>();
function throttled(key: string): boolean {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < 5 * 60_000);
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 500) hits.clear();
  return recent.length > 25;
}

/**
 * Ask the in-app assistant a question. Body: { message, history?: [{role, text}], runId? }.
 * Read-only: it explains the app and the given run; it cannot send email or change anything.
 */
export const POST = handle(async (req: Request) => {
  const ip = (req.headers.get("x-forwarded-for") ?? "local").split(",")[0].trim();
  if (throttled(ip)) return apiError(429, "TOO_MANY_REQUESTS", "You're asking quickly. Give it a minute and try again.");

  const body = (await req.json().catch(() => null)) as { message?: unknown; history?: unknown; runId?: unknown } | null;
  const message = typeof body?.message === "string" ? body.message.trim() : "";
  if (!message) return apiError(400, "EMPTY_MESSAGE", "Type a question first.");
  if (message.length > 600) return apiError(413, "MESSAGE_TOO_LONG", "Please keep the question under 600 characters.");

  const history: ChatTurn[] = Array.isArray(body?.history)
    ? (body!.history as unknown[])
        .filter((t): t is { role: string; text: string } => !!t && typeof t === "object" && typeof (t as { text?: unknown }).text === "string")
        .map((t) => ({ role: t.role === "assistant" ? ("assistant" as const) : ("user" as const), text: t.text }))
        .slice(-8)
    : [];

  // Run context is loaded server-side by id, so the client can't feed the model fabricated run data.
  let run = null;
  if (typeof body?.runId === "string" && isUuid(body.runId)) {
    try {
      run = await getRunDetail(body.runId);
    } catch {
      run = null; // database trouble must not stop general questions from being answered
    }
  }
  const reply = await askAssistant(message, history, run);
  return json({ ok: true, ...reply });
});
