// Quick live check of the Gemini path (npm run gemini:smoke). Reads GEMINI_API_KEY from the environment.
import { interpretReply } from "../src/lib/ai/interpret";
import { draftEmail } from "../src/lib/ai/draft";

async function main() {
  const base = { creatorName: "Riya Kapoor", campaign: "Glow Serum Launch", deliverables: "1 Reel and 2 Stories", postDeadline: "2026-12-15", currentOffer: 10000, lastOutboundKind: "OFFER" as const, lastOutboundBody: null };
  const replies = [
    "Hi! Love the product. I'd do it for 12k.",
    "I have 150k followers and another brand offered 30000, so I need 25,000.",
    "Yes, count me in at the fee you mentioned!",
    "Can I also get exclusivity for a month? Otherwise 10000 is fine.",
    "Please don't email me again.",
    "Let me think about it...",
  ];
  for (const reply of replies) {
    const r = await interpretReply({ ...base, reply });
    console.log(`[${r.source}] "${reply}"\n   ->`, JSON.stringify({ ...r.interpretation, summary: undefined }), r.notes.join(" | "));
  }
  const d = await draftEmail({ action: "COUNTER", creatorName: "Riya Kapoor", campaign: "Glow Serum Launch", deliverables: "1 Reel and 2 Stories", postDeadline: "2026-12-15", fee: 14000, lastReply: replies[1] });
  console.log(`\n[${d.source}] ${d.note ?? ""}\n${d.body}`);
}
main().catch((e) => { console.error(e); process.exit(1); });
