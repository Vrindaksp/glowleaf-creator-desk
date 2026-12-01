// Read-only: print full outbound emails of a run. Usage: node --env-file=.env.local scripts/show-emails.mjs <runId>
import { neon } from "@neondatabase/serverless";
const sql = neon(process.env.DATABASE_URL);
const rows = await sql.query("select kind, from_email, to_email, subject, body, source from messages where run_id = $1 and direction = 'outbound' order by created_at", [process.argv[2]]);
for (const r of rows) console.log(`\n=== ${r.kind} | from ${r.from_email} -> ${r.to_email} | ${r.subject} | ${r.source}\n${r.body}`);
