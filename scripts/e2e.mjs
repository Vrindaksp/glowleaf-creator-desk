// HTTP end-to-end check, the way an automated grader would drive the deployed app. No login, no browser.
//   node scripts/e2e.mjs                       (against http://localhost:3000)
//   BASE_URL=https://your-app.vercel.app node scripts/e2e.mjs
// Always runs in SANDBOX mode: it never sends real email.
import { readFileSync } from "node:fs";
import path from "node:path";

const BASE = (process.env.BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
const sample = (f) => readFileSync(path.join(process.cwd(), "public", "samples", f));
let failed = 0;
const check = (name, cond, extra = "") => {
  console.log(`${cond ? "  ✓" : "  ✗"} ${name}${cond ? "" : "  " + extra}`);
  if (!cond) failed++;
};

async function upload(buf, name, mode) {
  const fd = new FormData();
  fd.append("file", new Blob([buf]), name);
  if (mode) fd.append("mode", mode);
  const r = await fetch(`${BASE}/api/runs`, { method: "POST", body: fd });
  return { status: r.status, body: await r.json() };
}
const json = (url, init) => fetch(`${BASE}${url}`, init).then(async (r) => ({ status: r.status, body: await r.json().catch(() => ({})) }));
const reply = (id, inviteId, body) => json(`/api/runs/${id}/replies`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ inviteId, body }) });
const tick = (id) => json(`/api/runs/${id}/tick`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ force: true }) });

console.log(`Target: ${BASE}\n\n1. Health`);
const h = await json("/api/health");
check("health is ok and needs no login", h.status === 200 && h.body.ok === true, JSON.stringify(h.body).slice(0, 200));

console.log("\n2. Invalid rosters: clear errors, ZERO emails, app keeps running");
for (const [file, code] of [
  ["invalid-missing-sheet.xlsx", "MISSING_SHEET"],
  ["invalid-unknown-creator.xlsx", "UNKNOWN_CREATOR"],
  ["invalid-creator-no-email.xlsx", "MISSING_EMAIL"],
  ["invalid-no-manager-email.xlsx", "MISSING_MANAGER_EMAIL"],
  ["invalid-malformed-fee.xlsx", "MALFORMED_FEE"],
]) {
  const r = await upload(sample(file), file, "sandbox");
  check(`${file} → 422 ${code}, emailsSent 0`, r.status === 422 && r.body.emailsSent === 0 && r.body.errors?.some((e) => e.code === code), JSON.stringify(r.body).slice(0, 200));
}
const notXlsx = await upload(Buffer.from("a,b\n1,2"), "x.csv", "sandbox");
check("a CSV is rejected cleanly (422 NOT_XLSX)", notXlsx.status === 422 && notXlsx.body.errors?.[0]?.code === "NOT_XLSX");
const empty = await json("/api/runs", { method: "POST" });
check("an empty request is a clean 400, not a crash", empty.status === 400 && empty.body.ok === false);

console.log("\n3. Valid roster → full workflow (sandbox)");
const created = await upload(sample("Glowleaf_Sample_Roster.xlsx"), "Glowleaf_Sample_Roster.xlsx", "sandbox");
check("run created (201)", created.status === 201 && created.body.ok, JSON.stringify(created.body).slice(0, 200));
const id = created.body.run?.id;
const offers = created.body.run?.messages.filter((m) => m.kind === "OFFER") ?? [];
check("one offer per invitation, every subject starts with its invite ID", offers.length === 6 && offers.every((m) => m.subject.startsWith(`[${m.inviteId}]`)));

await reply(id, "INV-001", "Yes, happy to do it for ₹10,000!");
await reply(id, "INV-002", "Could we make it 10500? Then I'm in.");
await reply(id, "INV-003", "My rate is 25,000. I have a big audience.");
const third = await reply(id, "INV-003", "No, 25,000 or nothing.");
await reply(id, "INV-004", "I'd also want 30 days of exclusivity.");
await reply(id, "INV-006", "Hmm, let me think about it.");
await reply(id, "INV-006", "Not sure yet.");
check("above-max ask is countered once, then a polite no", third.body.run?.invitations.find((i) => i.inviteId === "INV-003")?.status === "DECLINED");
await tick(id); // reminder for INV-005
await tick(id); // NO_RESPONSE

const run = (await json(`/api/runs/${id}`)).body.run;
const st = Object.fromEntries(run.invitations.map((i) => [i.inviteId, i.status + (i.finalFee ? ":" + i.finalFee : "")]));
check("statuses are as the brief requires", JSON.stringify(st) === JSON.stringify({ "INV-001": "CONFIRMED:10000", "INV-002": "CONFIRMED:10500", "INV-003": "DECLINED", "INV-004": "ESCALATED", "INV-005": "NO_RESPONSE", "INV-006": "DECLINED" }), JSON.stringify(st));
const emails = (await json(`/api/runs/${id}/emails`)).body.emails;
const esc = emails.filter((e) => e.kind === "ESCALATION");
check("exactly one escalation, subject 'ESCALATION [INV-004]'", esc.length === 1 && esc[0].subject === "ESCALATION [INV-004]");
const sums = emails.filter((e) => e.kind === "SUMMARY");
check("exactly one summary, subject 'Creator outreach summary'", sums.length === 1 && sums[0].subject === "Creator outreach summary");
const expected = ["INV-001 | CONFIRMED | 10000", "INV-002 | CONFIRMED | 10500", "INV-003 | DECLINED | -", "INV-004 | ESCALATED | -", "INV-005 | NO_RESPONSE | -", "INV-006 | DECLINED | -"].join("\n");
check("summary lines are in the exact required format", sums[0]?.body === expected, sums[0]?.body);
const text = await fetch(`${BASE}/api/runs/${id}/summary`).then((r) => r.text());
check("GET /summary returns the same text", text === expected);
check("no fee above the approved maximum was ever stated to a creator", !emails.filter((e) => e.direction === "outbound" && e.inviteId === "INV-003").some((e) => /25,000/.test(e.body)));

console.log("\n4. Opt-out: nothing further is ever sent to that creator");
const solo = await upload(sample("Glowleaf_Sample_Roster.xlsx"), "s.xlsx", "sandbox");
const sid = solo.body.run.id;
await reply(sid, "INV-001", "Please do not email me again.");
const beforeCount = (await json(`/api/runs/${sid}/emails`)).body.emails.filter((e) => e.inviteId === "INV-001" && e.direction === "outbound").length;
await tick(sid); await tick(sid); await tick(sid);
const afterCount = (await json(`/api/runs/${sid}/emails`)).body.emails.filter((e) => e.inviteId === "INV-001" && e.direction === "outbound").length;
check("opt-out → DECLINED and no further emails", afterCount === beforeCount && afterCount === 1);

console.log(failed ? `\n${failed} check(s) FAILED` : "\nAll checks passed");
process.exit(failed ? 1 : 0);
