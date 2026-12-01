import { describe, expect, it } from "vitest";
import { runContext } from "@/lib/assistant/ask";
import { DEFAULT_SUGGESTIONS, KNOWLEDGE, fallbackAnswer } from "@/lib/assistant/knowledge";
import type { RunDetailDTO } from "@/lib/types";

describe("assistant fallback answers (used when Gemini is unavailable)", () => {
  it.each([
    ["What if a creator asks above the max fee?", /once with the maximum/i],
    ["why was it escalated, they wanted exclusivity", /ESCALATION \[INV-xxx\]/],
    ["what happens if someone doesn't reply?", /one reminder/i],
    ["how do I connect gmail", /Connect with Google/],
    ["what format should the excel roster be", /Creators:/],
    ["what is the summary email", /Creator outreach summary/],
    ["someone said don't email me again", /no further emails/i],
  ])("%s", (q, expected) => {
    expect(fallbackAnswer(q).answer).toMatch(expected);
  });

  it("falls back gracefully and offers suggestions for anything else", () => {
    const r = fallbackAnswer("what's the weather");
    expect(r.answer.length).toBeGreaterThan(20);
    expect(r.followUps).toEqual(DEFAULT_SUGGESTIONS.slice(0, 3));
  });

  it("the knowledge base states the real rules", () => {
    expect(KNOWLEDGE).toMatch(/ONCE with the maximum/);
    expect(KNOWLEDGE).toMatch(/INV-001 \| CONFIRMED \| 12000/);
    expect(KNOWLEDGE).toMatch(/cannot send emails/i);
  });
});

describe("run snapshot given to the model", () => {
  const run = {
    mode: "live", status: "ACTIVE", total: 2,
    summary: { sentTo: [] },
    invitations: [
      { inviteId: "INV-001", creatorName: "Riya", status: "ESCALATED", standardFee: 10000, maxFee: 14000, finalFee: null, currentOffer: 10000, counterSent: false, clarificationSent: false, reminderSent: false, escalationReason: "exclusivity", note: null, lastError: null, creatorEmail: "secret@x.com" },
      { inviteId: "INV-002", creatorName: "Aarav", status: "CONFIRMED", standardFee: 8000, maxFee: 11000, finalFee: 9000, currentOffer: 9000, counterSent: false, clarificationSent: false, reminderSent: false, escalationReason: null, note: null, lastError: null, creatorEmail: "other@x.com" },
    ],
  } as unknown as RunDetailDTO;

  it("describes statuses and fees", () => {
    const c = runContext(run);
    expect(c).toMatch(/INV-001 Riya: ESCALATED/);
    expect(c).toMatch(/escalated for: exclusivity/);
    expect(c).toMatch(/INV-002 Aarav: CONFIRMED.*agreed ₹9,000/);
    expect(c).toMatch(/2 of 2 invitations settled/);
  });

  it("never includes creator email addresses", () => {
    expect(runContext(run)).not.toMatch(/@/);
  });

  it("handles no open run", () => {
    expect(runContext(null)).toMatch(/No run/);
  });
});
