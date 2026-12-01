import { apiError, handle, json, readRosterRequest, validationResponse } from "@/lib/http";
import type { ValidationResultDTO } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Pre-flight validation only. Reads the roster, reports every problem, and sends NOTHING.
 * Needs no database and no Gmail connection, so it works in any environment.
 */
export const POST = handle(async (req: Request) => {
  const parsed = await readRosterRequest(req);
  if (!parsed.ok) return parsed.response;
  const v = parsed.validation;
  if (!v.ok) return validationResponse(v);
  const body: ValidationResultDTO & { ok: true } = {
    ok: true,
    errors: [],
    warnings: v.warnings,
    preview: v.preview,
    counts: v.counts,
    emailsSent: 0,
  };
  return json(body);
});

export const GET = handle(async () => apiError(405, "METHOD_NOT_ALLOWED", "Use POST with the roster file."));
