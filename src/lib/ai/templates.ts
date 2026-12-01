// Deterministic email text. Used (a) as the fallback whenever Gemini is unavailable or its draft fails the
// guardrails, and (b) for the manager-facing emails whose format the brief fixes.

import { firstName, formatINR, singleLine } from "../format";

export type DraftAction = "OFFER" | "COUNTER" | "CONFIRMATION" | "POLITE_NO" | "CLARIFICATION" | "REMINDER" | "HOLDING";
export type DeclineReason = "creator_declined" | "above_max_after_counter" | "unclear_after_clarification";

export interface DraftContext {
  action: DraftAction;
  creatorName: string;
  campaign: string;
  deliverables: string;
  postDeadline: string; // ISO yyyy-mm-dd
  /** The ONLY fee this email may mention. null = the email must not mention any amount. */
  fee: number | null;
  declineReason?: DeclineReason;
  /** The creator's latest message (context for tone only). */
  lastReply?: string;
}

export const SIGN_OFF = "Glowleaf Creator Partnerships";

export function prettyDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return iso;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

/** Subject for every creator-facing email. Always starts with the invite ID, e.g. "[INV-001] …". */
export function creatorSubject(inviteId: string, campaign: string): string {
  return singleLine(`[${inviteId}] Collaboration invite: ${campaign}`, 150);
}

export function escalationSubject(inviteId: string): string {
  return `ESCALATION [${inviteId}]`;
}

export const SUMMARY_SUBJECT = "Creator outreach summary";

export function templateBody(ctx: DraftContext): string {
  const hi = `Hi ${firstName(ctx.creatorName)},`;
  const campaign = singleLine(ctx.campaign, 120);
  const deliver = singleLine(ctx.deliverables, 200);
  const by = prettyDate(ctx.postDeadline);
  const fee = ctx.fee !== null ? formatINR(ctx.fee) : "";
  const close = `Warm regards,\n${SIGN_OFF}`;

  switch (ctx.action) {
    case "OFFER":
      return [
        hi,
        "",
        `I'm reaching out from Glowleaf, a skincare brand based in Mumbai. We'd love to work with you on our "${campaign}" campaign.`,
        "",
        `  • Deliverables: ${deliver}`,
        `  • Post by: ${by}`,
        `  • Fee: ${fee}`,
        "",
        "If this works for you, just reply with a clear yes. If you'd like to talk about the fee, tell us the exact figure you have in mind and we'll come straight back to you.",
        "",
        close,
      ].join("\n");

    case "COUNTER":
      return [
        hi,
        "",
        `Thank you for getting back to us and for your interest in "${campaign}". We've looked at the figure you suggested, and the most we're able to offer for this collaboration is ${fee} for ${deliver}, with posting by ${by}.`,
        "",
        `If ${fee} works for you, please reply with a clear yes and we'll lock it in.`,
        "",
        close,
      ].join("\n");

    case "CONFIRMATION":
      return [
        hi,
        "",
        `Wonderful, it's agreed! We're confirming ${fee} for ${deliver} on the "${campaign}" campaign, to be posted by ${by}.`,
        "",
        "Thank you, we're excited to work with you.",
        "",
        close,
      ].join("\n");

    case "POLITE_NO":
      if (ctx.declineReason === "above_max_after_counter") {
        return [
          hi,
          "",
          `Thank you for your patience and for considering "${campaign}". Unfortunately ${fee} is the most we're able to offer for this collaboration, so we won't be able to go further, and we'll leave it here for now.`,
          "",
          "We really appreciate your time and hope we can work together on a future campaign.",
          "",
          close,
        ].join("\n");
      }
      if (ctx.declineReason === "unclear_after_clarification") {
        return [
          hi,
          "",
          `Thanks for your reply. As we haven't been able to confirm the details for "${campaign}", we'll take it that this one isn't the right fit this time.`,
          "",
          "If that's not the case, just reply and let us know. Either way, thank you for your time.",
          "",
          close,
        ].join("\n");
      }
      return [
        hi,
        "",
        `Thank you for letting us know about "${campaign}". We completely understand and appreciate you getting back to us.`,
        "",
        "We'll keep you in mind for future campaigns.",
        "",
        close,
      ].join("\n");

    case "CLARIFICATION":
      return [
        hi,
        "",
        `Thanks for your reply! So that we get this right, could you confirm whether you'd like to go ahead with "${campaign}" at ${fee} for ${deliver} (posting by ${by})?`,
        "",
        `A simple "Yes, ${fee}" is all we need, or tell us the exact fee you have in mind.`,
        "",
        close,
      ].join("\n");

    case "REMINDER":
      return [
        hi,
        "",
        `A quick nudge on our invitation to collaborate on "${campaign}": ${fee} for ${deliver}, posting by ${by}.`,
        "",
        "If you're interested, reply with a yes (or the fee you have in mind). If it isn't for you, no problem at all, a short note just helps us plan.",
        "",
        close,
      ].join("\n");

    case "HOLDING":
      return [
        hi,
        "",
        `Thank you for your reply and for your interest in "${campaign}". Your request needs a decision from our brand manager, so we've passed it on and they will come back to you directly.`,
        "",
        "Thanks for your patience.",
        "",
        close,
      ].join("\n");
  }
}

// ---- manager emails (fixed formats from the brief) -------------------------------------------------

export interface EscalationEmailInput {
  inviteId: string;
  creatorName: string;
  creatorEmail: string;
  niche: string | null;
  campaign: string;
  deliverables: string;
  postDeadline: string;
  standardFee: number;
  maxFee: number;
  topics: string;
  creatorMessage: string;
  dashboardUrl?: string;
}

export function escalationBody(i: EscalationEmailInput): string {
  const quoted = i.creatorMessage
    .trim()
    .split(/\r?\n/)
    .slice(0, 30)
    .map((l) => `> ${l}`)
    .join("\n");
  return [
    "A creator has asked for something the campaign brief doesn't cover. This one needs your decision.",
    "Nothing has been agreed or declined on your behalf.",
    "",
    `Invitation:   ${i.inviteId}`,
    `Creator:      ${i.creatorName} <${i.creatorEmail}>${i.niche ? ` (${i.niche})` : ""}`,
    `Campaign:     ${i.campaign}`,
    `Deliverables: ${i.deliverables}`,
    `Post by:      ${prettyDate(i.postDeadline)}`,
    `Fee on file:  standard ${formatINR(i.standardFee)}, approved maximum ${formatINR(i.maxFee)}`,
    "",
    `They asked for: ${i.topics}`,
    "",
    "Their message:",
    quoted,
    "",
    `The creator has been told you will reply to them directly. Please reply to ${i.creatorEmail} and keep the subject line starting with [${i.inviteId}] so the thread is easy to find.`,
    ...(i.dashboardUrl ? ["", `Dashboard: ${i.dashboardUrl}`] : []),
  ].join("\n");
}
