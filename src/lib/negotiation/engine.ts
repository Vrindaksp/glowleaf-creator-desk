// The deterministic negotiation rules. PURE functions: no I/O, no AI, no clock.
//
// Gemini only *describes* what a creator wrote (Interpretation). Everything that decides what the
// system does next — which fee is agreed, when to counter, when to escalate, when to stop — lives
// here, so a model can never talk the system past the approved maximum or into a promise.

import { plainFee } from "../format";
import type { Interpretation, InviteStatus } from "../types";

export interface NegotiationState {
  status: InviteStatus;
  standardFee: number;
  maxFee: number;
  /** The fee currently on the table: the standard fee first, the maximum fee after the one counter. */
  currentOffer: number;
  counterSent: boolean;
  clarificationSent: boolean;
  reminderSent: boolean;
  doNotContact: boolean;
  deliverables: string;
  campaign: string;
}

export type EscalationTopic = "exclusivity" | "ad_usage" | "other_terms";

export type Decision =
  /** Auto-reply / out-of-office: not a real answer, leave the invitation untouched. */
  | { type: "IGNORE"; reason: string }
  /** Creator asked not to be emailed again: stop immediately, send nothing. */
  | { type: "OPT_OUT" }
  /** Needs the brand manager: neither agree nor refuse. */
  | { type: "ESCALATE"; topics: EscalationTopic[]; detail: string }
  /** Clear yes to a specific fee (always <= maxFee). */
  | { type: "CONFIRM"; fee: number }
  /** First ask above the maximum: come back once with the maximum. */
  | { type: "COUNTER_MAX"; fee: number }
  | { type: "DECLINE"; reason: "creator_declined" | "above_max_after_counter" | "unclear_after_clarification" }
  /** Unclear reply, first time: ask once for clarification. */
  | { type: "CLARIFY" };

// Does the brief itself already mention these? Then it isn't "something the brief doesn't cover".
const BRIEF_EXCLUSIVITY_RE = /exclusiv/i;
const BRIEF_AD_USAGE_RE = /(ad usage|ads? rights|usage rights|paid usage|paid ads?|whitelist|spark ads?|partnership ads?|boost|repurpos|re-?us(e|ing)|licen[cs]e)/i;

export function briefMentions(topic: "exclusivity" | "ad_usage", state: Pick<NegotiationState, "deliverables" | "campaign">): boolean {
  const text = `${state.deliverables} ${state.campaign}`;
  return topic === "exclusivity" ? BRIEF_EXCLUSIVITY_RE.test(text) : BRIEF_AD_USAGE_RE.test(text);
}

export function describeTopics(topics: EscalationTopic[], otherDetail = ""): string {
  const parts: string[] = [];
  if (topics.includes("exclusivity")) parts.push("exclusivity");
  if (topics.includes("ad_usage")) parts.push("ad usage / content reuse rights");
  if (topics.includes("other_terms")) parts.push(otherDetail ? `other terms (${otherDetail})` : "other terms not covered by the brief");
  return parts.join(" + ");
}

function validFee(n: number | null | undefined): n is number {
  return typeof n === "number" && Number.isFinite(n) && n > 0;
}

/** Decide what to do with a creator's reply. Order matters and is part of the spec. */
export function decide(state: NegotiationState, interp: Interpretation): Decision {
  // 1. A request to stop beats everything else — including a fee in the same message.
  if (interp.optOut) return { type: "OPT_OUT" };

  // 2. Auto-replies are not answers.
  if (interp.intent === "AUTO_REPLY") return { type: "IGNORE", reason: "Automatic reply / out-of-office — not treated as an answer." };

  // 3. Asks the brief doesn't cover are the manager's call: never agree, never refuse.
  const topics: EscalationTopic[] = [];
  if (interp.requestsExclusivity && !briefMentions("exclusivity", state)) topics.push("exclusivity");
  if (interp.requestsAdUsage && !briefMentions("ad_usage", state)) topics.push("ad_usage");
  if (interp.requestsOtherTerms) topics.push("other_terms");
  if (topics.length > 0) {
    return { type: "ESCALATE", topics, detail: describeTopics(topics, interp.otherTermsDetail) };
  }

  const ask = validFee(interp.statedFee) ? interp.statedFee : null;

  switch (interp.intent) {
    case "DECLINE":
      return { type: "DECLINE", reason: "creator_declined" };

    case "ACCEPT": {
      // A plain yes (or a yes that restates the fee on the table) accepts the current offer.
      if (ask === null || ask === state.currentOffer) return { type: "CONFIRM", fee: state.currentOffer };
      return decideOnAsk(state, ask); // "yes, but 12000" is really a counter-ask
    }

    case "COUNTER": {
      if (ask === null) return unclear(state); // wants "more" but names no number
      return decideOnAsk(state, ask);
    }

    case "UNCLEAR":
    default:
      return unclear(state);
  }
}

function decideOnAsk(state: NegotiationState, ask: number): Decision {
  // Within the approved maximum (including at/below the standard fee): agree to exactly what they asked.
  if (ask <= state.maxFee) return { type: "CONFIRM", fee: ask };
  // Above the maximum: one counter at the maximum, never beyond it, then a polite no.
  if (!state.counterSent) return { type: "COUNTER_MAX", fee: state.maxFee };
  return { type: "DECLINE", reason: "above_max_after_counter" };
}

function unclear(state: NegotiationState): Decision {
  return state.clarificationSent ? { type: "DECLINE", reason: "unclear_after_clarification" } : { type: "CLARIFY" };
}

// -------------------------------------------------------------------------------------------------
// Silence handling
// -------------------------------------------------------------------------------------------------

export type TimerDecision = "REMIND" | "EXPIRE" | "WAIT";

export function decideTimer(
  state: Pick<NegotiationState, "status" | "reminderSent" | "doNotContact">,
  minutesSinceLastOutbound: number,
  limits: { reminderAfterMinutes: number; noResponseAfterMinutes: number },
  force = false,
): TimerDecision {
  if (state.status !== "AWAITING_REPLY" || state.doNotContact) return "WAIT";
  if (!state.reminderSent) {
    return force || minutesSinceLastOutbound >= limits.reminderAfterMinutes ? "REMIND" : "WAIT";
  }
  return force || minutesSinceLastOutbound >= limits.noResponseAfterMinutes ? "EXPIRE" : "WAIT";
}

// -------------------------------------------------------------------------------------------------
// Summary
// -------------------------------------------------------------------------------------------------

export interface SummaryRow {
  inviteId: string;
  status: InviteStatus;
  finalFee: number | null;
}

/** `INV-001 | CONFIRMED | 12000` / `INV-002 | DECLINED | -` — the exact format from the brief. */
export function summaryLine(row: SummaryRow): string {
  const fee = row.status === "CONFIRMED" && row.finalFee !== null ? plainFee(row.finalFee) : "-";
  return `${row.inviteId} | ${row.status} | ${fee}`;
}

export function summaryLines(rows: SummaryRow[]): string[] {
  return rows.map(summaryLine);
}
