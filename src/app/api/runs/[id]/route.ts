import { apiError, handle, json } from "@/lib/http";
import { autoTick } from "@/lib/runs/auto";
import { getRunDetail } from "@/lib/runs/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = handle(async (_req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  autoTick();
  const run = await getRunDetail(id);
  if (!run) return apiError(404, "RUN_NOT_FOUND", "No run with that id.");
  return json({ ok: true, run });
});
