// Extract what the creator actually wrote from an email body: drop quoted history and signatures.

export function htmlToText(html: string): string {
  return html
    .replace(/<(style|script)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|tr|h[1-6])>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/&#8377;|&rupee;/gi, "₹")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n\n")
    .trim();
}

/** Return only the creator's new text. */
export function stripQuotedReply(raw: string): string {
  const lines = raw.replace(/\r\n?/g, "\n").split("\n");
  const kept: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    if (trimmed.startsWith(">")) continue; // quoted text
    // "On Tue, 1 Dec 2026 at 10:00, Glowleaf <x@y.com>\nwrote:" split across two lines
    if (/^on .{5,200}$/i.test(trimmed) && /^\s*wrote:\s*$/i.test(lines[i + 1] ?? "")) break;
    if (/^on .{5,200}wrote:\s*$/i.test(trimmed)) break;
    if (/^-{2,}\s*(original|forwarded) message\s*-{2,}\s*$/i.test(trimmed)) break;
    if (/^_{5,}\s*$/.test(trimmed)) break;
    if (/^from:\s.+/i.test(trimmed) && /^(sent|date):/i.test((lines[i + 1] ?? "").trim())) break; // Outlook header block
    if (/^sent from my /i.test(trimmed)) break;
    kept.push(line);
  }
  return kept.join("\n").trim();
}
