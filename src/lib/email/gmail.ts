// Thin Gmail REST client (send + read). Plain fetch with timeouts.

import { htmlToText } from "./reply-text";

const BASE = "https://gmail.googleapis.com/gmail/v1/users/me";

export class GmailApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = "GmailApiError";
  }
}

async function gmailFetch<T>(accessToken: string, path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json", ...(init?.headers ?? {}) },
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    let msg = text.slice(0, 300);
    try {
      msg = (JSON.parse(text) as { error?: { message?: string } }).error?.message ?? msg;
    } catch {
      /* keep raw text */
    }
    throw new GmailApiError(`Gmail API ${res.status}: ${msg}`, res.status);
  }
  return (await res.json()) as T;
}

export async function gmailSend(accessToken: string, rawBase64Url: string, threadId?: string | null): Promise<{ id: string; threadId: string }> {
  return gmailFetch(accessToken, "/messages/send", {
    method: "POST",
    body: JSON.stringify(threadId ? { raw: rawBase64Url, threadId } : { raw: rawBase64Url }),
  });
}

/** The RFC 2822 Message-ID of a message (needed so follow-ups thread correctly). Best effort. */
export async function gmailGetRfcMessageId(accessToken: string, id: string): Promise<string | null> {
  try {
    const m = await gmailFetch<{ payload?: { headers?: { name: string; value: string }[] } }>(
      accessToken,
      `/messages/${encodeURIComponent(id)}?format=metadata&metadataHeaders=Message-ID`,
    );
    return m.payload?.headers?.find((h) => h.name.toLowerCase() === "message-id")?.value ?? null;
  } catch {
    return null;
  }
}

export async function gmailListMessageIds(accessToken: string, q: string, max = 50): Promise<{ id: string; threadId: string }[]> {
  const r = await gmailFetch<{ messages?: { id: string; threadId: string }[] }>(accessToken, `/messages?q=${encodeURIComponent(q)}&maxResults=${max}`);
  return r.messages ?? [];
}

interface GmailPart {
  mimeType?: string;
  body?: { data?: string };
  parts?: GmailPart[];
  headers?: { name: string; value: string }[];
}

export interface InboundMessage {
  id: string;
  threadId: string;
  from: string; // bare email address
  subject: string;
  text: string;
  rfcMessageId: string | null;
  inReplyTo: string | null;
  references: string | null;
  internalDate: number;
  autoSubmitted: boolean;
}

function decodePart(data?: string): string {
  return data ? Buffer.from(data, "base64url").toString("utf8") : "";
}

function findBody(part: GmailPart | undefined, mime: string): string {
  if (!part) return "";
  if (part.mimeType === mime && part.body?.data) return decodePart(part.body.data);
  for (const p of part.parts ?? []) {
    const hit = findBody(p, mime);
    if (hit) return hit;
  }
  return "";
}

function bareEmail(fromHeader: string): string {
  const m = /<([^>]+)>/.exec(fromHeader);
  return (m ? m[1] : fromHeader).trim().toLowerCase();
}

export async function gmailGetMessage(accessToken: string, id: string): Promise<InboundMessage> {
  const m = await gmailFetch<{ id: string; threadId: string; internalDate?: string; payload?: GmailPart }>(accessToken, `/messages/${encodeURIComponent(id)}?format=full`);
  const headers = new Map((m.payload?.headers ?? []).map((h) => [h.name.toLowerCase(), h.value] as const));
  const plain = findBody(m.payload, "text/plain");
  const text = plain || htmlToText(findBody(m.payload, "text/html"));
  const auto = (headers.get("auto-submitted") ?? "").toLowerCase();
  const precedence = (headers.get("precedence") ?? "").toLowerCase();
  return {
    id: m.id,
    threadId: m.threadId,
    from: bareEmail(headers.get("from") ?? ""),
    subject: headers.get("subject") ?? "",
    text,
    rfcMessageId: headers.get("message-id") ?? null,
    inReplyTo: headers.get("in-reply-to") ?? null,
    references: headers.get("references") ?? null,
    internalDate: Number(m.internalDate ?? 0),
    autoSubmitted: (auto !== "" && auto !== "no") || headers.has("x-autoreply") || /auto_reply|bulk|junk/.test(precedence),
  };
}
