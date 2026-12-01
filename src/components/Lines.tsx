// Decorative line art used across the app instead of blobs: a twisted ribbon of crossing lines, and a soft wave texture.
// Pure SVG, deterministic (safe for server rendering), and hidden from assistive tech.

import { useId, useMemo } from "react";

export interface TwistRibbonProps {
  width?: number;
  height?: number;
  /** Number of strands in the ribbon. */
  lines?: number;
  /** How many times the ribbon twists along its length. */
  turns?: number;
  /** Shifts where the twists fall. */
  phase?: number;
  /** Gradient along each strand (left → right). */
  colors?: [string, string] | [string, string, string];
  strokeWidth?: number;
  className?: string;
}

/**
 * A ribbon whose strands cross at the twists: y = sin(kx + phase) · cos(θ_i), with θ_i spread across the strands.
 * The ends taper so it reads as one flowing, twisting band.
 */
export function TwistRibbon({ width = 560, height = 300, lines = 24, turns = 1.6, phase = 0, colors = ["#ffffff", "#a98ef4"], strokeWidth = 1.15, className = "" }: TwistRibbonProps) {
  const id = useId().replace(/:/g, "");
  const strands = useMemo(() => {
    const out: { d: string; o: number }[] = [];
    const steps = 90;
    for (let i = 0; i < lines; i++) {
      const t = lines === 1 ? 0 : i / (lines - 1);
      const k = Math.cos(Math.PI * t); // +1 … -1 across the ribbon
      let d = "";
      for (let s = 0; s <= steps; s++) {
        const u = s / steps;
        const taper = 0.25 + 0.75 * Math.sin(Math.PI * u);
        const y = height / 2 + height * 0.36 * Math.sin(2 * Math.PI * turns * u + phase) * k * taper;
        d += `${s === 0 ? "M" : "L"}${(u * width).toFixed(1)} ${y.toFixed(1)} `;
      }
      out.push({ d, o: 0.3 + 0.7 * Math.abs(k) ** 0.6 });
    }
    return out;
  }, [width, height, lines, turns, phase]);

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className={className} fill="none" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={`tr-${id}`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor={colors[0]} />
          {colors.length === 3 && <stop offset="0.5" stopColor={colors[1]} />}
          <stop offset="1" stopColor={colors[colors.length - 1]} />
        </linearGradient>
      </defs>
      {strands.map((s, i) => (
        <path key={i} d={s.d} stroke={`url(#tr-${id})`} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" opacity={s.o} />
      ))}
    </svg>
  );
}

/** A tiled field of gentle wave lines: a quiet texture for large panels. */
export function WavePattern({ stroke = "#ffffff", opacity = 0.35, className = "" }: { stroke?: string; opacity?: number; className?: string }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg className={className} width="100%" height="100%" fill="none" aria-hidden="true" focusable="false" preserveAspectRatio="none">
      <defs>
        <pattern id={`wp-${id}`} width="140" height="26" patternUnits="userSpaceOnUse">
          <path d="M0 13 C 23 -2, 47 -2, 70 13 S 117 28, 140 13" stroke={stroke} strokeWidth="1" opacity={opacity} />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#wp-${id})`} />
    </svg>
  );
}

/** A slim ribbon used as a section divider. */
export function RibbonDivider({ colors = ["#c7b6f3", "#7b58d8", "#f2b8cf"] as [string, string, string], className = "" }: { colors?: [string, string, string]; className?: string }) {
  return <TwistRibbon width={1200} height={70} lines={14} turns={3.2} phase={0.6} colors={colors} strokeWidth={1} className={`h-[54px] w-full ${className}`} />;
}
