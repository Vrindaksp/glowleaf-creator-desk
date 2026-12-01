import { apiError, handle, json } from "@/lib/http";
import { getRunDetail } from "@/lib/runs/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Every email the system sent (or received) for this run — subject, recipient, body, delivery. Handy for scripted checks. */
export const GET = handle(async (_req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const run = await getRunDetail(id);
  if (!run) return apiError(404, "RUN_NOT_FOUND", "No run with that id.");
  const emails = run.messages.map((m) => ({
    id: m.id,
    direction: m.direction,
    kind: m.kind,
    inviteId: m.inviteId,
    from: m.fromEmail,
    to: m.toEmail,
    subject: m.subject,
    body: m.body,
    delivery: m.delivery,
    createdAt: m.createdAt,
  }));
  return json({ ok: true, runId: run.id, mode: run.mode, count: emails.length, emails });
});
