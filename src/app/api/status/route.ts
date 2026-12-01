import { config } from "@/lib/config";
import { dbKind } from "@/lib/db";
import { maskEmail } from "@/lib/format";
import { getConnectionPublic } from "@/lib/google/connection";
import { oauthConfigured } from "@/lib/google/oauth";
import { handle, json } from "@/lib/http";
import { autoTick } from "@/lib/runs/auto";
import type { StatusDTO } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** What the UI needs to know on load. Works even with no database configured. */
export const GET = handle(async () => {
  const database = dbKind();
  let conn = { connected: false, email: null as string | null, canReadReplies: false, needsReconnect: false };
  if (database !== "unconfigured") {
    try {
      conn = await getConnectionPublic();
    } catch {
      /* database unreachable: report as not connected, keep the page alive */
    }
  }
  if (database !== "unconfigured") autoTick();
  const body: StatusDTO = {
    database,
    gmail: {
      configured: oauthConfigured(),
      connected: conn.connected,
      email: conn.email ? maskEmail(conn.email) : null,
      canReadReplies: conn.canReadReplies,
      needsReconnect: conn.needsReconnect,
    },
    gemini: { configured: Boolean(config.geminiApiKey), model: config.geminiModel },
    timers: { reminderAfterMinutes: config.reminderAfterMinutes, noResponseAfterMinutes: config.noResponseAfterMinutes },
    adminProtected: Boolean(config.adminToken),
  };
  return json(body);
});
