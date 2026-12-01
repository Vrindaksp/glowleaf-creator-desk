// Builds roster workbooks in the exact Glowleaf_Input_Template.xlsx format (sheets "Creators" + "Invitations").
// Used by scripts/make-fixtures.ts (downloadable samples) and by the tests.

import writeExcelFile from "write-excel-file/node";

export type Cell = string | number | null;
export type Row = Cell[];

export const CREATOR_HEADERS = ["creator_id", "name", "email", "niche", "standard_fee", "max_fee"];
export const INVITATION_HEADERS = ["invite_id", "creator_id", "campaign", "deliverables", "post_deadline", "manager_email"];

export interface WorkbookSpec {
  creators?: Row[] | null; // null/undefined sheet => omitted entirely
  invitations?: Row[] | null;
  creatorHeaders?: string[];
  invitationHeaders?: string[];
}

function toSheetData(headers: string[], rows: Row[]) {
  const head = headers.map((h) => ({ value: h, fontWeight: "bold" as const }));
  const body = rows.map((r) => r.map((c) => (c === null ? null : typeof c === "number" ? { value: c, type: Number } : { value: c, type: String })));
  return [head, ...body];
}

export async function buildWorkbook(spec: WorkbookSpec): Promise<Buffer> {
  const sheets: { data: unknown[][]; sheet: string }[] = [];
  if (spec.creators) sheets.push({ sheet: "Creators", data: toSheetData(spec.creatorHeaders ?? CREATOR_HEADERS, spec.creators) });
  if (spec.invitations) sheets.push({ sheet: "Invitations", data: toSheetData(spec.invitationHeaders ?? INVITATION_HEADERS, spec.invitations) });
  if (sheets.length === 0) throw new Error("A workbook needs at least one sheet");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (await (writeExcelFile as any)(sheets).toBuffer()) as Buffer;
}

const MANAGER = "manager@example.com";

export const SAMPLE_CREATORS: Row[] = [
  ["C001", "Riya Kapoor", "riya.kapoor@example.com", "Skincare", 10000, 14000],
  ["C002", "Aarav Mehta", "aarav.mehta@example.com", "Lifestyle", 8000, 11000],
  ["C003", "Sana Iyer", "sana.iyer@example.com", "Beauty", 12000, 16000],
  ["C004", "Kabir Shah", "kabir.shah@example.com", "Fitness", 9000, 12000],
  ["C005", "Meera Nair", "meera.nair@example.com", "Wellness", 7500, 10000],
  ["C006", "Dev Malhotra", "dev.malhotra@example.com", "Grooming", 6000, 8500],
];

export const SAMPLE_INVITATIONS: Row[] = [
  ["INV-001", "C001", "Glow Serum Launch", "1 Reel and 2 Stories", "2026-12-15", MANAGER],
  ["INV-002", "C002", "Glow Serum Launch", "1 Reel", "2026-12-15", MANAGER],
  ["INV-003", "C003", "Glow Serum Launch", "1 Reel and 3 Stories", "2026-12-16", MANAGER],
  ["INV-004", "C004", "Glow Serum Launch", "1 Reel", "2026-12-16", MANAGER],
  ["INV-005", "C005", "Glow Serum Launch", "2 Stories", "2026-12-18", MANAGER],
  ["INV-006", "C006", "Glow Serum Launch", "1 Reel", "2026-12-18", MANAGER],
];

const clone = <T>(rows: T[][]): T[][] => rows.map((r) => [...r]);

export const FIXTURES: Record<string, () => Promise<Buffer>> = {
  "Glowleaf_Sample_Roster.xlsx": () => buildWorkbook({ creators: SAMPLE_CREATORS, invitations: SAMPLE_INVITATIONS }),

  "invalid-missing-sheet.xlsx": () => buildWorkbook({ creators: SAMPLE_CREATORS }),

  "invalid-unknown-creator.xlsx": () => {
    const inv = clone(SAMPLE_INVITATIONS);
    inv[3][1] = "C099"; // INV-004 points at a creator who is not on the list
    return buildWorkbook({ creators: SAMPLE_CREATORS, invitations: inv });
  },

  "invalid-creator-no-email.xlsx": () => {
    const cr = clone(SAMPLE_CREATORS);
    cr[2][2] = null; // C003 has no email
    return buildWorkbook({ creators: cr, invitations: SAMPLE_INVITATIONS });
  },

  "invalid-no-manager-email.xlsx": () => {
    const inv = clone(SAMPLE_INVITATIONS);
    inv[1][5] = null; // INV-002 has no manager email
    return buildWorkbook({ creators: SAMPLE_CREATORS, invitations: inv });
  },

  "invalid-malformed-fee.xlsx": () => {
    const cr = clone(SAMPLE_CREATORS);
    cr[0][4] = "ten thousand"; // C001 standard fee is not a number
    cr[1][5] = 5000; // C002 max fee below standard fee (8000)
    return buildWorkbook({ creators: cr, invitations: SAMPLE_INVITATIONS });
  },
};
