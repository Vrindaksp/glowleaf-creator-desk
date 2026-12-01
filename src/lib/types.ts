// Shared domain + API types. Used by server code and the client UI.

export const FINAL_STATUSES = ["CONFIRMED", "DECLINED", "NO_RESPONSE", "ESCALATED"] as const;
export type FinalStatus = (typeof FINAL_STATUSES)[number];
export type InviteStatus = "PENDING" | "AWAITING_REPLY" | FinalStatus;

export const ALL_STATUSES: InviteStatus[] = [
  "PENDING",
  "AWAITING_REPLY",
  "CONFIRMED",
  "DECLINED",
  "NO_RESPONSE",
  "ESCALATED",
];

export function isFinalStatus(s: string): s is FinalStatus {
  return (FINAL_STATUSES as readonly string[]).includes(s);
}

/** Human label for the UI. The emailed summary always uses the raw enum value (e.g. NO_RESPONSE). */
export const STATUS_LABEL: Record<InviteStatus, string> = {
  PENDING: "PENDING",
  AWAITING_REPLY: "AWAITING REPLY",
  CONFIRMED: "CONFIRMED",
  DECLINED: "DECLINED",
  NO_RESPONSE: "NO RESPONSE",
  ESCALATED: "ESCALATED",
};

export type RunMode = "live" | "sandbox";
export type RunStatus = "ACTIVE" | "COMPLETED";

export type MessageKind =
  | "OFFER"
  | "COUNTER"
  | "CONFIRMATION"
  | "POLITE_NO"
  | "CLARIFICATION"
  | "REMINDER"
  | "HOLDING"
  | "ESCALATION"
  | "SUMMARY"
  | "REPLY";

/** Structured reading of a creator's free-form reply. Facts only: the rules in code make the decisions. */
export interface Interpretation {
  intent: "ACCEPT" | "COUNTER" | "DECLINE" | "UNCLEAR" | "AUTO_REPLY";
  /** A specific fee (INR) the creator asks for or explicitly agrees to. null when none is stated. */
  statedFee: number | null;
  /** Creator asks not to be emailed / contacted again. */
  optOut: boolean;
  requestsExclusivity: boolean;
  requestsAdUsage: boolean;
  /** Any other change to the deal the brief does not cover (deadline change, free products, extra deliverables…). */
  requestsOtherTerms: boolean;
  otherTermsDetail: string;
  summary: string;
}

export interface InvitationDTO {
  id: string;
  runId: string;
  position: number;
  inviteId: string;
  creatorId: string;
  creatorName: string;
  creatorEmail: string;
  niche: string | null;
  campaign: string;
  deliverables: string;
  postDeadline: string;
  managerEmail: string;
  standardFee: number;
  maxFee: number;
  status: InviteStatus;
  currentOffer: number;
  finalFee: number | null;
  counterSent: boolean;
  clarificationSent: boolean;
  reminderSent: boolean;
  doNotContact: boolean;
  escalationReason: string | null;
  note: string | null;
  lastOutboundAt: string | null;
  lastError: string | null;
  updatedAt: string;
}

export interface MessageDTO {
  id: string;
  invitationId: string | null;
  inviteId: string | null;
  direction: "outbound" | "inbound";
  kind: MessageKind;
  fromEmail: string | null;
  toEmail: string | null;
  subject: string;
  body: string;
  /** sent = delivered via Gmail; sandbox = recorded only; failed = send error; received = inbound. */
  delivery: "sent" | "sandbox" | "failed" | "received";
  source: string | null;
  interpretation: Interpretation | null;
  error: string | null;
  createdAt: string;
}

export interface EventDTO {
  id: number;
  invitationId: string | null;
  inviteId: string | null;
  type: string;
  detail: string;
  createdAt: string;
}

export interface RunDTO {
  id: string;
  mode: RunMode;
  status: RunStatus;
  sourceName: string | null;
  senderEmail: string | null;
  createdAt: string;
  completedAt: string | null;
  summarySentAt: string | null;
  total: number;
  counts: Record<InviteStatus, number>;
}

export interface RunDetailDTO extends RunDTO {
  invitations: InvitationDTO[];
  messages: MessageDTO[];
  events: EventDTO[];
  summary: {
    ready: boolean;
    lines: string[];
    text: string;
    sentTo: string[];
  };
  timers: { reminderAfterMinutes: number; noResponseAfterMinutes: number };
}

export interface ValidationIssue {
  sheet: "Creators" | "Invitations" | "File";
  row: number | null;
  field: string | null;
  code: string;
  message: string;
}

export interface RosterPreviewRow {
  inviteId: string;
  creatorName: string;
  creatorEmail: string;
  campaign: string;
  deliverables: string;
  postDeadline: string;
  managerEmail: string;
  standardFee: number;
  maxFee: number;
}

export interface ValidationResultDTO {
  ok: boolean;
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
  preview: RosterPreviewRow[];
  counts: { creators: number; invitations: number };
  /** Always 0 for validation — nothing is ever sent by /api/validate. */
  emailsSent: 0;
}

export interface StatusDTO {
  database: "neon" | "local" | "unconfigured";
  gmail: {
    configured: boolean;
    connected: boolean;
    email: string | null;
    canReadReplies: boolean;
    needsReconnect: boolean;
  };
  gemini: { configured: boolean; model: string };
  timers: { reminderAfterMinutes: number; noResponseAfterMinutes: number };
  adminProtected: boolean;
}
