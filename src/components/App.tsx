"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api, save, store, timeAgo } from "@/lib/client";
import type { RunDTO, RunDetailDTO, StatusDTO } from "@/lib/types";
import { ConnectCard } from "./ConnectCard";
import { FlowPanel } from "./FlowPanel";
import { RunDashboard } from "./RunDashboard";
import { Tour } from "./Tour";
import type { TourStep } from "./Tour";
import { UploadCard } from "./UploadCard";
import { Button, Chip, Icon, LeafMark } from "./ui";

type Tone = "ok" | "warn" | "bad";
interface Toast { id: number; message: string; tone: Tone }

const RUNS_KEY = "glowleaf.runs";
const INTRO_KEY = "glowleaf.intro.dismissed";
const FLOW_KEY = "glowleaf.flow.open";

export function App() {
  const [status, setStatus] = useState<StatusDTO | null>(null);
  const [runId, setRunId] = useState<string | null>(null);
  const [run, setRun] = useState<RunDetailDTO | null>(null);
  const [recent, setRecent] = useState<RunDTO[]>([]);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [flowOpen, setFlowOpen] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);
  const [introVisible, setIntroVisible] = useState(false);
  const toastId = useRef(0);

  const notify = useCallback((message: string, tone: Tone = "ok") => {
    const id = ++toastId.current;
    setToasts((t) => [...t.slice(-3), { id, message, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), tone === "bad" ? 7000 : 4500);
  }, []);

  const refreshStatus = useCallback(async () => {
    const r = await api<StatusDTO>("/api/status");
    if (r.ok) setStatus(r.data);
  }, []);

  const loadRecent = useCallback(async () => {
    const ids = store<string[]>(RUNS_KEY, []);
    if (!ids.length) return setRecent([]);
    const r = await api<{ runs: RunDTO[] }>(`/api/runs?ids=${ids.join(",")}`);
    if (r.ok) {
      setRecent(r.data.runs);
      save(RUNS_KEY, ids.filter((id) => r.data.runs.some((x) => x.id === id)));
    }
  }, []);

  // ---- first load: status, remembered preferences, ?run= and ?gmail= result --------------------------------------
  useEffect(() => {
    refreshStatus();
    loadRecent();
    setFlowOpen(store<boolean>(FLOW_KEY, false));
    setIntroVisible(!store<boolean>(INTRO_KEY, false));
    const q = new URLSearchParams(window.location.search);
    const fromUrl = q.get("run");
    const ids = store<string[]>(RUNS_KEY, []);
    if (fromUrl) setRunId(fromUrl);
    else if (ids[0]) setRunId(ids[0]);

    const gmail = q.get("gmail");
    if (gmail) {
      const msg: Record<string, [string, Tone]> = {
        connected: ["Gmail connected. Live runs will send from your account.", "ok"],
        denied: ["Google sign-in was cancelled.", "warn"],
        not_configured: ["Google sign-in isn't configured on this deployment yet.", "warn"],
        bad_state: ["That sign-in link expired. Please try connecting again.", "warn"],
        missing_scope: ["Please tick the permission to send email, otherwise Glowleaf can't send for you.", "warn"],
        admin_required: ["A Gmail account is already connected. Replacing it needs the admin token.", "warn"],
        error: [`Couldn't finish connecting Gmail${q.get("msg") ? `: ${q.get("msg")}` : "."}`, "bad"],
      };
      const [m, tone] = msg[gmail] ?? ["Gmail status updated.", "ok"];
      notify(q.get("readonly") === "missing" ? `${m} Note: reply-reading permission wasn't granted.` : m, tone);
      q.delete("gmail"); q.delete("msg"); q.delete("readonly");
      const qs = q.toString();
      window.history.replaceState(null, "", window.location.pathname + (qs ? `?${qs}` : ""));
    }
  }, [refreshStatus, loadRecent, notify]);

  // ---- live run: refresh every 4 s, process (poll Gmail / timers) every 20 s while it's active ------------------
  const refreshRun = useCallback(async (id: string) => {
    const r = await api<{ run: RunDetailDTO }>(`/api/runs/${id}`);
    if (r.ok) setRun(r.data.run);
    else if (r.status === 404) {
      setRun(null);
      setRunId(null);
      save(RUNS_KEY, store<string[]>(RUNS_KEY, []).filter((x) => x !== id));
    }
  }, []);

  useEffect(() => {
    if (!runId) return setRun(null);
    refreshRun(runId);
    const t = setInterval(() => { if (!document.hidden) refreshRun(runId); }, 4000);
    return () => clearInterval(t);
  }, [runId, refreshRun]);

  const active = run?.status === "ACTIVE";
  useEffect(() => {
    if (!runId || !active) return;
    const t = setInterval(async () => {
      if (document.hidden) return;
      const r = await api<{ run: RunDetailDTO }>(`/api/runs/${runId}/tick`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      if (r.ok && r.data.run) setRun(r.data.run);
    }, 20000);
    return () => clearInterval(t);
  }, [runId, active]);

  function selectRun(id: string | null) {
    setRunId(id);
    const url = new URL(window.location.href);
    if (id) url.searchParams.set("run", id); else url.searchParams.delete("run");
    window.history.replaceState(null, "", url.toString());
  }

  function onRunCreated(r: RunDetailDTO) {
    save(RUNS_KEY, [r.id, ...store<string[]>(RUNS_KEY, []).filter((x) => x !== r.id)].slice(0, 12));
    setRun(r);
    selectRun(r.id);
    loadRecent();
    setTimeout(() => document.getElementById("run")?.scrollIntoView({ behavior: "smooth", block: "start" }), 120);
  }

  function toggleFlow() {
    setFlowOpen((v) => { save(FLOW_KEY, !v); return !v; });
  }

  function startTour() {
    setIntroVisible(false);
    save(INTRO_KEY, true);
    window.scrollTo({ top: 0 });
    setTourOpen(true);
  }

  function dismissIntro() {
    setIntroVisible(false);
    save(INTRO_KEY, true);
  }

  const steps: TourStep[] = [
    { title: "Welcome to Glowleaf", body: "Upload a creator roster and Glowleaf negotiates with every creator for you, sticking to the fees you've approved. You hear back once, with everyone confirmed or clearly accounted for. This 1-minute tour shows how." },
    { selector: "[data-tour=connect]", title: "1 · Connect your Gmail", body: "Sign in with Google once. Offers, reminders and the final summary are then sent from your own Gmail to the real creator and manager addresses, and replies are read back automatically. No Gmail yet? Sandbox mode records everything in the app instead." },
    { selector: "[data-tour=upload]", title: "2 · Upload the roster", body: "Drop the Excel workbook: a Creators sheet (fees on file) and an Invitations sheet (campaign, deliverables, deadline, manager). Use “Try sample” to see it work in seconds." },
    { selector: "[data-tour=upload]", title: "Pre-flight check: nothing goes out if it's wrong", body: "A missing sheet, an invitation for an unknown creator, a creator with no email or a missing manager email stops everything. You get a clear, row-by-row list, and zero emails are sent. Open “Try the edge cases” to see each one." },
    { selector: "[data-tour=invitations]", title: "3 · Watch every invitation", body: "Each creator gets a live badge: CONFIRMED, DECLINED, NO RESPONSE or ESCALATED. Click a row for the full thread and the exact decision trail. The rules: standard fee first, agree up to the approved maximum, counter once above it, ask once if unclear, remind once if silent." },
    { selector: "[data-tour=escalations]", title: "Edge case: when it's your call", body: "If a creator asks for exclusivity or ad-usage rights the brief doesn't cover, the system neither agrees nor refuses. You get a separate email titled ESCALATION [INV-xxx], and it waits in this queue." },
    { selector: "[data-tour=harness]", title: "4 · Process replies", body: "Real replies are picked up from Gmail automatically. To test, write a creator's reply here (accept, ask too much, exclusivity, opt-out…) and use “Advance time” to trigger reminders and NO RESPONSE. It runs the exact same pipeline." },
    { selector: "[data-tour=flow]", title: "The whole flow, at a glance", body: "Toggle “Flow” anytime to see who does what, from trigger to output: code decides, Gemini only reads and writes, and a human reviews every escalation.", before: () => { setFlowOpen(true); } },
    { selector: "[data-tour=summary]", title: "5 · One summary, then done", body: "When every invitation is settled, the manager receives one email, “Creator outreach summary”, with one line per invitation. Copy or download it here." },
    { title: "You're set", body: "Take the tour again anytime from the header. Tip: start in Sandbox, try each reply scenario, then connect Gmail and run it live." },
  ];

  const stage = !run ? 0 : run.status === "COMPLETED" ? 5 : 4;
  const connected = Boolean(status?.gmail.connected);
  const progress = [
    { label: "Connect", done: connected || Boolean(run) },
    { label: "Upload", done: Boolean(run) },
    { label: "Review", done: Boolean(run) },
    { label: "Replies", done: run?.status === "COMPLETED", current: run?.status === "ACTIVE" },
    { label: "Summary", done: run?.status === "COMPLETED" },
  ];

  return (
    <div className="min-h-screen pb-24">
      <header className="sticky top-0 z-40 border-b border-line bg-cream/75 backdrop-blur-xl backdrop-saturate-150">
        <div className="mx-auto flex h-14 max-w-[1160px] items-center gap-3 px-4 sm:px-6">
          <a href="/" className="flex items-center gap-2.5" aria-label="Glowleaf home">
            <LeafMark size={26} />
            <span className="font-display text-[19px] leading-none">Glowleaf</span>
            <span className="hidden text-[12px] uppercase tracking-[0.16em] text-mute sm:inline">Creator desk</span>
          </a>
          <div className="ml-auto flex items-center gap-2">
            <span className="hidden md:inline-flex">
              {status && <Chip tone={connected ? "good" : "neutral"}><i className={`h-1.5 w-1.5 rounded-full ${connected ? "bg-sage-600" : "bg-mute/50"}`} /> {connected ? `Gmail · ${status.gmail.email}` : "Gmail not connected"}</Chip>}
            </span>
            <Button size="sm" variant="secondary" onClick={toggleFlow} aria-pressed={flowOpen} data-testid="flow-toggle" data-tour="flow-toggle">
              <Icon name="sparkle" size={14} /> Flow
              <span aria-hidden="true" className={`relative ml-0.5 inline-block h-4 w-7 rounded-full transition ${flowOpen ? "bg-sage-600" : "bg-line-strong"}`}>
                <i className={`absolute top-0.5 h-3 w-3 rounded-full bg-white shadow transition-all ${flowOpen ? "left-3.5" : "left-0.5"}`} />
              </span>
            </Button>
            <Button size="sm" variant="primary" onClick={startTour} data-testid="take-tour" data-tour="tour-button"><Icon name="help" size={14} /> Take a tour</Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1160px] px-4 sm:px-6">
        {/* Hero */}
        <section className="relative grid items-center gap-8 pb-8 pt-12 md:grid-cols-[1.25fr_1fr] md:pt-16">
          <div className="rise">
            <p className="mb-3 text-[11.5px] font-semibold uppercase tracking-[0.2em] text-sage-600">Creator collaborations · Glowleaf Skincare</p>
            <h1 className="font-display text-[40px] leading-[1.06] text-ink sm:text-[54px]">Lock every creator deal <em className="text-sage-600">in a day</em>.</h1>
            <p className="mt-4 max-w-xl text-[16.5px] leading-relaxed text-ink-2">Upload the roster once. Glowleaf invites each creator, negotiates within the fees you&apos;ve approved, escalates what needs you, and sends one clear summary when everyone is confirmed or accounted for.</p>
            <ol className="mt-6 flex flex-wrap gap-x-1 gap-y-2" aria-label="Progress">
              {progress.map((p, i) => (
                <li key={p.label} className="flex items-center gap-1">
                  <span className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[12.5px] font-medium transition ${p.done ? "border-sage-300 bg-sage-50 text-sage-700" : p.current ? "border-[#cddbe8] bg-[#e6edf4] text-dusk" : "border-line bg-paper/60 text-mute"}`}>
                    <span className={`grid h-4 w-4 place-items-center rounded-full text-[10px] ${p.done ? "bg-sage-600 text-cream" : p.current ? "bg-dusk text-white" : "bg-linen text-mute"}`}>{p.done ? <Icon name="check" size={10} /> : i + 1}</span>
                    {p.label}
                  </span>
                  {i < progress.length - 1 && <span className="text-line-strong">—</span>}
                </li>
              ))}
            </ol>
          </div>
          {/* Layered, softly floating status cards: a nod to depth without noise */}
          <div className="relative mx-auto hidden h-[290px] w-full max-w-[380px] md:block" aria-hidden="true" style={{ perspective: 1100 }}>
            {[
              { id: "INV-001", s: "CONFIRMED", t: "₹12,000", top: 8, left: 40, r: "-3deg", d: "0s" },
              { id: "INV-004", s: "ESCALATED", t: "Needs you", top: 104, left: 0, r: "2deg", d: "-2s" },
              { id: "INV-003", s: "NO_RESPONSE", t: "Reminded once", top: 196, left: 54, r: "-1.5deg", d: "-4s" },
            ].map((c) => (
              <div key={c.id} className="surface float absolute w-[300px] px-5 py-4" style={{ top: c.top, left: c.left, ["--r" as string]: c.r, animationDelay: c.d, transform: `rotate(${c.r}) rotateX(6deg)` }}>
                <div className="flex items-center justify-between"><span className="font-mono text-[12.5px] text-mute">{c.id}</span><span className={`badge badge-${c.s}`}>{c.s.replace("_", " ")}</span></div>
                <p className="mt-2 font-display text-[22px] text-ink">{c.t}</p>
              </div>
            ))}
          </div>
        </section>

        {status?.database === "unconfigured" && (
          <div role="alert" className="mb-6 rounded-2xl border border-[#f1d4ae] bg-[#fbebd6]/60 px-5 py-4 text-[14px] text-amber">
            <strong>Database not configured.</strong> Add a Neon connection string as <code className="font-mono">DATABASE_URL</code> in your environment variables. You can still validate rosters, but runs can&apos;t be saved yet.
          </div>
        )}

        {flowOpen && <div className="mb-6"><FlowPanel stage={stage} /></div>}

        <div className="grid gap-6 lg:grid-cols-[5fr_7fr]">
          <ConnectCard status={status} notify={notify} refresh={refreshStatus} />
          <UploadCard status={status} onRunCreated={onRunCreated} notify={notify} />
        </div>

        {recent.length > 0 && (
          <div className="mt-6 flex flex-wrap items-center gap-2 text-[13px]" data-testid="recent-runs">
            <span className="text-mute">Your runs</span>
            {recent.map((r) => (
              <button key={r.id} type="button" onClick={() => selectRun(r.id)} className={`rounded-full border px-3 py-1 transition ${r.id === runId ? "border-sage-600 bg-sage-50 text-sage-700" : "border-line-strong bg-paper/70 text-ink-2 hover:bg-paper"}`}>
                {r.mode === "live" ? "Live" : "Sandbox"} · {r.total} invites · {r.status === "COMPLETED" ? "complete" : "in progress"} · {timeAgo(r.createdAt)}
              </button>
            ))}
          </div>
        )}

        <div className="mt-6"><RunDashboard run={run} onUpdate={setRun} notify={notify} /></div>

        <footer className="mt-14 border-t border-line pt-6 text-center text-[12.5px] text-mute">
          Fees are never negotiated above the approved maximum: that rule lives in code and in the database, not in the AI. · <a className="underline decoration-line-strong underline-offset-2 hover:text-ink" href="/api/health">API</a>
        </footer>
      </main>

      {introVisible && !tourOpen && (
        <div role="region" aria-label="Welcome" className="surface rise fixed bottom-5 right-4 z-50 w-[min(340px,calc(100vw-2rem))] p-5 shadow-[0_24px_60px_-20px_rgba(30,42,35,.4)] sm:right-6" data-testid="intro-prompt">
          <button type="button" onClick={dismissIntro} className="absolute right-3 top-3 rounded-full p-1 text-mute hover:bg-linen" aria-label="Dismiss"><Icon name="x" size={14} /></button>
          <p className="font-display text-[19px] leading-snug">New here?</p>
          <p className="mt-1 text-[13.5px] leading-relaxed text-ink-2">Take a one-minute guided tour: connect, upload, edge cases, replies and the final summary.</p>
          <div className="mt-3 flex gap-2"><Button size="sm" variant="primary" onClick={startTour}>Start the tour</Button><Button size="sm" variant="ghost" onClick={dismissIntro}>Not now</Button></div>
        </div>
      )}

      <Tour open={tourOpen} steps={steps} onClose={() => setTourOpen(false)} />

      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[120] flex flex-col items-center gap-2 px-4" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} role="status" className={`rise pointer-events-auto max-w-[520px] rounded-2xl border px-4 py-2.5 text-[13.5px] shadow-lg ${t.tone === "bad" ? "border-[#efc8ce] bg-[#fdf0f2] text-rose" : t.tone === "warn" ? "border-[#f1d4ae] bg-[#fff6e8] text-amber" : "border-sage-100 bg-white text-sage-900"}`}>{t.message}</div>
        ))}
      </div>
    </div>
  );
}
