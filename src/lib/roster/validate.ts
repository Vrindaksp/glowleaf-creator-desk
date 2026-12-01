// Pre-flight validation of the roster. Pure functions: no I/O, no email, no DB.
// Collects *every* problem (with sheet + row) so the manager can fix the file in one pass.

import { config } from "../config";
import { isValidEmail, singleLine } from "../format";
import type { RosterPreviewRow, ValidationIssue } from "../types";

export interface RawRow {
  /** 1-based row number as shown in Excel (header is row 1, first data row is row 2). */
  rowNumber: number;
  cells: Record<string, unknown>;
}
export interface RawTable {
  headers: string[];
  rows: RawRow[];
}

export interface ParsedCreator {
  creatorId: string;
  name: string;
  email: string;
  niche: string | null;
  standardFee: number;
  maxFee: number;
}

export interface ParsedInvitation {
  position: number;
  inviteId: string;
  creator: ParsedCreator;
  campaign: string;
  deliverables: string;
  postDeadline: string; // ISO yyyy-mm-dd
  managerEmail: string;
}

export interface ParsedRoster {
  creators: ParsedCreator[];
  invitations: ParsedInvitation[];
}

export interface RosterValidation {
  ok: boolean;
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
  roster: ParsedRoster | null;
  preview: RosterPreviewRow[];
  counts: { creators: number; invitations: number };
}

// ---------------------------------------------------------------------------------------------
// Header normalisation
// ---------------------------------------------------------------------------------------------

export function normHeader(h: unknown): string {
  return String(h ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

const CREATOR_ALIASES: Record<string, string[]> = {
  creator_id: ["creator_id", "creatorid", "id", "creator"],
  name: ["name", "creator_name", "full_name"],
  email: ["email", "creator_email", "email_address", "e_mail"],
  niche: ["niche", "category"],
  standard_fee: ["standard_fee", "standardfee", "std_fee", "standard_rate", "fee", "rate"],
  max_fee: ["max_fee", "maxfee", "maximum_fee", "max_rate", "approved_max_fee", "approved_maximum"],
};

const INVITATION_ALIASES: Record<string, string[]> = {
  invite_id: ["invite_id", "inviteid", "invitation_id", "invitationid", "id"],
  creator_id: ["creator_id", "creatorid", "creator"],
  campaign: ["campaign", "campaign_product", "campaign_and_product", "product", "campaign_name"],
  deliverables: ["deliverables", "deliverable", "expected_deliverables"],
  post_deadline: ["post_deadline", "posting_deadline", "deadline", "post_date", "posting_date"],
  manager_email: ["manager_email", "brand_manager_email", "manager", "brand_manager"],
};

const CREATOR_REQUIRED = ["creator_id", "name", "email", "standard_fee", "max_fee"];
const INVITATION_REQUIRED = ["invite_id", "creator_id", "campaign", "deliverables", "post_deadline", "manager_email"];

/** Map a raw table's headers onto canonical column names. Returns canonical -> original header key. */
function mapColumns(table: RawTable, aliases: Record<string, string[]>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [canonical, alts] of Object.entries(aliases)) {
    // Prefer the earliest alias in priority order that is actually present.
    const hit = alts.find((a) => table.headers.includes(a));
    if (hit) out[canonical] = hit;
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Cell coercion
// ---------------------------------------------------------------------------------------------

function cellText(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "number") return Number.isFinite(v) ? String(v) : "";
  if (typeof v === "boolean") return v ? "TRUE" : "FALSE";
  return String(v).trim();
}

function isBlankRow(cells: Record<string, unknown>): boolean {
  return Object.values(cells).every((v) => cellText(v) === "");
}

const FEE_STRING_RE = /^(?:₹|rs\.?|inr)?\s*(\d{1,3}(?:,\d{2,3})+|\d+)(?:\.(\d{1,2}))?\s*(?:\/-)?$/i;

export function parseFee(v: unknown): { value: number } | { error: string } {
  if (v === null || v === undefined || cellText(v) === "") return { error: "is empty" };
  let n: number;
  if (typeof v === "number") {
    n = v;
  } else {
    const m = FEE_STRING_RE.exec(cellText(v));
    if (!m) return { error: `"${singleLine(cellText(v), 40)}" is not a valid amount (use a plain number such as 12000)` };
    n = Number(`${m[1].replace(/,/g, "")}${m[2] ? "." + m[2] : ""}`);
  }
  if (!Number.isFinite(n)) return { error: "is not a number" };
  if (n <= 0) return { error: `must be greater than zero (found ${n})` };
  if (n > 1_000_000_000) return { error: "is unrealistically large" };
  return { value: n };
}

function validDate(y: number, m: number, d: number): boolean {
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

const pad = (n: number) => String(n).padStart(2, "0");

export function parseDeadline(v: unknown): { iso: string } | { error: string } {
  if (v === null || v === undefined || cellText(v) === "") return { error: "is empty" };
  if (v instanceof Date) {
    if (Number.isNaN(v.getTime())) return { error: "is not a valid date" };
    return { iso: v.toISOString().slice(0, 10) };
  }
  if (typeof v === "number") {
    // Excel serial date (days since 1899-12-30) for cells not formatted as dates.
    if (v > 20000 && v < 80000) {
      const dt = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000);
      return { iso: dt.toISOString().slice(0, 10) };
    }
    return { error: `"${v}" is not a valid date` };
  }
  const s = cellText(v);
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  if (m) {
    const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
    return validDate(y, mo, d) ? { iso: `${y}-${pad(mo)}-${pad(d)}` } : { error: `"${s}" is not a real calendar date` };
  }
  m = /^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})$/.exec(s); // Indian day-first convention
  if (m) {
    const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
    return validDate(y, mo, d) ? { iso: `${y}-${pad(mo)}-${pad(d)}` } : { error: `"${s}" is not a real calendar date` };
  }
  if (/[a-z]{3,}/i.test(s)) {
    const t = Date.parse(`${s} UTC`);
    if (!Number.isNaN(t)) return { iso: new Date(t).toISOString().slice(0, 10) };
  }
  return { error: `"${singleLine(s, 40)}" is not a recognisable date (use YYYY-MM-DD)` };
}

const ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,31}$/;

// ---------------------------------------------------------------------------------------------
// Table construction helpers
// ---------------------------------------------------------------------------------------------

/** Build a RawTable from a 2-D array of cells (as read from a sheet). Row 0 is the header row. */
export function tableFromMatrix(data: unknown[][]): RawTable {
  const headerRow = data[0] ?? [];
  const headers = headerRow.map(normHeader);
  const rows: RawRow[] = [];
  for (let i = 1; i < data.length; i++) {
    const cells: Record<string, unknown> = {};
    headers.forEach((h, c) => {
      if (h && !(h in cells)) cells[h] = data[i]?.[c] ?? null;
    });
    rows.push({ rowNumber: i + 1, cells });
  }
  return { headers: headers.filter(Boolean), rows };
}

/** Build a RawTable from an array of JSON objects (scripted / API input). */
export function tableFromObjects(objects: unknown[]): RawTable {
  const headerSet = new Set<string>();
  const rows: RawRow[] = objects.map((o, i) => {
    const cells: Record<string, unknown> = {};
    if (o && typeof o === "object") {
      for (const [k, v] of Object.entries(o as Record<string, unknown>)) {
        const h = normHeader(k);
        if (h && !(h in cells)) {
          cells[h] = v;
          headerSet.add(h);
        }
      }
    }
    return { rowNumber: i + 2, cells };
  });
  return { headers: [...headerSet], rows };
}

// ---------------------------------------------------------------------------------------------
// Main validator
// ---------------------------------------------------------------------------------------------

export function validateRoster(
  creatorsTable: RawTable | null,
  invitationsTable: RawTable | null,
  now: Date = new Date(),
): RosterValidation {
  const errors: ValidationIssue[] = [];
  const warnings: ValidationIssue[] = [];
  const err = (sheet: ValidationIssue["sheet"], row: number | null, field: string | null, code: string, message: string) =>
    errors.push({ sheet, row, field, code, message });
  const warn = (sheet: ValidationIssue["sheet"], row: number | null, field: string | null, code: string, message: string) =>
    warnings.push({ sheet, row, field, code, message });

  if (!creatorsTable) {
    err("File", null, null, "MISSING_SHEET", 'The workbook has no "Creators" sheet. Add a sheet named Creators (creator_id, name, email, niche, standard_fee, max_fee).');
  }
  if (!invitationsTable) {
    err("File", null, null, "MISSING_SHEET", 'The workbook has no "Invitations" sheet. Add a sheet named Invitations (invite_id, creator_id, campaign, deliverables, post_deadline, manager_email).');
  }

  const creators: ParsedCreator[] = [];
  const creatorById = new Map<string, ParsedCreator>();
  const creatorByName = new Map<string, ParsedCreator[]>();
  const creatorByEmail = new Map<string, ParsedCreator>();
  let creatorColumnsOk = false;

  // ---- Creators sheet --------------------------------------------------------------------------
  if (creatorsTable) {
    const cols = mapColumns(creatorsTable, CREATOR_ALIASES);
    const missing = CREATOR_REQUIRED.filter((c) => !cols[c]);
    if (missing.length) {
      err("Creators", 1, null, "MISSING_COLUMN", `The Creators sheet is missing required column(s): ${missing.join(", ")}.`);
    } else {
      creatorColumnsOk = true;
      const rows = creatorsTable.rows.filter((r) => !isBlankRow(r.cells));
      if (rows.length === 0) err("Creators", null, null, "EMPTY_SHEET", "The Creators sheet has no creators in it.");
      const seenIds = new Map<string, number>();
      for (const r of rows) {
        const get = (c: string) => r.cells[cols[c]];
        let rowOk = true;
        const idRaw = cellText(get("creator_id"));
        const name = singleLine(cellText(get("name")), 120);
        const email = cellText(get("email"));
        const niche = cellText(get("niche")) || null;

        if (!idRaw) {
          err("Creators", r.rowNumber, "creator_id", "MISSING_VALUE", `Creators row ${r.rowNumber}: creator_id is empty.`);
          rowOk = false;
        } else if (!ID_RE.test(idRaw)) {
          err("Creators", r.rowNumber, "creator_id", "MALFORMED_ID", `Creators row ${r.rowNumber}: creator_id "${singleLine(idRaw, 40)}" is not valid (use letters, digits, "-" or "_", e.g. C001).`);
          rowOk = false;
        } else {
          const key = idRaw.toLowerCase();
          if (seenIds.has(key)) {
            err("Creators", r.rowNumber, "creator_id", "DUPLICATE_ID", `Creators row ${r.rowNumber}: creator_id "${idRaw}" is already used on row ${seenIds.get(key)}.`);
            rowOk = false;
          } else seenIds.set(key, r.rowNumber);
        }
        if (!name) {
          err("Creators", r.rowNumber, "name", "MISSING_VALUE", `Creators row ${r.rowNumber}${idRaw ? ` (${idRaw})` : ""}: name is empty.`);
          rowOk = false;
        }
        if (!email) {
          err("Creators", r.rowNumber, "email", "MISSING_EMAIL", `Creators row ${r.rowNumber}${idRaw ? ` (${idRaw}${name ? ", " + name : ""})` : ""}: creator has no email address — creators are reachable by email only.`);
          rowOk = false;
        } else if (!isValidEmail(email)) {
          err("Creators", r.rowNumber, "email", "INVALID_EMAIL", `Creators row ${r.rowNumber}${idRaw ? ` (${idRaw})` : ""}: "${singleLine(email, 60)}" is not a valid email address.`);
          rowOk = false;
        }
        const std = parseFee(get("standard_fee"));
        if ("error" in std) {
          err("Creators", r.rowNumber, "standard_fee", "MALFORMED_FEE", `Creators row ${r.rowNumber}${idRaw ? ` (${idRaw})` : ""}: standard_fee ${std.error}.`);
          rowOk = false;
        }
        const max = parseFee(get("max_fee"));
        if ("error" in max) {
          err("Creators", r.rowNumber, "max_fee", "MALFORMED_FEE", `Creators row ${r.rowNumber}${idRaw ? ` (${idRaw})` : ""}: max_fee ${max.error}.`);
          rowOk = false;
        }
        if ("value" in std && "value" in max && max.value < std.value) {
          err("Creators", r.rowNumber, "max_fee", "MAX_BELOW_STANDARD", `Creators row ${r.rowNumber}${idRaw ? ` (${idRaw})` : ""}: max_fee (${max.value}) is lower than standard_fee (${std.value}).`);
          rowOk = false;
        }
        if (rowOk && "value" in std && "value" in max) {
          const c: ParsedCreator = { creatorId: idRaw, name, email, niche, standardFee: std.value, maxFee: max.value };
          creators.push(c);
          creatorById.set(idRaw.toLowerCase(), c);
          const list = creatorByName.get(name.toLowerCase()) ?? [];
          list.push(c);
          creatorByName.set(name.toLowerCase(), list);
          const prior = creatorByEmail.get(email.toLowerCase());
          if (prior) warn("Creators", r.rowNumber, "email", "DUPLICATE_EMAIL", `Creators row ${r.rowNumber}: email ${email} is also used by ${prior.creatorId}.`);
          else creatorByEmail.set(email.toLowerCase(), c);
        }
      }
    }
  }

  // ---- Invitations sheet -----------------------------------------------------------------------
  const invitations: ParsedInvitation[] = [];
  if (invitationsTable) {
    const cols = mapColumns(invitationsTable, INVITATION_ALIASES);
    // "creator" can legitimately mean the creator id column; "id" is ambiguous so only use it for invite_id.
    const missing = INVITATION_REQUIRED.filter((c) => !cols[c]);
    if (missing.length) {
      err("Invitations", 1, null, "MISSING_COLUMN", `The Invitations sheet is missing required column(s): ${missing.join(", ")}.`);
    } else {
      const rows = invitationsTable.rows.filter((r) => !isBlankRow(r.cells));
      if (rows.length === 0) err("Invitations", null, null, "EMPTY_SHEET", "The Invitations sheet has no invitations in it.");
      if (rows.length > config.maxInvitationsPerRun) {
        err("Invitations", null, null, "TOO_MANY", `The Invitations sheet has ${rows.length} rows; the limit is ${config.maxInvitationsPerRun} per upload.`);
      }
      const seenInvites = new Map<string, number>();
      const seenCreatorInvites = new Map<string, string>();
      for (const r of rows) {
        const get = (c: string) => r.cells[cols[c]];
        let rowOk = true;
        const inviteId = cellText(get("invite_id"));
        const label = inviteId ? ` (${singleLine(inviteId, 32)})` : "";
        const creatorRef = cellText(get("creator_id"));
        const campaign = singleLine(cellText(get("campaign")), 160);
        const deliverables = singleLine(cellText(get("deliverables")), 300);
        const managerEmail = cellText(get("manager_email"));

        if (!inviteId) {
          err("Invitations", r.rowNumber, "invite_id", "MISSING_VALUE", `Invitations row ${r.rowNumber}: invite_id is empty.`);
          rowOk = false;
        } else if (!ID_RE.test(inviteId)) {
          err("Invitations", r.rowNumber, "invite_id", "MALFORMED_ID", `Invitations row ${r.rowNumber}: invite_id "${singleLine(inviteId, 40)}" is not valid (use letters, digits, "-" or "_", e.g. INV-001).`);
          rowOk = false;
        } else {
          const key = inviteId.toLowerCase();
          if (seenInvites.has(key)) {
            err("Invitations", r.rowNumber, "invite_id", "DUPLICATE_ID", `Invitations row ${r.rowNumber}: invite_id "${inviteId}" is already used on row ${seenInvites.get(key)}.`);
            rowOk = false;
          } else seenInvites.set(key, r.rowNumber);
        }

        let creator: ParsedCreator | undefined;
        if (!creatorRef) {
          err("Invitations", r.rowNumber, "creator_id", "MISSING_VALUE", `Invitations row ${r.rowNumber}${label}: creator_id is empty.`);
          rowOk = false;
        } else if (creatorsTable && creatorColumnsOk) {
          creator = creatorById.get(creatorRef.toLowerCase());
          if (!creator) {
            const byName = creatorByName.get(creatorRef.toLowerCase());
            if (byName?.length === 1) creator = byName[0];
            else if (!byName) creator = creatorByEmail.get(creatorRef.toLowerCase());
          }
          if (!creator) {
            err("Invitations", r.rowNumber, "creator_id", "UNKNOWN_CREATOR", `Invitations row ${r.rowNumber}${label}: creator "${singleLine(creatorRef, 40)}" is not on the Creators sheet (or that creator row has errors).`);
            rowOk = false;
          }
        } else {
          rowOk = false; // cannot resolve without a usable Creators sheet; that sheet's own errors are already reported
        }

        if (!campaign) {
          err("Invitations", r.rowNumber, "campaign", "MISSING_VALUE", `Invitations row ${r.rowNumber}${label}: campaign/product is empty.`);
          rowOk = false;
        }
        if (!deliverables) {
          err("Invitations", r.rowNumber, "deliverables", "MISSING_VALUE", `Invitations row ${r.rowNumber}${label}: deliverables is empty.`);
          rowOk = false;
        }
        const dl = parseDeadline(get("post_deadline"));
        if ("error" in dl) {
          err("Invitations", r.rowNumber, "post_deadline", "MALFORMED_DATE", `Invitations row ${r.rowNumber}${label}: post_deadline ${dl.error}.`);
          rowOk = false;
        } else if (new Date(`${dl.iso}T23:59:59Z`).getTime() < now.getTime()) {
          warn("Invitations", r.rowNumber, "post_deadline", "DEADLINE_PASSED", `Invitations row ${r.rowNumber}${label}: post_deadline ${dl.iso} is already in the past.`);
        }
        if (!managerEmail) {
          err("Invitations", r.rowNumber, "manager_email", "MISSING_MANAGER_EMAIL", `Invitations row ${r.rowNumber}${label}: no brand manager email to report to.`);
          rowOk = false;
        } else if (!isValidEmail(managerEmail)) {
          err("Invitations", r.rowNumber, "manager_email", "INVALID_EMAIL", `Invitations row ${r.rowNumber}${label}: manager_email "${singleLine(managerEmail, 60)}" is not a valid email address.`);
          rowOk = false;
        }

        if (rowOk && creator && "iso" in dl) {
          const prior = seenCreatorInvites.get(creator.creatorId.toLowerCase());
          if (prior) warn("Invitations", r.rowNumber, "creator_id", "DUPLICATE_CREATOR_INVITE", `Invitations row ${r.rowNumber}${label}: ${creator.creatorId} is already invited via ${prior}; they will receive two separate threads.`);
          else seenCreatorInvites.set(creator.creatorId.toLowerCase(), inviteId);
          if (creator.email.toLowerCase() === managerEmail.toLowerCase()) {
            warn("Invitations", r.rowNumber, "manager_email", "SAME_AS_CREATOR", `Invitations row ${r.rowNumber}${label}: manager email is the same as the creator's email.`);
          }
          invitations.push({
            position: invitations.length,
            inviteId,
            creator,
            campaign,
            deliverables,
            postDeadline: dl.iso,
            managerEmail,
          });
        }
      }
    }
  }

  if (errors.length === 0) {
    const used = new Set(invitations.map((i) => i.creator.creatorId));
    for (const c of creators) {
      if (!used.has(c.creatorId)) {
        warn("Creators", null, "creator_id", "UNUSED_CREATOR", `${c.creatorId} (${c.name}) is on the Creators sheet but has no invitation in this campaign; they won't be contacted.`);
      }
    }
  }

  const ok = errors.length === 0 && invitations.length > 0;
  const roster = ok ? { creators, invitations } : null;
  return {
    ok,
    errors,
    warnings,
    roster,
    preview: ok
      ? invitations.map((i) => ({
          inviteId: i.inviteId,
          creatorName: i.creator.name,
          creatorEmail: i.creator.email,
          campaign: i.campaign,
          deliverables: i.deliverables,
          postDeadline: i.postDeadline,
          managerEmail: i.managerEmail,
          standardFee: i.creator.standardFee,
          maxFee: i.creator.maxFee,
        }))
      : [],
    counts: { creators: creators.length, invitations: invitations.length },
  };
}
