"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { api, copyText, downloadText, timeAgo } from "@/lib/client";
import { formatINR } from "@/lib/format";
import { ALL_STATUSES, STATUS_LABEL, isFinalStatus } from "@/lib/types";
import type { InvitationDTO, InviteStatus, MessageDTO, RunDetailDTO } from "@/lib/types";
import { LabelTag } from "./Textures";
import { Button, Card, CardHeader, Chip, Icon, Spinner, StatusBadge } from "./ui";

type Notify = (m: string, tone?: "ok" | "warn" | "bad") => void;

const SCENARIO_TONE: Record<string, string> = { Accept: "good", "Ask within max": "good", "Ask above max": "amber", "Wants exclusivity": "lilac", "Wants ad rights": "lilac", Unclear: "dusk", Decline: "rose", "Opt out": "mute" };

const BAR_COLORS: Record<InviteStatus, string> = {
  CONFIRMED: "#55765d",
  DECLINED: "#c98592",
  NO_RESPONSE: "#cbbfae",
  ESCALATED: "#d99a5b",
  AWAITING_REPLY: "#8fa9c2",
  PENDING: "#dcd9d2",
};

export function RunDashboard({ run, onUpdate, notify }: { run: RunDetailDTO | null; onUpdate: (r: RunDetailDTO) => void; notify: Notify }) {
  const [open, setOpen] = useState<string | null>(null);
  const [flash, setFlash] = useState<Set<string>>(new Set());
  const prev = useRef<Record<string, string>>({});

  // Flash rows whose status just changed: the "real-time" cue.
  useEffect(() => {
    if (!run) return;
    const changed = new Set<string>();
    for (const i of run.invitations) if (prev.current[i.id] && prev.current[i.id] !== i.status) changed.add(i.id);
    prev.current = Object.fromEntries(run.invitations.map((i) => [i.id, i.status]));
    if (changed.size) {
      setFlash(changed);
      const t = setTimeout(() => setFlash(new Set()), 1700);
      return () => clearTimeout(t);
    }
  }, [run]);

  const escalated = run?.invitations.filter((i) => i.status === "ESCALATED") ?? [];
  const failedSends = run?.messages.filter((m) => m.direction === "outbound" && m.delivery === "failed").length ?? 0;
  const settled = run ? run.counts.CONFIRMED + run.counts.DECLINED + run.counts.NO_RESPONSE + run.counts.ESCALATED : 0;

  return (
    <div className="flex flex-col gap-6" id="run">
      <Card data-tour="invitations" className="overflow-hidden">
        <CardHeader
          eyebrow="Step 3 · Live status"
          title={run ? `Campaign run${run.sourceName ? ` · ${run.sourceName}` : ""}` : "Invitations"}
          right={run && (
            <div className="flex flex-wrap items-center justify-end gap-1.5">
              <Chip tone={run.mode === "live" ? "good" : "info"}>{run.mode === "live" ? `Live · ${run.senderEmail ?? "Gmail"}` : "Sandbox"}</Chip>
              <Chip tone={run.status === "COMPLETED" ? "good" : "warn"}>{run.status === "COMPLETED" ? "Complete" : "In progress"}</Chip>
            </div>
          )}
        />
        {failedSends > 0 && (
          <div role="alert" data-testid="failed-sends" className="mx-6 mt-4 flex flex-wrap items-center gap-3 rounded-2xl border border-[#efc8ce] bg-[#fdeef0] px-4 py-3 text-[14px] text-[#8c3346]">
            <Icon name="alert" size={16} />
            <strong>{failedSends} email{failedSends === 1 ? "" : "s"} could not be delivered.</strong>
            <span className="text-[#a8495e]">{run?.mode === "live" ? "Gmail needs reconnecting. They send automatically once it is." : "Delivery failed."}</span>
            <a href="/api/auth/google" className="ml-auto rounded-full bg-[#c4566f] px-4 py-1.5 text-[13px] font-semibold text-white hover:brightness-105">Reconnect Gmail</a>
          </div>
        )}
        {escalated.length > 0 && (
          <div role="status" className="mx-6 mt-4 flex flex-wrap items-center gap-3 rounded-2xl border border-[#f0b979] bg-[#fff1da] px-4 py-3 text-[14px] text-[#8a4b12]">
            <span className="relative flex h-2.5 w-2.5"><i className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#e08a2e] opacity-60" /><i className="relative inline-flex h-2.5 w-2.5 rounded-full bg-[#d98a3d]" /></span>
            <strong>{escalated.length} {escalated.length === 1 ? "invitation needs" : "invitations need"} your decision</strong>
            <span className="hidden text-[#a45f22] sm:inline">The creator asked for something the brief doesn&apos;t cover.</span>
            <button type="button" onClick={() => document.querySelector("[data-tour=escalations]")?.scrollIntoView({ behavior: "smooth", block: "center" })} className="ml-auto rounded-full bg-[#d98a3d] px-4 py-1.5 text-[13px] font-semibold text-white hover:brightness-105">Review now</button>
          </div>
        )}
        {!run ? (
          <div className="px-6 pb-8 pt-4">
            <div className="rounded-2xl border border-dashed border-line-strong bg-linen/40 px-6 py-10 text-center">
              <p className="font-display text-lg text-ink">Your invitations will appear here</p>
              <p className="mx-auto mt-1 max-w-md text-[14px] text-mute">Upload a roster above. Each creator gets a live badge: <span className="whitespace-nowrap">CONFIRMED</span>, <span className="whitespace-nowrap">DECLINED</span>, <span className="whitespace-nowrap">NO RESPONSE</span> or <span className="whitespace-nowrap">ESCALATED</span>, updating as replies arrive.</p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                {(["AWAITING_REPLY", "CONFIRMED", "DECLINED", "NO_RESPONSE", "ESCALATED"] as InviteStatus[]).map((s) => <StatusBadge key={s} status={s} />)}
              </div>
            </div>
          </div>
        ) : (
          <div className="px-6 pb-4 pt-3">
            <div className="mb-4">
              <div className="mb-2 flex items-center justify-between text-[13px] text-ink-2">
                <span><strong className="text-ink">{settled}</strong> of {run.total} accounted for</span>
                <span className="text-mute">started {timeAgo(run.createdAt)}</span>
              </div>
              <div className="flex h-2.5 overflow-hidden rounded-full bg-linen" role="progressbar" aria-valuemin={0} aria-valuemax={run.total} aria-valuenow={settled} aria-label="Invitations accounted for">
                {ALL_STATUSES.map((s) => run.counts[s] > 0 && <div key={s} style={{ width: `${(run.counts[s] / run.total) * 100}%`, background: BAR_COLORS[s] }} className="transition-all duration-700" title={`${STATUS_LABEL[s]}: ${run.counts[s]}`} />)}
              </div>
              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-mute">
                {ALL_STATUSES.filter((s) => run.counts[s] > 0).map((s) => <span key={s} className="inline-flex items-center gap-1.5"><i className="h-2 w-2 rounded-full" style={{ background: BAR_COLORS[s] }} />{STATUS_LABEL[s].toLowerCase()} {run.counts[s]}</span>)}
              </div>
            </div>

            <ul className="flex flex-col gap-3" data-testid="invitations-table">
              {run.invitations.map((inv) => (
                <InvitationCard key={inv.id} inv={inv} open={open === inv.id} flash={flash.has(inv.id)} onToggle={() => setOpen(open === inv.id ? null : inv.id)} messages={run.messages.filter((m) => m.invitationId === inv.id)} events={run.events.filter((e) => e.invitationId === inv.id)} />
              ))}
            </ul>
          </div>
        )}
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <EscalationQueue run={run} />
        <ReplyHarness run={run} onUpdate={onUpdate} notify={notify} />
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        <div className="lg:col-span-2"><SummaryCard run={run} notify={notify} /></div>
        <div className="lg:col-span-3"><Mailbox run={run} /></div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------

const STRIP: Record<string, string> = {
  CONFIRMED: "linear-gradient(180deg,#b4d3b8,#5b9470)",
  DECLINED: "linear-gradient(180deg,#f7c6da,#c9588d)",
  NO_RESPONSE: "linear-gradient(180deg,#e6dccb,#b9a98d)",
  ESCALATED: "linear-gradient(180deg,#f9d9b4,#d98a3d)",
  AWAITING_REPLY: "linear-gradient(180deg,#cdbcf6,#7b58d8)",
  PENDING: "linear-gradient(180deg,#e5e2da,#b9b4a8)",
};

const AVATARS = [
  "linear-gradient(135deg,#e4d8ff,#b9a3f2)",
  "linear-gradient(135deg,#d3f3ea,#8fdcca)",
  "linear-gradient(135deg,#ffe3d6,#f5b9a1)",
  "linear-gradient(135deg,#fdf0cc,#f2cf86)",
  "linear-gradient(135deg,#ffd9ec,#f1a6c9)",
];

function Avatar({ name }: { name: string }) {
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("");
  const grad = AVATARS[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % AVATARS.length];
  return <span className="avatar shrink-0" style={{ background: grad }}>{initials || "·"}</span>;
}

function InvitationCard({ inv, open, flash, onToggle, messages, events }: { inv: InvitationDTO; open: boolean; flash: boolean; onToggle: () => void; messages: MessageDTO[]; events: { id: number; type: string; detail: string; createdAt: string }[] }) {
  const sub =
    inv.status === "CONFIRMED" ? "Deal agreed"
    : inv.status === "ESCALATED" ? inv.escalationReason ?? "Needs your decision"
    : inv.status === "DECLINED" ? inv.note ?? "Declined"
    : inv.status === "NO_RESPONSE" ? "No reply after one reminder"
    : inv.status === "PENDING" ? (inv.lastError ? `Send failed: retrying (${inv.lastError.slice(0, 60)})` : "Waiting to send")
    : inv.counterSent ? "Countered at max; awaiting answer" : inv.clarificationSent ? "Clarification asked" : inv.reminderSent ? "Reminder sent" : "Offer sent";
  return (
    <li className={`relative overflow-hidden rounded-3xl border border-white/70 bg-white/55 transition hover:bg-white/75 ${flash ? "flash" : ""}`} data-testid="invitation-row" data-invite={inv.inviteId} data-status={inv.status}>
      <span aria-hidden="true" className="absolute bottom-3 left-0 top-3 w-[5px] rounded-r-full" style={{ background: STRIP[inv.status] }} />
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex w-full items-center gap-4 p-4 pl-5 text-left sm:p-5 sm:pl-6">
        <Avatar name={inv.creatorName} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2">
            <span className="font-semibold text-ink">{inv.creatorName}</span>
            <LabelTag>№ {inv.inviteId}</LabelTag>
          </div>
          <p className="truncate text-[13px] text-mute">{inv.deliverables} · due {inv.postDeadline}</p>
          <p className="mt-1 text-[13px] leading-snug text-ink-2">{sub}</p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1.5">
          <StatusBadge status={inv.status} />
          {inv.finalFee !== null ? (
            <span className="font-display text-[20px] leading-none text-ink">{formatINR(inv.finalFee)}</span>
          ) : (
            <span className="flex flex-wrap justify-end gap-1"><LabelTag tone="lavender">offer {formatINR(inv.currentOffer)}</LabelTag><LabelTag>max {formatINR(inv.maxFee)}</LabelTag></span>
          )}
        </div>
        <span className={`text-mute transition ${open ? "rotate-90" : ""}`}><Icon name="chevron" size={14} /></span>
      </button>
      {open && (
        <div className="grid gap-4 border-t border-white/70 bg-white/40 p-4 sm:p-5 md:grid-cols-5">
          <div className="flex flex-col gap-2.5 md:col-span-3">
            {messages.length === 0 && <p className="text-[13px] text-mute">No emails yet.</p>}
            {messages.map((m) => <MessageBubble key={m.id} m={m} />)}
          </div>
          <div className="md:col-span-2">
            <p className="mb-2 text-[12px] font-semibold uppercase tracking-[0.12em] text-mute">Decision trail</p>
            <ol className="flex flex-col gap-2 border-l border-line-strong pl-4">
              {events.map((e) => (
                <li key={e.id} className="relative text-[13px] leading-snug text-ink-2">
                  <i className="absolute -left-[21px] top-1.5 h-2 w-2 rounded-full bg-sage-500" />
                  <span className="font-semibold text-ink">{e.type.replace(/_/g, " ").toLowerCase()}</span>: {e.detail}
                </li>
              ))}
            </ol>
          </div>
        </div>
      )}
    </li>
  );
}

function MessageBubble({ m }: { m: MessageDTO }) {
  const inbound = m.direction === "inbound";
  const i = m.interpretation;
  return (
    <div className={`rounded-2xl border px-4 py-3 ${inbound ? "border-[#cddbe8] bg-[#eef3f8]" : "border-line bg-paper"}`}>
      <div className="mb-1 flex flex-wrap items-center gap-1.5 text-[12px]">
        <span className="font-semibold uppercase tracking-wider text-mute">{inbound ? "Creator reply" : m.kind.replace(/_/g, " ")}</span>
        <DeliveryChip m={m} />
        {m.source && !inbound && <Chip>{m.source === "gemini" ? "✦ Gemini draft" : m.source === "template" ? "Template" : m.source}</Chip>}
        <span className="ml-auto text-mute">{timeAgo(m.createdAt)}</span>
      </div>
      <p className="text-[13px] font-medium text-ink-2">{m.subject}</p>
      <p className="mt-1.5 whitespace-pre-wrap text-[13px] leading-relaxed text-ink">{m.body}</p>
      {i && (
        <div className="mt-2 flex flex-wrap gap-1.5 border-t border-[#cddbe8] pt-2">
          <Chip tone="info">{i.intent.toLowerCase()}</Chip>
          {i.statedFee !== null && <Chip>fee {formatINR(i.statedFee)}</Chip>}
          {i.optOut && <Chip tone="bad">opt-out</Chip>}
          {i.requestsExclusivity && <Chip tone="warn">exclusivity</Chip>}
          {i.requestsAdUsage && <Chip tone="warn">ad usage</Chip>}
          {i.requestsOtherTerms && <Chip tone="warn">other terms</Chip>}
          {m.source?.includes("heuristic") && <Chip>rule-based read</Chip>}
          {m.source?.includes("gemini") && <Chip>✦ read by Gemini</Chip>}
        </div>
      )}
    </div>
  );
}

function DeliveryChip({ m }: { m: MessageDTO }) {
  if (m.delivery === "sent") return <Chip tone="good"><Icon name="check" size={11} /> sent via Gmail</Chip>;
  if (m.delivery === "sandbox") return <Chip tone="info">{m.error?.includes("reserved") ? "recorded · example domain" : "sandbox"}</Chip>;
  if (m.delivery === "failed") return <Chip tone="bad" >failed: will retry</Chip>;
  return <Chip>received</Chip>;
}

// ---------------------------------------------------------------------------------------------------------------

function EscalationQueue({ run }: { run: RunDetailDTO | null }) {
  const items = run?.invitations.filter((i) => i.status === "ESCALATED") ?? [];
  return (
    <Card data-tour="escalations" className="flex flex-col" style={items.length ? { borderColor: "#f0b979", borderWidth: 2, boxShadow: "0 30px 60px -30px rgba(217,138,61,.65)" } : undefined}>
      <CardHeader eyebrow="Needs a human" title={items.length ? `${items.length} ${items.length === 1 ? "invitation needs" : "invitations need"} your decision` : "Escalation queue"} right={<Chip tone={items.length ? "warn" : "neutral"}>{items.length} waiting</Chip>} />
      <div className="flex flex-1 flex-col gap-3 px-6 pb-6 pt-3">
        <p className="text-[13.5px] leading-relaxed text-ink-2">If a creator asks for <strong className="text-ink">exclusivity</strong> or <strong className="text-ink">ad-usage rights</strong> the brief doesn&apos;t cover, the system neither agrees nor refuses. It emails you <code className="rounded bg-linen px-1.5 font-mono text-[13px]">ESCALATION [INV-xxx]</code> and lists it here.</p>
        {items.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-line-strong bg-linen/40 px-4 py-6 text-center text-[13.5px] text-mute">Nothing needs your decision right now.</div>
        ) : (
          items.map((i) => {
            const msgs = run!.messages.filter((m) => m.invitationId === i.id);
            const theirs = [...msgs].reverse().find((m) => m.direction === "inbound");
            const mgr = msgs.find((m) => m.kind === "ESCALATION");
            return (
              <div key={i.id} className="rounded-2xl border border-[#f1d4ae] bg-[#fbebd6]/40 p-4" data-testid="escalation-item">
                <div className="flex flex-wrap items-center gap-2"><span className="font-mono text-[13px] font-semibold">{i.inviteId}</span><span className="font-medium">{i.creatorName}</span><StatusBadge status="ESCALATED" /></div>
                <p className="mt-1.5 text-[13px] text-ink-2"><strong className="text-ink">Asked for:</strong> {i.escalationReason}</p>
                {theirs && <blockquote className="mt-2 border-l-2 border-[#e6b98a] pl-3 text-[13px] italic text-ink-2">{theirs.body.slice(0, 280)}</blockquote>}
                <div className="mt-3 flex flex-wrap items-center gap-2 text-[13px] text-mute">
                  {mgr && <span><Icon name="mail" size={12} className="mr-1 inline" />ESCALATION [{i.inviteId}] → {mgr.toEmail} ({mgr.delivery === "sent" ? "sent" : mgr.delivery})</span>}
                  <a className="ml-auto rounded-full border border-line-strong bg-paper px-3 py-1 text-[13px] font-medium text-ink hover:bg-linen" href={`mailto:${i.creatorEmail}?subject=${encodeURIComponent(`[${i.inviteId}] Collaboration invite: ${i.campaign}`)}`}>Reply to creator</a>
                </div>
              </div>
            );
          })
        )}
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------------------------------------------------------

function ReplyHarness({ run, onUpdate, notify }: { run: RunDetailDTO | null; onUpdate: (r: RunDetailDTO) => void; notify: Notify }) {
  const [inviteId, setInviteId] = useState("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState<null | "send" | "tick" | "force">(null);

  const sel = run?.invitations.find((i) => i.inviteId === inviteId) ?? run?.invitations.find((i) => i.status === "AWAITING_REPLY") ?? run?.invitations[0];
  useEffect(() => { if (run && !run.invitations.some((i) => i.inviteId === inviteId) && sel) setInviteId(sel.inviteId); }, [run, inviteId, sel]);

  const scenarios = useMemo(() => {
    if (!sel) return [];
    const mid = Math.round((sel.standardFee + sel.maxFee) / 2 / 100) * 100;
    const over = Math.round((sel.maxFee * 1.4) / 500) * 500;
    return [
      { label: "Accept", text: `Yes, happy to do it for ₹${sel.currentOffer.toLocaleString("en-IN")}!` },
      { label: "Ask within max", text: `Could we make it ₹${mid.toLocaleString("en-IN")}? Then I'm in.` },
      { label: "Ask above max", text: `My rate is ₹${over.toLocaleString("en-IN")}. I have a big audience and another brand is offering more.` },
      { label: "Wants exclusivity", text: `I'm in at ₹${sel.standardFee.toLocaleString("en-IN")}, but I'd want 30 days of exclusivity.` },
      { label: "Wants ad rights", text: "Fine with the fee, and I'd also like the right to run my reel as paid ads." },
      { label: "Unclear", text: "Hmm, let me think about it." },
      { label: "Decline", text: "Thanks for thinking of me, but I'll pass on this one." },
      { label: "Opt out", text: "Please don't email me again." },
    ];
  }, [sel]);

  async function sendReply() {
    if (!run || !sel || !text.trim()) return;
    setBusy("send");
    const r = await api<{ ok: boolean; message?: string; run?: RunDetailDTO; outcome?: { kind: string; decision?: string; status?: string } }>(`/api/runs/${run.id}/replies`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ inviteId: sel.inviteId, body: text }),
    });
    setBusy(null);
    if (r.ok && r.data.run) {
      onUpdate(r.data.run);
      setText("");
      const o = r.data.outcome;
      notify(o?.kind === "late" ? `${sel.inviteId}: reply logged. It was already ${o.status}, so nothing was sent.` : o?.kind === "duplicate" ? "Duplicate ignored." : `${sel.inviteId} → ${o?.status?.replace("_", " ")} (${o?.decision?.toLowerCase().replace("_", " ")})`, "ok");
    } else notify(r.data.message ?? "Couldn't process that reply.", "bad");
  }

  async function tick(force: boolean) {
    if (!run) return;
    setBusy(force ? "force" : "tick");
    const r = await api<{ ok: boolean; run?: RunDetailDTO; report?: { reminders: number; expired: number; repliesProcessed: number }; message?: string }>(`/api/runs/${run.id}/tick`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ force }),
    });
    setBusy(null);
    if (r.ok && r.data.run) {
      onUpdate(r.data.run);
      const p = r.data.report;
      notify(force ? `Time advanced: ${p?.reminders ?? 0} reminder(s) sent, ${p?.expired ?? 0} closed as NO RESPONSE.` : `Checked for replies: ${p?.repliesProcessed ?? 0} processed.`, "ok");
    } else notify(r.data.message ?? "Couldn't update the run.", "bad");
  }

  const disabled = !run;
  return (
    <Card data-tour="harness" className="flex flex-col">
      <CardHeader eyebrow="Step 4 · Replies" title="Reply harness" right={run?.mode === "live" ? <Chip tone="warn">live: sends real emails</Chip> : <Chip tone="info">test tool</Chip>} />
      <div className="flex flex-1 flex-col gap-3 px-6 pb-6 pt-3">
        <p className="text-[13.5px] leading-relaxed text-ink-2">
          Real replies arrive in your Gmail and are picked up automatically. To test without waiting, write a creator&apos;s reply here: it goes through the exact same pipeline (Gemini reading → fixed rules → email).
        </p>
        {!run ? (
          <div className="rounded-2xl border border-dashed border-line-strong bg-linen/40 px-4 py-6 text-center text-[13.5px] text-mute">Start a run to simulate creator replies.</div>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <label className="text-[13px] font-medium text-ink-2" htmlFor="harness-invite">Reply from</label>
              <select id="harness-invite" data-testid="harness-invite" value={sel?.inviteId ?? ""} onChange={(e) => setInviteId(e.target.value)} className="field h-9 rounded-full px-3 text-[13px]">
                {run.invitations.map((i) => <option key={i.id} value={i.inviteId}>{i.inviteId} · {i.creatorName} · {STATUS_LABEL[i.status].toLowerCase()}</option>)}
              </select>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {scenarios.map((s) => <button key={s.label} type="button" onClick={() => setText(s.text)} className={`scenario scenario-${SCENARIO_TONE[s.label] ?? "mute"}`}>{s.label}</button>)}
            </div>
            <textarea data-testid="harness-text" value={text} onChange={(e) => setText(e.target.value)} rows={3} placeholder="Type the creator's reply in their own words…" className="field w-full resize-y rounded-2xl px-4 py-3 text-[14px] leading-relaxed" />
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="primary" onClick={sendReply} disabled={disabled || busy !== null || !text.trim()} data-testid="harness-send">{busy === "send" ? <><Spinner /> Processing…</> : <><Icon name="send" size={15} /> Send as creator</>}</Button>
              <span className="ml-auto" />
              <Button size="sm" onClick={() => tick(false)} disabled={busy !== null}>{busy === "tick" ? <Spinner /> : <Icon name="refresh" size={14} />} Check replies</Button>
              <Button size="sm" onClick={() => tick(true)} disabled={busy !== null} data-testid="harness-advance" title="Treat the reminder / no-response windows as elapsed">{busy === "force" ? <Spinner /> : <Icon name="clock" size={14} />} Advance time</Button>
            </div>
            <p className="text-[13px] text-mute">Silence rule: one reminder after {run.timers.reminderAfterMinutes} min, then NO RESPONSE after another {run.timers.noResponseAfterMinutes} min. “Advance time” fast-forwards one step.</p>
          </>
        )}
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------------------------------------------------------

function SummaryCard({ run, notify }: { run: RunDetailDTO | null; notify: Notify }) {
  const ready = Boolean(run?.summary.ready);
  const open = run ? run.total - (run.counts.CONFIRMED + run.counts.DECLINED + run.counts.NO_RESPONSE + run.counts.ESCALATED) : 0;
  return (
    <Card data-tour="summary" className="flex h-full flex-col">
      <CardHeader eyebrow="Step 5 · The answer" title="Creator outreach summary" right={ready && run?.status === "COMPLETED" ? <Chip tone="good"><Icon name="check" size={12} /> Emailed once</Chip> : <Chip>{run ? `${open} open` : "Waiting"}</Chip>} />
      <div className="flex flex-1 flex-col gap-3 px-6 pb-6 pt-3">
        <p className="text-[13.5px] leading-relaxed text-ink-2">When every creator is confirmed or clearly accounted for, the manager gets <strong className="text-ink">one</strong> email with this exact text.</p>
        <div className="receipt my-3 px-5 py-5">
          <p className="mb-2 text-[12px] uppercase tracking-[0.12em] text-mute">Subject: Creator outreach summary</p>
          {run && ready ? (
            <pre data-testid="summary-text" className="overflow-x-auto font-mono text-[13px] leading-6 text-ink thin-scroll">{run.summary.text}</pre>
          ) : run ? (
            <pre className="overflow-x-auto font-mono text-[13px] leading-6 text-mute/70 thin-scroll" data-testid="summary-pending">{run.invitations.map((i) => `${i.inviteId} | ${isFinalStatus(i.status) ? i.status : "…"} | ${i.status === "CONFIRMED" && i.finalFee !== null ? i.finalFee : "-"}`).join("\n")}</pre>
          ) : (
            <pre className="font-mono text-[13px] leading-6 text-mute/60">{"INV-001 | CONFIRMED | 12000\nINV-002 | DECLINED | -\nINV-003 | NO_RESPONSE | -\nINV-004 | ESCALATED | -"}</pre>
          )}
        </div>
        {run && ready && run.summary.sentTo.length > 0 && <p className="text-[13px] text-mute">Sent to {run.summary.sentTo.join(", ")}{run.mode === "sandbox" ? " (recorded in sandbox)" : ""}.</p>}
        {run && !ready && <p className="text-[13px] text-mute">Waiting on {open} invitation{open === 1 ? "" : "s"}: nobody gets chased more than the rules allow.</p>}
        <div className="mt-auto flex gap-2">
          <Button size="sm" disabled={!ready} onClick={async () => notify((await copyText(run!.summary.text)) ? "Summary copied." : "Couldn't copy: select the text manually.", "ok")} data-testid="copy-summary"><Icon name="copy" size={14} /> Copy</Button>
          <Button size="sm" disabled={!ready} onClick={() => downloadText("creator-outreach-summary.txt", run!.summary.text + "\n")} data-testid="download-summary"><Icon name="download" size={14} /> Download .txt</Button>
        </div>
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------------------------------------------------------

function Mailbox({ run }: { run: RunDetailDTO | null }) {
  const [tab, setTab] = useState<"all" | "creators" | "manager">("all");
  const [open, setOpen] = useState<string | null>(null);
  const msgs = useMemo(() => {
    const all = [...(run?.messages ?? [])].reverse();
    if (tab === "creators") return all.filter((m) => m.kind !== "ESCALATION" && m.kind !== "SUMMARY");
    if (tab === "manager") return all.filter((m) => m.kind === "ESCALATION" || m.kind === "SUMMARY");
    return all;
  }, [run, tab]);
  return (
    <Card className="flex h-full flex-col">
      <CardHeader eyebrow="Audit trail" title="Every email" right={
        <div className="seg inline-flex rounded-full p-0.5 text-[13px]">
          {(["all", "creators", "manager"] as const).map((t) => <button key={t} type="button" onClick={() => setTab(t)} className={`rounded-full px-3 py-1 font-medium capitalize ${tab === t ? "seg-on" : "text-ink-2 hover:bg-sage-50"}`}>{t === "manager" ? "Manager" : t}</button>)}
        </div>
      } />
      <div className="flex-1 px-6 pb-6 pt-3">
        {msgs.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-line-strong bg-linen/40 px-4 py-8 text-center text-[13.5px] text-mute">Emails sent and received will be listed here, with subject lines starting <code className="rounded bg-linen px-1.5 font-mono text-[13px]">[INV-001]</code>.</div>
        ) : (
          <ul className="flex max-h-[420px] flex-col overflow-auto thin-scroll" data-testid="mailbox">
            {msgs.map((m) => (
              <li key={m.id} className="border-t border-line first:border-t-0">
                <button type="button" onClick={() => setOpen(open === m.id ? null : m.id)} className="flex w-full items-start gap-3 py-2.5 text-left">
                  <span className={`mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full text-[12px] ${m.direction === "inbound" ? "bg-[#e6edf4] text-dusk" : m.kind === "SUMMARY" || m.kind === "ESCALATION" ? "bg-[#fbebd6] text-amber" : "bg-sage-50 text-sage-700"}`}>{m.direction === "inbound" ? "↙" : "↗"}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13.5px] font-medium text-ink">{m.subject}</span>
                    <span className="block truncate text-[13px] text-mute">{m.direction === "inbound" ? `from ${m.fromEmail}` : `to ${m.toEmail}`} · {m.kind.toLowerCase().replace("_", " ")} · {m.delivery}</span>
                  </span>
                  <span className="shrink-0 text-[12.5px] text-mute">{timeAgo(m.createdAt)}</span>
                </button>
                {open === m.id && <pre className="mb-3 ml-9 whitespace-pre-wrap rounded-xl bg-linen/60 p-3 font-sans text-[13px] leading-relaxed text-ink-2">{m.body}</pre>}
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}
