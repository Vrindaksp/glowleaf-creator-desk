// Central, lazily-read configuration. Everything is read from process.env at call time so tests can override it.

function num(v: string | undefined, fallback: number): number {
  const n = Number(v);
  return v !== undefined && v !== "" && Number.isFinite(n) && n >= 0 ? n : fallback;
}

export const config = {
  /** Minutes of silence after the last email before the single reminder goes out. */
  get reminderAfterMinutes() {
    return num(process.env.REMINDER_AFTER_MINUTES, 45);
  },
  /** Minutes of silence after the reminder before the invitation is closed as NO_RESPONSE. */
  get noResponseAfterMinutes() {
    return num(process.env.NO_RESPONSE_AFTER_MINUTES, 45);
  },
  /** Hard cap on real Gmail sends per rolling 24h (Gmail itself allows ~500/day for consumer accounts). */
  get maxLiveEmailsPerDay() {
    return num(process.env.MAX_LIVE_EMAILS_PER_DAY, 400);
  },
  get maxInvitationsPerRun() {
    return num(process.env.MAX_INVITATIONS_PER_RUN, 100);
  },
  get maxUploadBytes() {
    return 4 * 1024 * 1024;
  },
  get geminiApiKey() {
    return process.env.GEMINI_API_KEY?.trim() || "";
  },
  get geminiModel() {
    return process.env.GEMINI_MODEL?.trim() || "gemini-3.1-flash-lite";
  },
  get googleClientId() {
    return process.env.GOOGLE_CLIENT_ID?.trim() || "";
  },
  get googleClientSecret() {
    return process.env.GOOGLE_CLIENT_SECRET?.trim() || "";
  },
  get appSecret() {
    const s = process.env.APP_SECRET?.trim();
    if (s) return s;
    if (process.env.NODE_ENV === "production") return "";
    return "dev-only-secret-change-me";
  },
  /** Optional public base URL (e.g. https://glowleaf.vercel.app) used to build the OAuth redirect URI. */
  get appUrl() {
    return (process.env.APP_URL?.trim() || "").replace(/\/+$/, "");
  },
  get adminToken() {
    return process.env.ADMIN_TOKEN?.trim() || "";
  },
  get cronSecret() {
    return process.env.CRON_SECRET?.trim() || "";
  },
  /** When true, a creator who opted out in one run is never emailed in later runs either. */
  get enforceGlobalSuppression() {
    return process.env.ENFORCE_GLOBAL_SUPPRESSION === "true";
  },
};

export const GMAIL_SCOPES = [
  "openid",
  "email",
  "https://www.googleapis.com/auth/gmail.send",
  "https://www.googleapis.com/auth/gmail.readonly",
] as const;

export const SENDER_DISPLAY_NAME = "Glowleaf Creator Partnerships";
