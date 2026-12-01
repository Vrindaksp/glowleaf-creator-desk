// Builds a roster for a LIVE email test from addresses you pass on the command line (nothing personal is stored in the repo).
//   npx tsx scripts/make-live-roster.ts <creator1@x.com> <creator2@x.com> [manager@x.com]
// Output: local/Glowleaf_Live_Test_Roster.xlsx  (the local/ folder is gitignored)
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { INVITATION_HEADERS, CREATOR_HEADERS, buildWorkbook } from "./fixtures-lib";

const titleCase = (s: string) => s.split(/[._-]+/).filter(Boolean).map((p) => p[0].toUpperCase() + p.slice(1)).join(" ");

async function main() {
  const [a, b, mgr] = process.argv.slice(2);
  if (!a || !b) throw new Error("Usage: make-live-roster.ts <creator1> <creator2> [manager]");
  const manager = mgr ?? b;
  const fees: [number, number][] = [[10000, 14000], [8000, 11000]];
  const creators = [a, b].map((e, i) => [`C00${i + 1}`, titleCase(e.split("@")[0]), e, i === 0 ? "Skincare" : "Lifestyle", fees[i][0], fees[i][1]]);
  const invitations = [a, b].map((_, i) => [`INV-00${i + 1}`, `C00${i + 1}`, "Glow Serum Launch", i === 0 ? "1 Reel and 2 Stories" : "1 Reel", "2026-12-20", manager]);
  const out = path.join(process.cwd(), "local");
  mkdirSync(out, { recursive: true });
  const file = path.join(out, "Glowleaf_Live_Test_Roster.xlsx");
  writeFileSync(file, await buildWorkbook({ creators, invitations, creatorHeaders: CREATOR_HEADERS, invitationHeaders: INVITATION_HEADERS }));
  console.log("wrote", file, "\nmanager =", manager);
}
main().catch((e) => { console.error(e.message); process.exit(1); });
