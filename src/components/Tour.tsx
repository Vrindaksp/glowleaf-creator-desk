"use client";

// Interactive spotlight walkthrough. No library: an SVG-masked overlay cuts a rounded "spotlight" around the target
// element and a popover explains it. Keyboard: → / Enter next, ← back, Esc close. Respects reduced motion.

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Button } from "./ui";

export interface TourStep {
  /** CSS selector of the element to spotlight. Omit for a centred welcome/finish card. */
  selector?: string;
  title: string;
  body: string;
  /** Optional hook run before the step is shown (e.g. open the flow panel). */
  before?: () => void;
}

const PAD = 10;
const POP_W = 372;

export function Tour({ open, steps, onClose }: { open: boolean; steps: TourStep[]; onClose: (completed: boolean) => void }) {
  const [i, setI] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [vp, setVp] = useState({ w: 1200, h: 800 });
  const next = useRef<HTMLButtonElement>(null);
  const step = steps[i];
  const last = i === steps.length - 1;

  useEffect(() => { if (open) setI(0); }, [open]);

  const measure = useCallback(() => {
    setVp({ w: window.innerWidth, h: window.innerHeight });
    const el = step?.selector ? (document.querySelector(step.selector) as HTMLElement | null) : null;
    setRect(el ? el.getBoundingClientRect() : null);
  }, [step]);

  useLayoutEffect(() => {
    if (!open || !step) return;
    step.before?.();
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let timers: ReturnType<typeof setTimeout>[] = [];
    // The target may only exist after `before()` renders it: look for it, scroll, then keep measuring while it settles.
    const locate = () => {
      const el = step.selector ? (document.querySelector(step.selector) as HTMLElement | null) : null;
      if (el) {
        const r = el.getBoundingClientRect();
        const offscreen = r.top < 70 || r.bottom > window.innerHeight - 20;
        if (offscreen) el.scrollIntoView({ block: r.height > window.innerHeight * 0.7 ? "start" : "center", behavior: reduce ? "auto" : "smooth" });
      }
      measure();
    };
    timers = [setTimeout(locate, 30), setTimeout(measure, 350), setTimeout(measure, 700)];
    const onMove = () => measure();
    window.addEventListener("resize", onMove);
    window.addEventListener("scroll", onMove, true);
    return () => {
      timers.forEach(clearTimeout);
      window.removeEventListener("resize", onMove);
      window.removeEventListener("scroll", onMove, true);
    };
  }, [open, step, measure]);

  useEffect(() => {
    if (!open) return;
    next.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose(false);
      else if (e.key === "ArrowRight" || e.key === "Enter") { e.preventDefault(); last ? onClose(true) : setI((n) => n + 1); }
      else if (e.key === "ArrowLeft") setI((n) => Math.max(0, n - 1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, last, onClose, i]);

  if (!open || !step) return null;

  const narrow = vp.w < 640;
  const tall = rect ? rect.height > vp.h * 0.62 : false;
  const hole = rect ? { x: Math.max(rect.left - PAD, 6), y: Math.max(rect.top - PAD, 6), w: Math.min(rect.width + PAD * 2, vp.w - 12), h: rect.height + PAD * 2 } : null;

  let popStyle: React.CSSProperties;
  if (!rect || narrow || tall) {
    popStyle = rect ? { left: "50%", bottom: 16, transform: "translateX(-50%)", width: Math.min(POP_W, vp.w - 24) } : { left: "50%", top: "50%", transform: "translate(-50%,-50%)", width: Math.min(POP_W + 40, vp.w - 24) };
  } else {
    const below = vp.h - rect.bottom;
    const left = Math.min(Math.max(rect.left, 14), vp.w - POP_W - 14);
    popStyle = below > 250 ? { left, top: rect.bottom + PAD + 12, width: POP_W } : { left, bottom: vp.h - rect.top + PAD + 12, width: POP_W };
  }

  return (
    <div className="fixed inset-0 z-[100]" role="presentation" data-testid="tour">
      <svg className="absolute inset-0 h-full w-full" aria-hidden="true" onClick={() => undefined}>
        <defs>
          <mask id="tour-mask">
            <rect width="100%" height="100%" fill="white" />
            {hole && <rect x={hole.x} y={hole.y} width={hole.w} height={hole.h} rx="22" fill="black" style={{ transition: "all .35s cubic-bezier(.2,.7,.2,1)" }} />}
          </mask>
        </defs>
        <rect width="100%" height="100%" fill="rgba(24,34,28,.55)" mask="url(#tour-mask)" />
        {hole && <rect x={hole.x} y={hole.y} width={hole.w} height={hole.h} rx="22" fill="none" stroke="rgba(251,248,243,.9)" strokeWidth="1.5" style={{ transition: "all .35s cubic-bezier(.2,.7,.2,1)" }} />}
      </svg>

      <div role="dialog" aria-modal="true" aria-labelledby="tour-title" key={i} style={popStyle} className="tour-pop surface absolute !bg-paper p-5 shadow-[0_30px_80px_-20px_rgba(20,30,24,.55)]">
        <div className="mb-2 flex items-center justify-between">
          <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-sage-600">Step {i + 1} of {steps.length}</p>
          <button type="button" onClick={() => onClose(false)} className="rounded-full px-2 py-0.5 text-[13px] text-mute hover:bg-linen" aria-label="Skip tour">Skip</button>
        </div>
        <h3 id="tour-title" className="font-display text-[21px] leading-tight text-ink">{step.title}</h3>
        <p className="mt-2 text-[14px] leading-relaxed text-ink-2" aria-live="polite">{step.body}</p>
        <div className="mt-4 flex items-center gap-3">
          <div className="flex gap-1.5" aria-hidden="true">
            {steps.map((_, n) => <i key={n} className={`h-1.5 rounded-full transition-all ${n === i ? "w-5 bg-sage-700" : "w-1.5 bg-line-strong"}`} />)}
          </div>
          <div className="ml-auto flex gap-2">
            {i > 0 && <Button size="sm" variant="ghost" onClick={() => setI(i - 1)}>Back</Button>}
            <Button ref={next} size="sm" variant="primary" onClick={() => (last ? onClose(true) : setI(i + 1))} data-testid="tour-next">{last ? "Done" : "Next"}</Button>
          </div>
        </div>
      </div>
    </div>
  );
}
