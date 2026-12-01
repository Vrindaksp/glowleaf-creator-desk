// Builds a roster for a LIVE email test from addresses passed on the command line (nothing personal is stored in the repo).
//   npx tsx scripts/make-live-roster.ts <creator1@x.com> [creator2@x.com ...] [--manager=m@x.com] [--out=name.xlsx]
// Default manager = the last creator. Output goes to local/ (gitignored).
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { INVITATION_HEADERS, CREATOR_HEADERS, buildWorkbook } from "./fixtures-lib";

const titleCase = (s: string) => s.split(/[._-]+/).filter(Boolean).map((p) => p[0].toUpperCase() + p.slice(1)).join(" ");

async function main() {
  const args = process.argv.slice(2);
  const opt = (k: string) => args.find((a) => a.startsWith(`--${k}=`))?.split("=")[1];
  const emails = args.filter((a) => !a.startsWith("--"));
  if (emails.length === 0) throw new Error("Usage: make-live-roster.ts <creator1> [creator2 ...] [--manager=email] [--out=file.xlsx]");
  const manager = opt("manager") ?? emails[emails.length - 1];
  const fees: [number, number][] = [[10000, 14000], [8000, 11000], [9000, 12500], [7500, 10000]];
  const creators = emails.map((e, i) => [`C00${i + 1}`, titleCase(e.split("@")[0]), e, i % 2 === 0 ? "Skincare" : "Lifestyle", fees[i % 4][0], fees[i % 4][1]]);
  const invitations = emails.map((_, i) => [`INV-00${i + 1}`, `C00${i + 1}`, "Glow Serum Launch", i % 2 === 0 ? "1 Reel and 2 Stories" : "1 Reel", "2026-12-20", manager]);
  const out = path.join(process.cwd(), "local");
  mkdirSync(out, { recursive: true });
  const file = path.join(out, opt("out") ?? "Glowleaf_Live_Test_Roster.xlsx");
  writeFileSync(file, await buildWorkbook({ creators, invitations, creatorHeaders: CREATOR_HEADERS, invitationHeaders: INVITATION_HEADERS }));
  console.log("wrote", file, "| manager =", manager);
}
main().catch((e) => { console.error(e.message); process.exit(1); });
