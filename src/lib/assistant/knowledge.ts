// What the in-app assistant knows. Kept factual and short; it mirrors the real rules in negotiation/engine.ts.

export const KNOWLEDGE = `
GLOWLEAF CREATOR DESK: what it is
A web app for Glowleaf Skincare (Mumbai). A brand manager uploads an Excel roster; the app emails every creator an offer, reads their replies, negotiates within approved fees using fixed rules, escalates what needs a human, and emails the manager ONE summary when every creator is confirmed or clearly accounted for. Goal: lock a campaign in a day instead of nine.

THE ROSTER (Excel .xlsx, two sheets)
- "Creators": creator_id, name, email, niche, standard_fee, max_fee.
- "Invitations": invite_id, creator_id, campaign, deliverables, post_deadline, manager_email.
- A template and a sample are downloadable in the app ("Template" / "Try sample"). Deliberately broken samples are under "Try the edge cases".

PRE-FLIGHT CHECK (before anything is sent)
If the file is wrong the manager sees a clear row-by-row list and NO emails are sent. Checked: missing sheet, invitation for a creator not on the Creators sheet, creator with no email, invitation with no manager email, malformed fees, max fee below standard fee, duplicate or malformed IDs, bad dates, a file that isn't a real .xlsx.

NEGOTIATION RULES (decided by fixed code, never by the AI)
1. First email offers the creator's standard fee.
2. Creator asks for more than standard but up to the approved maximum: agree to exactly what they ask. Deal is CONFIRMED.
3. Creator asks for MORE than the maximum: come back ONCE with the maximum (never above it). If they still want more: a polite no (DECLINED). The maximum is never exceeded whatever they say about audience or other offers; the database also refuses it.
4. A deal exists only when the creator clearly says yes to a specific fee. Hedged answers ("maybe", "let me think") never count as a deal.
5. Unclear reply: ask ONCE for clarification. Still unclear: treated as a no (DECLINED).
6. No reply: ONE reminder (default after 45 minutes), then NO RESPONSE after another 45 minutes. The creator is not contacted again.
7. Creator asks not to be emailed again: stop immediately, no acknowledgement, never emailed again (shown as DECLINED).
8. Creator asks for something the brief doesn't cover (exclusivity, ad-usage / content-reuse rights, other changed terms): the app neither agrees nor refuses. Status ESCALATED, the manager gets a separate email with the subject "ESCALATION [INV-xxx]", and the creator gets a neutral note saying the manager will reply. The manager decides and replies to the creator directly.

STATUSES
AWAITING REPLY (offer out, waiting) · CONFIRMED (clear yes to a specific fee) · DECLINED (creator said no, asked too much after the one counter, unclear twice, or opted out) · NO RESPONSE (silent after one reminder) · ESCALATED (needs the manager's decision) · PENDING (offer not delivered yet; it retries).

EMAILS
- Every email to a creator has a subject starting with the invite ID, e.g. "[INV-001] Collaboration invite: Glow Serum Launch".
- Manager emails have fixed subjects: "ESCALATION [INV-004]" and "Creator outreach summary".
- The summary has one line per invitation: "INV-001 | CONFIRMED | 12000", "INV-002 | DECLINED | -", "INV-003 | NO_RESPONSE | -", "INV-004 | ESCALATED | -". It is sent once, when every invitation is settled. In the app it can be copied or downloaded.

MODES
- Live: sends real email from the connected Google (Gmail) account to the real addresses in the roster, and reads replies from that inbox (checked about every 20 seconds while the dashboard is open, and by a background job).
- Sandbox: nothing leaves the app; emails are recorded so the flow can be tested.
- Addresses on example.com-style domains can't receive mail, so they are recorded rather than sent.

TESTING TOOLS
- Reply harness: type a creator's reply (or pick a scenario) and it runs through the same pipeline as a real reply. "Advance time" fast-forwards the reminder / no-response timers one step. "Check replies" polls Gmail now.
- A "Flow" toggle in the header shows who does what from trigger to output; "Take a tour" walks through the app.

AI ROLE
Gemini reads each reply into structured facts (intent, fee, exclusivity, ad rights, opt-out) and drafts polite emails. Code makes every decision, and a guardrail rejects any draft that states a wrong amount, hints at the maximum, claims a deal early or promises something out of brief. If Gemini is unavailable, a rule-based reader and fixed templates are used.

CONNECTING GMAIL
Use "Connect with Google" in Step 1 and tick both permissions (send and read). While the Google app is in Testing mode, only added test users can connect and the connection expires after 7 days.

LIMITS OF THIS ASSISTANT
It can explain the app and the current run. It cannot send emails, change fees, confirm deals or edit anything.
`;

interface Faq {
  test: RegExp;
  answer: string;
  followUps?: string[];
}

/** Used when Gemini is unavailable: short, accurate answers to the most common questions. */
export const FAQS: Faq[] = [
  {
    test: /(max|maximum|above|more than|too much|higher).*(fee|ask|rate|price)|(fee|ask|rate).*(above|over|exceed)/i,
    answer: "If a creator asks for more than the approved maximum, Glowleaf comes back once with the maximum, never above it. If they still want more, it sends a polite no and marks the invitation DECLINED. If they ask for any amount up to the maximum, it agrees to exactly that.",
    followUps: ["What if they ask for less?", "What happens after a polite no?"],
  },
  {
    test: /exclusiv|ad usage|usage rights|escalat/i,
    answer: "Requests for exclusivity or ad-usage rights that the brief doesn't mention are the manager's call. Glowleaf neither agrees nor refuses: the invitation becomes ESCALATED, the manager gets a separate email titled ESCALATION [INV-xxx], and the creator is told the manager will reply. You can see these in the Escalation queue.",
  },
  {
    test: /remind|no response|silent|no reply|(didn|doesn|hasn|haven|don).?t\s+repl|not replied|ignor/i,
    answer: "A creator who hasn't replied gets one reminder (after 45 minutes by default). If there is still no reply after another 45 minutes, the invitation is marked NO RESPONSE and they are not contacted again. In testing, use “Advance time” to fast-forward this.",
  },
  {
    test: /unclear|clarif|vague/i,
    answer: "If a reply is unclear, Glowleaf asks once for clarification. If the next reply is still unclear it is treated as a no (DECLINED). A deal only exists when the creator clearly says yes to a specific fee.",
  },
  {
    test: /opt.?out|unsubscribe|don.?t email|stop email|not.*contact/i,
    answer: "If a creator asks not to be emailed again, Glowleaf stops immediately: no acknowledgement and no further emails. The invitation shows DECLINED and the manager still gets the summary.",
  },
  {
    test: /summary|report|final email/i,
    answer: "When every invitation is settled (CONFIRMED, DECLINED, NO RESPONSE or ESCALATED), the manager receives one email titled “Creator outreach summary”, one line per invitation, e.g. INV-001 | CONFIRMED | 12000. It is sent once, and you can copy or download it in the Summary card.",
  },
  {
    test: /gmail|google|connect|oauth|sender|send.*from/i,
    answer: "Click “Connect with Google” in Step 1 and tick both permissions (send and read email). Live runs then send from that Google account to the real addresses in your roster and read replies from its inbox. Without a connection you can still use Sandbox mode.",
  },
  {
    test: /sandbox|live|test|harness|simulate/i,
    answer: "Live mode sends real email through the connected Gmail account. Sandbox records emails inside the app so you can test safely. The Reply harness lets you type a creator's reply (or pick a scenario) and runs it through the same pipeline; “Advance time” fast-forwards the reminder timers.",
  },
  {
    test: /roster|excel|xlsx|upload|format|template|sheet|column/i,
    answer: "Upload one .xlsx with two sheets. Creators: creator_id, name, email, niche, standard_fee, max_fee. Invitations: invite_id, creator_id, campaign, deliverables, post_deadline, manager_email. Download the template or use “Try sample”. If anything is wrong you get a clear list and nothing is sent.",
  },
  {
    test: /error|invalid|wrong|fail|reject/i,
    answer: "If a roster is rejected you'll see each problem with its sheet and row: a missing sheet, an invitation for a creator who isn't listed, a creator with no email, an invitation with no manager email, a bad fee or date, or a duplicate ID. Fix those and upload again. No emails are sent for an invalid file.",
  },
];

export const DEFAULT_SUGGESTIONS = [
  "How does the negotiation work?",
  "What happens if a creator asks above the max?",
  "Why was an invitation escalated?",
  "How do I test replies?",
];

export function fallbackAnswer(question: string): { answer: string; followUps: string[] } {
  const hit = FAQS.find((f) => f.test.test(question));
  if (hit) return { answer: hit.answer, followUps: hit.followUps ?? DEFAULT_SUGGESTIONS.slice(0, 3) };
  return {
    answer: "I can explain how Glowleaf works (the fee rules, escalations, reminders, the summary, Gmail and sandbox modes) and, when a run is open, what's happening in it. Try one of the suggestions below.",
    followUps: DEFAULT_SUGGESTIONS.slice(0, 3),
  };
}
