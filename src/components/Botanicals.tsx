// Skincare-style botanical line art: hand-drawn-looking plant sprigs (lavender, eucalyptus, olive, fern), glossy dew droplets
// and a leaf divider. Procedurally drawn SVG, deterministic (server-render safe) and hidden from assistive tech.

import { useId } from "react";

export type BotanicalKind = "lavender" | "eucalyptus" | "olive" | "fern";
export type Tone = "sage" | "lavender" | "peach" | "rose";

const TONES: Record<Tone, { from: string; to: string; line: string }> = {
  sage: { from: "#b4d3b8", to: "#5b9470", line: "#3f7656" },
  lavender: { from: "#cdbcf6", to: "#7b58d8", line: "#5a3fb5" },
  peach: { from: "#f9d9b4", to: "#d98a3d", line: "#b8702a" },
  rose: { from: "#f7c6da", to: "#c9588d", line: "#a3416f" },
};

interface Pt {
  x: number;
  y: number;
  /** Direction of travel along the stem, in degrees (0 = straight up). */
  ang: number;
}

/** A point on a quadratic curve, plus the stem's direction there. */
function along(t: number, p0: [number, number], c: [number, number], p1: [number, number]): Pt {
  const u = 1 - t;
  const x = u * u * p0[0] + 2 * u * t * c[0] + t * t * p1[0];
  const y = u * u * p0[1] + 2 * u * t * c[1] + t * t * p1[1];
  const dx = 2 * u * (c[0] - p0[0]) + 2 * t * (p1[0] - c[0]);
  const dy = 2 * u * (c[1] - p0[1]) + 2 * t * (p1[1] - c[1]);
  return { x, y, ang: (Math.atan2(dx, -dy) * 180) / Math.PI };
}

/** Leaf pointing "up" (-y) from the origin. */
const leaf = (L: number, W: number) => `M0 0 C ${W} ${-L * 0.28} ${W * 0.9} ${-L * 0.78} 0 ${-L} C ${-W * 0.9} ${-L * 0.78} ${-W} ${-L * 0.28} 0 0Z`;

interface Piece {
  x: number;
  y: number;
  rot: number;
  L: number;
  W: number;
  vein?: boolean;
}

function build(kind: BotanicalKind): { stem: string; pieces: Piece[] } {
  const p0: [number, number] = [100, 292];
  const bend = kind === "lavender" ? 10 : kind === "fern" ? 22 : 30;
  const p1: [number, number] = [100 + bend, kind === "lavender" ? 24 : 22];
  const c: [number, number] = [100 - bend * 0.9, 160];
  const stem = `M${p0[0]} ${p0[1]} Q ${c[0]} ${c[1]} ${p1[0]} ${p1[1]}`;
  const pieces: Piece[] = [];

  if (kind === "eucalyptus") {
    for (let i = 0; i < 9; i++) {
      const t = 0.16 + i * 0.095;
      const s = along(t, p0, c, p1);
      const L = 40 - i * 2.4;
      for (const side of [-1, 1]) pieces.push({ x: s.x, y: s.y, rot: s.ang + side * (58 - i * 1.5), L, W: L * 0.62, vein: true });
    }
    const tip = along(1, p0, c, p1);
    pieces.push({ x: tip.x, y: tip.y, rot: tip.ang, L: 26, W: 15, vein: true });
  } else if (kind === "olive") {
    for (let i = 0; i < 11; i++) {
      const t = 0.12 + i * 0.08;
      const s = along(t, p0, c, p1);
      const side = i % 2 === 0 ? -1 : 1;
      pieces.push({ x: s.x, y: s.y, rot: s.ang + side * 52, L: 54 - i * 2.2, W: 8.5, vein: true });
    }
    const tip = along(1, p0, c, p1);
    pieces.push({ x: tip.x, y: tip.y, rot: tip.ang, L: 40, W: 7, vein: true });
  } else if (kind === "fern") {
    for (let i = 0; i < 17; i++) {
      const t = 0.08 + i * 0.056;
      const s = along(t, p0, c, p1);
      const L = 52 * (1 - t) ** 0.85 + 10;
      for (const side of [-1, 1]) pieces.push({ x: s.x, y: s.y, rot: s.ang + side * 66, L, W: L * 0.2 });
    }
  } else {
    // lavender: slender leaves at the base, a spike of buds at the top
    for (const side of [-1, 1]) {
      const s = along(0.04, p0, c, p1);
      pieces.push({ x: s.x, y: s.y, rot: s.ang + side * 22, L: 92, W: 6.5 });
      const s2 = along(0.2, p0, c, p1);
      pieces.push({ x: s2.x, y: s2.y, rot: s2.ang + side * 30, L: 66, W: 5.5 });
    }
    for (let i = 0; i < 15; i++) {
      const t = 0.52 + i * 0.032;
      const s = along(t, p0, c, p1);
      const sz = 15 - i * 0.55;
      for (const a of [-48, -4, 40]) pieces.push({ x: s.x, y: s.y, rot: s.ang + a, L: sz, W: sz * 0.36 });
    }
  }
  return { stem, pieces };
}

export interface BotanicalProps {
  kind: BotanicalKind;
  tone?: Tone;
  /** Line-art only (no fill), like a pressed-botanical sketch. */
  outline?: boolean;
  className?: string;
}

export function Botanical({ kind, tone = "sage", outline = false, className = "" }: BotanicalProps) {
  const id = useId().replace(/:/g, "");
  const { stem, pieces } = build(kind);
  const t = TONES[tone];
  return (
    <svg viewBox="0 0 200 300" className={className} fill="none" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={`g-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={t.from} />
          <stop offset="1" stopColor={t.to} />
        </linearGradient>
      </defs>
      <path d={stem} stroke={t.line} strokeWidth="2.2" strokeLinecap="round" opacity={outline ? 0.9 : 0.85} />
      {pieces.map((p, i) => (
        <g key={i} transform={`translate(${p.x.toFixed(1)} ${p.y.toFixed(1)}) rotate(${p.rot.toFixed(1)})`}>
          <path d={leaf(p.L, p.W)} fill={outline ? "none" : `url(#g-${id})`} fillOpacity={outline ? 0 : 0.92} stroke={t.line} strokeWidth={outline ? 1.3 : 0.7} strokeOpacity={outline ? 0.9 : 0.45} strokeLinejoin="round" />
          {p.vein && p.L > 22 && <path d={`M0 0 L0 ${(-p.L * 0.82).toFixed(1)}`} stroke={t.line} strokeWidth="0.7" strokeOpacity="0.5" strokeLinecap="round" />}
        </g>
      ))}
    </svg>
  );
}

/** A glossy dew droplet / serum drop with a soft highlight. */
export function Droplet({ size = 28, tone = "lavender", className = "" }: { size?: number; tone?: Tone; className?: string }) {
  const id = useId().replace(/:/g, "");
  const t = TONES[tone];
  return (
    <svg width={size} height={size * 1.25} viewBox="0 0 40 50" className={className} aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id={`d-${id}`} cx="35%" cy="30%" r="80%">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.95" />
          <stop offset="0.35" stopColor={t.from} stopOpacity="0.85" />
          <stop offset="1" stopColor={t.to} stopOpacity="0.9" />
        </radialGradient>
      </defs>
      <path d="M20 2 C 20 2, 4 22, 4 32 a16 16 0 0 0 32 0 C 36 22, 20 2, 20 2Z" fill={`url(#d-${id})`} stroke="#fff" strokeOpacity="0.7" strokeWidth="1" />
      <ellipse cx="14" cy="30" rx="3.2" ry="5.5" fill="#fff" opacity="0.8" transform="rotate(20 14 30)" />
    </svg>
  );
}

/** A hairline with a small leaf pair in the middle: a quiet section divider. */
export function LeafDivider({ className = "" }: { className?: string }) {
  return (
    <div className={`flex items-center gap-4 ${className}`} aria-hidden="true">
      <span className="h-px flex-1 bg-gradient-to-r from-transparent via-line-strong to-line-strong" />
      <svg width="46" height="22" viewBox="0 0 46 22" fill="none">
        <path d="M23 20 C 23 20, 12 18, 6 10 C 14 8, 21 12, 23 20Z" fill="#cdbcf6" stroke="#7b58d8" strokeWidth="0.9" />
        <path d="M23 20 C 23 20, 34 18, 40 10 C 32 8, 25 12, 23 20Z" fill="#b4d3b8" stroke="#3f7656" strokeWidth="0.9" />
        <path d="M23 21 L23 7" stroke="#5a3fb5" strokeWidth="0.9" strokeLinecap="round" />
      </svg>
      <span className="h-px flex-1 bg-gradient-to-l from-transparent via-line-strong to-line-strong" />
    </div>
  );
}
