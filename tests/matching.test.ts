import { describe, expect, it } from "vitest";
import { pickReplyTarget } from "@/lib/runs/service";

const inv = { id: "uuid-1", creator_email: "semaltika@x.com", thread_id: "T-OURS" };
const sent = new Map([["<our-offer@mail.gmail.com>", "uuid-1"]]);

describe("which emails count as a creator's reply (regression: another system used the same [INV-001] subjects)", () => {
  it("a message in our Gmail thread is a reply", () => {
    expect(pickReplyTarget([inv], { from: "semaltika@x.com", threadId: "T-OURS", inReplyTo: null, references: null }, sent)).toBe(inv);
  });

  it("a message whose In-Reply-To points at an email we sent is a reply, even in another thread", () => {
    expect(pickReplyTarget([inv], { from: "semaltika@x.com", threadId: "T-OTHER", inReplyTo: "<our-offer@mail.gmail.com>", references: null }, sent)).toBe(inv);
    expect(pickReplyTarget([inv], { from: "semaltika@x.com", threadId: "T-OTHER", inReplyTo: null, references: "<a@b> <our-offer@mail.gmail.com>" }, sent)).toBe(inv);
  });

  it("an unrelated email from the same creator with a look-alike [INV-001] subject is NOT a reply", () => {
    // Different thread, no reference to anything we sent: exactly what another outreach system produces.
    expect(pickReplyTarget([inv], { from: "semaltika@x.com", threadId: "T-THEIRS", inReplyTo: null, references: null }, sent)).toBeUndefined();
    expect(pickReplyTarget([inv], { from: "semaltika@x.com", threadId: "T-THEIRS", inReplyTo: "<theirs@other>", references: "<x@y>" }, sent)).toBeUndefined();
  });

  it("someone else's email in our thread is not attributed to this creator", () => {
    expect(pickReplyTarget([inv], { from: "stranger@x.com", threadId: "T-OURS", inReplyTo: null, references: null }, sent)).toBeUndefined();
  });

  it("sender matching is case-insensitive", () => {
    expect(pickReplyTarget([inv], { from: "SEMALTIKA@X.COM", threadId: "T-OURS", inReplyTo: null, references: null }, sent)).toBe(inv);
  });
});
