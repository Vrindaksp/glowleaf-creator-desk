// Rule-based text analysis. Three jobs:
//   1. Fallback interpreter when Gemini is unavailable (so the app keeps working, never crashes).
//   2. Safety net: an opt-out request is NEVER missed, even if the model misses it.
//   3. Cross-check: a fee reported by the model must actually appear in the creator's message.

import type { Interpretation } from "../types";

// ---- opt-out -------------------------------------------------------------------------------------

const OPT_OUT_PATTERNS: RegExp[] = [
  /\b(?:do not|don'?t|dont|never|please do not|kindly do not|pls don'?t)\s+(?:\w+\s+){0,2}(?:email|e-mail|mail|contact|message|write to|reach out to|text|call)\b/i,
  /\b(?:stop|quit|cease)\s+(?:all\s+)?(?:emailing|e-mailing|mailing|contacting|messaging|texting|sending|writing|communicat\w+)/i,
  /\bunsubscribe\b/i,
  /\bremove\s+(?:me|my\s+(?:email|e-mail|address|name|id))\b/i,
  /\btake\s+me\s+off\b/i,
  /\b(?:no|not)\s+(?:more|any\s+(?:more|further))\s+(?:emails?|e-mails?|messages?|contact|communication)\b/i,
  /\bleave\s+me\s+alone\b/i,
  /\bopt(?:ing)?[\s-]*out\b/i,
  /\b(?:don'?t|do not)\s+(?:ever\s+)?(?:email|contact|message)\s+me\s+again\b/i,
];

export function detectOptOut(text: string): boolean {
  // "please don't hesitate to email me" is the opposite of an opt-out.
  const t = text.replace(/\b(?:don'?t|do not)\s+(?:hesitate|mind|forget|worry)\b/gi, " ");
  return OPT_OUT_PATTERNS.some((re) => re.test(t));
}

// ---- amounts -------------------------------------------------------------------------------------

export interface AmountMention {
  value: number;
  index: number;
  currencyTagged: boolean;
}

const MULTIPLIERS: Record<string, number> = { k: 1_000, thousand: 1_000, lakh: 100_000, lakhs: 100_000, lac: 100_000, lacs: 100_000, l: 100_000, cr: 10_000_000, crore: 10_000_000 };
const WORD_NUMBERS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14,
  fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};

const AMOUNT_RE = /(₹|rs\.?|inr|rupees?)?\s*(\d{1,3}(?:,\d{2,3})+|\d+(?:\.\d+)?)\s*(k|thousand|lakhs?|lacs?|l|crore|cr)?\b(?:\s*(?:\/-|rupees?|rs\.?|inr))?/gi;
const WORD_AMOUNT_RE = new RegExp(`\\b((?:${Object.keys(WORD_NUMBERS).join("|")})(?:[\\s-]+(?:${Object.keys(WORD_NUMBERS).join("|")}))?)\\s+(thousand|lakhs?|lacs?)\\b`, "gi");

/** Find money amounts (INR) in free text. Ignores years, phone numbers and small counts like "2 reels". */
export function extractAmounts(text: string): AmountMention[] {
  const out: AmountMention[] = [];
  const clean = text.replace(/\S+@\S+\.\S+/g, " "); // don't read digits out of email addresses
  for (const m of clean.matchAll(AMOUNT_RE)) {
    const tagged = Boolean(m[1]) || /(?:\/-|rupees?|rs\.?|inr)\s*$/i.test(m[0]);
    const mult = m[3] ? MULTIPLIERS[m[3].toLowerCase()] : undefined;
    const rawDigits = m[2].replace(/,/g, "");
    let value = Number(rawDigits) * (mult ?? 1);
    if (!Number.isFinite(value)) continue;
    const intLen = rawDigits.split(".")[0].length;

    // "150k followers" / "2 lakh views" describe an audience, not a fee.
    const after = clean.slice((m.index ?? 0) + m[0].length, (m.index ?? 0) + m[0].length + 24);
    if (!tagged && /^\s*(?:\+\s*)?(?:followers?|subs|subscribers?|views?|likes?|reach|impressions?|people|fans|audience|engagement|reels?|stories|story|posts?)\b/i.test(after)) continue;

    if (!tagged && !mult) {
      // A bare number only counts as money when it looks like a fee: 4–7 digits, not a year, not a phone number.
      if (intLen < 4 || intLen > 7) continue;
      if (value >= 1990 && value <= 2100 && intLen === 4 && !/\b(for|at|rate|fee|charge|ask|need|want|quote|around|minimum|min)\s*[:\-]?\s*$/i.test(clean.slice(Math.max(0, (m.index ?? 0) - 18), m.index ?? 0))) continue;
    }
    if (tagged && !mult && value < 100) continue; // "Rs 2" is not a fee
    if (mult && !tagged && Number(rawDigits) <= 0) continue;
    value = Math.round(value * 100) / 100;
    out.push({ value, index: m.index ?? 0, currencyTagged: tagged });
  }
  for (const m of clean.matchAll(WORD_AMOUNT_RE)) {
    const words = m[1].toLowerCase().split(/[\s-]+/);
    const base = words.reduce((s, w) => s + (WORD_NUMBERS[w] ?? 0), 0);
    const mult = MULTIPLIERS[m[2].toLowerCase()] ?? 1;
    if (base > 0) out.push({ value: base * mult, index: m.index ?? 0, currencyTagged: true });
  }
  return out.sort((a, b) => a.index - b.index);
}

/** True when `fee` is plausibly something the creator wrote. */
export function feeAppearsInText(text: string, fee: number): boolean {
  return extractAmounts(text).some((a) => Math.abs(a.value - fee) < 0.5);
}

// ---- classification fallback -----------------------------------------------------------------------

const AUTO_REPLY_RE = /\b(out of (?:the )?office|automatic reply|auto[- ]?reply|autoreply|away from (?:my )?(?:email|desk)|on (?:annual )?leave|on vacation|i am currently (?:away|out)|will respond when i return)\b/i;
const DECLINE_RE = /\b(not interested|no,? thanks?|no thank you|decline|i'?ll pass|pass on (?:this|it)|can'?t (?:do|make|take)|cannot (?:do|make|take)|won'?t be able|unable to|not available|rather not|not a fit|not (?:able|going) to)\b/i;
const ACCEPT_RE = /\b(yes|yep|yeah|yup|sure|accept(?:ed)?|agree[d]?|deal|done|confirm(?:ed)?|happy to|glad to|works for me|sounds good|sounds great|count me in|i'?m in|let'?s do it|go ahead|ok(?:ay)?)\b/i;
const CONDITIONAL_RE = /\b(if|provided|as long as|only if|depends|depending|subject to|but)\b/i;
// "not sure", "no deal", "can't say yes": negated accept-words must never read as a yes.
const NEGATED_ACCEPT_RE = /\b(?:not|no|never|don'?t|doesn'?t|didn'?t|can'?t|cannot|won'?t|isn'?t|wasn'?t|hardly)\s+(?:\w+\s+){0,2}?(?:yes|yeah|yep|sure|certain|ok(?:ay)?|agree[d]?|deal|done|confirm(?:ed)?|happy|glad|works?|good|great|in)\b/gi;
// A hedged reply is never "a clear yes to a specific fee".
const HEDGE_RE = /\b(maybe|perhaps|possibly|might|probably|not sure|unsure|not certain|let me (?:think|check|see|discuss)|i'?ll (?:think|see|check)|get back to you|thinking (?:about|it over)|depends)\b/i;

const NEGATED_EXCLUSIVITY_RE = /\b(?:no|not|without|don'?t need|do not need|not asking for|isn'?t needed)\s+(?:\w+\s+){0,3}exclusiv/i;
const EXCLUSIVITY_RE = /exclusiv/i;
const AD_USAGE_RE = /\b(ad usage|ads? rights|usage rights|paid usage|paid (?:ads?|promotion|media)|whitelist\w*|spark ads?|partnership ads?|boost(?:ing)?\s+(?:the\s+)?(?:post|content|reel|video)|repurpos\w+|licen[cs]\w+|re-?us(?:e|ing)\s+(?:(?:of\s+)?(?:my|the|your|our)\s+)?(?:content|video|reel|post|posts|footage|creative)|(?:use|run|post|put)\s+(?:it|them|the (?:content|video|reel)|my (?:content|video|reel))\s+(?:in|for|as)\s+(?:your\s+|any\s+)?(?:ads?|advertis\w+|paid))/i;
const OTHER_TERMS_RE = /\b(free (?:products?|samples?|kit)|barter|extend(?:ed)? (?:the )?deadline|more time|different deadline|additional (?:deliverable|reel|post|story)|extra (?:deliverable|reel|post|story)|long[- ]term (?:deal|contract|partnership)|retainer|upfront|advance payment|payment terms|net ?\d+)\b/i;

/** Pick the amount the creator is *asking for* when several numbers appear. */
function pickAsk(text: string, amounts: AmountMention[], currentOffer: number): number | null {
  if (amounts.length === 0) return null;
  if (amounts.length === 1) return amounts[0].value;
  const keyed = amounts.find((a) => /\b(for|at|rate|fee|charge|ask|need|want|quote|around|minimum|min|least|make it|go for)\s*(?:is|of|would be|:)?\s*$/i.test(text.slice(Math.max(0, a.index - 22), a.index)));
  if (keyed) return keyed.value;
  const asOffer = amounts.find((a) => a.value === currentOffer);
  return (asOffer ?? amounts[0]).value;
}

export interface HeuristicContext {
  currentOffer: number;
}

export function interpretHeuristically(text: string, ctx: HeuristicContext): Interpretation {
  const optOut = detectOptOut(text);
  const requestsExclusivity = EXCLUSIVITY_RE.test(text) && !NEGATED_EXCLUSIVITY_RE.test(text);
  const requestsAdUsage = AD_USAGE_RE.test(text);
  const requestsOtherTerms = OTHER_TERMS_RE.test(text);
  const amounts = extractAmounts(text);
  const ask = pickAsk(text, amounts, ctx.currentOffer);
  const hedged = HEDGE_RE.test(text);
  const accept = ACCEPT_RE.test(text.replace(NEGATED_ACCEPT_RE, " ")) && !hedged;
  const decline = DECLINE_RE.test(text);
  const conditional = CONDITIONAL_RE.test(text);

  let intent: Interpretation["intent"] = "UNCLEAR";
  let statedFee: number | null = null;

  if (AUTO_REPLY_RE.test(text) && !amounts.length) {
    intent = "AUTO_REPLY";
  } else if (ask !== null && !(decline && !accept) && !hedged) {
    statedFee = ask;
    intent = accept && ask === ctx.currentOffer ? "ACCEPT" : "COUNTER";
  } else if (decline) {
    intent = "DECLINE";
  } else if (accept && !conditional && !/\?\s*$/.test(text.trim())) {
    intent = "ACCEPT";
  }

  const summary = text.replace(/\s+/g, " ").trim().slice(0, 160);
  return {
    intent,
    statedFee,
    optOut,
    requestsExclusivity,
    requestsAdUsage,
    requestsOtherTerms,
    otherTermsDetail: requestsOtherTerms ? (OTHER_TERMS_RE.exec(text)?.[0] ?? "") : "",
    summary,
  };
}

/**
 * Deterministic safety layer applied on top of ANY interpretation (model or heuristic):
 *  - an explicit "don't email me again" always counts as an opt-out;
 *  - a fee the model reports must be traceable to the creator's own words.
 */
export function crossCheck(interp: Interpretation, text: string, currentOffer: number): { interp: Interpretation; notes: string[] } {
  const notes: string[] = [];
  const out: Interpretation = { ...interp };

  if (!out.optOut && detectOptOut(text)) {
    out.optOut = true;
    notes.push("Opt-out phrase detected in the message text.");
  }

  if (out.statedFee !== null) {
    const fee = out.statedFee;
    if (!(typeof fee === "number" && Number.isFinite(fee) && fee > 0)) {
      out.statedFee = null;
      notes.push("Discarded an invalid fee value.");
    } else if (!feeAppearsInText(text, fee)) {
      if (out.intent === "ACCEPT" && fee === currentOffer) {
        // "Yes, happy to do it" — the fee is the one we offered; nothing to verify.
      } else {
        notes.push(`Discarded fee ${fee}: it does not appear in the creator's message.`);
        out.statedFee = null;
        if (out.intent === "COUNTER") out.intent = "UNCLEAR";
      }
    }
  }
  if (out.intent === "COUNTER" && out.statedFee === null) out.intent = "UNCLEAR";
  return { interp: out, notes };
}
