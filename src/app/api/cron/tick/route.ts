import { apiError, cronAllowed, handle, json } from "@/lib/http";
import { tickAllActive } from "@/lib/runs/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Background heartbeat: processes every active run (Gmail replies, reminders, no-response, summaries).
 * Vercel Cron calls this daily as a safety net (Hobby plan limit); for tighter timing point any free pinger
 * (e.g. cron-job.org) at it every few minutes. If CRON_SECRET is set it must be sent as `Authorization: Bearer <secret>`.
 */
const run = handle(async (req: Request) => {
  if (!cronAllowed(req)) return apiError(401, "UNAUTHORIZED", "Missing or wrong cron secret.");
  return json({ ok: true, ...(await tickAllActive()) });
});

export const GET = run;
export const POST = run;
