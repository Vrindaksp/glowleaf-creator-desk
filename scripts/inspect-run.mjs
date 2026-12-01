// Read-only: print how messages in a run were matched (thread ids, headers). Usage: node --env-file=.env.local scripts/inspect-run.mjs <runId>
import { neon } from "@neondatabase/serverless";
const sql = neon(process.env.DATABASE_URL);
const rows = await sql.query(
  "select m.direction, m.kind, m.from_email, m.to_email, m.subject, m.thread_id, m.rfc_message_id, m.delivery, left(replace(m.body, E'\n', ' '), 140) as body, i.invite_id, i.thread_id as inv_thread from messages m left join invitations i on i.id = m.invitation_id where m.run_id = $1 order by m.created_at",
  [process.argv[2]],
);
for (const r of rows) console.log(JSON.stringify({ d: r.direction, k: r.kind, inv: r.invite_id, from: r.from_email, to: r.to_email, subj: r.subject, thread: r.thread_id, invThread: r.inv_thread, threadMatch: r.thread_id && r.thread_id === r.inv_thread, body: r.body }));
