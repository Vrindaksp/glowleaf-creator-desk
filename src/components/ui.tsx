"use client";

import type { ReactNode } from "react";
import { Botanical } from "./Botanicals";
import type { BotanicalKind, Tone } from "./Botanicals";
import { Swoosh } from "./Textures";
import type { SwatchTone } from "./Textures";
import { STATUS_LABEL } from "@/lib/types";
import type { InviteStatus } from "@/lib/types";

export function LeafMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" rx="17" fill="#5a3fb5" />
      <path d="M46 14C28 14 16 25 16 40c0 4 1 7 3 10 3-12 11-20 22-25-8 7-13 14-15 24 2 1 4 1 6 1 15 0 22-14 14-36Z" fill="#fbf8f3" />
    </svg>
  );
}

export function StatusBadge({ status }: { status: InviteStatus }) {
  return (
    <span className={`badge badge-${status}`} data-status={status} data-testid="status-badge">
      {STATUS_LABEL[status]}
    </span>
  );
}

type BtnProps = React.ComponentProps<"button"> & { variant?: "primary" | "secondary" | "ghost" | "danger"; size?: "sm" | "md" };

export function Button({ variant = "secondary", size = "md", className = "", ...rest }: BtnProps) {
  const base = "inline-flex items-center justify-center gap-2 rounded-full font-medium transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap";
  const sizes = size === "sm" ? "h-8 px-3.5 text-[13px]" : "h-10 px-5 text-sm";
  const variants = {
    primary: "btn-purple",
    secondary: "btn-glass",
    ghost: "text-ink-2 hover:bg-sage-50",
    danger: "btn-glass text-rose",
  }[variant];
  return <button {...rest} className={`${base} ${sizes} ${variants} ${className}`} />;
}

export function Card({ children, className = "", botanical, ...rest }: { children: ReactNode; className?: string; botanical?: { kind: BotanicalKind; tone: Tone; side?: "right" | "left" } } & React.HTMLAttributes<HTMLElement>) {
  return (
    <section {...rest} className={`surface ${botanical ? "overflow-hidden" : ""} ${className}`}>
      {botanical && (
        <Botanical kind={botanical.kind} tone={botanical.tone} outline className={`pointer-events-none absolute -top-5 h-[190px] opacity-[0.17] -z-10 ${botanical.side === "left" ? "-left-6 -rotate-[24deg]" : "-right-6 rotate-[24deg]"}`} />
      )}
      {children}
    </section>
  );
}

export function CardHeader({ eyebrow, title, right, swatch = "lavender" }: { eyebrow?: string; title: string; right?: ReactNode; swatch?: SwatchTone }) {
  return (
    <div className="flex items-start justify-between gap-4 px-6 pt-6">
      <div>
        {eyebrow && <p className="mb-1 text-[12px] font-semibold uppercase tracking-[0.14em] text-sage-600">{eyebrow}</p>}
        <h2 className="font-display text-[22px] font-bold leading-tight text-ink [font-weight:700]">{title}</h2>
        <Swoosh tone={swatch} className="mt-1 h-[9px] w-[86px]" />
      </div>
      {right}
    </div>
  );
}

export function Chip({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "good" | "warn" | "bad" | "info" }) {
  const tones = {
    neutral: "bg-linen text-ink-2 border-line",
    good: "bg-sage-50 text-sage-700 border-sage-100",
    warn: "bg-[#fbebd6] text-amber border-[#f1d4ae]",
    bad: "bg-[#f8e5e8] text-rose border-[#efc8ce]",
    info: "bg-[#e6edf4] text-dusk border-[#cddbe8]",
  }[tone];
  return <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[12.5px] font-medium ${tones}`}>{children}</span>;
}

export function Spinner({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className="animate-spin" aria-hidden="true">
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeOpacity=".25" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

const ICONS: Record<string, string> = {
  check: "M5 12.5l4.2 4.2L19 7",
  x: "M6 6l12 12M18 6L6 18",
  upload: "M12 16V4m0 0L7.5 8.5M12 4l4.5 4.5M5 16v2.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V16",
  mail: "M4 6.5h16v11H4zM4.5 7l7.5 6 7.5-6",
  alert: "M12 8v5m0 3.5h.01M10.3 4.2 2.8 17.2A2 2 0 0 0 4.5 20h15a2 2 0 0 0 1.7-2.8L13.7 4.2a2 2 0 0 0-3.4 0Z",
  copy: "M9 9h9.5a1 1 0 0 1 1 1v9.5a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V10a1 1 0 0 1 1-1ZM15 9V5.5a1 1 0 0 0-1-1H5.5a1 1 0 0 0-1 1V14a1 1 0 0 0 1 1H8",
  download: "M12 4v11m0 0 4.5-4.5M12 15l-4.5-4.5M5 19.5h14",
  chevron: "M9 6l6 6-6 6",
  sparkle: "M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Zm7 11 .8 2.2L22 17l-2.2.8L19 20l-.8-2.2L16 17l2.2-.8L19 14Z",
  play: "M8 5.5v13l11-6.5-11-6.5Z",
  clock: "M12 7v5l3 2m6-2a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z",
  user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 8.5a7 7 0 0 1 14 0",
  help: "M9.5 9a2.5 2.5 0 1 1 3.6 2.2c-.7.4-1.1 1-1.1 1.8M12 17h.01M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z",
  file: "M7 3.5h7l4 4V20a.5.5 0 0 1-.5.5h-10A.5.5 0 0 1 7 20V3.5ZM14 3.5V8h4",
  send: "M4 12 20 4l-4.5 16-3.5-6.5L4 12Zm8 1.5L20 4",
  refresh: "M20 11a8 8 0 0 0-14.5-3.5M4 4v4h4M4 13a8 8 0 0 0 14.5 3.5M20 20v-4h-4",
};

export function Icon({ name, size = 16, className = "" }: { name: keyof typeof ICONS | string; size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d={ICONS[name] ?? ICONS.check} />
    </svg>
  );
}
