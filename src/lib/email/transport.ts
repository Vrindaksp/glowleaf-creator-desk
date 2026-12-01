// One place that decides HOW an email leaves the system.
//   sandbox  -> recorded only (scripted tests, the in-app reply harness, demos). Nothing leaves the building.
//   live     -> sent through the connected Google account with the Gmail API, to the real addresses in the roster.
//               (Addresses on RFC-reserved domains such as example.com can never receive mail, so those are recorded as
//                sandbox deliveries instead of generating bounces.)

import { randomUUID } from "node:crypto";
import { SENDER_DISPLAY_NAME, config } from "../config";
import { query, toNum } from "../db";
import { isReservedDomain } from "../format";
import { GmailNotConnectedError, getAccessToken } from "../google/connection";
import type { RunMode } from "../types";
import { gmailGetRfcMessageId, gmailSend } from "./gmail";
import { buildRawMessage, toBase64Url } from "./mime";

export interface OutboundEmail {
  to: string;
  subject: string;
  body: string;
  threadId?: string | null;
  /** RFC Message-ID of the previous message in the thread, for correct threading. */
  inReplyTo?: string | null;
}

export interface TransportResult {
  delivery: "sent" | "sandbox";
  from: string;
  providerMessageId: string | null;
  threadId: string | null;
  rfcMessageId: string | null;
  note?: string;
}

export class DailyLimitError extends Error {
  constructor(limit: number) {
    super(`Daily live-email limit reached (${limit} in the last 24 hours). Raise MAX_LIVE_EMAILS_PER_DAY or wait.`);
    this.name = "DailyLimitError";
  }
}

export const SANDBOX_SENDER = "outreach@sandbox.glowleaf.local";

export async function sendEmail(mode: RunMode, email: OutboundEmail): Promise<TransportResult> {
  if (mode === "sandbox") {
    return { delivery: "sandbox", from: SANDBOX_SENDER, providerMessageId: null, threadId: email.threadId ?? null, rfcMessageId: `<${randomUUID()}@sandbox.glowleaf.local>` };
  }

  const { accessToken, email: sender } = await getAccessToken(); // throws GmailNotConnectedError if not connected

  if (isReservedDomain(email.to)) {
    return {
      delivery: "sandbox",
      from: sender,
      providerMessageId: null,
      threadId: email.threadId ?? null,
      rfcMessageId: `<${randomUUID()}@sandbox.glowleaf.local>`,
      note: `${email.to} is on a reserved domain that cannot receive mail, so it was recorded instead of sent.`,
    };
  }

  const sentLast24h = await query<{ n: unknown }>(
    "select count(*) as n from messages where direction = 'outbound' and delivery = 'sent' and created_at > now() - interval '24 hours'",
  );
  if (toNum(sentLast24h[0]?.n ?? 0) >= config.maxLiveEmailsPerDay) throw new DailyLimitError(config.maxLiveEmailsPerDay);

  const raw = buildRawMessage({
    from: { name: SENDER_DISPLAY_NAME, email: sender },
    to: email.to,
    subject: email.subject,
    body: email.body,
    inReplyTo: email.inReplyTo ?? null,
    references: email.inReplyTo ?? null,
  });
  const sent = await gmailSend(accessToken, toBase64Url(raw), email.threadId ?? null);
  const rfc = await gmailGetRfcMessageId(accessToken, sent.id);
  return { delivery: "sent", from: sender, providerMessageId: sent.id, threadId: sent.threadId, rfcMessageId: rfc };
}

export { GmailNotConnectedError };
