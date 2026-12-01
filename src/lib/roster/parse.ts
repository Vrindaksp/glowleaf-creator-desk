// Turns an uploaded file (xlsx bytes) or a JSON body into a validated roster.
// Never throws for bad user input: every failure becomes a ValidationIssue the manager can read.

import readXlsxFile from "read-excel-file/node";
import { config } from "../config";
import type { RosterValidation } from "./validate";
import { tableFromMatrix, tableFromObjects, validateRoster } from "./validate";
import type { RawTable } from "./validate";
import type { ValidationIssue } from "../types";

function fileIssue(code: string, message: string): ValidationIssue {
  return { sheet: "File", row: null, field: null, code, message };
}

function failure(issue: ValidationIssue): RosterValidation {
  return { ok: false, errors: [issue], warnings: [], roster: null, preview: [], counts: { creators: 0, invitations: 0 } };
}

function sheetKey(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "");
}

const CREATOR_SHEET_NAMES = new Set(["creators", "creator"]);
const INVITATION_SHEET_NAMES = new Set(["invitations", "invitation", "invites"]);

export async function validateWorkbook(bytes: Uint8Array): Promise<RosterValidation> {
  if (!bytes || bytes.length === 0) {
    return failure(fileIssue("EMPTY_FILE", "The uploaded file is empty. Upload the roster as an .xlsx workbook with a Creators sheet and an Invitations sheet."));
  }
  if (bytes.length > config.maxUploadBytes) {
    return failure(fileIssue("FILE_TOO_LARGE", `The file is larger than ${Math.round(config.maxUploadBytes / 1024 / 1024)} MB. Upload just the roster workbook.`));
  }
  // .xlsx files are ZIP archives and start with "PK\x03\x04".
  if (!(bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04)) {
    return failure(fileIssue("NOT_XLSX", "This doesn't look like an Excel .xlsx workbook (CSV, .xls and other formats aren't supported). Save the roster as .xlsx and try again."));
  }

  let sheets: { sheet: string; data: unknown[][] }[];
  try {
    sheets = (await readXlsxFile(Buffer.from(bytes))) as unknown as { sheet: string; data: unknown[][] }[];
  } catch {
    return failure(fileIssue("UNREADABLE_XLSX", "The workbook could not be read — it may be corrupted or password-protected. Re-save it as a plain .xlsx and try again."));
  }

  let creators: RawTable | null = null;
  let invitations: RawTable | null = null;
  for (const s of sheets) {
    const key = sheetKey(s.sheet);
    if (!creators && CREATOR_SHEET_NAMES.has(key)) creators = tableFromMatrix(s.data);
    else if (!invitations && INVITATION_SHEET_NAMES.has(key)) invitations = tableFromMatrix(s.data);
  }
  return validateRoster(creators, invitations);
}

/** Scripted/API input: { creators: [...], invitations: [...] } using the same column names as the sheets. */
export function validateJsonRoster(body: unknown): RosterValidation {
  if (!body || typeof body !== "object") {
    return failure(fileIssue("BAD_BODY", "Expected a JSON object with `creators` and `invitations` arrays."));
  }
  const b = body as Record<string, unknown>;
  const src = (b.roster && typeof b.roster === "object" ? (b.roster as Record<string, unknown>) : b) as Record<string, unknown>;
  const creators = Array.isArray(src.creators) ? tableFromObjects(src.creators) : null;
  const invitations = Array.isArray(src.invitations) ? tableFromObjects(src.invitations) : null;
  return validateRoster(creators, invitations);
}
