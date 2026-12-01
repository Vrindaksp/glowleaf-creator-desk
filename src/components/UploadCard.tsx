"use client";

import { useCallback, useRef, useState } from "react";
import { api } from "@/lib/client";
import { formatINR, isReservedDomain } from "@/lib/format";
import type { RosterPreviewRow, RunDetailDTO, RunMode, StatusDTO, ValidationIssue } from "@/lib/types";
import { Button, Card, CardHeader, Chip, Icon, Spinner } from "./ui";

interface ValidateOk {
  ok: true;
  warnings: ValidationIssue[];
  preview: RosterPreviewRow[];
  counts: { creators: number; invitations: number };
}
interface ValidateFail {
  ok: false;
  message?: string;
  errors?: ValidationIssue[];
  warnings?: ValidationIssue[];
}

const INVALID_SAMPLES = [
  { file: "invalid-missing-sheet.xlsx", label: "Missing Invitations sheet" },
  { file: "invalid-unknown-creator.xlsx", label: "Invitation for an unknown creator" },
  { file: "invalid-creator-no-email.xlsx", label: "Creator with no email" },
  { file: "invalid-no-manager-email.xlsx", label: "Invitation with no manager email" },
  { file: "invalid-malformed-fee.xlsx", label: "Malformed / inconsistent fees" },
];

export function UploadCard({ status, onRunCreated, notify }: { status: StatusDTO | null; onRunCreated: (run: RunDetailDTO) => void; notify: (m: string, tone?: "ok" | "warn" | "bad") => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [phase, setPhase] = useState<"idle" | "validating" | "valid" | "invalid" | "sending">("idle");
  const [ok, setOk] = useState<ValidateOk | null>(null);
  const [fail, setFail] = useState<ValidateFail | null>(null);
  const [modeChoice, setModeChoice] = useState<RunMode | null>(null);
  const [drag, setDrag] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const connected = Boolean(status?.gmail.connected);
  const mode: RunMode = modeChoice ?? (connected ? "live" : "sandbox");

  const check = useCallback(async (f: File) => {
    setFile(f);
    setPhase("validating");
    setOk(null);
    setFail(null);
    const fd = new FormData();
    fd.append("file", f);
    const r = await api<ValidateOk | ValidateFail>("/api/validate", { method: "POST", body: fd });
    if (r.ok && (r.data as ValidateOk).ok) {
      setOk(r.data as ValidateOk);
      setPhase("valid");
    } else {
      const d = r.data as ValidateFail;
      setFail({ ok: false, message: d.message ?? "That file couldn't be checked.", errors: d.errors ?? [], warnings: d.warnings ?? [] });
      setPhase("invalid");
    }
  }, []);

  async function loadSample(path: string) {
    const res = await fetch(path).catch(() => null);
    if (!res?.ok) return notify("Couldn't load that sample file.", "bad");
    const blob = await res.blob();
    await check(new File([blob], path.split("/").pop() ?? "sample.xlsx", { type: blob.type }));
  }

  async function send() {
    if (!file) return;
    setPhase("sending");
    const fd = new FormData();
    fd.append("file", file);
    fd.append("mode", mode);
    const r = await api<{ ok: boolean; run?: RunDetailDTO; message?: string; errors?: ValidationIssue[]; emailsSent?: number; emailsRecordedOnly?: number }>("/api/runs", { method: "POST", body: fd });
    if (r.ok && r.data.run) {
      const d = r.data;
      notify(mode === "live" ? `Offers sent: ${d.emailsSent} delivered${d.emailsRecordedOnly ? `, ${d.emailsRecordedOnly} recorded (undeliverable example addresses)` : ""}.` : `Sandbox run started: ${d.emailsRecordedOnly} offer emails recorded.`, "ok");
      setPhase("idle");
      setFile(null);
      setOk(null);
      onRunCreated(d.run!);
    } else if (r.data.errors?.length) {
      setFail({ ok: false, message: r.data.message, errors: r.data.errors, warnings: [] });
      setPhase("invalid");
    } else {
      notify(r.data.message ?? "Couldn't start the run.", "bad");
      setPhase("valid");
    }
  }

  function reset() {
    setFile(null);
    setPhase("idle");
    setOk(null);
    setFail(null);
    if (input.current) input.current.value = "";
  }

  const reservedCount = ok ? new Set(ok.preview.filter((p) => isReservedDomain(p.creatorEmail)).map((p) => p.creatorEmail)).size : 0;
  const groupedErrors = (["File", "Creators", "Invitations"] as const).map((s) => ({ sheet: s, items: (fail?.errors ?? []).filter((e) => e.sheet === s) })).filter((g) => g.items.length);

  return (
    <Card data-tour="upload" className="lift flex flex-col" id="upload">
      <CardHeader
        eyebrow="Step 2"
        title="Upload the roster"
        right={
          <div className="flex flex-wrap justify-end gap-1.5">
            <a href="/Glowleaf_Input_Template.xlsx" download className="inline-flex h-8 items-center gap-1.5 rounded-full border border-line-strong bg-paper/80 px-3 text-[13px] font-medium text-ink hover:bg-paper">
              <Icon name="download" size={14} /> Template
            </a>
            <button type="button" onClick={() => loadSample("/samples/Glowleaf_Sample_Roster.xlsx")} className="inline-flex h-8 items-center gap-1.5 rounded-full border border-line-strong bg-paper/80 px-3 text-[13px] font-medium text-ink hover:bg-paper" data-testid="load-sample">
              <Icon name="play" size={12} /> Try sample
            </button>
          </div>
        }
      />
      <div className="flex flex-1 flex-col gap-4 px-6 pb-6 pt-3">
        <p className="text-[14.5px] leading-relaxed text-ink-2">
          One Excel workbook with a <strong className="font-semibold text-ink">Creators</strong> sheet and an <strong className="font-semibold text-ink">Invitations</strong> sheet. We check it first; if anything is off, <strong className="font-semibold text-ink">nothing is sent</strong>.
        </p>

        {(phase === "idle" || phase === "validating") && (
          <label
            htmlFor="roster-file"
            onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files?.[0]; if (f) check(f); }}
            className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border border-dashed px-6 py-9 text-center transition ${drag ? "border-sage-600 bg-sage-50" : "border-line-strong bg-linen/50 hover:bg-linen"}`}
          >
            {phase === "validating" ? <Spinner size={22} /> : <span className="grid h-11 w-11 place-items-center rounded-full bg-paper text-sage-700 shadow-sm"><Icon name="upload" size={20} /></span>}
            <span className="text-[15px] font-medium text-ink">{phase === "validating" ? `Checking ${file?.name}…` : "Drop your roster here, or click to choose"}</span>
            <span className="text-[13px] text-mute">.xlsx · up to 4 MB</span>
            <input ref={input} id="roster-file" data-testid="roster-file-input" type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) check(f); }} />
          </label>
        )}

        {phase === "invalid" && fail && (
          <div data-tour="validation" data-testid="validation-errors" role="alert" className="rounded-2xl border border-[#efc8ce] bg-[#f8e5e8]/60 p-4">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 text-rose"><Icon name="alert" size={18} /></span>
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-rose">{fail.message ?? "This roster needs fixing before anything can go out."}</p>
                <p className="mt-0.5 text-[13px] text-ink-2">{file?.name} · <strong>0 emails were sent.</strong> Fix the points below and upload again.</p>
                <div className="mt-3 flex max-h-72 flex-col gap-3 overflow-auto thin-scroll pr-1">
                  {groupedErrors.map((g) => (
                    <div key={g.sheet}>
                      <p className="mb-1 text-[12px] font-semibold uppercase tracking-[0.12em] text-mute">{g.sheet === "File" ? "Workbook" : `${g.sheet} sheet`}</p>
                      <ul className="flex flex-col gap-1.5">
                        {g.items.map((e, i) => (
                          <li key={i} className="flex gap-2 rounded-xl bg-paper/80 px-3 py-2 text-[13.5px] text-ink-2">
                            {e.row !== null && <span className="mt-px shrink-0 rounded-md bg-linen px-1.5 text-[12px] font-semibold text-mute">row {e.row}</span>}
                            <span>{e.message}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
                <div className="mt-3"><Button size="sm" onClick={reset}>Choose another file</Button></div>
              </div>
            </div>
          </div>
        )}

        {(phase === "valid" || phase === "sending") && ok && (
          <div data-tour="validation" data-testid="validation-ok" className="rounded-2xl border border-sage-100 bg-sage-50/60 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sage-700"><Icon name="check" size={18} /></span>
              <p className="font-semibold text-sage-900">Roster looks good</p>
              <Chip tone="good">{ok.counts.invitations} invitations</Chip>
              <Chip>{ok.counts.creators} creators</Chip>
              <span className="ml-auto text-[13px] text-mute">{file?.name}</span>
            </div>
            {ok.warnings.length > 0 && (
              <ul className="mt-3 flex flex-col gap-1 text-[13px] text-amber">
                {ok.warnings.slice(0, 4).map((w, i) => <li key={i}>⚠ {w.message}</li>)}
                {ok.warnings.length > 4 && <li>…and {ok.warnings.length - 4} more</li>}
              </ul>
            )}
            <div className="mt-3 max-h-52 overflow-auto rounded-xl border border-line bg-paper/80 thin-scroll">
              <table className="w-full text-left text-[13px]">
                <thead className="sticky top-0 bg-paper text-[12px] uppercase tracking-wider text-mute">
                  <tr><th className="px-3 py-2">Invite</th><th className="px-3 py-2">Creator</th><th className="hidden px-3 py-2 sm:table-cell">Deliverables</th><th className="px-3 py-2">Deadline</th><th className="px-3 py-2 text-right">Offer</th></tr>
                </thead>
                <tbody>
                  {ok.preview.map((p) => (
                    <tr key={p.inviteId} className="border-t border-line">
                      <td className="px-3 py-1.5 font-mono text-[13px]">{p.inviteId}</td>
                      <td className="px-3 py-1.5"><div className="font-medium text-ink">{p.creatorName}</div><div className="text-mute">{p.creatorEmail}</div></td>
                      <td className="hidden px-3 py-1.5 text-ink-2 sm:table-cell">{p.deliverables}</td>
                      <td className="px-3 py-1.5 text-ink-2">{p.postDeadline}</td>
                      <td className="px-3 py-1.5 text-right font-medium">{formatINR(p.standardFee)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-3">
              <div role="radiogroup" aria-label="Delivery mode" className="seg inline-flex rounded-full p-0.5 text-[13px]" data-testid="mode-toggle">
                {(["live", "sandbox"] as const).map((m) => (
                  <button key={m} type="button" role="radio" aria-checked={mode === m} disabled={m === "live" && !connected} onClick={() => setModeChoice(m)} title={m === "live" && !connected ? "Connect Gmail first" : undefined}
                    className={`rounded-full px-3.5 py-1.5 font-medium transition disabled:cursor-not-allowed disabled:opacity-40 ${mode === m ? "seg-on" : "text-ink-2 hover:bg-sage-50"}`}>
                    {m === "live" ? "Live · Gmail" : "Sandbox"}
                  </button>
                ))}
              </div>
              <Button variant="primary" onClick={send} disabled={phase === "sending"} data-testid="send-offers" className="ml-auto">
                {phase === "sending" ? <><Spinner /> Sending…</> : <><Icon name="send" size={15} /> {mode === "live" ? `Send ${ok.counts.invitations} offers` : `Start sandbox run`}</>}
              </Button>
              <Button variant="ghost" onClick={reset} disabled={phase === "sending"}>Cancel</Button>
            </div>
            <p className="mt-2 text-[13px] text-mute">
              {mode === "live" ? "Real emails go to the creators in this sheet from your Gmail." : "Sandbox records every email in the app instead of sending: perfect for testing and the reply harness."}
              {mode === "live" && reservedCount > 0 && ` ${reservedCount} address${reservedCount > 1 ? "es are" : " is"} on example.com-style domains that can't receive mail, so those are recorded, not sent.`}
            </p>
          </div>
        )}

        <details className="group mt-auto rounded-xl text-[13px] text-ink-2">
          <summary className="cursor-pointer select-none list-none text-mute hover:text-ink"><span className="inline-block transition group-open:rotate-90"><Icon name="chevron" size={12} /></span> Try the edge cases: invalid sample files</summary>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {INVALID_SAMPLES.map((s) => (
              <button key={s.file} type="button" data-testid={s.file === "invalid-unknown-creator.xlsx" ? "load-invalid" : undefined} onClick={() => loadSample(`/samples/${s.file}`)} className="rounded-full border border-line-strong bg-paper/80 px-3 py-1 text-[13px] hover:bg-paper">{s.label}</button>
            ))}
          </div>
        </details>
      </div>
    </Card>
  );
}
