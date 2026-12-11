import { getConnectionPublic } from "@/lib/google/connection";
import { apiError, getOrigin, handle, json, readRosterRequest, validationResponse } from "@/lib/http";
import { createRun, listRunSummaries } from "@/lib/runs/service";
import type { RunMode } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Validate the roster, then start a run: one offer email per invitation at the creator's standard fee.
 * Invalid roster -> 422 with a clear list of problems, and ZERO emails are sent.
 */
export const POST = handle(async (req: Request) => {
  const parsed = await readRosterRequest(req);
  if (!parsed.ok) return parsed.response;
  const v = parsed.validation;
  if (!v.ok || !v.roster) return validationResponse(v);

  // Mode: explicit live/sandbox, or "auto" (default) = live when a Gmail account is connected, else sandbox.
  const requested = (parsed.mode ?? "auto").toLowerCase();
  if (!["auto", "live", "sandbox"].includes(requested)) {
    return apiError(400, "BAD_MODE", 'mode must be "live", "sandbox" or "auto".', { emailsSent: 0 });
  }
  let mode: RunMode;
  let modeNote: string | undefined;
  let warning: string | undefined;
  if (requested === "auto") {
    const conn = await getConnectionPublic();
    mode = conn.connected ? "live" : "sandbox";
    if (mode === "sandbox") {
      modeNote = conn.needsReconnect
        ? "Gmail access EXPIRED (Google limits test-mode apps to 7 days), so this run is a sandbox: NO real emails were sent. Reconnect Gmail to send real emails."
        : "Gmail is not connected, so this run is a sandbox: emails are recorded, not delivered.";
      if (conn.needsReconnect) warning = "GMAIL_RECONNECT_REQUIRED";
    }
  } else {
    mode = requested as RunMode;
  }

  const run = await createRun(v.roster, { mode, sourceName: parsed.sourceName, baseUrl: getOrigin(req) });
  const delivered = run.messages.filter((m) => m.direction === "outbound" && m.delivery === "sent").length;
  const recorded = run.messages.filter((m) => m.direction === "outbound" && m.delivery === "sandbox").length;
  return json({ ok: true, mode, modeNote, warning, warnings: v.warnings, emailsSent: delivered, emailsRecordedOnly: recorded, run }, 201);
});

/** "My runs": the browser remembers its own run IDs and asks for just those. There is deliberately no global listing. */
export const GET = handle(async (req: Request) => {
  const ids = (new URL(req.url).searchParams.get("ids") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return json({ ok: true, runs: await listRunSummaries(ids) });
});
