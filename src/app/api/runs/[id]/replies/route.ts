import { apiError, handle, json } from "@/lib/http";
import { getRunDetail, processReply } from "@/lib/runs/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * TEST HARNESS: inject a creator's reply as if it had arrived by email, and run it through exactly the same pipeline
 * (Gemini interpretation -> deterministic rules -> email). Body: { inviteId: "INV-001", body: "Yes, 12000 works" }.
 * Works with no login, for both the in-app harness and scripted tests.
 */
export const POST = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== "object") return apiError(400, "BAD_JSON", 'Send JSON like {"inviteId":"INV-001","body":"Yes, I can do 12000"}.');

  const inviteId = [body.inviteId, body.invite_id, body.invitation, body.id].find((v) => typeof v === "string" && v.trim()) as string | undefined;
  const text = [body.body, body.reply, body.message, body.text].find((v) => typeof v === "string") as string | undefined;
  if (!inviteId) return apiError(400, "MISSING_INVITE_ID", 'Say which invitation the reply belongs to: {"inviteId":"INV-001", ...}.');
  if (text === undefined || !text.trim()) return apiError(400, "EMPTY_REPLY", 'The reply text is empty: {"body":"..."}.');
  if (text.length > 20000) return apiError(413, "REPLY_TOO_LONG", "The reply is too long (max 20,000 characters).");

  const outcome = await processReply(id, inviteId.trim(), { body: text, from: typeof body.from === "string" ? body.from : null, source: "harness" });
  switch (outcome.kind) {
    case "not_found":
      return apiError(404, "NOT_FOUND", outcome.reason);
    case "rejected":
      return apiError(400, "REJECTED", outcome.reason);
    case "busy":
      return apiError(409, "BUSY", "That invitation is being processed right now. Try again in a moment.");
    default: {
      const run = await getRunDetail(id);
      return json({ ok: true, outcome, run });
    }
  }
});
