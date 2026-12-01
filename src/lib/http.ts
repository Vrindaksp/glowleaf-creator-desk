// Shared helpers for route handlers: consistent JSON, error mapping, request parsing. Handlers never throw.

import { timingSafeEqual } from "node:crypto";
import { config } from "./config";
import { DbNotConfiguredError } from "./db";
import { GmailNotConnectedError } from "./google/connection";
import { OAuthError } from "./google/oauth";
import { DailyLimitError } from "./email/transport";
import { validateJsonRoster, validateWorkbook } from "./roster/parse";
import type { RosterValidation } from "./roster/validate";
import { RunCreationError } from "./runs/service";

export function json(data: unknown, status = 200, headers?: Record<string, string>): Response {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store", ...headers } });
}

export function apiError(status: number, error: string, message: string, extra: Record<string, unknown> = {}): Response {
  return json({ ok: false, error, message, ...extra }, status);
}

/** Wrap a handler so unexpected failures become a clean JSON error instead of a crash. */
export function handle<A extends unknown[]>(fn: (...args: A) => Promise<Response>): (...args: A) => Promise<Response> {
  return async (...args: A) => {
    try {
      return await fn(...args);
    } catch (e) {
      return errorResponse(e);
    }
  };
}

export function errorResponse(e: unknown): Response {
  if (e instanceof DbNotConfiguredError) return apiError(503, "DATABASE_NOT_CONFIGURED", e.message);
  if (e instanceof GmailNotConnectedError) return apiError(409, "GMAIL_NOT_CONNECTED", e.message);
  if (e instanceof DailyLimitError) return apiError(429, "DAILY_LIMIT", e.message);
  if (e instanceof RunCreationError) return apiError(e.code === "TOO_MANY" ? 422 : 409, e.code, e.message);
  if (e instanceof OAuthError) return apiError(502, "OAUTH_ERROR", e.message);
  const message = e instanceof Error ? e.message : String(e);
  console.error("[api] unexpected error:", e);
  return apiError(500, "INTERNAL_ERROR", "Something went wrong on the server. The app is still running. Please try again.", { detail: message.slice(0, 200) });
}

/** Public origin of this deployment (APP_URL wins; otherwise derived from proxy headers / request URL). */
export function getOrigin(req: Request): string {
  if (config.appUrl) return config.appUrl;
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  const proto = req.headers.get("x-forwarded-proto") ?? (host?.startsWith("localhost") || host?.startsWith("127.") ? "http" : "https");
  if (host) return `${proto.split(",")[0].trim()}://${host.split(",")[0].trim()}`;
  return new URL(req.url).origin;
}

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Admin-only actions (disconnect / replace the Gmail sender) are protected only when ADMIN_TOKEN is set. */
export function adminAllowed(req: Request): boolean {
  if (!config.adminToken) return true;
  const given = req.headers.get("x-admin-token") ?? new URL(req.url).searchParams.get("token") ?? "";
  return safeEqual(given, config.adminToken);
}

export function cronAllowed(req: Request): boolean {
  if (!config.cronSecret) return true;
  return safeEqual(req.headers.get("authorization") ?? "", `Bearer ${config.cronSecret}`);
}

export type RosterRequest =
  | { ok: true; validation: RosterValidation; sourceName: string | null; mode: string | null }
  | { ok: false; response: Response };

const FILE_FIELDS = ["file", "roster", "upload", "xlsx", "workbook"];

/**
 * Accepts the roster however a person or a script sends it:
 *   multipart/form-data  (field "file" — or any file field)
 *   application/json     ({ creators: [...], invitations: [...] })
 *   raw .xlsx bytes      (application/octet-stream or the xlsx MIME type)
 */
export async function readRosterRequest(req: Request): Promise<RosterRequest> {
  const type = (req.headers.get("content-type") ?? "").toLowerCase();
  const declared = Number(req.headers.get("content-length") ?? 0);
  if (declared > config.maxUploadBytes + 64 * 1024) {
    return { ok: false, response: apiError(413, "FILE_TOO_LARGE", `The upload is larger than ${Math.round(config.maxUploadBytes / 1024 / 1024)} MB.`, { errors: [], emailsSent: 0 }) };
  }

  try {
    if (type.includes("multipart/form-data")) {
      const form = await req.formData();
      let file: File | null = null;
      for (const name of FILE_FIELDS) {
        const v = form.get(name);
        if (v instanceof File) {
          file = v;
          break;
        }
      }
      if (!file) for (const v of form.values()) if (v instanceof File) { file = v; break; }
      const mode = typeof form.get("mode") === "string" ? (form.get("mode") as string) : null;
      if (!file) {
        return { ok: false, response: apiError(400, "NO_FILE", 'No file was uploaded. Send the roster as multipart form data in a field named "file".', { emailsSent: 0 }) };
      }
      return { ok: true, validation: await validateWorkbook(new Uint8Array(await file.arrayBuffer())), sourceName: file.name || null, mode };
    }

    if (type.includes("application/json")) {
      const body = (await req.json().catch(() => undefined)) as Record<string, unknown> | undefined;
      if (body === undefined) {
        return { ok: false, response: apiError(400, "BAD_JSON", "The request body is not valid JSON.", { emailsSent: 0 }) };
      }
      const mode = body && typeof body === "object" && typeof body.mode === "string" ? body.mode : null;
      return { ok: true, validation: validateJsonRoster(body), sourceName: "json", mode };
    }

    const bytes = new Uint8Array(await req.arrayBuffer());
    if (bytes.length === 0) {
      return { ok: false, response: apiError(400, "NO_FILE", "No file was uploaded. Send the .xlsx roster as multipart form data (field \"file\"), as raw bytes, or as JSON.", { emailsSent: 0 }) };
    }
    return { ok: true, validation: await validateWorkbook(bytes), sourceName: new URL(req.url).searchParams.get("filename"), mode: new URL(req.url).searchParams.get("mode") };
  } catch {
    return { ok: false, response: apiError(400, "UNREADABLE_REQUEST", "The upload could not be read. Please try again with the roster .xlsx file.", { emailsSent: 0 }) };
  }
}

export function validationResponse(v: RosterValidation, status = 422): Response {
  const n = v.errors.length;
  return json(
    {
      ok: false,
      error: "VALIDATION_FAILED",
      message: `The roster has ${n} problem${n === 1 ? "" : "s"} to fix. No emails were sent.`,
      errors: v.errors,
      warnings: v.warnings,
      counts: v.counts,
      emailsSent: 0,
    },
    status,
  );
}
