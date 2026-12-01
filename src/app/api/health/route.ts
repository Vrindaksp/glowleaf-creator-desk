import { config } from "@/lib/config";
import { dbKind, ensureSchema } from "@/lib/db";
import { handle, json } from "@/lib/http";
import { autoTick } from "@/lib/runs/auto";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Liveness + a map of the API for scripted testing. Never requires login. */
export const GET = handle(async () => {
  const database = dbKind();
  let databaseReady = false;
  if (database !== "unconfigured") {
    try {
      await ensureSchema();
      databaseReady = true;
    } catch {
      databaseReady = false;
    }
  }
  if (databaseReady) autoTick();
  return json({
    ok: true,
    service: "glowleaf-creator-outreach",
    database: { kind: database, ready: databaseReady },
    gemini: { configured: Boolean(config.geminiApiKey) },
    endpoints: {
      "POST /api/validate": "Pre-flight check of a roster. multipart `file` (.xlsx) | raw .xlsx bytes | JSON {creators, invitations}. Never sends email.",
      "POST /api/runs": "Validate + start a run (sends the offers). Same input formats, optional `mode`: live | sandbox | auto. 422 with errors[] and zero emails when invalid.",
      "GET /api/runs/{id}": "Full state: invitations, every email (subject/body/delivery), events, summary.",
      "GET /api/runs/{id}/emails": "Every email the system sent or received for the run.",
      "GET /api/runs/{id}/summary": "The 'Creator outreach summary' text (add ?format=json for JSON).",
      "POST /api/runs/{id}/replies": "Test harness: inject a creator reply. JSON {inviteId, body}.",
      "POST /api/runs/{id}/tick": "Advance the run: poll Gmail, send due reminders, close silent invitations. JSON {force: true} treats timers as elapsed.",
    },
  });
});
