import { describe, expect, it } from "vitest";
import { validateDraft } from "@/lib/ai/guards";
import type { DraftAction, DraftContext } from "@/lib/ai/templates";
import { creatorSubject, escalationBody, escalationSubject, templateBody } from "@/lib/ai/templates";
import { buildRawMessage, encodeHeaderText } from "@/lib/email/mime";
import { htmlToText, stripQuotedReply } from "@/lib/email/reply-text";
import { crossCheck, detectOptOut, extractAmounts, interpretHeuristically } from "@/lib/negotiation/heuristics";
import { isReservedDomain } from "@/lib/format";

const ctx = (action: DraftAction, fee: number | null, extra: Partial<DraftContext> = {}): DraftContext => ({
  action,
  creatorName: "Riya Kapoor",
  campaign: "Glow Serum Launch",
  deliverables: "1 Reel and 2 Stories",
  postDeadline: "2026-12-15",
  fee,
  ...extra,
});

describe("opt-out detection (safety net)", () => {
  it.each([
    "Please do not email me again.",
    "don't contact me anymore",
    "Stop emailing me!",
    "unsubscribe",
    "Please remove me from your list",
    "No more emails please",
    "I'd like to opt out of future messages.",
    "leave me alone",
    "Do not contact me again. Thanks but no.",
  ])("detects: %s", (t) => expect(detectOptOut(t)).toBe(true));

  it.each([
    "Please don't hesitate to email me if anything changes.",
    "I'm not interested in this one, but feel free to email me for future campaigns.",
    "Happy to do it for 12000, email me the brief.",
    "No thanks, the fee is too low.",
  ])("does NOT fire on: %s", (t) => expect(detectOptOut(t)).toBe(false));
});

describe("amount extraction", () => {
  const vals = (t: string) => extractAmounts(t).map((a) => a.value);
  it("reads common ways Indian creators write fees", () => {
    expect(vals("My rate is ₹12,000")).toEqual([12000]);
    expect(vals("Rs. 15000/- works")).toEqual([15000]);
    expect(vals("I'd do it for 12k")).toEqual([12000]);
    expect(vals("1.5 lakh")).toEqual([150000]);
    expect(vals("twelve thousand rupees")).toEqual([12000]);
    expect(vals("INR 9,500")).toEqual([9500]);
  });
  it("ignores audience sizes, dates, years, phone numbers and small counts", () => {
    expect(vals("I have 150k followers")).toEqual([]);
    expect(vals("posting on 15 Dec 2026")).toEqual([]);
    expect(vals("call me on 9876543210")).toEqual([]);
    expect(vals("1 reel and 2 stories")).toEqual([]);
    expect(vals("mail me at riya12000@example.com")).toEqual([]);
  });
  it("picks the ask when an audience claim is also present", () => {
    const i = interpretHeuristically("I have 150k followers so my fee is 20000", { currentOffer: 10000 });
    expect(i).toMatchObject({ intent: "COUNTER", statedFee: 20000 });
  });
});

describe("heuristic interpreter (fallback when Gemini is unavailable)", () => {
  const h = (t: string, offer = 10000) => interpretHeuristically(t, { currentOffer: offer });
  it("accept", () => expect(h("Yes, happy to do it for ₹10,000!")).toMatchObject({ intent: "ACCEPT", statedFee: 10000 }));
  it("plain yes", () => expect(h("Sounds good, count me in!")).toMatchObject({ intent: "ACCEPT", statedFee: null }));
  it("counter", () => expect(h("I'd need 12000 for this")).toMatchObject({ intent: "COUNTER", statedFee: 12000 }));
  it("decline", () => expect(h("Thanks but not interested.")).toMatchObject({ intent: "DECLINE" }));
  it("unclear", () => expect(h("hmm let me think about it")).toMatchObject({ intent: "UNCLEAR" }));
  it("'not sure' is NOT a yes", () => expect(h("Not sure")).toMatchObject({ intent: "UNCLEAR" }));
  it("'no deal' is NOT a yes", () => expect(h("No deal").intent).not.toBe("ACCEPT"));
  it("a hedged number is not a deal", () => expect(h("maybe 10000, not sure yet")).toMatchObject({ intent: "UNCLEAR", statedFee: null }));
  it("a conditional yes is not a clear yes", () => expect(h("Yes if you can send the product first")).toMatchObject({ intent: "UNCLEAR" }));
  it("exclusivity", () => expect(h("Would you give me 30 days exclusivity?").requestsExclusivity).toBe(true));
  it("'no exclusivity needed' is not a request", () => expect(h("Happy to do it, no exclusivity needed").requestsExclusivity).toBe(false));
  it("ad usage", () => expect(h("I'd also like the right to run my reel as ads").requestsAdUsage).toBe(true));
  it("out of office", () => expect(h("I am out of office until Monday.").intent).toBe("AUTO_REPLY"));
});

describe("cross-check keeps a model honest", () => {
  const base = { intent: "COUNTER" as const, statedFee: 12000, optOut: false, requestsExclusivity: false, requestsAdUsage: false, requestsOtherTerms: false, otherTermsDetail: "", summary: "" };
  it("drops a fee the creator never wrote", () => {
    const r = crossCheck(base, "Let me think about it and get back to you", 10000);
    expect(r.interp.statedFee).toBeNull();
    expect(r.interp.intent).toBe("UNCLEAR");
  });
  it("keeps a fee that is in the message", () => {
    expect(crossCheck(base, "I'd need 12,000 please", 10000).interp.statedFee).toBe(12000);
  });
  it("keeps the offer fee on a plain yes", () => {
    const r = crossCheck({ ...base, intent: "ACCEPT", statedFee: 10000 }, "Yes, let's do it!", 10000);
    expect(r.interp).toMatchObject({ intent: "ACCEPT", statedFee: 10000 });
  });
  it("forces opt-out when the message says so even if the model missed it", () => {
    expect(crossCheck({ ...base, intent: "DECLINE", statedFee: null }, "Please stop emailing me.", 10000).interp.optOut).toBe(true);
  });
});

describe("draft guardrails", () => {
  const good = "Hi Riya,\n\nWe'd love to work with you on Glow Serum Launch: 1 Reel and 2 Stories for ₹10,000, posting by 15 Dec 2026. Reply yes if that works!\n\nWarm regards,\nGlowleaf Creator Partnerships";

  it("accepts a clean draft", () => expect(validateDraft(ctx("OFFER", 10000), good).ok).toBe(true));
  it("rejects a draft that states a different amount", () => {
    expect(validateDraft(ctx("OFFER", 10000), good.replace("10,000", "15,000")).ok).toBe(false);
  });
  it("rejects a draft that leaks the maximum", () => {
    expect(validateDraft(ctx("OFFER", 10000), good.replace("Reply yes", "Our maximum budget is flexible. Reply yes")).ok).toBe(false);
  });
  it("rejects a draft that omits the fee", () => {
    expect(validateDraft(ctx("OFFER", 10000), good.replace("for ₹10,000, ", "")).ok).toBe(false);
  });
  it("rejects links and email addresses", () => {
    expect(validateDraft(ctx("OFFER", 10000), good + "\nhttps://evil.example").ok).toBe(false);
  });
  it("a holding note may not agree to or refuse anything, or mention money", () => {
    const hold = "Hi Riya,\n\nThanks for your reply on Glow Serum Launch. Your request needs a decision from our brand manager, who will reply directly. Thanks for your patience.\n\nWarm regards,\nGlowleaf Creator Partnerships";
    expect(validateDraft(ctx("HOLDING", null), hold).ok).toBe(true);
    expect(validateDraft(ctx("HOLDING", null), hold.replace("needs a decision from", "is approved by")).ok).toBe(false);
    expect(validateDraft(ctx("HOLDING", null), hold.replace("Thanks for your reply", "Unfortunately we cannot do that, thanks for your reply")).ok).toBe(false);
    expect(validateDraft(ctx("HOLDING", null), hold + "\nWe can offer ₹12,000.").ok).toBe(false);
  });
  it("a counter must contain the max fee and must not claim a deal", () => {
    const counter = "Hi Riya,\n\nThank you for your message. The most we can offer for Glow Serum Launch is ₹14,000, with posting by 15 Dec 2026. Reply yes if that works.\n\nWarm regards,\nGlowleaf Creator Partnerships";
    expect(validateDraft(ctx("COUNTER", 14000), counter).ok).toBe(true);
    expect(validateDraft(ctx("COUNTER", 14000), counter.replace("Reply yes if that works", "It's agreed and locked in")).ok).toBe(false);
  });
});

describe("deterministic templates (the fallback) are themselves guardrail-clean", () => {
  const cases: [DraftAction, number | null][] = [
    ["OFFER", 10000], ["COUNTER", 14000], ["CONFIRMATION", 12000], ["CLARIFICATION", 10000], ["REMINDER", 10000], ["HOLDING", null],
  ];
  it.each(cases)("%s", (action, fee) => {
    const body = templateBody(ctx(action, fee));
    expect(validateDraft(ctx(action, fee), body)).toMatchObject({ ok: true });
  });
  it("polite no variants carry no stray amounts", () => {
    for (const declineReason of ["creator_declined", "unclear_after_clarification"] as const) {
      expect(validateDraft(ctx("POLITE_NO", null, { declineReason }), templateBody(ctx("POLITE_NO", null, { declineReason }))).ok).toBe(true);
    }
    const aboveMax = ctx("POLITE_NO", 14000, { declineReason: "above_max_after_counter" });
    expect(validateDraft(aboveMax, templateBody(aboveMax)).ok).toBe(true);
  });
  it("templates never mention the max in an offer", () => {
    expect(templateBody(ctx("OFFER", 10000))).not.toMatch(/maxim|14,000/i);
  });
});

describe("subjects follow the brief", () => {
  it("creator emails start with the invite ID", () => {
    expect(creatorSubject("INV-001", "Glow Serum Launch")).toMatch(/^\[INV-001\] /);
  });
  it("escalation subject is exactly ESCALATION [INV-004]", () => {
    expect(escalationSubject("INV-004")).toBe("ESCALATION [INV-004]");
  });
  it("a campaign name cannot smuggle newlines into the subject", () => {
    expect(creatorSubject("INV-001", "Hello\r\nBcc: x@y.com")).not.toMatch(/[\r\n]/);
  });
  it("escalation body quotes the creator's message and names the invitation", () => {
    const b = escalationBody({ inviteId: "INV-004", creatorName: "Kabir Shah", creatorEmail: "k@x.com", niche: "Fitness", campaign: "Glow", deliverables: "1 Reel", postDeadline: "2026-12-16", standardFee: 9000, maxFee: 12000, topics: "exclusivity", creatorMessage: "I want exclusivity\nfor 30 days" });
    expect(b).toContain("INV-004");
    expect(b).toContain("> I want exclusivity");
    expect(b).toContain("> for 30 days");
    expect(b).toContain("Nothing has been agreed or declined");
  });
});

describe("MIME", () => {
  // Email bodies travel with CRLF line endings; normalise for comparison.
  const decodeBody = (raw: string) => Buffer.from(raw.split("\r\n\r\n")[1].replace(/\r\n/g, ""), "base64").toString("utf8").replace(/\r\n/g, "\n");

  it("builds a message with the subject, recipient and a UTF-8 body (₹ survives)", () => {
    const raw = buildRawMessage({ from: { name: "Glowleaf Creator Partnerships", email: "me@gmail.com" }, to: "riya@x.com", subject: "[INV-001] Collaboration invite: Glow Serum Launch", body: "Fee: ₹10,000\nBye" });
    expect(raw).toMatch(/^From: "Glowleaf Creator Partnerships" <me@gmail.com>\r\n/);
    expect(raw).toContain("To: riya@x.com\r\n");
    expect(raw).toContain("Subject: [INV-001] Collaboration invite: Glow Serum Launch\r\n");
    expect(decodeBody(raw)).toBe("Fee: ₹10,000\nBye");
  });
  it("RFC 2047-encodes non-ASCII subjects, keeping the [INV-001] prefix decodable", () => {
    const enc = encodeHeaderText("[INV-001] Offer ₹10,000 für Café ✨");
    expect(enc).toMatch(/^=\?UTF-8\?B\?/);
    const decoded = enc.split(/\r\n /).map((w) => Buffer.from(/=\?UTF-8\?B\?(.*)\?=/.exec(w)![1], "base64").toString("utf8")).join("");
    expect(decoded).toBe("[INV-001] Offer ₹10,000 für Café ✨");
  });
  it("refuses header injection", () => {
    expect(() => buildRawMessage({ from: { email: "a@b.com" }, to: "x@y.com\r\nBcc: evil@z.com", subject: "s", body: "b" })).toThrow();
    expect(() => buildRawMessage({ from: { email: "a@b.com" }, to: "x@y.com", subject: "s\r\nBcc: evil@z.com", body: "b" })).toThrow();
  });
  it("threads follow-ups", () => {
    const raw = buildRawMessage({ from: { email: "a@b.com" }, to: "x@y.com", subject: "s", body: "b", inReplyTo: "<abc@mail.gmail.com>", references: "<abc@mail.gmail.com>" });
    expect(raw).toContain("In-Reply-To: <abc@mail.gmail.com>\r\n");
  });
});

describe("reading replies", () => {
  it("strips quoted history (Gmail style)", () => {
    const raw = "Yes, 12000 works!\n\nOn Tue, 1 Dec 2026 at 10:00, Glowleaf Creator Partnerships <me@gmail.com> wrote:\n> Fee: ₹10,000\n> Reply yes";
    expect(stripQuotedReply(raw)).toBe("Yes, 12000 works!");
  });
  it("strips Outlook-style history and '>' quotes", () => {
    expect(stripQuotedReply("Sure!\n\n-----Original Message-----\nFrom: x\nSent: y\nOld text")).toBe("Sure!");
    expect(stripQuotedReply("Sure!\n> old\n> older")).toBe("Sure!");
  });
  it("handles wrapped 'On … wrote:' headers", () => {
    expect(stripQuotedReply("Count me in\n\nOn Tue, 1 Dec 2026 at 10:00 AM, Glowleaf Creator Partnerships <me@gmail.com>\nwrote:\n> hi")).toBe("Count me in");
  });
  it("turns html into text", () => {
    expect(htmlToText("<div>Hi<br>I need <b>₹12,000</b></div><style>x{}</style>")).toContain("I need ₹12,000");
  });
});

describe("reserved domains", () => {
  it.each(["a@example.com", "a@example.org", "a@foo.test", "a@x.invalid", "a@Example.NET"])("%s is reserved", (e) => expect(isReservedDomain(e)).toBe(true));
  it.each(["a@gmail.com", "a@glowleaf.in", "a@examples.com"])("%s is real", (e) => expect(isReservedDomain(e)).toBe(false));
});

describe("paragraphize (readable Gemini drafts)", () => {
  it("splits a one-line draft into greeting, short paragraphs and a sign-off", async () => {
    const { paragraphize } = await import("@/lib/ai/guards");
    const flat = "Hi Semaltika, We have been following your content. We would love to work with you. We would like to offer a fee of ₹10,000. Please reply with a clear yes. Warm regards, Glowleaf Creator Partnerships";
    const out = paragraphize(flat);
    expect(out.split("\n\n")[0]).toBe("Hi Semaltika,");
    expect(out.endsWith("Warm regards,\nGlowleaf Creator Partnerships")).toBe(true);
    expect(out).toContain("₹10,000");
    expect(out.split("\n\n").length).toBeGreaterThanOrEqual(4);
  });
  it("leaves already-paragraphed text alone", async () => {
    const { paragraphize } = await import("@/lib/ai/guards");
    const ok = "Hi Riya,\n\nHello there.\n\nWarm regards,\nGlowleaf Creator Partnerships";
    expect(paragraphize(ok)).toBe(ok);
  });
});
