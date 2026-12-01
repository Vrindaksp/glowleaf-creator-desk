// Records a captioned screen demo of the DEPLOYED app (sandbox mode only: no real email is sent by this script).
//   node scripts/record-demo.mjs              -> demo/glowleaf-demo.webm
//   BASE_URL=https://your-app.vercel.app node scripts/record-demo.mjs
import { chromium } from "playwright-core";
import { mkdirSync, readdirSync, renameSync, rmSync } from "node:fs";
import path from "node:path";

const BASE = (process.env.BASE_URL ?? "https://glowleaf-creator-desk-nine.vercel.app").replace(/\/$/, "");
const LIVE_RUN = process.env.LIVE_RUN ?? "8b838b54-0e36-400d-b905-a84699d5de27"; // a finished real-email run, shown read-only
const OUT = path.join(process.cwd(), "demo");
const TMP = path.join(OUT, "_raw");
rmSync(TMP, { recursive: true, force: true });
mkdirSync(TMP, { recursive: true });

const browser = await chromium.launch({ channel: "chrome", headless: true });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 760 }, recordVideo: { dir: TMP, size: { width: 1280, height: 760 } } });
const page = await ctx.newPage();
const wait = (ms) => page.waitForTimeout(ms);

async function caption(text, ms = 3200) {
  await page.evaluate((t) => {
    let el = document.getElementById("demo-caption");
    if (!el) {
      el = document.createElement("div");
      el.id = "demo-caption";
      el.style.cssText = "position:fixed;left:50%;bottom:26px;transform:translateX(-50%);z-index:2147483647;max-width:min(920px,92vw);padding:14px 24px;border-radius:999px;background:rgba(24,20,31,.9);color:#fff;font:500 18px/1.35 system-ui,Segoe UI,sans-serif;text-align:center;box-shadow:0 20px 50px rgba(0,0,0,.35);backdrop-filter:blur(8px);transition:opacity .25s";
      document.body.appendChild(el);
    }
    el.textContent = t;
    el.style.opacity = "1";
  }, text);
  await wait(ms);
}
const hideCaption = () => page.evaluate(() => { const e = document.getElementById("demo-caption"); if (e) e.style.opacity = "0"; });
const scrollTo = async (sel, block = "center") => { await page.locator(sel).first().scrollIntoViewIfNeeded(); await page.evaluate(([s, b]) => document.querySelector(s)?.scrollIntoView({ behavior: "smooth", block: b }), [sel, block]); await wait(900); };
async function reply(invite, text, chipLabel) {
  await scrollTo("[data-tour=harness]", "center");
  await page.selectOption("[data-testid=harness-invite]", invite);
  if (chipLabel) await page.getByRole("button", { name: chipLabel, exact: true }).click();
  if (text) await page.fill("[data-testid=harness-text]", text);
  await wait(700);
  await page.click("[data-testid=harness-send]");
  await page.waitForFunction(() => !document.querySelector("[data-testid=harness-send]")?.textContent?.includes("Processing"), null, { timeout: 60000 });
  await wait(1400);
}

try {
  // 1 ─ Intro
  await page.goto(BASE, { waitUntil: "networkidle" });
  await page.evaluate(() => { try { localStorage.setItem("glowleaf.intro.dismissed", "true"); localStorage.removeItem("glowleaf.runs"); } catch {} });
  await page.reload({ waitUntil: "networkidle" });
  await caption("Glowleaf Creator Desk: lock every creator deal in a day. No login needed.", 3800);

  // 2 ─ Tour
  await caption("A guided tour is always one click away in the header.", 2200);
  await page.click("[data-testid=take-tour]");
  await wait(1500);
  for (let i = 0; i < 3; i++) { await page.click("[data-testid=tour-next]"); await wait(1700); }
  await page.keyboard.press("Escape");
  await wait(500);

  // 3 ─ Pre-flight validation: bad file => clear errors, zero emails
  await scrollTo("[data-tour=upload]");
  await caption("Pre-flight check. First, a roster with an invitation for a creator who isn't on the list…", 3000);
  await page.setInputFiles("[data-testid=roster-file-input]", path.join(process.cwd(), "public", "samples", "invalid-unknown-creator.xlsx"));
  await page.waitForSelector("[data-testid=validation-errors]");
  await wait(600);
  await caption("Clear, row-by-row error. Zero emails were sent, and the app keeps running.", 4200);
  await page.getByRole("button", { name: "Choose another file" }).click();
  await wait(500);
  await page.setInputFiles("[data-testid=roster-file-input]", path.join(process.cwd(), "public", "samples", "invalid-creator-no-email.xlsx"));
  await page.waitForSelector("[data-testid=validation-errors]");
  await caption("Same for a creator with no email, or an invitation with no manager email.", 3600);
  await page.getByRole("button", { name: "Choose another file" }).click();

  // 4 ─ Valid roster
  await page.setInputFiles("[data-testid=roster-file-input]", path.join(process.cwd(), "public", "samples", "Glowleaf_Sample_Roster.xlsx"));
  await page.waitForSelector("[data-testid=validation-ok]");
  await caption("A valid roster: 6 creators, each offered their standard fee.", 3200);
  await page.locator("[data-testid=mode-toggle]").getByRole("radio", { name: "Sandbox" }).click();
  await caption("Sandbox mode records emails instead of sending, so this demo is safe. Live mode sends real Gmail.", 4200);
  await page.click("[data-testid=send-offers]");
  await page.waitForSelector("[data-testid=invitation-row]", { timeout: 90000 });
  await wait(2500);
  await scrollTo("[data-tour=invitations]", "start");
  await caption("Six offers out, each subject starts with its invite ID. Every creator has a live status badge.", 4200);

  // 5 ─ Negotiation scenarios through the reply harness
  await caption("Now the reply harness: it runs creator replies through the exact same pipeline as real email.", 3800);
  await reply("INV-001", null, "Accept");
  await caption("INV-001 says yes → CONFIRMED at the standard fee.", 2600);
  await reply("INV-002", null, "Ask within max");
  await caption("INV-002 asks for more, but within the approved maximum → agreed at exactly their ask.", 3400);
  await reply("INV-003", null, "Ask above max");
  await caption("INV-003 asks above the maximum → we counter ONCE at the max, never above it.", 3600);
  await reply("INV-003", "Sorry, I can't go below that. It's my final rate.", null);
  await caption("Still too high → a polite no. The approved maximum is never exceeded.", 3400);
  await reply("INV-004", null, "Wants exclusivity");
  await scrollTo("[data-tour=escalations]");
  await caption("INV-004 wants exclusivity, which the brief doesn't cover → ESCALATED. The manager gets an ESCALATION email.", 4600);
  await reply("INV-006", "Hmm, let me think about it.", null);
  await reply("INV-006", "Not sure yet.", null);
  await caption("INV-006: unclear → one clarification, still unclear → treated as a no.", 3400);

  // 6 ─ Silence: reminder then NO RESPONSE
  await scrollTo("[data-tour=harness]");
  await caption("INV-005 never replies. 'Advance time' fast-forwards the reminder timer…", 3200);
  await page.click("[data-testid=harness-advance]");
  await wait(2500);
  await caption("One reminder sent. Still silent…", 2200);
  await page.click("[data-testid=harness-advance]");
  await wait(2800);

  // 7 ─ Summary
  await scrollTo("[data-tour=summary]");
  await page.waitForSelector("[data-testid=summary-text]", { timeout: 60000 });
  await caption("Everyone is accounted for → the manager gets ONE 'Creator outreach summary' email, in the exact required format.", 5200);
  await page.click("[data-testid=copy-summary]");
  await wait(1200);
  await scrollTo("[data-testid=mailbox]", "center");
  await caption("Every email is listed: subjects start with [INV-xxx], and the manager mails use the fixed subjects.", 4200);

  // 8 ─ Flow + assistant
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "smooth" }));
  await wait(900);
  await page.click("[data-testid=flow-toggle]");
  await wait(900);
  await caption("The Flow toggle shows who does what: code decides, Gemini only reads and writes, a human reviews escalations.", 5000);
  await page.click("[data-testid=flow-toggle]");
  await page.click("[data-testid=assistant-launcher]");
  await page.fill("[data-testid=assistant-input]", "What happens if a creator asks for more than the max fee?");
  await wait(600);
  await page.click("[data-testid=assistant-send]");
  await page.waitForFunction(() => document.querySelectorAll("[data-testid=assistant-panel] p").length >= 3, null, { timeout: 40000 });
  await wait(1200);
  await caption("The built-in assistant answers questions about the rules and your run.", 4000);
  await page.keyboard.press("Escape");

  // 9 ─ A real email run (read-only view)
  await page.goto(`${BASE}/?run=${LIVE_RUN}`, { waitUntil: "networkidle" });
  await wait(1500);
  await scrollTo("[data-tour=invitations]", "start");
  await caption("And a REAL run: the offer went out through Gmail, the creator replied by email, and the app confirmed the deal.", 5200);
  await page.locator("[data-testid=invitation-row] button").first().click();
  await wait(1500);
  await scrollTo("[data-testid=invitation-row]", "center");
  await caption("The creator's actual reply, how Gemini read it, and the decision trail: all auditable.", 5000);
  await hideCaption();
  await wait(800);
} finally {
  await ctx.close();
  await browser.close();
}

const file = readdirSync(TMP).find((f) => f.endsWith(".webm"));
if (file) {
  renameSync(path.join(TMP, file), path.join(OUT, "glowleaf-demo.webm"));
  rmSync(TMP, { recursive: true, force: true });
  console.log("saved", path.join("demo", "glowleaf-demo.webm"));
}
