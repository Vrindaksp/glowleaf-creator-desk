"use client";

// "Ask Glowleaf": a floating, read-only help assistant. Answers questions about how the app works and about the open run.

import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/client";
import { DEFAULT_SUGGESTIONS } from "@/lib/assistant/knowledge";
import { Icon } from "./ui";

interface Msg {
  role: "user" | "assistant";
  text: string;
  followUps?: string[];
  source?: "gemini" | "faq";
}

const GREETING: Msg = {
  role: "assistant",
  text: "Hi! I'm the Glowleaf assistant. Ask me how the negotiation works, why an invitation has a certain status, or what to do next. I can explain, but I can't send emails or change fees.",
  followUps: DEFAULT_SUGGESTIONS,
};

export const OPEN_ASSISTANT_EVENT = "glowleaf:open-assistant";

export function Assistant({ runId }: { runId: string | null }) {
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([GREETING]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const openIt = () => setOpen(true);
    window.addEventListener(OPEN_ASSISTANT_EVENT, openIt);
    return () => window.removeEventListener(OPEN_ASSISTANT_EVENT, openIt);
  }, []);

  useEffect(() => {
    if (!open) return;
    field.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });
  }, [msgs, busy]);

  async function ask(question: string) {
    const q = question.trim();
    if (!q || busy) return;
    const history = msgs.filter((m) => m !== GREETING).map((m) => ({ role: m.role, text: m.text }));
    setMsgs((m) => [...m, { role: "user", text: q }]);
    setInput("");
    setBusy(true);
    const r = await api<{ ok: boolean; answer?: string; followUps?: string[]; source?: "gemini" | "faq"; message?: string }>("/api/assistant", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: q, history, runId }),
    });
    setBusy(false);
    setMsgs((m) => [
      ...m,
      r.ok && r.data.answer
        ? { role: "assistant", text: r.data.answer, followUps: r.data.followUps, source: r.data.source }
        : { role: "assistant", text: r.data.message ?? "Sorry, I couldn't answer that just now. Please try again.", followUps: DEFAULT_SUGGESTIONS.slice(0, 3) },
    ]);
  }

  const lastFollowUps = [...msgs].reverse().find((m) => m.role === "assistant")?.followUps ?? [];

  return (
    <>
      {open && (
        <section role="dialog" aria-label="Glowleaf assistant" data-testid="assistant-panel" className="rise fixed bottom-24 right-3 z-[90] flex h-[min(580px,calc(100vh-8rem))] w-[min(392px,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-[28px] border border-line bg-paper shadow-[0_40px_90px_-30px_rgba(40,25,90,.55)] sm:right-6">
          <header className="flex items-center gap-3 bg-gradient-to-br from-sage-100 to-blush-100 px-5 py-4">
            <span className="grid h-9 w-9 place-items-center rounded-2xl bg-ink text-cream"><Icon name="sparkle" size={16} /></span>
            <div className="min-w-0 flex-1">
              <p className="font-display text-[18px] leading-tight">Ask Glowleaf</p>
              <p className="truncate text-[13px] text-ink-2">{runId ? "Knows about your open run" : "Open a run for run-specific answers"}</p>
            </div>
            <button type="button" onClick={() => setOpen(false)} className="rounded-full p-1.5 text-ink-2 hover:bg-paper/70" aria-label="Close assistant"><Icon name="x" size={16} /></button>
          </header>

          <div ref={scroller} className="flex-1 space-y-3 overflow-y-auto px-4 py-4 thin-scroll" aria-live="polite">
            {msgs.map((m, i) => (
              <div key={i} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
                <p className={`max-w-[88%] whitespace-pre-wrap rounded-3xl px-4 py-2.5 text-[13.5px] leading-relaxed ${m.role === "user" ? "rounded-br-lg bg-ink text-cream" : "rounded-bl-lg bg-linen text-ink"}`}>{m.text}</p>
              </div>
            ))}
            {busy && (
              <div className="flex justify-start"><span className="flex gap-1 rounded-3xl rounded-bl-lg bg-linen px-4 py-3" aria-label="Thinking">{[0, 1, 2].map((d) => <i key={d} className="h-1.5 w-1.5 animate-bounce rounded-full bg-mute" style={{ animationDelay: `${d * 0.15}s` }} />)}</span></div>
            )}
          </div>

          {lastFollowUps.length > 0 && !busy && (
            <div className="flex flex-wrap gap-1.5 px-4 pb-2">
              {lastFollowUps.map((s) => <button key={s} type="button" onClick={() => ask(s)} className="rounded-full border border-line-strong bg-paper px-3 py-1 text-[13px] text-ink-2 transition hover:bg-sage-50">{s}</button>)}
            </div>
          )}

          <form onSubmit={(e) => { e.preventDefault(); ask(input); }} className="flex items-center gap-2 border-t border-line bg-paper px-3 py-3">
            <input ref={field} value={input} onChange={(e) => setInput(e.target.value)} maxLength={600} placeholder="Ask about fees, statuses, emails…" aria-label="Your question" data-testid="assistant-input" className="field h-10 min-w-0 flex-1 rounded-full px-4 text-[14px] placeholder:text-mute" />
            <button type="submit" disabled={busy || !input.trim()} aria-label="Send question" className="grid h-10 w-10 place-items-center rounded-full bg-ink text-cream transition hover:opacity-90 disabled:opacity-40" data-testid="assistant-send"><Icon name="send" size={15} /></button>
          </form>
        </section>
      )}

      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} data-testid="assistant-launcher" data-tour="assistant"
        className="fixed bottom-5 right-3 z-[91] inline-flex h-12 items-center gap-2 rounded-full btn-purple px-3.5 text-[14px] font-medium sm:px-5 transition hover:-translate-y-0.5 active:scale-[0.98] sm:right-6">
        <Icon name={open ? "x" : "sparkle"} size={16} /> <span className="hidden sm:inline">{open ? "Close" : "Ask Glowleaf"}</span>
      </button>
    </>
  );
}
