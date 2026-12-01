"use client";

// Landing sections in a skincare spirit: a lavender hero with botanical sprigs and dew drops over a soft paper grain,
// a four-step row illustrated with pressed-botanical sketches, and a warm "ask Glowleaf" band.

import { OPEN_ASSISTANT_EVENT } from "./Assistant";
import { Botanical, Droplet, LeafDivider } from "./Botanicals";
import { Swoosh } from "./Textures";
import type { BotanicalKind, Tone } from "./Botanicals";
import { Icon } from "./ui";

export interface HeroProps {
  onSample: () => void;
  onTour: () => void;
  progress: { label: string; done?: boolean; current?: boolean }[];
}

export function Hero({ onSample, onTour, progress }: HeroProps) {
  return (
    <section className="relative pb-6 pt-4 sm:pt-6">
      <div className="grain relative overflow-hidden rounded-[40px] bg-gradient-to-br from-[#cbb9f5] via-[#d8caf9] to-[#ece2fc] px-6 py-12 shadow-[0_40px_90px_-50px_rgba(90,63,181,.7)] sm:px-12 sm:py-16 lg:py-20">
        {/* product swatches swiped across the base of the panel */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[170px] overflow-hidden" aria-hidden="true">
          <Swoosh tone="cream" rotate={-3} style={{ position: "absolute", left: "-6%", bottom: 44, width: "64%", height: 104 }} />
          <Swoosh tone="rose" flip rotate={2} style={{ position: "absolute", left: "24%", bottom: -10, width: "56%", height: 96 }} />
          <Swoosh tone="peach" rotate={-1} style={{ position: "absolute", left: "-4%", bottom: -18, width: "40%", height: 84 }} />
          <Swoosh tone="sage" rotate={-4} style={{ position: "absolute", right: "-8%", bottom: 34, width: "50%", height: 100 }} />
        </div>
        {/* botanicals frame the right side on desktop */}
        <div className="pointer-events-none absolute inset-y-0 right-0 hidden w-[52%] lg:block" aria-hidden="true">
          <Botanical kind="eucalyptus" tone="sage" className="absolute -bottom-6 right-[30%] h-[88%] rotate-[-8deg]" />
          <Botanical kind="lavender" tone="lavender" className="absolute -bottom-4 right-[8%] h-[96%] rotate-[7deg]" />
          <Botanical kind="fern" tone="sage" outline className="absolute -bottom-4 right-[-3%] h-[70%] rotate-[18deg] opacity-80" />
          <Botanical kind="olive" tone="peach" outline className="absolute -bottom-6 right-[46%] h-[62%] rotate-[-22deg] opacity-70" />
          <Droplet size={30} tone="lavender" className="float absolute left-[12%] top-[16%]" />
          <Droplet size={20} tone="rose" className="float absolute left-[44%] top-[7%]" />
          <Droplet size={24} tone="sage" className="float absolute right-[40%] top-[56%]" />
        </div>

        <div className="relative grid items-center gap-10 lg:grid-cols-[1.05fr_0.95fr]">
          <div className="rise">
            <p className="mb-5 inline-flex items-center gap-2 rounded-full bg-white/55 px-3.5 py-1.5 text-[11.5px] font-semibold uppercase tracking-[0.16em] text-sage-900 backdrop-blur">
              <Icon name="sparkle" size={12} /> creator collaborations · glowleaf skincare
            </p>
            <h1 className="font-display text-[46px] lowercase leading-[1.02] text-[#2a1d55] sm:text-[66px]">
              lock every creator deal <span className="script text-[#6a49c7]">in a day.</span>
            </h1>
            <p className="mt-5 max-w-[34rem] text-[16.5px] leading-relaxed text-[#463a6b]">
              Upload the roster once. Glowleaf invites each creator, negotiates within the fees you&apos;ve approved, hands you what needs a human, and sends one clear summary when everyone is confirmed or accounted for.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <button type="button" onClick={onSample} data-testid="hero-sample" className="btn-lg inline-flex items-center gap-2 rounded-full btn-purple font-medium transition hover:-translate-y-0.5 active:scale-[0.98]">
                <Icon name="play" size={13} /> Try the sample roster
              </button>
              <button type="button" onClick={onTour} className="btn-lg inline-flex items-center gap-2 rounded-full btn-glass font-medium transition">
                <Icon name="help" size={15} /> Take a tour
              </button>
            </div>

            <ol className="mt-9 flex flex-wrap items-center gap-x-1 gap-y-2" aria-label="Progress">
              {progress.map((p, i) => (
                <li key={p.label} className="flex items-center gap-1">
                  <span className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-[12.5px] font-medium transition ${p.done ? "bg-ink text-cream" : p.current ? "bg-white text-[#4f6f8f] ring-1 ring-[#cddbe8]" : "bg-white/45 text-[#4b3f73]"}`}>
                    <span className={`grid h-4 w-4 place-items-center rounded-full text-[10px] ${p.done ? "bg-white/20" : "bg-white/70"}`}>{p.done ? <Icon name="check" size={10} /> : i + 1}</span>
                    {p.label}
                  </span>
                  {i < progress.length - 1 && <span className="text-white/60">—</span>}
                </li>
              ))}
            </ol>
          </div>

          <div className="relative mx-auto hidden h-[300px] w-full max-w-[420px] lg:block" aria-hidden="true">
            <div className="surface float absolute left-[2%] top-[12%] flex items-center gap-3 px-4 py-3">
              <span className="badge badge-CONFIRMED">CONFIRMED</span>
              <span className="font-display text-[20px]">₹12,000</span>
            </div>
            <div className="surface float absolute left-[22%] top-[46%] flex items-center gap-3 px-4 py-3" style={{ animationDelay: "-2s" }}>
              <span className="badge badge-ESCALATED">ESCALATED</span>
              <span className="text-[12.5px] text-ink-2">your call</span>
            </div>
            <div className="surface float absolute left-[-2%] top-[78%] flex items-center gap-3 px-4 py-3" style={{ animationDelay: "-4s" }}>
              <span className="badge badge-NO_RESPONSE">NO RESPONSE</span>
              <span className="text-[12.5px] text-ink-2">1 reminder sent</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

const MOVES: { n: string; title: string; body: string; kind: BotanicalKind; tone: Tone; tint: string }[] = [
  { n: "01", title: "upload the roster", body: "One Excel file. Anything wrong stops everything with a clear list, and nothing is sent.", kind: "lavender", tone: "lavender", tint: "from-[#efe8fd] to-[#faf6ff]" },
  { n: "02", title: "creators get offers", body: "Each gets their standard fee, from your own Gmail, with [INV-xxx] in the subject.", kind: "eucalyptus", tone: "sage", tint: "from-[#e4f1e7] to-[#f7fbf7]" },
  { n: "03", title: "rules do the haggling", body: "Agree up to the max, counter once above it, ask once, remind once. Never beyond.", kind: "olive", tone: "peach", tint: "from-[#fdf0dd] to-[#fffaf2]" },
  { n: "04", title: "one summary, done", body: "Exclusivity or ad-rights asks come to you. Everyone else is in a single email.", kind: "fern", tone: "rose", tint: "from-[#fbe6ef] to-[#fff7fa]" },
];

export function HowItWorks() {
  return (
    <section className="py-12" aria-labelledby="how-title">
      <div className="mb-8 flex items-end justify-between gap-4">
        <h2 id="how-title" className="font-display text-[30px] lowercase leading-tight sm:text-[38px]">how it <span className="script text-sage-700">works</span></h2>
        <p className="hidden max-w-xs text-right text-[13px] text-mute sm:block">Code makes every decision. Gemini only reads and writes.</p>
      </div>
      <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {MOVES.map((m) => (
          <li key={m.n} className="surface lift overflow-hidden">
            <div className={`grain relative flex h-[168px] items-end justify-center overflow-hidden bg-gradient-to-b ${m.tint}`}>
              <Botanical kind={m.kind} tone={m.tone} className="h-[150%] translate-y-[22%]" />
              <Droplet size={16} tone={m.tone} className="absolute left-[16%] top-[22%] opacity-90" />
            </div>
            <div className="px-5 pb-6 pt-3">
              <p className="text-[11px] font-semibold tracking-[0.18em] text-sage-600">{m.n}</p>
              <h3 className="font-display text-[21px] lowercase leading-tight">{m.title}</h3>
              <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink-2">{m.body}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function AskBand() {
  return (
    <section className="grain relative mt-10 overflow-hidden rounded-[40px] bg-gradient-to-br from-[#f7eedb] to-[#efe2c8] px-7 py-12 sm:px-14" aria-label="Ask the assistant">
      <div className="pointer-events-none absolute inset-y-0 right-0 hidden w-[42%] md:block" aria-hidden="true">
        <Botanical kind="olive" tone="sage" className="absolute -bottom-6 right-[24%] h-[110%] rotate-[-10deg]" />
        <Botanical kind="lavender" tone="lavender" className="absolute -bottom-4 right-[4%] h-[100%] rotate-[8deg]" />
        <Droplet size={22} tone="lavender" className="float absolute left-[8%] top-[20%]" />
      </div>
      <div className="relative grid items-center gap-8 md:grid-cols-[1.4fr_1fr]">
        <div>
          <h2 className="font-display text-[34px] lowercase leading-[1.05] sm:text-[44px]">not sure how a creator reply <span className="script text-sage-700">will be handled?</span></h2>
          <p className="mt-3 max-w-md text-[15px] leading-relaxed text-ink-2">Ask the Glowleaf assistant about the fee rules, why an invitation was escalated, or what to do next. It can explain everything. It just can&apos;t send emails or change fees.</p>
          <button type="button" onClick={() => window.dispatchEvent(new Event(OPEN_ASSISTANT_EVENT))} className="btn-lg mt-6 inline-flex items-center gap-2 rounded-full btn-purple font-medium transition hover:-translate-y-0.5">
            <Icon name="sparkle" size={14} /> Ask Glowleaf
          </button>
        </div>
      </div>
    </section>
  );
}

export function SectionRibbon() {
  return <LeafDivider className="my-8" />;
}
