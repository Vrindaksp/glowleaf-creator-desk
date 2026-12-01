import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { validateJsonRoster, validateWorkbook } from "@/lib/roster/parse";
import { parseDeadline, parseFee } from "@/lib/roster/validate";
import { CREATOR_HEADERS, FIXTURES, SAMPLE_CREATORS, SAMPLE_INVITATIONS, buildWorkbook } from "../scripts/fixtures-lib";

const codes = (r: { errors: { code: string }[] }) => r.errors.map((e) => e.code);

describe("the official template", () => {
  it("parses Glowleaf_Input_Template.xlsx exactly as provided", async () => {
    const bytes = readFileSync(path.join(process.cwd(), "public", "Glowleaf_Input_Template.xlsx"));
    const r = await validateWorkbook(bytes);
    expect(r.errors).toEqual([]);
    expect(r.ok).toBe(true);
    expect(r.roster?.invitations).toHaveLength(1);
    const inv = r.roster!.invitations[0];
    expect(inv.inviteId).toBe("INV-001");
    expect(inv.creator).toMatchObject({ creatorId: "C001", name: "Riya Kapoor", email: "riya.kapoor@example.com", standardFee: 10000, maxFee: 14000 });
    expect(inv.campaign).toBe("Glow Serum Launch");
    expect(inv.deliverables).toBe("1 Reel and 2 Stories");
    expect(inv.postDeadline).toBe("2026-12-15");
    expect(inv.managerEmail).toBe("manager@example.com");
  });

  it("parses the generated sample roster", async () => {
    const r = await validateWorkbook(await FIXTURES["Glowleaf_Sample_Roster.xlsx"]());
    expect(r.ok).toBe(true);
    expect(r.counts).toEqual({ creators: 6, invitations: 6 });
  });
});

describe("pre-flight validation: every failure mode in the brief", () => {
  it("missing sheet", async () => {
    const r = await validateWorkbook(await FIXTURES["invalid-missing-sheet.xlsx"]());
    expect(r.ok).toBe(false);
    expect(r.roster).toBeNull();
    expect(codes(r)).toContain("MISSING_SHEET");
    expect(r.errors[0].message).toMatch(/Invitations/);
  });

  it("invitation for a creator who isn't on the list", async () => {
    const r = await validateWorkbook(await FIXTURES["invalid-unknown-creator.xlsx"]());
    expect(r.ok).toBe(false);
    const e = r.errors.find((x) => x.code === "UNKNOWN_CREATOR")!;
    expect(e.row).toBe(5);
    expect(e.message).toMatch(/INV-004/);
    expect(e.message).toMatch(/C099/);
  });

  it("creator with no email", async () => {
    const r = await validateWorkbook(await FIXTURES["invalid-creator-no-email.xlsx"]());
    expect(r.ok).toBe(false);
    const e = r.errors.find((x) => x.code === "MISSING_EMAIL")!;
    expect(e.sheet).toBe("Creators");
    expect(e.row).toBe(4);
    expect(e.message).toMatch(/C003/);
    // the invitation that depends on that creator is also flagged, so nothing can slip through
    expect(codes(r)).toContain("UNKNOWN_CREATOR");
  });

  it("invitation with no manager email", async () => {
    const r = await validateWorkbook(await FIXTURES["invalid-no-manager-email.xlsx"]());
    expect(r.ok).toBe(false);
    const e = r.errors.find((x) => x.code === "MISSING_MANAGER_EMAIL")!;
    expect(e.row).toBe(3);
    expect(e.message).toMatch(/INV-002/);
  });

  it("malformed and inconsistent fees are all reported in one pass", async () => {
    const r = await validateWorkbook(await FIXTURES["invalid-malformed-fee.xlsx"]());
    expect(codes(r)).toEqual(expect.arrayContaining(["MALFORMED_FEE", "MAX_BELOW_STANDARD"]));
  });

  it("not an xlsx at all", async () => {
    const r = await validateWorkbook(new TextEncoder().encode("creator_id,name\nC001,Riya"));
    expect(r.ok).toBe(false);
    expect(codes(r)).toEqual(["NOT_XLSX"]);
  });

  it("empty upload", async () => {
    const r = await validateWorkbook(new Uint8Array());
    expect(codes(r)).toEqual(["EMPTY_FILE"]);
  });

  it("corrupted zip does not throw", async () => {
    const r = await validateWorkbook(Uint8Array.from([0x50, 0x4b, 0x03, 0x04, 1, 2, 3, 4, 5, 6]));
    expect(r.ok).toBe(false);
    expect(codes(r)).toEqual(["UNREADABLE_XLSX"]);
  });

  it("empty invitations sheet", async () => {
    const r = await validateWorkbook(await buildWorkbook({ creators: SAMPLE_CREATORS, invitations: [] }));
    expect(r.ok).toBe(false);
    expect(codes(r)).toContain("EMPTY_SHEET");
  });

  it("missing required column", async () => {
    const r = await validateWorkbook(
      await buildWorkbook({
        creators: SAMPLE_CREATORS.map((c) => [c[0], c[1], c[3], c[4], c[5]]),
        creatorHeaders: ["creator_id", "name", "niche", "standard_fee", "max_fee"], // no email column
        invitations: SAMPLE_INVITATIONS,
      }),
    );
    expect(r.ok).toBe(false);
    expect(r.errors.find((e) => e.code === "MISSING_COLUMN")?.message).toMatch(/email/);
  });

  it("duplicate and malformed IDs", async () => {
    const inv = SAMPLE_INVITATIONS.map((r) => [...r]);
    inv[1][0] = "INV-001"; // duplicate
    inv[2][0] = "INV 003"; // space
    const r = await validateWorkbook(await buildWorkbook({ creators: SAMPLE_CREATORS, invitations: inv }));
    expect(codes(r)).toEqual(expect.arrayContaining(["DUPLICATE_ID", "MALFORMED_ID"]));
  });

  it("header-injection attempts in IDs are rejected, so they can never reach a subject line", async () => {
    const inv = SAMPLE_INVITATIONS.map((r) => [...r]);
    inv[0][0] = "INV-001]\r\nBcc: attacker@evil.com";
    const r = await validateWorkbook(await buildWorkbook({ creators: SAMPLE_CREATORS, invitations: inv }));
    expect(codes(r)).toContain("MALFORMED_ID");
  });

  it("bad deadline", async () => {
    const inv = SAMPLE_INVITATIONS.map((r) => [...r]);
    inv[0][4] = "next friday";
    const r = await validateWorkbook(await buildWorkbook({ creators: SAMPLE_CREATORS, invitations: inv }));
    expect(codes(r)).toContain("MALFORMED_DATE");
  });

  it("collects errors from several rows instead of stopping at the first", async () => {
    const cr = SAMPLE_CREATORS.map((c) => [...c]);
    cr[0][2] = null;
    cr[1][2] = "not-an-email";
    const r = await validateWorkbook(await buildWorkbook({ creators: cr, invitations: SAMPLE_INVITATIONS }));
    expect(r.errors.filter((e) => e.sheet === "Creators").length).toBeGreaterThanOrEqual(2);
  });
});

describe("tolerant of reasonable formatting", () => {
  it("accepts friendly header names and ignores blank rows", async () => {
    const r = await validateWorkbook(
      await buildWorkbook({
        creatorHeaders: ["Creator ID", "Name", "Email", "Niche", "Standard Fee", "Max Fee"],
        creators: [...SAMPLE_CREATORS, [null, null, null, null, null, null]],
        invitationHeaders: ["Invite ID", "Creator ID", "Campaign / Product", "Deliverables", "Posting Deadline", "Manager Email"],
        invitations: SAMPLE_INVITATIONS,
      }),
    );
    expect(r.errors).toEqual([]);
    expect(r.ok).toBe(true);
  });

  it("parses fees written as ₹ / commas, rejects words and negatives", () => {
    expect(parseFee("₹12,000")).toEqual({ value: 12000 });
    expect(parseFee("12000")).toEqual({ value: 12000 });
    expect(parseFee(9500.5)).toEqual({ value: 9500.5 });
    expect("error" in parseFee("ten thousand")).toBe(true);
    expect("error" in parseFee("10k")).toBe(true);
    expect("error" in parseFee(-1)).toBe(true);
    expect("error" in parseFee(0)).toBe(true);
    expect("error" in parseFee(null)).toBe(true);
  });

  it("parses ISO, day-first and Excel-serial dates; rejects impossible ones", () => {
    expect(parseDeadline("2026-12-15")).toEqual({ iso: "2026-12-15" });
    expect(parseDeadline("15/12/2026")).toEqual({ iso: "2026-12-15" });
    expect(parseDeadline("15 Dec 2026")).toEqual({ iso: "2026-12-15" });
    expect(parseDeadline(46371)).toEqual({ iso: "2026-12-15" });
    expect("error" in parseDeadline("2026-02-31")).toBe(true);
    expect("error" in parseDeadline("")).toBe(true);
  });
});

describe("JSON input for scripted tests", () => {
  const creators = SAMPLE_CREATORS.map((c) => Object.fromEntries(CREATOR_HEADERS.map((h, i) => [h, c[i]])));
  const invitations = SAMPLE_INVITATIONS.map((r) => ({ invite_id: r[0], creator_id: r[1], campaign: r[2], deliverables: r[3], post_deadline: r[4], manager_email: r[5] }));

  it("accepts the same columns as the workbook", () => {
    const r = validateJsonRoster({ creators, invitations });
    expect(r.ok).toBe(true);
    expect(r.counts.invitations).toBe(6);
  });

  it("reports a missing creators array", () => {
    const r = validateJsonRoster({ invitations });
    expect(r.ok).toBe(false);
    expect(codes(r)).toContain("MISSING_SHEET");
  });

  it("never throws on garbage", () => {
    for (const body of [null, undefined, 5, "x", [], {}, { creators: "no", invitations: 7 }]) {
      expect(() => validateJsonRoster(body)).not.toThrow();
      expect(validateJsonRoster(body).ok).toBe(false);
    }
  });
});
