// Guardrails for AI-drafted email text. Gemini writes the words; code decides whether they may be sent.
// If a draft breaks ANY rule it is discarded and the deterministic template is used instead.

import { feeAppearsInText, extractAmounts } from "../negotiation/heuristics";
import type { DraftContext } from "./templates";

export type GuardResult = { ok: true; body: string } | { ok: false; reason: string };

/** Normalise model output into clean plain text. */
export function cleanDraft(raw: string): string {
  return raw
    .replace(/^```[a-z]*\s*|\s*```$/gi, "")
    .replace(/<[^>]+>/g, "")
    .replace(/\*\*|__|`/g, "")
    .replace(/^\s*#{1,6}\s+/gm, "")
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// Phrases that would make a promise, reveal the ceiling, or otherwise break the rules of the brief.
const FORBIDDEN_ALL = /(https?:\/\/|www\.|@)/i;
const LEAKS_MAX = /\b(maxim\w+|ceiling|upper (?:limit|bound)|can (?:go|stretch) (?:up|higher)|room (?:to|for) (?:move|negotiat)\w*|flexib\w+ (?:on|with) (?:the )?(?:fee|budget|rate)|budget (?:up )?to)\b/i;
const CLAIMS_DEAL = /\b(confirmed|it'?s agreed|we (?:agree|accept)|deal is (?:done|locked)|locked in|you'?re booked)\b/i;
const COMMITS_OR_REFUSES = /\b(we (?:can|will|are able to) (?:agree|accept|grant|offer)|happy to (?:agree|grant|accept)|approved|we (?:agree|accept)|unfortunately|cannot|can'?t|unable|decline|not possible|won'?t|not able to|confirmed?|denied|rejected?)\b/i;
const PROMISES_RIGHTS = /\b(exclusiv\w+|ad usage|usage rights|whitelist\w*|repurpos\w+)\b/i;

export function validateDraft(ctx: DraftContext, rawBody: string): GuardResult {
  const body = cleanDraft(rawBody);
  if (body.length < 40) return { ok: false, reason: "draft too short" };
  if (body.length > 1600) return { ok: false, reason: "draft too long" };
  if (FORBIDDEN_ALL.test(body)) return { ok: false, reason: "contains a link or email address" };

  // Money: only the one fee we passed in may appear, and when we pass one it must appear.
  const amounts = extractAmounts(body);
  const allowed = ctx.fee;
  for (const a of amounts) {
    if (allowed === null || Math.abs(a.value - allowed) >= 0.5) {
      return { ok: false, reason: `mentions an amount (${a.value}) that is not the permitted fee` };
    }
  }
  if (allowed !== null && ctx.action !== "POLITE_NO" && !feeAppearsInText(body, allowed)) {
    return { ok: false, reason: "does not state the fee" };
  }

  switch (ctx.action) {
    case "OFFER":
    case "REMINDER":
    case "CLARIFICATION":
      if (LEAKS_MAX.test(body)) return { ok: false, reason: "hints at a maximum budget" };
      if (CLAIMS_DEAL.test(body)) return { ok: false, reason: "claims a deal before one exists" };
      if (PROMISES_RIGHTS.test(body)) return { ok: false, reason: "mentions rights the brief doesn't cover" };
      break;
    case "COUNTER":
      if (CLAIMS_DEAL.test(body)) return { ok: false, reason: "claims a deal before one exists" };
      if (PROMISES_RIGHTS.test(body)) return { ok: false, reason: "mentions rights the brief doesn't cover" };
      break;
    case "HOLDING":
      // Must neither agree nor refuse: it only says the request has been passed to the manager.
      if (COMMITS_OR_REFUSES.test(body)) return { ok: false, reason: "holding note must neither agree nor refuse" };
      break;
    case "CONFIRMATION":
      if (PROMISES_RIGHTS.test(body)) return { ok: false, reason: "mentions rights the brief doesn't cover" };
      break;
    case "POLITE_NO":
      if (CLAIMS_DEAL.test(body)) return { ok: false, reason: "polite no must not claim a deal" };
      break;
  }
  return { ok: true, body };
}

/**
 * Gemini often returns an email as one long line. Put the greeting, short paragraphs and the sign-off on their own
 * lines so it reads like a real email. Text that is already paragraphed is left alone.
 */
export function paragraphize(text: string): string {
  const t = text.trim();
  if (/\n\s*\n/.test(t)) return t;

  const greeting = /^(hi|hello|dear)\s+[^,\n]{1,60},\s*/i.exec(t);
  let rest = greeting ? t.slice(greeting[0].length) : t;

  let signoff = "";
  const so = /\s*((?:warm|kind|best)?\s*regards|thanks|thank you|cheers),?\s+(glowleaf[^\n]*)$/i.exec(rest);
  if (so) {
    signoff = `${so[1].replace(/^\w/, (c) => c.toUpperCase())},\n${so[2].trim()}`;
    rest = rest.slice(0, so.index);
  }

  const sentences = rest.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);
  const paras: string[] = [];
  for (let i = 0; i < sentences.length; i += 2) paras.push(sentences.slice(i, i + 2).join(" "));

  return [greeting ? greeting[0].trim() : "", ...paras, signoff].filter(Boolean).join("\n\n");
}
