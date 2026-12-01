// Applies the schema to the database in DATABASE_URL (the app also does this automatically on first use).
//   npm run db:migrate                    apply to Neon
//   npm run db:migrate -- --write-sql     regenerate db/schema.sql from src/lib/schema.ts
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { SCHEMA_SQL } from "../src/lib/schema";

async function main() {
  if (process.argv.includes("--write-sql")) {
    mkdirSync("db", { recursive: true });
    writeFileSync(path.join("db", "schema.sql"), SCHEMA_SQL);
    console.log("wrote db/schema.sql");
    return;
  }
  const { ensureSchema, dbKind } = await import("../src/lib/db");
  console.log("database:", dbKind());
  await ensureSchema();
  console.log("schema is up to date");
}
main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
