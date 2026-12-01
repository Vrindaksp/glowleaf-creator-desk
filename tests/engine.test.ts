import { describe, expect, it } from "vitest";
import { briefMentions, decide, decideTimer, summaryLine, summaryLines } from "@/lib/negotiation/engine";
import type { NegotiationState } from "@/lib/negotiation/engine";
import type { Interpretation } from "@/lib/types";

const base: NegotiationState = {
  status: "AWAITING_REPLY",
  standardFee: 10000,
  maxFee: 14000,
  currentOffer: 10000,
  counterSent: false,
  clarificationSent: false,
  reminderSent: false,
  doNotContact: false,
  deliverables: "1 Reel and 2 Stories",
  campaign: "Glow Serum Launch",
};

const interp = (o: Partial<Interpretation>): Interpretation => ({
  intent: "UNCLEAR",
  statedFee: null,
  optOut: false,
  requestsExclusivity: false,
  requestsAdUsage: false,
  requestsOtherTerms: false,
  otherTermsDetail: "",
  summary: "",
  ...o,
});

describe("fee rules", () => {
  it("plain yes accepts the standard fee on the table", () => {
    expect(decide(base, interp({ intent: "ACCEPT" }))).toEqual({ type: "CONFIRM", fee: 10000 });
  });

  it("a yes that restates the offered fee confirms that fee", () => {
    expect(decide(base, interp({ intent: "ACCEPT", statedFee: 10000 }))).toEqual({ type: "CONFIRM", fee: 10000 });
  });

  it("ask above standard but within max is agreed at exactly the ask", () => {
    expect(decide(base, interp({ intent: "COUNTER", statedFee: 12000 }))).toEqual({ type: "CONFIRM", fee: 12000 });
  });

  it("ask exactly at the max is agreed", () => {
    expect(decide(base, interp({ intent: "COUNTER", statedFee: 14000 }))).toEqual({ type: "CONFIRM", fee: 14000 });
  });

  it("ask below standard is agreed at the creator's own number", () => {
    expect(decide(base, interp({ intent: "COUNTER", statedFee: 8000 }))).toEqual({ type: "CONFIRM", fee: 8000 });
  });

  it("ask above max triggers ONE counter at exactly the max", () => {
    expect(decide(base, interp({ intent: "COUNTER", statedFee: 20000 }))).toEqual({ type: "COUNTER_MAX", fee: 14000 });
  });

  it("after the counter, accepting the max confirms the max", () => {
    const s = { ...base, counterSent: true, currentOffer: 14000 };
    expect(decide(s, interp({ intent: "ACCEPT" }))).toEqual({ type: "CONFIRM", fee: 14000 });
  });

  it("after the counter, still asking above max is a polite no (never a second counter)", () => {
    const s = { ...base, counterSent: true, currentOffer: 14000 };
    expect(decide(s, interp({ intent: "COUNTER", statedFee: 18000 }))).toEqual({ type: "DECLINE", reason: "above_max_after_counter" });
  });

  it("'yes, but 20000' is a counter-ask, not a deal", () => {
    expect(decide(base, interp({ intent: "ACCEPT", statedFee: 20000 }))).toEqual({ type: "COUNTER_MAX", fee: 14000 });
  });

  it("NEVER confirms a fee above the maximum, whatever the creator says", () => {
    const s = { ...base };
    for (const ask of [14001, 15000, 50000, 1e9]) {
      for (const counterSent of [false, true]) {
        const d = decide({ ...s, counterSent }, interp({ intent: "COUNTER", statedFee: ask }));
        expect(d.type === "CONFIRM" ? d.fee : 0).toBeLessThanOrEqual(14000);
        expect(d.type).not.toBe("CONFIRM");
      }
    }
    // even an 'ACCEPT' with a huge stated fee
    const d = decide(base, interp({ intent: "ACCEPT", statedFee: 99999 }));
    expect(d.type).not.toBe("CONFIRM");
  });

  it("wanting 'more' without naming a figure is unclear, not a deal", () => {
    expect(decide(base, interp({ intent: "COUNTER", statedFee: null }))).toEqual({ type: "CLARIFY" });
  });

  it("ignores nonsense fees", () => {
    expect(decide(base, interp({ intent: "COUNTER", statedFee: -5 }))).toEqual({ type: "CLARIFY" });
    expect(decide(base, interp({ intent: "COUNTER", statedFee: Number.NaN }))).toEqual({ type: "CLARIFY" });
  });
});

describe("clarification, declines, opt-out", () => {
  it("unclear reply: ask once for clarification", () => {
    expect(decide(base, interp({ intent: "UNCLEAR" }))).toEqual({ type: "CLARIFY" });
  });

  it("still unclear after the clarification: treat as a no", () => {
    expect(decide({ ...base, clarificationSent: true }, interp({ intent: "UNCLEAR" }))).toEqual({ type: "DECLINE", reason: "unclear_after_clarification" });
  });

  it("explicit decline", () => {
    expect(decide(base, interp({ intent: "DECLINE" }))).toEqual({ type: "DECLINE", reason: "creator_declined" });
  });

  it("opt-out beats everything, even a fee in the same message", () => {
    expect(decide(base, interp({ intent: "COUNTER", statedFee: 12000, optOut: true }))).toEqual({ type: "OPT_OUT" });
    expect(decide(base, interp({ intent: "ACCEPT", optOut: true, requestsExclusivity: true }))).toEqual({ type: "OPT_OUT" });
  });

  it("auto replies are ignored", () => {
    expect(decide(base, interp({ intent: "AUTO_REPLY" })).type).toBe("IGNORE");
  });
});

describe("escalation: things the brief doesn't cover", () => {
  it("exclusivity -> escalate, never agree or refuse", () => {
    const d = decide(base, interp({ intent: "ACCEPT", requestsExclusivity: true }));
    expect(d).toMatchObject({ type: "ESCALATE", topics: ["exclusivity"] });
  });

  it("ad usage rights -> escalate", () => {
    expect(decide(base, interp({ intent: "COUNTER", statedFee: 12000, requestsAdUsage: true }))).toMatchObject({ type: "ESCALATE", topics: ["ad_usage"] });
  });

  it("both at once, plus a fee above the max, still escalates (no counter is sent)", () => {
    const d = decide(base, interp({ intent: "COUNTER", statedFee: 30000, requestsExclusivity: true, requestsAdUsage: true }));
    expect(d).toMatchObject({ type: "ESCALATE", topics: ["exclusivity", "ad_usage"] });
  });

  it("other unlisted terms -> escalate", () => {
    expect(decide(base, interp({ intent: "ACCEPT", requestsOtherTerms: true, otherTermsDetail: "free products" })).type).toBe("ESCALATE");
  });

  it("if the brief itself already mentions exclusivity, it is not an out-of-brief ask", () => {
    const s = { ...base, deliverables: "1 Reel (30-day exclusivity)" };
    expect(briefMentions("exclusivity", s)).toBe(true);
    expect(decide(s, interp({ intent: "ACCEPT", requestsExclusivity: true })).type).toBe("CONFIRM");
  });

  it("if the brief mentions ad usage, a request for it is covered", () => {
    const s = { ...base, deliverables: "1 Reel + paid usage rights for 30 days" };
    expect(decide(s, interp({ intent: "ACCEPT", requestsAdUsage: true })).type).toBe("CONFIRM");
  });
});

describe("silence", () => {
  const limits = { reminderAfterMinutes: 45, noResponseAfterMinutes: 45 };

  it("waits before the timers elapse", () => {
    expect(decideTimer(base, 10, limits)).toBe("WAIT");
  });

  it("sends exactly one reminder after the first silence", () => {
    expect(decideTimer(base, 50, limits)).toBe("REMIND");
  });

  it("after the reminder, still silent -> NO_RESPONSE (never a second reminder)", () => {
    expect(decideTimer({ ...base, reminderSent: true }, 10, limits)).toBe("WAIT");
    expect(decideTimer({ ...base, reminderSent: true }, 50, limits)).toBe("EXPIRE");
  });

  it("force mode steps remind -> expire deterministically", () => {
    expect(decideTimer(base, 0, limits, true)).toBe("REMIND");
    expect(decideTimer({ ...base, reminderSent: true }, 0, limits, true)).toBe("EXPIRE");
  });

  it("never acts on settled or do-not-contact invitations", () => {
    expect(decideTimer({ ...base, status: "CONFIRMED" }, 999, limits, true)).toBe("WAIT");
    expect(decideTimer({ ...base, doNotContact: true }, 999, limits, true)).toBe("WAIT");
  });
});

describe("summary format (exact, from the brief)", () => {
  it("matches the four example lines", () => {
    expect(summaryLine({ inviteId: "INV-001", status: "CONFIRMED", finalFee: 12000 })).toBe("INV-001 | CONFIRMED | 12000");
    expect(summaryLine({ inviteId: "INV-002", status: "DECLINED", finalFee: null })).toBe("INV-002 | DECLINED | -");
    expect(summaryLine({ inviteId: "INV-003", status: "NO_RESPONSE", finalFee: null })).toBe("INV-003 | NO_RESPONSE | -");
    expect(summaryLine({ inviteId: "INV-004", status: "ESCALATED", finalFee: null })).toBe("INV-004 | ESCALATED | -");
  });

  it("only CONFIRMED lines carry a fee", () => {
    expect(summaryLine({ inviteId: "INV-009", status: "DECLINED", finalFee: 9000 })).toBe("INV-009 | DECLINED | -");
  });

  it("joins one line per invitation", () => {
    expect(summaryLines([{ inviteId: "A", status: "DECLINED", finalFee: null }, { inviteId: "B", status: "CONFIRMED", finalFee: 7500.5 }])).toEqual(["A | DECLINED | -", "B | CONFIRMED | 7500.5"]);
  });
});
