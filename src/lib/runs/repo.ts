// Row types, mappers and small persistence helpers for runs / invitations / messages / events.

import { query, queryOne, toIso, toIsoOrNull, toNum, toNumOrNull } from "../db";
import type {
  EventDTO,
  Interpretation,
  InvitationDTO,
  InviteStatus,
  MessageDTO,
  MessageKind,
  RunMode,
  RunStatus,
} from "../types";

export interface RunRow {
  id: string;
  mode: RunMode;
  status: RunStatus;
  source_name: string | null;
  sender_email: string | null;
  base_url: string | null;
  created_at: unknown;
  completed_at: unknown;
  summary_sent_at: unknown;
  finalizing_until: unknown;
}

export interface InvitationRow {
  id: string;
  run_id: string;
  position: number;
  invite_id: string;
  creator_id: string;
  creator_name: string;
  creator_email: string;
  niche: string | null;
  campaign: string;
  deliverables: string;
  post_deadline: string;
  manager_email: string;
  standard_fee: unknown;
  max_fee: unknown;
  status: InviteStatus;
  current_offer: unknown;
  final_fee: unknown;
  counter_sent: boolean;
  clarification_sent: boolean;
  reminder_sent: boolean;
  do_not_contact: boolean;
  escalation_reason: string | null;
  note: string | null;
  thread_id: string | null;
  last_rfc_id: string | null;
  last_outbound_at: unknown;
  last_error: string | null;
  updated_at: unknown;
}

export interface MessageRow {
  id: string;
  run_id: string;
  invitation_id: string | null;
  invite_id?: string | null;
  direction: "outbound" | "inbound";
  kind: MessageKind;
  from_email: string | null;
  to_email: string | null;
  subject: string;
  body: string;
  delivery: "sent" | "sandbox" | "failed" | "received";
  provider_message_id: string | null;
  rfc_message_id: string | null;
  thread_id: string | null;
  interpretation: Interpretation | string | null;
  source: string | null;
  error: string | null;
  retries: number;
  created_at: unknown;
}

export const isUuid = (s: string): boolean => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);

export function mapInvitation(r: InvitationRow): InvitationDTO {
  return {
    id: r.id,
    runId: r.run_id,
    position: toNum(r.position),
    inviteId: r.invite_id,
    creatorId: r.creator_id,
    creatorName: r.creator_name,
    creatorEmail: r.creator_email,
    niche: r.niche,
    campaign: r.campaign,
    deliverables: r.deliverables,
    postDeadline: r.post_deadline,
    managerEmail: r.manager_email,
    standardFee: toNum(r.standard_fee),
    maxFee: toNum(r.max_fee),
    status: r.status,
    currentOffer: toNum(r.current_offer),
    finalFee: toNumOrNull(r.final_fee),
    counterSent: r.counter_sent,
    clarificationSent: r.clarification_sent,
    reminderSent: r.reminder_sent,
    doNotContact: r.do_not_contact,
    escalationReason: r.escalation_reason,
    note: r.note,
    lastOutboundAt: toIsoOrNull(r.last_outbound_at),
    lastError: r.last_error,
    updatedAt: toIso(r.updated_at),
  };
}

export function mapMessage(r: MessageRow): MessageDTO {
  let interp: Interpretation | null = null;
  if (r.interpretation) {
    try {
      interp = typeof r.interpretation === "string" ? (JSON.parse(r.interpretation) as Interpretation) : r.interpretation;
    } catch {
      interp = null;
    }
  }
  return {
    id: r.id,
    invitationId: r.invitation_id,
    inviteId: r.invite_id ?? null,
    direction: r.direction,
    kind: r.kind,
    fromEmail: r.from_email,
    toEmail: r.to_email,
    subject: r.subject,
    body: r.body,
    delivery: r.delivery,
    source: r.source,
    interpretation: interp,
    error: r.error,
    createdAt: toIso(r.created_at),
  };
}

export function mapEvent(r: { id: unknown; invitation_id: string | null; invite_id: string | null; type: string; detail: string; created_at: unknown }): EventDTO {
  return { id: toNum(r.id), invitationId: r.invitation_id, inviteId: r.invite_id, type: r.type, detail: r.detail, createdAt: toIso(r.created_at) };
}

export async function getRun(runId: string): Promise<RunRow | null> {
  if (!isUuid(runId)) return null;
  return queryOne<RunRow>("select * from runs where id = $1", [runId]);
}

export async function getInvitation(id: string): Promise<InvitationRow | null> {
  if (!isUuid(id)) return null;
  return queryOne<InvitationRow>("select * from invitations where id = $1", [id]);
}

export async function logEvent(runId: string, invitationId: string | null, type: string, detail: string): Promise<void> {
  await query("insert into events (run_id, invitation_id, type, detail) values ($1, $2, $3, $4)", [runId, invitationId, type, detail.slice(0, 600)]);
}

export interface NewMessage {
  runId: string;
  invitationId: string | null;
  direction: "outbound" | "inbound";
  kind: MessageKind;
  from: string | null;
  to: string | null;
  subject: string;
  body: string;
  delivery: MessageRow["delivery"];
  providerMessageId?: string | null;
  rfcMessageId?: string | null;
  threadId?: string | null;
  interpretation?: Interpretation | null;
  source?: string | null;
  error?: string | null;
}

/** Insert a message. Returns the new id, or null if a message with the same provider id already exists (dedupe). */
export async function recordMessage(m: NewMessage): Promise<string | null> {
  const rows = await query<{ id: string }>(
    `insert into messages (run_id, invitation_id, direction, kind, from_email, to_email, subject, body, delivery,
        provider_message_id, rfc_message_id, thread_id, interpretation, source, error)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13::jsonb, $14, $15)
     on conflict do nothing
     returning id`,
    [
      m.runId,
      m.invitationId,
      m.direction,
      m.kind,
      m.from,
      m.to,
      m.subject,
      m.body,
      m.delivery,
      m.providerMessageId ?? null,
      m.rfcMessageId ?? null,
      m.threadId ?? null,
      m.interpretation ? JSON.stringify(m.interpretation) : null,
      m.source ?? null,
      m.error ?? null,
    ],
  );
  return rows[0]?.id ?? null;
}
