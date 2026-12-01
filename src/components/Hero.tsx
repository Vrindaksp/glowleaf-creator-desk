"use client";

// Landing sections: the lavender hero with product shapes on flower backdrops, the four-move "how it works" row,
// and the beige "ask Glowleaf" band. Inspired by a lavender + cream skincare storefront.

import { OPEN_ASSISTANT_EVENT } from "./Assistant";
import { Icon } from "./ui";

/** A soft eight-petal flower, used as the backdrop behind each product (as in the reference). */
function Flower({ size = 150, fill = "#f6efe2" }: { size?: number; fill?: string }) {
  const petals = Array.from({ length: 8 }, (_, i) => i * 45);
  return (
    <svg width={size} height={size} viewBox="-50 -50 100 100" aria-hidden="true">
      {petals.map((a) => <circle key={a} cx="0" cy="-27" r="20" fill={fill} transform={`rotate(${a})`} />)}
      <circle r="30" fill={fill} />
    </svg>
  );
}

type Product = "dropper" | "tube" | "pump" | "jar";

function ProductArt({ kind, className = "" }: { kind: Product; className?: string }) {
  const body = "#a98ae9";
  const deep = "#6a49c7";
  const label = "#fbf7ff";
  return (
    <svg viewBox="0 0 100 160" className={className} aria-hidden="true">
      {kind === "dropper" && (
        <g>
          <ellipse cx="50" cy="150" rx="26" ry="4" fill="rgba(40,25,90,.18)" />
          <rect x="30" y="62" width="40" height="86" rx="12" fill={body} />
          <rect x="36" y="46" width="28" height="18" rx="5" fill={deep} />
          <rect x="42" y="20" width="16" height="28" rx="8" fill="#e9defd" />
          <rect x="36" y="86" width="28" height="36" rx="5" fill={label} />
          <rect x="40" y="94" width="20" height="3" rx="1.5" fill={deep} opacity=".7" />
          <rect x="40" y="102" width="14" height="3" rx="1.5" fill={deep} opacity=".4" />
        </g>
      )}
      {kind === "tube" && (
        <g transform="rotate(-14 50 90)">
          <ellipse cx="50" cy="152" rx="24" ry="4" fill="rgba(40,25,90,.18)" />
          <path d="M28 26h44l-4 112H32z" fill={body} />
          <rect x="30" y="134" width="40" height="12" rx="3" fill={deep} />
          <rect x="26" y="14" width="48" height="14" rx="4" fill="#e9defd" />
          <rect x="36" y="60" width="28" height="46" rx="5" fill={label} />
          <rect x="41" y="70" width="18" height="3" rx="1.5" fill={deep} opacity=".7" />
          <rect x="41" y="78" width="12" height="3" rx="1.5" fill={deep} opacity=".4" />
        </g>
      )}
      {kind === "pump" && (
        <g>
          <ellipse cx="50" cy="152" rx="26" ry="4" fill="rgba(40,25,90,.18)" />
          <rect x="28" y="58" width="44" height="92" rx="12" fill={body} />
          <rect x="44" y="30" width="12" height="30" rx="4" fill={deep} />
          <path d="M44 30h30a4 4 0 0 1 4 4v2H44z" fill={deep} />
          <rect x="35" y="88" width="30" height="38" rx="5" fill={label} />
          <rect x="40" y="97" width="20" height="3" rx="1.5" fill={deep} opacity=".7" />
          <rect x="40" y="105" width="13" height="3" rx="1.5" fill={deep} opacity=".4" />
        </g>
      )}
      {kind === "jar" && (
        <g>
          <ellipse cx="50" cy="148" rx="34" ry="5" fill="rgba(40,25,90,.18)" />
          <rect x="16" y="96" width="68" height="50" rx="12" fill={body} />
          <rect x="12" y="74" width="76" height="26" rx="9" fill={deep} />
          <rect x="30" y="108" width="40" height="24" rx="5" fill={label} />
          <rect x="37" y="116" width="26" height="3" rx="1.5" fill={deep} opacity=".7" />
        </g>
      )}
    </svg>
  );
}

function ProductOnFlower({ kind, flower, className = "" }: { kind: Product; flower?: string; className?: string }) {
  return (
    <div className={`${className.includes("absolute") ? "" : "relative"} grid place-items-center ${className}`}>
      <Flower size={190} fill={flower} />
      <ProductArt kind={kind} className="absolute h-[78%]" />
    </div>
  );
}

export interface HeroProps {
  onSample: () => void;
  onTour: () => void;
  progress: { label: string; done?: boolean; current?: boolean }[];
}

export function Hero({ onSample, onTour, progress }: HeroProps) {
  return (
    <section className="relative pb-6 pt-4 sm:pt-6">
      <div className="relative overflow-hidden rounded-[40px] bg-gradient-to-br from-[#cbb9f5] via-[#d6c8f9] to-[#e8dcfc] px-6 py-12 shadow-[0_40px_90px_-50px_rgba(90,63,181,.7)] sm:px-12 sm:py-16 lg:py-20">
        <i aria-hidden="true" className="aura aura-c" style={{ right: "-8%", top: "-20%", opacity: 0.55 }} />
        <i aria-hidden="true" className="aura aura-d" style={{ left: "-10%", bottom: "-30%", top: "auto", opacity: 0.45 }} />

        <div className="relative grid items-center gap-10 lg:grid-cols-[1.05fr_1fr]">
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

          <div className="relative mx-auto hidden h-[360px] w-full max-w-[470px] lg:block" aria-hidden="true">
            <ProductOnFlower kind="pump" className="float absolute left-0 top-10 h-[230px] w-[190px]" />
            <ProductOnFlower kind="dropper" className="float absolute left-[26%] top-0 h-[250px] w-[200px]" flower="#fbf3e4" />
            <ProductOnFlower kind="tube" className="float absolute right-0 top-14 h-[230px] w-[190px]" />
            <div className="surface absolute -bottom-2 left-[8%] flex items-center gap-3 px-4 py-3">
              <span className="badge badge-CONFIRMED">CONFIRMED</span>
              <span className="font-display text-[19px]">₹12,000</span>
            </div>
            <div className="surface absolute -bottom-6 right-[4%] flex items-center gap-3 px-4 py-3">
              <span className="badge badge-ESCALATED">ESCALATED</span>
              <span className="text-[12.5px] text-ink-2">your call</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

const MOVES: { n: string; title: string; body: string; kind: Product; flower: string }[] = [
  { n: "01", title: "upload the roster", body: "One Excel file. Anything wrong stops everything with a clear list, and nothing is sent.", kind: "jar", flower: "#f2e9ff" },
  { n: "02", title: "creators get offers", body: "Each gets their standard fee, from your own Gmail, with [INV-xxx] in the subject.", kind: "dropper", flower: "#f9efe0" },
  { n: "03", title: "rules do the haggling", body: "Agree up to the max, counter once above it, ask once, remind once. Never beyond.", kind: "pump", flower: "#f2e9ff" },
  { n: "04", title: "one summary, done", body: "Exclusivity or ad-rights asks come to you. Everyone else is in a single email.", kind: "tube", flower: "#f9efe0" },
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
          <li key={m.n} className="surface lift flex flex-col items-center px-5 pb-6 pt-5 text-center">
            <ProductOnFlower kind={m.kind} flower={m.flower} className="h-[150px] w-[150px]" />
            <p className="mt-3 text-[11px] font-semibold tracking-[0.18em] text-sage-600">{m.n}</p>
            <h3 className="font-display text-[21px] lowercase leading-tight">{m.title}</h3>
            <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink-2">{m.body}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function AskBand() {
  return (
    <section className="mt-14 overflow-hidden rounded-[40px] bg-gradient-to-br from-[#f7eedb] to-[#efe2c8] px-7 py-12 sm:px-14" aria-label="Ask the assistant">
      <div className="grid items-center gap-8 md:grid-cols-[1.2fr_1fr]">
        <div>
          <h2 className="font-display text-[34px] lowercase leading-[1.05] sm:text-[44px]">not sure how a creator reply <span className="script text-sage-700">will be handled?</span></h2>
          <p className="mt-3 max-w-md text-[15px] leading-relaxed text-ink-2">Ask the Glowleaf assistant about the fee rules, why an invitation was escalated, or what to do next. It can explain everything. It just can&apos;t send emails or change fees.</p>
          <button type="button" onClick={() => window.dispatchEvent(new Event(OPEN_ASSISTANT_EVENT))} className="btn-lg mt-6 inline-flex items-center gap-2 rounded-full btn-purple font-medium transition hover:-translate-y-0.5">
            <Icon name="sparkle" size={14} /> Ask Glowleaf
          </button>
        </div>
        <div className="relative mx-auto hidden h-[220px] w-[260px] md:block" aria-hidden="true">
          <ProductOnFlower kind="jar" flower="#fbf6ea" className="absolute left-0 top-6 h-[190px] w-[190px]" />
          <ProductOnFlower kind="dropper" flower="#fbf6ea" className="float absolute right-0 top-0 h-[170px] w-[160px]" />
        </div>
      </div>
    </section>
  );
}
