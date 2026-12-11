// Orchestration: ties the pure rule engine to the database, Gemini and the email transport.
//
// Design rules:
//  * Decisions are made by negotiation/engine.ts (pure). This file only executes them.
//  * State is committed BEFORE emails are sent; a failed delivery is recorded and retried (same content), so a Gmail
//    hiccup can never change what the system decided, and never makes it send two different messages.
//  * Every operation on one invitation holds a short DB lock, so UI polling, cron and the harness can't race.
//  * The manager summary is sent exactly once per manager, guarded by a run-level lock + existence check.

import { config } from "../config";
import { draftEmail } from "../ai/draft";
import { interpretReply } from "../ai/interpret";
import type { DraftAction, DeclineReason } from "../ai/templates";
import { SUMMARY_SUBJECT, creatorSubject, escalationBody, escalationSubject } from "../ai/templates";
import { query, toNum } from "../db";
import { gmailGetMessage, gmailListMessageIds } from "../email/gmail";
import { stripQuotedReply } from "../email/reply-text";
import { SANDBOX_SENDER, sendEmail } from "../email/transport";
import { getAccessToken, getConnectionPublic } from "../google/connection";
import { decide, decideTimer, summaryLines } from "../negotiation/engine";
import type { Decision, NegotiationState } from "../negotiation/engine";
import { detectOptOut } from "../negotiation/heuristics";
import type { ParsedRoster } from "../roster/validate";
import type { Interpretation, InviteStatus, MessageKind, RunDTO, RunDetailDTO, RunMode } from "../types";
import { ALL_STATUSES, isFinalStatus } from "../types";
import type { InvitationRow, MessageRow, RunRow } from "./repo";
import { getInvitation, getRun, isUuid, logEvent, mapEvent, mapInvitation, mapMessage, recordMessage } from "./repo";

// ---------------------------------------------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------------------------------------------

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const nowIso = () => new Date().toISOString();
const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 300);

async function mapLimit<T, R>(items: T[], limit: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  });
  await Promise.all(workers);
  return out;
}

const PATCHABLE = new Set([
  "status", "current_offer", "final_fee", "counter_sent", "clarification_sent", "reminder_sent", "do_not_contact",
  "escalation_reason", "note", "thread_id", "last_rfc_id", "last_outbound_at", "last_error",
]);

async function patchInvitation(id: string, patch: Record<string, unknown>): Promise<void> {
  const keys = Object.keys(patch).filter((k) => PATCHABLE.has(k));
  if (keys.length === 0) return;
  const sets = keys.map((k, i) => `${k} = $${i + 2}`);
  await query(`update invitations set ${sets.join(", ")}, updated_at = now() where id = $1`, [id, ...keys.map((k) => patch[k])]);
}

async function acquire(invId: string, waitMs = 0): Promise<InvitationRow | null> {
  const deadline = Date.now() + waitMs;
  for (;;) {
    const rows = await query<InvitationRow>(
      "update invitations set locked_until = now() + interval '60 seconds' where id = $1 and (locked_until is null or locked_until < now()) returning *",
      [invId],
    );
    if (rows[0]) return rows[0];
    if (Date.now() >= deadline) return null;
    await sleep(250);
  }
}
const release = (invId: string) => query("update invitations set locked_until = null where id = $1", [invId]);

function negotiationState(inv: InvitationRow): NegotiationState {
  return {
    status: inv.status,
    standardFee: toNum(inv.standard_fee),
    maxFee: toNum(inv.max_fee),
    currentOffer: toNum(inv.current_offer),
    counterSent: inv.counter_sent,
    clarificationSent: inv.clarification_sent,
    reminderSent: inv.reminder_sent,
    doNotContact: inv.do_not_contact,
    deliverables: inv.deliverables,
    campaign: inv.campaign,
  };
}

function senderOf(run: RunRow): string {
  return run.sender_email || SANDBOX_SENDER;
}

async function suppress(email: string, reason: string): Promise<void> {
  await query("insert into suppressions (email, reason) values ($1, $2) on conflict do nothing", [email.toLowerCase(), reason]);
}

// ---------------------------------------------------------------------------------------------------------------
// sending
// ---------------------------------------------------------------------------------------------------------------

async function sendToCreator(run: RunRow, inv: InvitationRow, kind: MessageKind, body: string, source: string, draftNote?: string): Promise<boolean> {
  if (inv.do_not_contact) {
    await logEvent(run.id, inv.id, "SUPPRESSED", `Not sending ${kind}: creator asked not to be contacted.`);
    return false;
  }
  const subject = creatorSubject(inv.invite_id, inv.campaign);
  try {
    const res = await sendEmail(run.mode, { to: inv.creator_email, subject, body, threadId: inv.thread_id, inReplyTo: inv.last_rfc_id });
    await recordMessage({
      runId: run.id, invitationId: inv.id, direction: "outbound", kind, from: res.from, to: inv.creator_email, subject, body,
      delivery: res.delivery, providerMessageId: res.providerMessageId, rfcMessageId: res.rfcMessageId, threadId: res.threadId, source,
      error: res.note ?? draftNote ?? null,
    });
    const patch: Record<string, unknown> = { last_outbound_at: nowIso(), last_error: null };
    if (!inv.thread_id && res.threadId) patch.thread_id = res.threadId;
    if (res.rfcMessageId) patch.last_rfc_id = res.rfcMessageId;
    await patchInvitation(inv.id, patch);
    inv.thread_id = (patch.thread_id as string | undefined) ?? inv.thread_id;
    inv.last_rfc_id = (patch.last_rfc_id as string | undefined) ?? inv.last_rfc_id;
    return true;
  } catch (e) {
    const msg = errMsg(e);
    await recordMessage({ runId: run.id, invitationId: inv.id, direction: "outbound", kind, from: senderOf(run), to: inv.creator_email, subject, body, delivery: "failed", source, error: msg });
    await patchInvitation(inv.id, { last_error: msg });
    await logEvent(run.id, inv.id, "SEND_FAILED", `${kind} email could not be delivered: ${msg}. It will be retried.`);
    return false;
  }
}

async function sendToManager(run: RunRow, inv: InvitationRow | null, kind: MessageKind, to: string, subject: string, body: string): Promise<boolean> {
  try {
    const res = await sendEmail(run.mode, { to, subject, body });
    await recordMessage({
      runId: run.id, invitationId: inv?.id ?? null, direction: "outbound", kind, from: res.from, to, subject, body,
      delivery: res.delivery, providerMessageId: res.providerMessageId, rfcMessageId: res.rfcMessageId, threadId: res.threadId, source: "system", error: res.note ?? null,
    });
    return true;
  } catch (e) {
    const msg = errMsg(e);
    await recordMessage({ runId: run.id, invitationId: inv?.id ?? null, direction: "outbound", kind, from: senderOf(run), to, subject, body, delivery: "failed", source: "system", error: msg });
    await logEvent(run.id, inv?.id ?? null, "SEND_FAILED", `${kind} email to ${to} could not be delivered: ${msg}. It will be retried.`);
    return false;
  }
}

async function draftFor(inv: InvitationRow, action: DraftAction, fee: number | null, extra: { declineReason?: DeclineReason; lastReply?: string } = {}) {
  return draftEmail({
    action,
    creatorName: inv.creator_name,
    campaign: inv.campaign,
    deliverables: inv.deliverables,
    postDeadline: inv.post_deadline,
    fee,
    ...extra,
  });
}

async function draftAndSend(run: RunRow, inv: InvitationRow, kind: MessageKind, action: DraftAction, fee: number | null, extra: { declineReason?: DeclineReason; lastReply?: string } = {}): Promise<boolean> {
  const draft = await draftFor(inv, action, fee, extra);
  return sendToCreator(run, inv, kind, draft.body, draft.source, draft.note);
}

// ---------------------------------------------------------------------------------------------------------------
// run creation
// ---------------------------------------------------------------------------------------------------------------

export class RunCreationError extends Error {
  constructor(
    message: string,
    public readonly code: "GMAIL_NOT_CONNECTED" | "TOO_MANY",
  ) {
    super(message);
    this.name = "RunCreationError";
  }
}

export async function createRun(roster: ParsedRoster, opts: { mode: RunMode; sourceName?: string | null; baseUrl?: string | null }): Promise<RunDetailDTO> {
  if (roster.invitations.length > config.maxInvitationsPerRun) {
    throw new RunCreationError(`A run can contain at most ${config.maxInvitationsPerRun} invitations.`, "TOO_MANY");
  }
  let sender: string | null = null;
  if (opts.mode === "live") {
    const conn = await getConnectionPublic();
    if (!conn.connected || !conn.email) {
      throw new RunCreationError(conn.needsReconnect ? "Gmail access expired or was revoked, so no real emails can be sent. Reconnect the Google account, or run in Sandbox mode." : "Gmail isn't connected. Connect a Google account to send real emails, or run in Sandbox mode.", "GMAIL_NOT_CONNECTED");
    }
    sender = conn.email;
  }

  const runRows = await query<{ id: string }>(
    "insert into runs (mode, source_name, sender_email, base_url) values ($1, $2, $3, $4) returning id",
    [opts.mode, opts.sourceName ?? null, sender, opts.baseUrl ?? null],
  );
  const runId = runRows[0].id;

  // Optional cross-run suppression of creators who previously asked not to be contacted.
  const suppressed = new Set<string>();
  if (config.enforceGlobalSuppression) {
    const rows = await query<{ email: string }>("select email from suppressions");
    rows.forEach((r) => suppressed.add(r.email.toLowerCase()));
  }

  const values: string[] = [];
  const params: unknown[] = [];
  roster.invitations.forEach((inv, idx) => {
    const isSuppressed = suppressed.has(inv.creator.email.toLowerCase());
    const b = params.length;
    values.push(`($${b + 1}, $${b + 2}, $${b + 3}, $${b + 4}, $${b + 5}, $${b + 6}, $${b + 7}, $${b + 8}, $${b + 9}, $${b + 10}, $${b + 11}, $${b + 12}, $${b + 13}, $${b + 14}, $${b + 15}, $${b + 16})`);
    params.push(
      runId, idx, inv.inviteId, inv.creator.creatorId, inv.creator.name, inv.creator.email, inv.creator.niche, inv.campaign, inv.deliverables,
      inv.postDeadline, inv.managerEmail, inv.creator.standardFee, inv.creator.maxFee, inv.creator.standardFee,
      isSuppressed ? "DECLINED" : "PENDING", isSuppressed ? "Previously asked not to be contacted: not emailed." : null,
    );
  });
  await query(
    `insert into invitations (run_id, position, invite_id, creator_id, creator_name, creator_email, niche, campaign, deliverables,
        post_deadline, manager_email, standard_fee, max_fee, current_offer, status, note)
     values ${values.join(", ")}`,
    params,
  );
  // do_not_contact for pre-suppressed creators
  await query("update invitations set do_not_contact = true where run_id = $1 and status = 'DECLINED'", [runId]);
  await logEvent(runId, null, "RUN_CREATED", `${roster.invitations.length} invitation(s) loaded in ${opts.mode} mode.`);

  const run = (await getRun(runId))!;
  const pending = await query<InvitationRow>("select * from invitations where run_id = $1 and status = 'PENDING' order by position", [runId]);
  await mapLimit(pending, 5, (inv) => sendOffer(run, inv.id));
  await maybeFinalize(runId);
  return (await getRunDetail(runId))!;
}

/** Send (or re-send) the first email: the standard fee on file. */
async function sendOffer(run: RunRow, invId: string): Promise<void> {
  const inv = await acquire(invId, 0);
  if (!inv) return;
  try {
    if (inv.status !== "PENDING") return;
    const ok = await draftAndSend(run, inv, "OFFER", "OFFER", toNum(inv.current_offer));
    if (ok) {
      await patchInvitation(inv.id, { status: "AWAITING_REPLY" });
      await logEvent(run.id, inv.id, "OFFER_SENT", `Offer of ${toNum(inv.current_offer)} (standard fee) sent to ${inv.creator_email}.`);
    }
  } finally {
    await release(invId);
  }
}

// ---------------------------------------------------------------------------------------------------------------
// replies
// ---------------------------------------------------------------------------------------------------------------

export interface ReplyInput {
  body: string;
  from?: string | null;
  subject?: string | null;
  providerMessageId?: string | null;
  threadId?: string | null;
  rfcMessageId?: string | null;
  source: "harness" | "gmail";
  autoReply?: boolean;
}

export type ReplyOutcome =
  | { kind: "processed"; decision: Decision["type"]; status: InviteStatus; interpretation: Interpretation | null }
  | { kind: "late"; status: InviteStatus }
  | { kind: "duplicate" }
  | { kind: "busy" }
  | { kind: "not_found"; reason: string }
  | { kind: "rejected"; reason: string };

async function resolveInvitation(runId: string, ref: string): Promise<InvitationRow | null> {
  if (isUuid(ref)) {
    const byId = await getInvitation(ref);
    if (byId && byId.run_id === runId) return byId;
  }
  const rows = await query<InvitationRow>("select * from invitations where run_id = $1 and lower(invite_id) = lower($2)", [runId, ref]);
  return rows[0] ?? null;
}

export async function processReply(runId: string, inviteRef: string, input: ReplyInput): Promise<ReplyOutcome> {
  const run = await getRun(runId);
  if (!run) return { kind: "not_found", reason: "Run not found." };
  const found = await resolveInvitation(runId, inviteRef);
  if (!found) return { kind: "not_found", reason: `No invitation "${inviteRef}" in this run.` };
  const text = input.body.trim();
  if (!text) return { kind: "rejected", reason: "The reply is empty." };

  const inv = await acquire(found.id, input.source === "harness" ? 10_000 : 0);
  if (!inv) return { kind: "busy" };

  try {
    if (inv.status === "PENDING") return { kind: "rejected", reason: "The first email hasn't been delivered yet, so there is nothing to reply to." };

    const inboundId = await recordMessage({
      runId, invitationId: inv.id, direction: "inbound", kind: "REPLY", from: input.from || inv.creator_email, to: senderOf(run),
      subject: input.subject || `Re: ${creatorSubject(inv.invite_id, inv.campaign)}`, body: text.slice(0, 8000), delivery: "received",
      providerMessageId: input.providerMessageId ?? (input.source === "harness" ? `harness-${crypto.randomUUID()}` : null),
      threadId: input.threadId ?? inv.thread_id, rfcMessageId: input.rfcMessageId ?? null, source: input.source,
    });
    if (!inboundId) return { kind: "duplicate" };

    if (input.rfcMessageId) await patchInvitation(inv.id, { last_rfc_id: input.rfcMessageId });

    // Replies after the invitation is already settled never trigger an email (NO_RESPONSE = "not contacted again").
    if (isFinalStatus(inv.status) || inv.do_not_contact) {
      let note = `Reply received after the invitation was already ${inv.status}; no action taken.`;
      if (!inv.do_not_contact && detectOptOut(text)) {
        await patchInvitation(inv.id, { do_not_contact: true });
        await suppress(inv.creator_email, "Asked not to be contacted again");
        note += " Creator asked not to be contacted again: recorded.";
      }
      await logEvent(runId, inv.id, "LATE_REPLY", note);
      return { kind: "late", status: inv.status };
    }

    if (input.autoReply) {
      await logEvent(runId, inv.id, "AUTO_REPLY", "Automatic reply ignored; still waiting for a real answer.");
      return { kind: "processed", decision: "IGNORE", status: inv.status, interpretation: null };
    }

    // 1. Interpret (Gemini → rule-based fallback → deterministic cross-checks)
    const last = await query<MessageRow>(
      "select kind, body from messages where invitation_id = $1 and direction = 'outbound' and delivery <> 'failed' order by created_at desc limit 1",
      [inv.id],
    );
    const result = await interpretReply({
      creatorName: inv.creator_name, campaign: inv.campaign, deliverables: inv.deliverables, postDeadline: inv.post_deadline,
      currentOffer: toNum(inv.current_offer), lastOutboundKind: last[0]?.kind ?? null, lastOutboundBody: last[0]?.body ?? null, reply: text,
    });
    await query("update messages set interpretation = $1::jsonb, source = $2 where id = $3", [JSON.stringify(result.interpretation), `${input.source}+${result.source}`, inboundId]);
    if (result.notes.length) await logEvent(runId, inv.id, "INTERPRETATION_NOTE", result.notes.join(" "));

    // 2. Decide (pure rules)  3. Execute
    const decision = decide(negotiationState(inv), result.interpretation);
    await execute(run, inv, decision, text);
    const after = await getInvitation(inv.id);
    return { kind: "processed", decision: decision.type, status: after?.status ?? inv.status, interpretation: result.interpretation };
  } finally {
    await release(found.id);
    await maybeFinalize(runId).catch(() => undefined);
  }
}

async function execute(run: RunRow, inv: InvitationRow, d: Decision, replyText: string): Promise<void> {
  const max = toNum(inv.max_fee);
  switch (d.type) {
    case "IGNORE":
      await logEvent(run.id, inv.id, "IGNORED", d.reason);
      return;

    case "OPT_OUT":
      // Stop immediately: no acknowledgement email, nothing further, ever.
      await patchInvitation(inv.id, { status: "DECLINED", do_not_contact: true, note: "Asked not to be contacted again. No further emails." });
      await suppress(inv.creator_email, "Asked not to be contacted again");
      await logEvent(run.id, inv.id, "OPT_OUT", "Creator asked not to be emailed again. Marked DECLINED; no further contact.");
      return;

    case "CONFIRM": {
      if (d.fee > max) throw new Error(`Refusing to confirm ${d.fee}: above the approved maximum of ${max}.`); // invariant
      await patchInvitation(inv.id, { status: "CONFIRMED", final_fee: d.fee, current_offer: d.fee, note: null });
      await logEvent(run.id, inv.id, "CONFIRMED", `Creator clearly agreed to ${d.fee}. Deal confirmed.`);
      await draftAndSend(run, inv, "CONFIRMATION", "CONFIRMATION", d.fee, { lastReply: replyText });
      return;
    }

    case "COUNTER_MAX":
      await patchInvitation(inv.id, { counter_sent: true, current_offer: d.fee });
      await logEvent(run.id, inv.id, "COUNTER", `Ask is above the approved maximum. Countering once with the maximum (${d.fee}).`);
      await draftAndSend(run, inv, "COUNTER", "COUNTER", d.fee, { lastReply: replyText });
      return;

    case "DECLINE": {
      const note = d.reason === "creator_declined" ? "Creator declined." : d.reason === "above_max_after_counter" ? "Still asking above the approved maximum after the one counter." : "Reply still unclear after one clarification: treated as a no.";
      await patchInvitation(inv.id, { status: "DECLINED", note });
      await logEvent(run.id, inv.id, "DECLINED", note);
      await draftAndSend(run, inv, "POLITE_NO", "POLITE_NO", d.reason === "above_max_after_counter" ? max : null, { declineReason: d.reason, lastReply: replyText });
      return;
    }

    case "CLARIFY":
      await patchInvitation(inv.id, { clarification_sent: true });
      await logEvent(run.id, inv.id, "CLARIFICATION", "Reply unclear. Asking once for clarification.");
      await draftAndSend(run, inv, "CLARIFICATION", "CLARIFICATION", toNum(inv.current_offer), { lastReply: replyText });
      return;

    case "ESCALATE": {
      await patchInvitation(inv.id, { status: "ESCALATED", escalation_reason: d.detail, note: null });
      await logEvent(run.id, inv.id, "ESCALATED", `Needs the brand manager: ${d.detail}. Neither agreed nor declined.`);
      const body = escalationBody({
        inviteId: inv.invite_id, creatorName: inv.creator_name, creatorEmail: inv.creator_email, niche: inv.niche, campaign: inv.campaign,
        deliverables: inv.deliverables, postDeadline: inv.post_deadline, standardFee: toNum(inv.standard_fee), maxFee: max, topics: d.detail,
        creatorMessage: replyText, dashboardUrl: run.base_url ? `${run.base_url}/?run=${run.id}` : undefined,
      });
      await sendToManager(run, inv, "ESCALATION", inv.manager_email, escalationSubject(inv.invite_id), body);
      await draftAndSend(run, inv, "HOLDING", "HOLDING", null, { lastReply: replyText });
      return;
    }
  }
}

// ---------------------------------------------------------------------------------------------------------------
// timers, polling, retries, finalisation
// ---------------------------------------------------------------------------------------------------------------

export interface TickReport {
  polled: number;
  repliesProcessed: number;
  offersRetried: number;
  reminders: number;
  expired: number;
  deliveriesRetried: number;
  completed: boolean;
  skippedPolling?: string;
}

/**
 * Which invitation (if any) does an incoming email reply to? Strict on purpose: it must be from that creator AND either in
 * the same Gmail thread as our email, or its In-Reply-To/References must point at an email we sent. A look-alike [INV-001]
 * subject from some other system is not a reply.
 */
export function pickReplyTarget<T extends { id: string; creator_email: string; thread_id: string | null }>(
  awaiting: T[],
  m: { from: string; threadId: string; inReplyTo: string | null; references: string | null },
  invByRfc: Map<string, string>,
): T | undefined {
  const refs = [m.inReplyTo, ...(m.references ?? "").split(/\s+/)].filter((x): x is string => Boolean(x));
  const candidates = awaiting.filter((i) => i.creator_email.toLowerCase() === m.from.toLowerCase());
  return candidates.find((i) => i.thread_id && i.thread_id === m.threadId) ?? candidates.find((i) => refs.some((r) => invByRfc.get(r) === i.id));
}

async function pollInbox(run: RunRow, report: TickReport): Promise<void> {
  if (run.mode !== "live") return;
  const conn = await getConnectionPublic();
  if (!conn.connected) return void (report.skippedPolling = "Gmail not connected");
  if (!conn.canReadReplies) return void (report.skippedPolling = "Gmail read permission not granted: replies can't be read automatically");

  const awaiting = await query<InvitationRow>("select * from invitations where run_id = $1 and status = 'AWAITING_REPLY' and do_not_contact = false", [run.id]);
  if (awaiting.length === 0) return;

  const { accessToken } = await getAccessToken();
  const addresses = [...new Set(awaiting.map((i) => i.creator_email.toLowerCase()))];
  const ids = await gmailListMessageIds(accessToken, `from:(${addresses.join(" OR ")}) newer_than:30d`, 100);
  if (ids.length === 0) return;

  const known = await query<{ provider_message_id: string }>(
    "select provider_message_id from messages where provider_message_id in (select jsonb_array_elements_text($1::jsonb))",
    [JSON.stringify(ids.map((m) => m.id))],
  );
  const seen = new Set(known.map((k) => k.provider_message_id));
  const fresh = ids.filter((m) => !seen.has(m.id));
  report.polled = fresh.length;

  const msgs = (await mapLimit(fresh, 4, (m) => gmailGetMessage(accessToken, m.id).catch(() => null))).filter((m): m is NonNullable<typeof m> => m !== null);
  msgs.sort((a, b) => a.internalDate - b.internalDate);

  // Only treat a message as a reply to US when it is in one of our threads, or its In-Reply-To/References points at an
  // email we sent. A matching [INV-xxx] tag in the subject is NOT enough: other systems use the same IDs.
  const ours = await query<{ invitation_id: string; rfc_message_id: string }>(
    "select invitation_id, rfc_message_id from messages where run_id = $1 and direction = 'outbound' and rfc_message_id is not null",
    [run.id],
  );
  const invByRfc = new Map(ours.map((o) => [o.rfc_message_id, o.invitation_id] as const));

  for (const m of msgs) {
    // Mail we sent ourselves is already recorded (and excluded via `seen`). A message from our own address that is NOT one of
    // those is a genuine reply from a creator who happens to be the sending mailbox (e.g. a tester using one address for both).
    // It still has to match the creator and thread/In-Reply-To below, so nothing else can slip through.
    const target = pickReplyTarget(awaiting, m, invByRfc);
    if (!target) continue;
    const body = stripQuotedReply(m.text) || m.text.trim();
    if (!body) continue;
    const out = await processReply(run.id, target.id, {
      body, from: m.from, subject: m.subject, providerMessageId: m.id, threadId: m.threadId, rfcMessageId: m.rfcMessageId, source: "gmail", autoReply: m.autoSubmitted,
    });
    if (out.kind === "processed" || out.kind === "late") report.repliesProcessed++;
  }
}

async function retryFailedDeliveries(run: RunRow, report: TickReport): Promise<void> {
  const failed = await query<MessageRow>(
    "select * from messages where run_id = $1 and direction = 'outbound' and delivery = 'failed' and retries < 3 order by created_at limit 20",
    [run.id],
  );
  for (const m of failed) {
    if (!m.to_email) continue;
    let inv: InvitationRow | null = null;
    if (m.invitation_id) {
      inv = await getInvitation(m.invitation_id);
      if (inv?.do_not_contact && m.kind !== "ESCALATION") {
        await query("update messages set retries = 3, error = 'Cancelled: creator asked not to be contacted' where id = $1", [m.id]);
        continue;
      }
    }
    try {
      const res = await sendEmail(run.mode, { to: m.to_email, subject: m.subject, body: m.body, threadId: inv?.thread_id ?? null, inReplyTo: inv?.last_rfc_id ?? null });
      await query(
        "update messages set delivery = $1, provider_message_id = $2, rfc_message_id = $3, thread_id = $4, error = $5, from_email = $6, retries = retries + 1, created_at = now() where id = $7",
        [res.delivery, res.providerMessageId, res.rfcMessageId, res.threadId, res.note ?? null, res.from, m.id],
      );
      report.deliveriesRetried++;
      if (inv) {
        const patch: Record<string, unknown> = { last_error: null };
        if (m.direction === "outbound" && ["OFFER", "COUNTER", "CLARIFICATION", "REMINDER"].includes(m.kind)) patch.last_outbound_at = nowIso();
        if (!inv.thread_id && res.threadId) patch.thread_id = res.threadId;
        if (res.rfcMessageId) patch.last_rfc_id = res.rfcMessageId;
        if (m.kind === "OFFER" && inv.status === "PENDING") patch.status = "AWAITING_REPLY";
        await patchInvitation(inv.id, patch);
      }
    } catch (e) {
      await query("update messages set retries = retries + 1, error = $1 where id = $2", [errMsg(e), m.id]);
    }
  }
}

async function processTimers(run: RunRow, force: boolean, report: TickReport): Promise<void> {
  const awaiting = await query<InvitationRow>("select * from invitations where run_id = $1 and status = 'AWAITING_REPLY' order by position", [run.id]);
  const limits = { reminderAfterMinutes: config.reminderAfterMinutes, noResponseAfterMinutes: config.noResponseAfterMinutes };
  for (const row of awaiting) {
    const lastMs = row.last_outbound_at ? new Date(String(row.last_outbound_at)).getTime() : Date.now();
    const minutes = (Date.now() - lastMs) / 60000;
    if (decideTimer({ status: row.status, reminderSent: row.reminder_sent, doNotContact: row.do_not_contact }, minutes, limits, force) === "WAIT") continue;

    const inv = await acquire(row.id, 0);
    if (!inv) continue;
    try {
      // Re-check under the lock (a reply may have arrived a moment ago).
      const lastMs2 = inv.last_outbound_at ? new Date(String(inv.last_outbound_at)).getTime() : Date.now();
      const action = decideTimer({ status: inv.status, reminderSent: inv.reminder_sent, doNotContact: inv.do_not_contact }, (Date.now() - lastMs2) / 60000, limits, force);
      if (action === "REMIND") {
        await patchInvitation(inv.id, { reminder_sent: true });
        await logEvent(run.id, inv.id, "REMINDER", "No reply yet: sending the one and only reminder.");
        await draftAndSend(run, inv, "REMINDER", "REMINDER", toNum(inv.current_offer));
        report.reminders++;
      } else if (action === "EXPIRE") {
        await patchInvitation(inv.id, { status: "NO_RESPONSE", note: "No reply after one reminder. Not contacted again." });
        await logEvent(run.id, inv.id, "NO_RESPONSE", "Still no reply after the reminder. Marked NO_RESPONSE; not contacted again.");
        report.expired++;
      }
    } finally {
      await release(row.id);
    }
  }
}

export async function tickRun(runId: string, opts: { force?: boolean } = {}): Promise<TickReport | null> {
  const run = await getRun(runId);
  if (!run) return null;
  const report: TickReport = { polled: 0, repliesProcessed: 0, offersRetried: 0, reminders: 0, expired: 0, deliveriesRetried: 0, completed: run.status === "COMPLETED" };
  if (run.status === "COMPLETED") return report;

  try {
    const pending = await query<InvitationRow>("select * from invitations where run_id = $1 and status = 'PENDING' and do_not_contact = false", [runId]);
    // Only re-send an offer when no delivery retry is already queued for it (retryFailedDeliveries handles those).
    const queued = new Set((await query<{ invitation_id: string }>("select invitation_id from messages where run_id = $1 and kind = 'OFFER' and delivery = 'failed' and retries < 3", [runId])).map((r) => r.invitation_id));
    const toSend = pending.filter((p) => !queued.has(p.id));
    await mapLimit(toSend, 5, (p) => sendOffer(run, p.id));
    report.offersRetried = toSend.length;
  } catch (e) {
    await logEvent(runId, null, "TICK_ERROR", `Offer retry failed: ${errMsg(e)}`).catch(() => undefined);
  }
  try {
    await pollInbox(run, report);
  } catch (e) {
    await logEvent(runId, null, "POLL_ERROR", `Couldn't check Gmail for replies: ${errMsg(e)}`).catch(() => undefined);
  }
  try {
    await retryFailedDeliveries(run, report);
  } catch (e) {
    await logEvent(runId, null, "TICK_ERROR", `Delivery retry failed: ${errMsg(e)}`).catch(() => undefined);
  }
  try {
    await processTimers(run, Boolean(opts.force), report);
  } catch (e) {
    await logEvent(runId, null, "TICK_ERROR", `Timer processing failed: ${errMsg(e)}`).catch(() => undefined);
  }
  report.completed = await maybeFinalize(runId).catch(() => false);
  return report;
}

export async function tickAllActive(): Promise<{ runs: number; reports: Record<string, TickReport | null> }> {
  const rows = await query<{ id: string }>("select id from runs where status = 'ACTIVE' order by created_at desc limit 25");
  const reports: Record<string, TickReport | null> = {};
  for (const r of rows) reports[r.id] = await tickRun(r.id).catch(() => null);
  return { runs: rows.length, reports };
}

/**
 * When every invitation is settled (CONFIRMED / DECLINED / NO_RESPONSE / ESCALATED), email each brand manager ONE
 * "Creator outreach summary". Returns true when the run is complete.
 */
export async function maybeFinalize(runId: string): Promise<boolean> {
  const run = await getRun(runId);
  if (!run) return false;
  if (run.status === "COMPLETED") return true;

  const invs = await query<InvitationRow>("select * from invitations where run_id = $1 order by position", [runId]);
  if (invs.length === 0 || invs.some((i) => !isFinalStatus(i.status))) return false;

  const claimed = await query<{ id: string }>(
    "update runs set finalizing_until = now() + interval '45 seconds' where id = $1 and status = 'ACTIVE' and (finalizing_until is null or finalizing_until < now()) returning id",
    [runId],
  );
  if (claimed.length === 0) return false;

  try {
    const groups = new Map<string, InvitationRow[]>();
    for (const i of invs) {
      const k = i.manager_email.toLowerCase();
      groups.set(k, [...(groups.get(k) ?? []), i]);
    }
    for (const [manager, rows] of groups) {
      const existing = await query<{ n: unknown }>("select count(*) as n from messages where run_id = $1 and kind = 'SUMMARY' and lower(to_email) = $2", [runId, manager]);
      if (toNum(existing[0]?.n ?? 0) > 0) continue; // already sent (or queued for retry)
      const body = summaryLines(rows.map((r) => ({ inviteId: r.invite_id, status: r.status, finalFee: r.final_fee === null ? null : toNum(r.final_fee) }))).join("\n");
      await sendToManager(run, null, "SUMMARY", rows[0].manager_email, SUMMARY_SUBJECT, body);
    }
    const sent = await query<{ to_email: string }>("select to_email from messages where run_id = $1 and kind = 'SUMMARY' and delivery in ('sent','sandbox')", [runId]);
    const sentTo = new Set(sent.map((s) => s.to_email.toLowerCase()));
    if ([...groups.keys()].every((m) => sentTo.has(m))) {
      await query("update runs set status = 'COMPLETED', completed_at = now(), summary_sent_at = now() where id = $1 and status = 'ACTIVE'", [runId]);
      await logEvent(runId, null, "SUMMARY_SENT", `Creator outreach summary sent to ${[...groups.values()].map((g) => g[0].manager_email).join(", ")}.`);
      return true;
    }
    return false;
  } finally {
    await query("update runs set finalizing_until = null where id = $1", [runId]);
  }
}

// ---------------------------------------------------------------------------------------------------------------
// read models
// ---------------------------------------------------------------------------------------------------------------

function emptyCounts(): Record<InviteStatus, number> {
  return Object.fromEntries(ALL_STATUSES.map((s) => [s, 0])) as Record<InviteStatus, number>;
}

function toRunDTO(r: RunRow, counts: Record<InviteStatus, number>): RunDTO {
  const iso = (v: unknown) => (v ? (v instanceof Date ? v.toISOString() : new Date(String(v)).toISOString()) : null);
  return {
    id: r.id, mode: r.mode, status: r.status, sourceName: r.source_name, senderEmail: r.sender_email,
    createdAt: iso(r.created_at)!, completedAt: iso(r.completed_at), summarySentAt: iso(r.summary_sent_at),
    total: Object.values(counts).reduce((a, b) => a + b, 0), counts,
  };
}

export async function getRunDetail(runId: string): Promise<RunDetailDTO | null> {
  const run = await getRun(runId);
  if (!run) return null;
  const [invRows, msgRows, evRows] = await Promise.all([
    query<InvitationRow>("select * from invitations where run_id = $1 order by position", [runId]),
    query<MessageRow>(
      "select m.*, i.invite_id from messages m left join invitations i on i.id = m.invitation_id where m.run_id = $1 order by m.created_at, m.id",
      [runId],
    ),
    query<{ id: unknown; invitation_id: string | null; invite_id: string | null; type: string; detail: string; created_at: unknown }>(
      "select e.id, e.invitation_id, i.invite_id, e.type, e.detail, e.created_at from events e left join invitations i on i.id = e.invitation_id where e.run_id = $1 order by e.id",
      [runId],
    ),
  ]);
  const invitations = invRows.map(mapInvitation);
  const counts = emptyCounts();
  invitations.forEach((i) => counts[i.status]++);
  const ready = invitations.length > 0 && invitations.every((i) => isFinalStatus(i.status));
  const lines = summaryLines(invitations.map((i) => ({ inviteId: i.inviteId, status: i.status, finalFee: i.finalFee })));
  const sentTo = [...new Set(msgRows.filter((m) => m.kind === "SUMMARY" && (m.delivery === "sent" || m.delivery === "sandbox")).map((m) => m.to_email ?? ""))].filter(Boolean);
  return {
    ...toRunDTO(run, counts),
    invitations,
    messages: msgRows.map(mapMessage),
    events: evRows.map(mapEvent),
    summary: { ready, lines: ready ? lines : [], text: ready ? lines.join("\n") : "", sentTo },
    timers: { reminderAfterMinutes: config.reminderAfterMinutes, noResponseAfterMinutes: config.noResponseAfterMinutes },
  };
}

export async function listRunSummaries(ids: string[]): Promise<RunDTO[]> {
  const valid = ids.filter(isUuid).slice(0, 20);
  if (valid.length === 0) return [];
  const rows = await query<RunRow & { inv_status: InviteStatus | null; n: unknown }>(
    `select r.*, i.status as inv_status, count(i.id) as n
       from runs r left join invitations i on i.run_id = r.id
      where r.id in (select jsonb_array_elements_text($1::jsonb)::uuid)
      group by r.id, i.status`,
    [JSON.stringify(valid)],
  );
  const byRun = new Map<string, { run: RunRow; counts: Record<InviteStatus, number> }>();
  for (const r of rows) {
    const entry = byRun.get(r.id) ?? { run: r, counts: emptyCounts() };
    if (r.inv_status) entry.counts[r.inv_status] += toNum(r.n);
    byRun.set(r.id, entry);
  }
  return [...byRun.values()].map((e) => toRunDTO(e.run, e.counts)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
