import { apiError, handle, json } from "@/lib/http";
import { getRunDetail, tickRun } from "@/lib/runs/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Advance a run: check Gmail for replies (live runs), send the one due reminder, close silent invitations as
 * NO_RESPONSE, and send the summary once everything is settled. The UI calls this on a timer; cron can too.
 * Body (optional): { "force": true } treats the reminder / no-response windows as elapsed — for tests and demos.
 */
export const POST = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const body = (await req.json().catch(() => ({}))) as { force?: unknown } | null;
  const report = await tickRun(id, { force: body?.force === true });
  if (!report) return apiError(404, "RUN_NOT_FOUND", "No run with that id.");
  return json({ ok: true, report, run: await getRunDetail(id) });
});
