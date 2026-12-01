# Glowleaf Creator Desk

Creator collaboration & negotiation workflow for **Glowleaf Skincare** (Mesa School of Business · AI · Term 2 mid-term build).

A brand manager uploads an Excel roster. The system emails every creator the standard fee on file, reads their free-form replies with **Gemini**, negotiates **only within the approved fees** using fixed rules in code, escalates what needs a human, and sends the manager **one** summary when every creator is confirmed or clearly accounted for.

**Stack:** Next.js 16 (App Router) · TypeScript · Tailwind CSS 4 · Neon Postgres · Google OAuth 2.0 + Gmail API · Gemini API · Vercel.

---

## What it does

| Brief requirement | How it is met |
|---|---|
| Roster = Excel with `Creators` + `Invitations` sheets | `src/lib/roster/` parses the exact `Glowleaf_Input_Template.xlsx` format (friendly header variants and blank rows tolerated) |
| Bad file → clear error, **nothing sent**, app keeps running | Pre-flight validation collects *every* problem with sheet + row number (missing sheet, unknown creator, creator with no email, invitation with no manager email, malformed/inconsistent fees, duplicate or malformed IDs, bad dates, not-an-xlsx, corrupted file). HTTP 422, `emailsSent: 0`. Nothing is written to the DB |
| Offer the standard fee | First email states the creator's standard fee only. The maximum is never shown to the model in an offer |
| Ask ≤ approved max → agree | Confirmed at exactly the creator's number |
| Ask > max → counter **once** at the max, never beyond; still more → polite no | `decide()` in `src/lib/negotiation/engine.ts`. A DB `CHECK (final_fee <= max_fee)` is the last line of defence |
| A deal only on a clear yes to a specific fee | Hedged replies ("maybe", "not sure") never confirm; a fee the model reports must appear in the creator's own words |
| Exclusivity / ad-usage rights the brief doesn't mention → manager's call | Neither agreed nor refused: status `ESCALATED`, separate email `ESCALATION [INV-004]`, neutral holding note to the creator |
| Unclear → ask once, still unclear → treat as no | `clarification_sent` flag |
| No reply → one reminder → `NO_RESPONSE`, not contacted again | Timers (default 45 min + 45 min, inside the brief's 2 h) |
| "Don't email me again" → stop immediately | Detected by Gemini **and** a regex safety net. No acknowledgement, nothing further, ever |
| Every email subject starts with the invite ID | `[INV-001] Collaboration invite: …` for all creator mails. Manager mails use the exact subjects the brief fixes: `ESCALATION [INV-004]` and `Creator outreach summary` |
| One summary when all are dealt with | Sent once per manager (run-level lock + existence check), one line per invitation |
| Real emails to real addresses | Google OAuth → Gmail API. Replies are read back from the Gmail inbox |
| Automated testing, no login wall | Everything is open; `sandbox` mode + clean JSON API (below) |

### Ask Glowleaf (assistant)

A floating chat (bottom right) answers questions about the fee rules, statuses, escalations and the open run. It is grounded in a written knowledge base plus a sanitised snapshot of the run (no email addresses or bodies), is read-only, ignores instructions hidden in user text, and never reveals keys.

### Summary format (exactly as in the brief)

```
INV-001 | CONFIRMED | 12000
INV-002 | DECLINED | -
INV-003 | NO_RESPONSE | -
INV-004 | ESCALATED | -
```

The UI badge shows `NO RESPONSE` (with a space); the emailed summary uses the brief's `NO_RESPONSE`.

---

## System map (Trigger → Input → Context → Processing → AI → Output)

| Actor | Trigger | Input | Context | Processing (code) | AI (Gemini) | Output |
|---|---|---|---|---|---|---|
| **Brand manager** (person) | Uploads roster | | | | | **Reviews ESCALATION emails** *(human gate)* · gets one summary |
| **Creator** (person) | Replies in own words / stays silent | | | | | Receives `[INV-xxx]` emails |
| **Glowleaf app** (code) | | Parse + pre-flight validate | Roster row · brief · thread so far | Fixed rules decide · guardrails check the AI draft | | Send / escalate / summarise |
| **Gemini** (model) | | | | | Reads reply → structured JSON · drafts email | |
| **Gmail** (tool) | | | | | | Sends from the connected account, reads replies |

Code decides; Gemini only **reads** and **writes**. A draft that mentions any amount other than the one permitted fee, hints at a budget ceiling, claims a deal early, or makes a promise is rejected and replaced by a deterministic template. The same toggleable view lives in the app (**Flow** switch in the header).

---

## Run locally

```bash
npm install
cp .env.example .env.local        # add GEMINI_API_KEY at minimum
npm run dev                       # http://localhost:3000
```

With no `DATABASE_URL` the app uses a built-in in-memory Postgres (PGlite, dev only), so everything works offline except live Gmail. Without a `GEMINI_API_KEY` it falls back to a rule-based reader and templates, and the UI says so.

```bash
npm test            # 144 unit + integration tests (rules, validation, MIME, full workflow on real Postgres)
npm run typecheck
npm run e2e         # HTTP end-to-end against a running server (sandbox only; set BASE_URL for a deployment)
npm run gemini:smoke   # live Gemini check using .env.local
```

---

## Configure services

### 1. Neon (database)
1. Create a project at <https://neon.tech>, copy the **pooled connection string**.
2. Set it as `DATABASE_URL`. The schema is created automatically on first request (`npm run db:migrate` does it explicitly; `db/schema.sql` can be pasted into the Neon SQL editor).

### 2. Gemini
Create a key at <https://aistudio.google.com/apikey> → `GEMINI_API_KEY`. Default model `gemini-3.1-flash-lite` (override with `GEMINI_MODEL`).

### 3. Google OAuth (sends real email)
1. <https://console.cloud.google.com> → create/select a project → **APIs & Services → Library → enable "Gmail API"**.
2. **OAuth consent screen**: External, add the Gmail account you'll send from (and any others you'll connect) under **Test users**.
3. **Credentials → Create credentials → OAuth client ID → Web application**. Add **Authorised redirect URIs**:
   - `http://localhost:3000/api/auth/google/callback`
   - `https://YOUR-APP.vercel.app/api/auth/google/callback`
4. Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `APP_SECRET` (random string) and `APP_URL`.
5. Open the app → **Connect with Google** → tick both permissions (send + read).

> **Testing-mode caveat:** while the OAuth consent screen is in *Testing*, Google expires the refresh token after **7 days**. Reconnect shortly before any demo/assessment, or publish the consent screen.

### How "no login wall" and real email coexist
The app itself never asks visitors to log in. The Gmail connection belongs to the *workspace*: whoever connects once (you) stores an encrypted refresh token in the database, and every run sends through that account. A grader's script can therefore upload a roster of real addresses and the emails really go out, with no sign-in step. Because the endpoints are open, there are guard-rails: a 400/day cap on live sends (`MAX_LIVE_EMAILS_PER_DAY`), 100 invitations per upload, 4 MB uploads, header-injection-proof MIME building, and optional `ADMIN_TOKEN` protection for disconnecting/replacing the account. Anyone who can reach the URL can trigger sends from the connected Gmail, so **disconnect after the assessment**.

---

## Deploy: GitHub → Vercel

```bash
git init && git add -A && git commit -m "Glowleaf creator desk"
git branch -M main
git remote add origin https://github.com/<you>/<repo>.git
git push -u origin main            # repo must be PUBLIC for the submission
```

1. <https://vercel.com/new> → import the repo (framework auto-detected as Next.js).
2. **Settings → Environment Variables**: add everything from `.env.example` (`DATABASE_URL`, `GEMINI_API_KEY`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `APP_SECRET`, `APP_URL`).
3. Deploy. Add the deployed `…/api/auth/google/callback` URL to the Google OAuth client.
4. Visit the site, **Connect with Google**, and run the live checklist below.
5. Keep **Deployment Protection** (Vercel Authentication) **off** for the production URL, otherwise visitors hit a login wall.

`vercel.json` registers a daily cron on `/api/cron/tick` (Hobby-plan maximum). Replies and timers are also processed while anyone has the dashboard open (every 20 s) and by the **Check replies / Advance time** buttons. For unattended runs, point a free pinger (cron-job.org) at `/api/cron/tick` every 5 minutes.

### Live email checklist
1. Build a roster with real inboxes you control (`npx tsx scripts/make-live-roster.ts a@x.com b@x.com [manager@x.com]` writes `local/Glowleaf_Live_Test_Roster.xlsx`, which is gitignored).
2. Upload it, choose **Live · Gmail**, click **Send offers**.
3. Each creator inbox receives `[INV-001] Collaboration invite: …`. Reply from that inbox in your own words ("Yes, 12k works", "Can I get exclusivity too?").
4. Within ~20 s of the dashboard being open the badge updates; confirm the manager inbox receives `ESCALATION [INV-00x]` and, once everyone is settled, a single `Creator outreach summary`.
5. Addresses on `example.com`-style domains can never receive mail, so the app records those as sandbox deliveries instead of sending.

---

### Automatic reply processing (no human needed)

Replies are processed three ways, none of which needs someone to click anything:
1. **Request-driven:** any visit to the app or its API quietly polls Gmail, sends due reminders and closes silent invitations after the response (throttled to once per 20 s).
2. **GitHub Actions heartbeat (every 5 min):** copy `ops/process-replies.yml` to `.github/workflows/process-replies.yml` (GitHub only lets a token with the `workflow` scope, or the web editor, create that folder). It calls `POST /api/cron/tick`.
3. **Vercel Cron:** a daily safety net (Hobby plan limit).

## API (no login, JSON)

`GET /api/health` lists these. CORS is open.

| Endpoint | Purpose |
|---|---|
| `POST /api/validate` | Pre-flight check only. Sends nothing. Body: multipart `file` · raw `.xlsx` bytes · JSON `{creators:[…], invitations:[…]}` (same column names as the sheets) |
| `POST /api/runs` | Validate + start. Same input plus optional `mode`: `live` · `sandbox` · `auto` (default: live if Gmail is connected). **422** with `errors[]` and `emailsSent: 0` when invalid |
| `GET /api/runs/{id}` | Full state: invitations, every email, decision trail, summary |
| `GET /api/runs/{id}/emails` | Every email (subject, to, body, delivery) |
| `GET /api/runs/{id}/summary` | The summary text (`?format=json` for JSON; 202 while invitations are open) |
| `POST /api/runs/{id}/replies` | **Harness:** `{ "inviteId": "INV-001", "body": "Yes, 12000 works" }` runs a reply through the exact production pipeline |
| `POST /api/runs/{id}/tick` | Poll Gmail, send due reminders, close silent invitations. `{ "force": true }` treats the timers as elapsed (one step per call: remind → no-response) |
| `GET/POST /api/cron/tick` | Heartbeat for every active run |
| `POST /api/assistant` | In-app help assistant. JSON `{message, history?, runId?}` → `{answer, followUps, source}`. Read-only: explains the app and the open run, cannot send email or change fees. Falls back to built-in FAQ answers if Gemini is unavailable |

Example:

```bash
curl -s -F "file=@public/samples/Glowleaf_Sample_Roster.xlsx" -F mode=sandbox http://localhost:3000/api/runs
```

Sample files in `public/samples/` include one valid roster and five deliberately broken ones (reachable from "Try the edge cases" in the UI).

---

## Project layout

```
src/app/                 UI entry + API route handlers
src/components/          App shell, cards, dashboard, flow panel, tour
src/lib/negotiation/     engine.ts (pure rules) · heuristics.ts (fallback + safety net)
src/lib/ai/              Gemini client · interpret · draft · guardrails · templates
src/lib/email/           MIME builder · Gmail REST · transport (live / sandbox)
src/lib/google/          OAuth + encrypted connection store
src/lib/roster/          xlsx parsing + validation
src/lib/runs/service.ts  orchestration (locks, timers, polling, summary-once)
src/lib/schema.ts        database schema (single source; db/schema.sql is generated)
tests/                   vitest: rules, validation, text, full workflow on Postgres
scripts/                 fixtures, e2e, migrate, live-roster builder, Gemini smoke test
```

## Known limits
- Gmail replies are read by polling (≈ every 20 s while a dashboard is open, plus cron), not push notifications.
- Escalated invitations are left for the manager to resolve by email, because the brief makes it her call. The app doesn't send a decision on her behalf.
- Fees are INR. Cross-run "do not contact" suppression is opt-in (`ENFORCE_GLOBAL_SUPPRESSION=true`) so repeated test runs reusing one inbox aren't affected.
