import { apiError, handle, json } from "@/lib/http";
import { getRunDetail } from "@/lib/runs/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * The "Creator outreach summary": one line per invitation, e.g. `INV-001 | CONFIRMED | 12000`.
 * Plain text by default; ?format=json for a structured response. 202 while invitations are still open.
 */
export const GET = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const run = await getRunDetail(id);
  if (!run) return apiError(404, "RUN_NOT_FOUND", "No run with that id.");
  const wantsJson = new URL(req.url).searchParams.get("format") === "json";
  if (!run.summary.ready) {
    const open = run.total - (run.counts.CONFIRMED + run.counts.DECLINED + run.counts.NO_RESPONSE + run.counts.ESCALATED);
    return json({ ok: true, ready: false, message: `${open} invitation(s) still open. The summary is sent once every invitation is accounted for.`, counts: run.counts }, 202);
  }
  if (wantsJson) {
    return json({ ok: true, ready: true, subject: "Creator outreach summary", lines: run.summary.lines, text: run.summary.text, sentTo: run.summary.sentTo, status: run.status });
  }
  return new Response(run.summary.text, { status: 200, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
});
