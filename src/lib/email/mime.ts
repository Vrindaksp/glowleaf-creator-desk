// Build RFC 2822 messages for the Gmail API. Hand-rolled so there are no heavy dependencies, with the two
// things that matter for safety: no header injection, and correct UTF-8 handling (₹, accented names…).

export interface MimeInput {
  from: { name?: string; email: string };
  to: string;
  subject: string;
  body: string;
  inReplyTo?: string | null;
  references?: string | null;
  messageId?: string | null;
}

/** Reject anything that could smuggle in extra headers. */
export function assertHeaderSafe(label: string, value: string): string {
  if (/[\r\n\u0000]/.test(value)) throw new Error(`Unsafe characters in ${label} header`);
  return value;
}

const isAscii = (s: string) => /^[\x20-\x7e]*$/.test(s);

/** RFC 2047 encoded-word(s) for non-ASCII header text, each at most 75 chars. */
export function encodeHeaderText(value: string): string {
  assertHeaderSafe("header", value);
  if (isAscii(value)) return value;
  const words: string[] = [];
  let chunk = "";
  for (const ch of value) {
    if (Buffer.byteLength(chunk + ch, "utf8") > 42) {
      words.push(chunk);
      chunk = "";
    }
    chunk += ch;
  }
  if (chunk) words.push(chunk);
  return words.map((w) => `=?UTF-8?B?${Buffer.from(w, "utf8").toString("base64")}?=`).join("\r\n ");
}

function formatAddress(name: string | undefined, email: string): string {
  assertHeaderSafe("address", email);
  if (!name) return email;
  assertHeaderSafe("display name", name);
  if (isAscii(name)) return `"${name.replace(/(["\\])/g, "\\$1")}" <${email}>`;
  return `${encodeHeaderText(name)} <${email}>`;
}

function wrap76(s: string): string {
  return s.replace(/(.{76})/g, "$1\r\n");
}

export function buildRawMessage(i: MimeInput): string {
  const headers = [
    `From: ${formatAddress(i.from.name, i.from.email)}`,
    `To: ${formatAddress(undefined, i.to)}`,
    `Subject: ${encodeHeaderText(i.subject)}`,
    "MIME-Version: 1.0",
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
  ];
  if (i.messageId) headers.push(`Message-ID: ${assertHeaderSafe("Message-ID", i.messageId)}`);
  if (i.inReplyTo) headers.push(`In-Reply-To: ${assertHeaderSafe("In-Reply-To", i.inReplyTo)}`);
  if (i.references) headers.push(`References: ${assertHeaderSafe("References", i.references)}`);
  const body = wrap76(Buffer.from(i.body.replace(/\r?\n/g, "\r\n"), "utf8").toString("base64"));
  return `${headers.join("\r\n")}\r\n\r\n${body}\r\n`;
}

export function toBase64Url(s: string): string {
  return Buffer.from(s, "utf8").toString("base64url");
}
