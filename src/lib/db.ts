// Database access.
//   - Production / Vercel: Neon serverless Postgres over HTTP (DATABASE_URL).
//   - Local dev & tests with no DATABASE_URL: an in-memory PGlite (real Postgres compiled to WASM), so the
//     exact same SQL runs everywhere. PGlite is a devDependency and is never bundled for production.
//
// The schema is applied automatically on first use (idempotent), or explicitly with `npm run db:migrate`.

import { neon } from "@neondatabase/serverless";
import { SCHEMA_STATEMENTS } from "./schema";

export type DbKind = "neon" | "local" | "unconfigured";

export class DbNotConfiguredError extends Error {
  constructor() {
    super("DATABASE_URL is not set. Create a Neon Postgres database and add its connection string as DATABASE_URL.");
    this.name = "DbNotConfiguredError";
  }
}

type Row = Record<string, unknown>;
interface Driver {
  kind: "neon" | "local";
  query(text: string, params: unknown[]): Promise<Row[]>;
}

const g = globalThis as unknown as { __glowDriver?: Promise<Driver>; __glowSchema?: Promise<void> };

export function dbKind(): DbKind {
  if (process.env.DATABASE_URL?.trim()) return "neon";
  if (process.env.NODE_ENV !== "production" || process.env.ALLOW_LOCAL_DB === "true") return "local";
  return "unconfigured";
}

async function createDriver(): Promise<Driver> {
  const kind = dbKind();
  if (kind === "neon") {
    const sql = neon(process.env.DATABASE_URL!.trim());
    return { kind, query: async (text, params) => (await sql.query(text, params as unknown[])) as unknown as Row[] };
  }
  if (kind === "local") {
    // Variable specifier + ignore hints keep bundlers from tracing/bundling PGlite into production output.
    const spec = ["@electric-sql", "pglite"].join("/");
    const mod = (await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ /* @vite-ignore */ spec)) as {
      PGlite: new (dir?: string) => { waitReady: Promise<void>; query(t: string, p?: unknown[]): Promise<{ rows: Row[] }> };
    };
    const dir = process.env.LOCAL_DB_DIR?.trim();
    const db = new mod.PGlite(dir || undefined);
    await db.waitReady;
    return { kind, query: async (text, params) => (await db.query(text, params)).rows };
  }
  throw new DbNotConfiguredError();
}

function driver(): Promise<Driver> {
  if (!g.__glowDriver) {
    g.__glowDriver = createDriver().catch((e) => {
      g.__glowDriver = undefined;
      throw e;
    });
  }
  return g.__glowDriver;
}

export async function ensureSchema(): Promise<void> {
  if (!g.__glowSchema) {
    g.__glowSchema = (async () => {
      const d = await driver();
      const probe = await d.query("select to_regclass('public.suppressions') as t", []);
      if (probe[0]?.t) return;
      for (const stmt of SCHEMA_STATEMENTS) {
        try {
          await d.query(stmt, []);
        } catch (e) {
          // Two cold starts racing to create the same table is harmless.
          if (!/already exists|duplicate/i.test(e instanceof Error ? e.message : String(e))) throw e;
        }
      }
    })().catch((e) => {
      g.__glowSchema = undefined;
      throw e;
    });
  }
  return g.__glowSchema;
}

export async function query<T = Row>(text: string, params: unknown[] = []): Promise<T[]> {
  await ensureSchema();
  const d = await driver();
  return (await d.query(text, params)) as T[];
}

export async function queryOne<T = Row>(text: string, params: unknown[] = []): Promise<T | null> {
  const rows = await query<T>(text, params);
  return rows[0] ?? null;
}

// ---- value normalisation (Neon returns numeric/int8 as strings, PGlite may return bigint/Date) ---------

export function toNum(v: unknown): number {
  if (typeof v === "number") return v;
  if (typeof v === "bigint") return Number(v);
  return Number(v);
}
export function toNumOrNull(v: unknown): number | null {
  return v === null || v === undefined ? null : toNum(v);
}
export function toIso(v: unknown): string {
  if (v instanceof Date) return v.toISOString();
  return new Date(String(v)).toISOString();
}
export function toIsoOrNull(v: unknown): string | null {
  return v === null || v === undefined ? null : toIso(v);
}
