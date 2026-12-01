"use client";

// The "flow" view (toggle in the header): who does what at each stage, from trigger to output.
// Laid out like a component map: stages as columns, one row per actor, numbered steps to follow the path.
// The stage a live run is currently in is highlighted.

import type { ReactNode } from "react";

const STAGES = ["Trigger", "Input", "Context", "Processing", "AI", "Output"] as const;

interface Box {
  n: string;
  title: string;
  note?: string;
  tone?: "gate" | "ai" | "rule";
}

const ACTORS: { name: string; role: string; cells: Partial<Record<(typeof STAGES)[number], Box[]>> }[] = [
  {
    name: "Brand manager",
    role: "Person · uploads, then decides escalations",
    cells: {
      Trigger: [{ n: "1", title: "Uploads the roster", note: "Creators + Invitations sheets" }],
      Output: [
        { n: "8", title: "Reviews ESCALATION emails", note: "Human review gate: exclusivity / ad rights", tone: "gate" },
        { n: "9", title: "Gets ONE summary", note: "INV-001 | CONFIRMED | 12000" },
      ],
    },
  },
  {
    name: "Creator",
    role: "Person · replies in their own words",
    cells: {
      Trigger: [{ n: "↺", title: "Replies by email", note: "or a timer ticks if they stay silent" }],
      Output: [{ n: "7", title: "Receives [INV-xxx] emails", note: "offer · counter · reminder · thanks" }],
    },
  },
  {
    name: "Glowleaf app",
    role: "Code · checks, decides, never guesses",
    cells: {
      Input: [{ n: "2", title: "Parse + pre-flight check", note: "Any problem → clear errors, 0 emails" }],
      Context: [{ n: "3", title: "Roster row, brief & thread", note: "fee on file · deliverables · deadline · what's covered" }],
      Processing: [
        { n: "4", title: "Fixed rules decide", note: "≤ max agree · > max counter once · ask once · 1 reminder · opt-out stops", tone: "rule" },
        { n: "6", title: "Guardrails on the draft", note: "only the allowed fee · no promises", tone: "rule" },
      ],
    },
  },
  {
    name: "Gemini",
    role: "Model · reads and writes, never decides",
    cells: {
      AI: [{ n: "5", title: "Reads reply → structured JSON; drafts the email", note: "intent · fee · exclusivity · ad rights · opt-out", tone: "ai" }],
    },
  },
  {
    name: "Gmail",
    role: "Tool · OAuth sender and inbox",
    cells: {
      Output: [{ n: "7", title: "Sends from your account, reads replies", note: "subjects start with the invite ID" }],
    },
  },
];

function BoxView({ b, active }: { b: Box; active: boolean }) {
  const tone = b.tone === "gate" ? "border-[#f1d4ae] bg-[#fbebd6]/70" : b.tone === "ai" ? "border-sage-300 bg-sage-50" : b.tone === "rule" ? "border-[#cddbe8] bg-[#eef3f8]" : "border-line bg-paper";
  return (
    <div className={`rounded-2xl border p-3 text-left transition ${tone} ${active ? "shadow-[0_8px_24px_-10px_rgba(61,91,71,.5)] ring-2 ring-sage-500/60" : ""}`}>
      <div className="flex items-start gap-2">
        <span className="mt-px grid h-5 min-w-5 place-items-center rounded-full bg-sage-700 px-1 text-[10.5px] font-semibold text-cream">{b.n}</span>
        <div>
          <p className="text-[12.5px] font-semibold leading-snug text-ink">{b.title}</p>
          {b.note && <p className="mt-0.5 text-[11.5px] leading-snug text-mute">{b.note}</p>}
        </div>
      </div>
    </div>
  );
}

export function FlowPanel({ stage }: { stage: number }): ReactNode {
  return (
    <div data-testid="flow-panel" className="surface rise overflow-hidden" data-tour="flow">
      <div className="flex flex-wrap items-end justify-between gap-2 px-6 pb-2 pt-5">
        <div>
          <p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-sage-600">How it flows</p>
          <h2 className="font-display text-[22px] leading-tight">From upload to one clear answer</h2>
        </div>
        <div className="flex flex-wrap gap-2 text-[11.5px] text-mute">
          <span className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded bg-[#eef3f8] ring-1 ring-[#cddbe8]" /> code decides</span>
          <span className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded bg-sage-50 ring-1 ring-sage-300" /> AI reads &amp; writes</span>
          <span className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded bg-[#fbebd6] ring-1 ring-[#f1d4ae]" /> human review</span>
        </div>
      </div>
      <div className="overflow-x-auto px-4 pb-5 thin-scroll">
        <div className="grid min-w-[980px] gap-2" style={{ gridTemplateColumns: "150px repeat(6, minmax(0, 1fr))" }}>
          <div />
          {STAGES.map((s, i) => (
            <div key={s} className={`rounded-xl px-3 py-2 text-center text-[11px] font-semibold uppercase tracking-[0.12em] transition ${i === stage ? "bg-sage-700 text-cream" : "bg-linen text-mute"}`}>
              {s}
            </div>
          ))}
          {ACTORS.map((a) => (
            <div key={a.name} className="contents">
              <div className="flex flex-col justify-center pr-2">
                <p className="text-[13px] font-semibold text-ink">{a.name}</p>
                <p className="text-[11px] leading-snug text-mute">{a.role}</p>
              </div>
              {STAGES.map((s, i) => (
                <div key={s} className={`flex flex-col gap-2 rounded-xl p-1 ${i === stage ? "bg-sage-50/70" : ""}`}>
                  {(a.cells[s] ?? []).map((b) => <BoxView key={b.n + b.title} b={b} active={i === stage} />)}
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
