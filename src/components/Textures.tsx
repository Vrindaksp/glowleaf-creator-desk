// Skincare texture art: product "swatch" strokes (cream, gel, serum) as if swiped on skin, drawn as tapered, glossy shapes.
// Deterministic SVG, hidden from assistive tech.

import { useId } from "react";

export type SwatchTone = "cream" | "lavender" | "sage" | "rose" | "peach";

const SW: Record<SwatchTone, { a: string; b: string; gloss: string }> = {
  cream: { a: "#fffaf0", b: "#ead9bd", gloss: "#ffffff" },
  lavender: { a: "#e6dcfc", b: "#a98ef4", gloss: "#ffffff" },
  sage: { a: "#e1f0e4", b: "#8fbf9d", gloss: "#ffffff" },
  rose: { a: "#fde3ec", b: "#ec9fbe", gloss: "#ffffff" },
  peach: { a: "#fdebd3", b: "#f1b980", gloss: "#ffffff" },
};

/** One tapered product swipe with a glossy ridge. */
export function Swoosh({ tone = "cream", className = "", flip = false, rotate = 0, style }: { tone?: SwatchTone; className?: string; flip?: boolean; rotate?: number; style?: React.CSSProperties }) {
  const id = useId().replace(/:/g, "");
  const c = SW[tone];
  return (
    <svg viewBox="0 0 260 46" className={className} fill="none" aria-hidden="true" focusable="false" style={{ ...style, transform: `${flip ? "scaleX(-1) " : ""}rotate(${rotate}deg)` }} preserveAspectRatio="none">
      <defs>
        <linearGradient id={`s-${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={c.a} />
          <stop offset="1" stopColor={c.b} />
        </linearGradient>
      </defs>
      <path d="M3 30 C 30 6, 78 40, 126 22 S 208 4, 257 20 C 214 22, 172 40, 128 34 S 44 28, 3 30Z" fill={`url(#s-${id})`} />
      <path d="M22 25 C 62 12, 98 30, 140 20 S 200 12, 236 20" stroke={c.gloss} strokeWidth="2.2" strokeLinecap="round" opacity="0.75" />
      <path d="M40 31 C 80 26, 120 36, 168 29" stroke={c.b} strokeWidth="1" strokeLinecap="round" opacity="0.35" />
    </svg>
  );
}

/** Product-label style tag (batch no., STD / MAX, ingredient-list lines). */
export function LabelTag({ children, tone = "ink", className = "" }: { children: React.ReactNode; tone?: "ink" | "lavender" | "sage" | "rose"; className?: string }) {
  const tones = {
    ink: "text-ink-2 border-ink/25",
    lavender: "text-sage-700 border-sage-600/40",
    sage: "text-[#3f7656] border-[#3f7656]/40",
    rose: "text-rose border-rose/40",
  }[tone];
  return <span className={`label-tag ${tones} ${className}`}>{children}</span>;
}
