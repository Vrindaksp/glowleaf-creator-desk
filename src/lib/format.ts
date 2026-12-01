// Small formatting / sanitising helpers shared across server and client.

const INR = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });

/** "₹12,000" — used in prose (emails, UI). */
export function formatINR(n: number): string {
  return `₹${INR.format(n)}`;
}

/** "12000" — used in the machine-readable summary line. No separators, no currency symbol. */
export function plainFee(n: number): string {
  return Number.isInteger(n) ? String(n) : String(Number(n.toFixed(2)));
}

/** Collapse whitespace/newlines and strip control chars so a value can never inject extra mail headers. */
export function singleLine(s: string, max = 160): string {
  const cleaned = s
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned.length > max ? cleaned.slice(0, max - 1).trimEnd() + "…" : cleaned;
}

export function firstName(fullName: string): string {
  const part = fullName.trim().split(/\s+/)[0] ?? "";
  return part || "there";
}

const RESERVED_DOMAINS = new Set(["example.com", "example.org", "example.net"]);
const RESERVED_TLDS = ["test", "example", "invalid", "localhost"];

/**
 * Domains reserved by RFC 2606 / 6761 can never receive mail. In live mode we record these as
 * sandbox deliveries instead of sending a message that would only bounce.
 */
export function isReservedDomain(email: string): boolean {
  const domain = email.split("@")[1]?.toLowerCase().trim() ?? "";
  if (!domain) return false;
  if (RESERVED_DOMAINS.has(domain)) return true;
  const tld = domain.split(".").pop() ?? "";
  return RESERVED_TLDS.includes(tld);
}

export function maskEmail(email: string): string {
  const [local, domain] = email.split("@");
  if (!domain) return email;
  const head = local.slice(0, 1);
  return `${head}${"•".repeat(Math.max(2, Math.min(5, local.length - 1)))}@${domain}`;
}

const EMAIL_RE = /^[^\s@<>(),;:"\\[\]]+@[^\s@<>(),;:"\\[\]]+\.[^\s@<>(),;:"\\[\]]{2,}$/;

export function isValidEmail(s: string): boolean {
  return s.length <= 254 && EMAIL_RE.test(s);
}
