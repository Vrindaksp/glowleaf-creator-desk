// Records a narrated screen demo of the DEPLOYED app (sandbox mode only: no real email is sent by this script),
// then mixes the voice track and encodes a small H.264 mp4.
//   node scripts/record-demo.mjs               record + voice + mix  -> demo/glowleaf-demo.mp4
//   MIX_ONLY=1 node scripts/record-demo.mjs    redo only the mix from a finished recording
//   BASE_URL=https://your-app.vercel.app node scripts/record-demo.mjs
// Voice: offline Windows speech (scripts/tts.ps1). Each spoken line holds the screen until it has finished, so picture and voice stay in sync.
import { chromium } from "playwright-core";
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const FFMPEG = require("@ffmpeg-installer/ffmpeg").path;

const BASE = (process.env.BASE_URL ?? "https://glowleaf-creator-desk-nine.vercel.app").replace(/\/$/, "");
const LIVE_RUN = process.env.LIVE_RUN ?? "8b838b54-0e36-400d-b905-a84699d5de27"; // a finished real-email run, shown read-only with names masked
const MIX_ONLY = process.env.MIX_ONLY === "1";
const OUT = path.join(process.cwd(), "demo");
const TMP = path.join(OUT, "_raw");
const AUDIO = path.join(OUT, "_audio");
mkdirSync(OUT, { recursive: true });

// ───────────────────────────── the script (what is said, and shown as the caption) ─────────────────────────────
const LINES = {
  intro: "Glowleaf Creator Desk helps a skincare brand lock creator collaborations in a day. No login is needed to use it.",
  tour: "A guided tour is always one click away in the header.",
  bad1: "First, the pre-flight check. This roster has an invitation for a creator who isn't on the creators list.",
  bad1b: "The app tells the manager exactly what's wrong, row by row. Zero emails are sent, and the app keeps running.",
  bad2: "The same happens for a creator with no email, or an invitation with no manager email.",
  valid: "Now a valid roster with six creators. Each one will be offered their standard fee.",
  sandbox: "I'm using sandbox mode so this demo is safe. Live mode sends real email through Gmail.",
  sent: "Six offers are out. Every email subject starts with its invite ID, and each creator has a live status badge.",
  harness: "The reply harness lets me type a creator's reply. It goes through exactly the same pipeline as a real email.",
  inv1: "Invitation one says yes, so it's confirmed at the standard fee.",
  inv2: "Invitation two asks for more, but within the approved maximum, so we agree to exactly their ask.",
  inv3: "Invitation three asks above the maximum. We counter once at the maximum, never above it.",
  inv3b: "They still push back, so the answer is a polite no. The approved ceiling is never exceeded.",
  inv4: "Invitation four asks for exclusivity, which the brief doesn't cover. The system neither agrees nor refuses. It escalates to the manager with a separate email.",
  inv6: "Invitation six gives unclear answers. We ask once for clarification, and if it's still unclear, it's treated as a no.",
  silent: "Invitation five never replies. Advance time shows the timer. First, one reminder is sent.",
  silent2: "Still silent, so it's marked no response, and the creator is never contacted again.",
  summary: "Everyone is accounted for, so the manager receives one Creator outreach summary email, in the exact format the brief asks for.",
  mailbox: "Every email is listed. Creator emails start with the invite ID, and the manager emails use the fixed subject lines.",
  flow: "The flow view shows who does what. Code makes every decision, Gemini only reads and writes, and a human reviews every escalation.",
  assistant: "The built-in assistant answers questions about the rules and about your run.",
  real: "And here is a real run. The offer went out through Gmail, the creator replied by email, and the app confirmed the deal.",
  real2: "Open the thread to see the creator's actual reply, how Gemini read it, and the full decision trail.",
  outro: "That's Glowleaf: fast, rule-bound, and every decision is auditable. Thank you for watching.",
};

// ───────────────────────────── helpers ─────────────────────────────
function readWav(file) {
  const b = readFileSync(file);
  const byteRate = b.readUInt32LE(28);
  const sampleRate = b.readUInt32LE(24);
  let i = 12;
  while (i < b.length - 8) {
    const id = b.toString("ascii", i, i + 4);
    const size = b.readUInt32LE(i + 4);
    if (id === "data") return { pcm: b.subarray(i + 8, i + 8 + size), seconds: size / byteRate, sampleRate };
    i += 8 + size + (size % 2);
  }
  throw new Error("no data chunk in " + file);
}

/** Phase 1: synthesise every line to a WAV with the offline Windows voice. */
function makeVoice() {
  rmSync(AUDIO, { recursive: true, force: true });
  mkdirSync(AUDIO, { recursive: true });
  writeFileSync(path.join(AUDIO, "lines.json"), JSON.stringify(LINES), "utf8");
  const r = spawnSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", path.join("scripts", "tts.ps1"), path.join(AUDIO, "lines.json"), AUDIO], { encoding: "utf8" });
  if (r.status !== 0) throw new Error("TTS failed: " + (r.stderr || r.stdout));
  console.log(r.stdout.trim());
}

/** Phase 2: drive the deployed app, holding each scene until its line has been spoken. Writes demo/starts.json. */
async function record() {
  rmSync(TMP, { recursive: true, force: true });
  mkdirSync(TMP, { recursive: true });
  const DUR = Object.fromEntries(Object.keys(LINES).map((k) => [k, readWav(path.join(AUDIO, k + ".wav")).seconds]));

  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 760 }, recordVideo: { dir: TMP, size: { width: 1280, height: 760 } } });
  const page = await ctx.newPage();
  const t0 = Date.now();
  const starts = [];
  const wait = (ms) => page.waitForTimeout(ms);

  async function say(id, extraMs = 450) {
    await page.evaluate((t) => {
      let el = document.getElementById("demo-caption");
      if (!el) {
        el = document.createElement("div");
        el.id = "demo-caption";
        el.style.cssText = "position:fixed;left:50%;bottom:26px;transform:translateX(-50%);z-index:2147483647;max-width:min(920px,92vw);padding:14px 24px;border-radius:28px;background:rgba(24,20,31,.9);color:#fff;font:500 18px/1.4 system-ui,Segoe UI,sans-serif;text-align:center;box-shadow:0 20px 50px rgba(0,0,0,.35);backdrop-filter:blur(8px);transition:opacity .25s";
        document.body.appendChild(el);
      }
      el.textContent = t;
      el.style.opacity = "1";
    }, LINES[id]);
    starts.push({ id, ms: Date.now() - t0 });
    await wait(Math.round(DUR[id] * 1000) + extraMs);
  }
  const hideCaption = () => page.evaluate(() => { const e = document.getElementById("demo-caption"); if (e) e.style.opacity = "0"; });
  const scrollTo = async (sel, block = "center") => { await page.locator(sel).first().scrollIntoViewIfNeeded(); await page.evaluate(([s, b]) => document.querySelector(s)?.scrollIntoView({ behavior: "smooth", block: b }), [sel, block]); await wait(900); };
  async function reply(invite, text, chipLabel) {
    await scrollTo("[data-tour=harness]", "center");
    await page.selectOption("[data-testid=harness-invite]", invite);
    if (chipLabel) await page.getByRole("button", { name: chipLabel, exact: true }).click();
    if (text) await page.fill("[data-testid=harness-text]", text);
    await wait(600);
    await page.click("[data-testid=harness-send]");
    await page.waitForFunction(() => !document.querySelector("[data-testid=harness-send]")?.textContent?.includes("Processing"), null, { timeout: 60000 });
    await wait(1200);
  }
  const sample = (f) => path.join(process.cwd(), "public", "samples", f);

  try {
    await page.goto(BASE, { waitUntil: "networkidle" });
    await page.evaluate(() => { try { localStorage.setItem("glowleaf.intro.dismissed", "true"); localStorage.removeItem("glowleaf.runs"); } catch {} });
    await page.reload({ waitUntil: "networkidle" });
    await say("intro");

    await say("tour", 200);
    await page.click("[data-testid=take-tour]");
    await wait(1400);
    for (let i = 0; i < 3; i++) { await page.click("[data-testid=tour-next]"); await wait(1500); }
    await page.keyboard.press("Escape");
    await wait(400);

    await scrollTo("[data-tour=upload]");
    await say("bad1", 200);
    await page.setInputFiles("[data-testid=roster-file-input]", sample("invalid-unknown-creator.xlsx"));
    await page.waitForSelector("[data-testid=validation-errors]");
    await say("bad1b");
    await page.getByRole("button", { name: "Choose another file" }).click();
    await wait(400);
    await page.setInputFiles("[data-testid=roster-file-input]", sample("invalid-creator-no-email.xlsx"));
    await page.waitForSelector("[data-testid=validation-errors]");
    await say("bad2");
    await page.getByRole("button", { name: "Choose another file" }).click();

    await page.setInputFiles("[data-testid=roster-file-input]", sample("Glowleaf_Sample_Roster.xlsx"));
    await page.waitForSelector("[data-testid=validation-ok]");
    await say("valid");
    await page.locator("[data-testid=mode-toggle]").getByRole("radio", { name: "Sandbox" }).click();
    await say("sandbox");
    await page.click("[data-testid=send-offers]");
    await page.waitForSelector("[data-testid=invitation-row]", { timeout: 90000 });
    await wait(2200);
    await scrollTo("[data-tour=invitations]", "start");
    await say("sent");

    await say("harness");
    await reply("INV-001", null, "Accept");
    await say("inv1", 200);
    await reply("INV-002", null, "Ask within max");
    await say("inv2", 200);
    await reply("INV-003", null, "Ask above max");
    await say("inv3", 200);
    await reply("INV-003", "Sorry, I can't go below that. It's my final rate.", null);
    await say("inv3b", 200);
    await reply("INV-004", null, "Wants exclusivity");
    await scrollTo("[data-tour=escalations]");
    await say("inv4");
    await reply("INV-006", "Hmm, let me think about it.", null);
    await reply("INV-006", "Not sure yet.", null);
    await say("inv6", 200);

    await scrollTo("[data-tour=harness]");
    await page.click("[data-testid=harness-advance]");
    await say("silent", 300);
    await page.click("[data-testid=harness-advance]");
    await say("silent2", 300);

    await scrollTo("[data-tour=summary]");
    await page.waitForSelector("[data-testid=summary-text]", { timeout: 60000 });
    await say("summary");
    await page.click("[data-testid=copy-summary]");
    await wait(800);
    await scrollTo("[data-testid=mailbox]", "center");
    await say("mailbox");

    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "smooth" }));
    await wait(800);
    await page.click("[data-testid=flow-toggle]");
    await wait(800);
    await say("flow");
    await page.click("[data-testid=flow-toggle]");
    await page.click("[data-testid=assistant-launcher]");
    await page.fill("[data-testid=assistant-input]", "What happens if a creator asks for more than the max fee?");
    await wait(500);
    await page.click("[data-testid=assistant-send]");
    await page.waitForFunction(() => document.querySelectorAll("[data-testid=assistant-panel] p").length >= 3, null, { timeout: 40000 });
    await say("assistant");
    await page.keyboard.press("Escape");

    // A real run, read-only. Names and addresses are masked before anything is shown.
    await page.goto(`${BASE}/?run=${LIVE_RUN}`, { waitUntil: "networkidle" });
    await page.evaluate(() => {
      const mask = (s) => s.replace(/([A-Za-z0-9])[A-Za-z0-9._-]*@([A-Za-z0-9.-]+\.[a-z]{2,})/gi, "$1•••@$2").replace(/Aryan( Wadhwa)?/g, "Creator").replace(/Wadhwa/g, "").replace(/Vrinda/g, "Glowleaf");
      const walk = () => { const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let t; while ((t = w.nextNode())) { const m = mask(t.nodeValue); if (m !== t.nodeValue) t.nodeValue = m; } };
      walk();
      new MutationObserver(walk).observe(document.body, { childList: true, subtree: true, characterData: true });
    });
    await wait(1200);
    await scrollTo("[data-tour=invitations]", "start");
    await say("real");
    await page.locator("[data-testid=invitation-row] button").first().click();
    await wait(1200);
    await scrollTo("[data-testid=invitation-row]", "center");
    await say("real2");
    await say("outro");
    await hideCaption();
    await wait(600);
  } finally {
    await ctx.close();
    await browser.close();
  }

  const raw = readdirSync(TMP).find((f) => f.endsWith(".webm"));
  if (!raw) throw new Error("no video was recorded");
  renameSync(path.join(TMP, raw), path.join(OUT, "glowleaf-demo.webm"));
  rmSync(TMP, { recursive: true, force: true });
  writeFileSync(path.join(OUT, "starts.json"), JSON.stringify(starts));
}

/** Phase 3: place every clip at its start time in ONE wav (no reliance on ffmpeg's mixer), then encode a small mp4. */
function mix() {
  const starts = JSON.parse(readFileSync(path.join(OUT, "starts.json"), "utf8"));
  const clips = starts.map((s) => ({ ...s, ...readWav(path.join(AUDIO, s.id + ".wav")) }));
  const rate = clips[0].sampleRate;
  const endSec = Math.max(...clips.map((c) => c.ms / 1000 + c.seconds)) + 1;
  const track = Buffer.alloc(Math.ceil(endSec * rate) * 2);
  for (const c of clips) {
    const offset = Math.max(0, Math.round(((c.ms - 150) / 1000) * rate)) * 2;
    c.pcm.copy(track, offset, 0, Math.min(c.pcm.length, track.length - offset));
  }
  const header = Buffer.alloc(44);
  header.write("RIFF", 0); header.writeUInt32LE(36 + track.length, 4); header.write("WAVEfmt ", 8);
  header.writeUInt32LE(16, 16); header.writeUInt16LE(1, 20); header.writeUInt16LE(1, 22);
  header.writeUInt32LE(rate, 24); header.writeUInt32LE(rate * 2, 28); header.writeUInt16LE(2, 32); header.writeUInt16LE(16, 34);
  header.write("data", 36); header.writeUInt32LE(track.length, 40);
  const voice = path.join(OUT, "_voice.wav");
  writeFileSync(voice, Buffer.concat([header, track]));

  const mp4 = path.join(OUT, "glowleaf-demo.mp4");
  const enc = spawnSync(
    FFMPEG,
    ["-y", "-hide_banner", "-loglevel", "error", "-i", path.join(OUT, "glowleaf-demo.webm"), "-i", voice, "-map", "0:v", "-map", "1:a", "-vf", "fps=20,scale=1280:-2", "-c:v", "libx264", "-preset", "slow", "-crf", "23", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "96k", "-ar", "44100", "-shortest", "-movflags", "+faststart", mp4],
    { encoding: "utf8" },
  );
  if (enc.status !== 0) throw new Error("ffmpeg failed: " + enc.stderr);
  rmSync(voice, { force: true });
  console.log(`saved ${path.join("demo", "glowleaf-demo.mp4")}  ${(statSync(mp4).size / 1048576).toFixed(2)} MB  (${starts.length} narrated lines)`);
}

if (!MIX_ONLY) {
  makeVoice();
  await record();
}
mix();
