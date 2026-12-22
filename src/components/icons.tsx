// Small inline SVG icons (no icon library). They inherit colour from CSS via currentColor.

type IconProps = { size?: number; className?: string };

/** Genie's lamp: the brand mark and Genie's avatar. */
export function LampIcon({ size = 18, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden>
      <path
        d="M3 14c2.5 0 3.5 2 7.5 2S17 13 21 11c-1 3.5-3.5 6-7.5 6H7c-2.2 0-4-1.3-4-3Z"
        fill="currentColor"
      />
      <path d="M12 9.5c0-1.6 1.2-2.5 1.2-4S12 3 12 3s-1.2 1-1.2 2.5S12 7.9 12 9.5Z" fill="currentColor" opacity="0.7" />
      <path d="M8 19.5h8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export function SendIcon({ size = 16 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M12 19V5M5.5 11.5 12 5l6.5 6.5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function BagIcon({ size = 16 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M5 8h14l-1 12H6L5 8Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M9 8V6.5a3 3 0 0 1 6 0V8" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  );
}

export function ChevronIcon({ size = 14 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className="chevron" aria-hidden>
      <path d="m9 6 6 6-6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/**
 * Small line glyphs drawn from one path each: tool steps, food rules, allergens.
 * One component and a table of paths keeps them the same weight and size.
 */
const GLYPHS = {
  // tool steps
  search: "M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.5 15.5 20 20",
  menu: "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6",
  bag: "M5 8h14l-1 12H6L5 8ZM9 8V6.5a3 3 0 0 1 6 0V8",
  receipt: "M6 3h12v18l-2-1.5-2 1.5-2-1.5-2 1.5-2-1.5-2 1.5zM9 8h6M9 12h6M9 16h3",
  check: "M5 12.5 10 17.5 19 7",
  pin: "M12 21c-4-5-6-8-6-11a6 6 0 0 1 12 0c0 3-2 6-6 11zM12 8a2 2 0 1 0 0 4 2 2 0 0 0 0-4z",
  cross: "M6 6l12 12M18 6 6 18",
  shield: "M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6zM12 8v6M9 11h6",
  // food rules
  leaf: "M5 19C5 10 10 5 19 5c0 9-5 14-14 14zM5 19 13 11",
  rupee: "M7 5h10M7 9h10M7 5c7 0 7 8 0 8l7 7",
  clock: "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 8v4.5l3 2",
  plug: "M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4",
  bookmark: "M7 4h10v16l-5-4-5 4zM10 9h4",
  mic: "M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM6 11a6 6 0 0 0 12 0M12 17v4M9 21h6",
  group: "M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 20c0-3 2.5-5 6-5s6 2 6 5M16 5.5a3 3 0 0 1 0 5.5M17.5 15.3c2.1.6 3.5 2.200 3.5 4.700",
  // allergens
  dairy: "M9 3h6v3l2 4v10a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V10l2-4zM7 13h10",
  gluten: "M12 21V9M12 9c-2-1-3-3-3-5 2 0 3 2 3 5zM12 9c2-1 3-3 3-5-2 0-3 2-3 5zM12 14.5c-2.5-1-4-2.5-4-5 2.5 0 4 2 4 5zM12 14.5c2.5-1 4-2.5 4-5-2.5 0-4 2-4 5zM12 20c-2.5-1-4-2.5-4-5M12 20c2.5-1 4-2.5 4-5",
  soy: "M5 17c0-7 5-12 14-12 0 9-5 14-11 14-2 0-3-.5-3-2zM10 14h.01M14 10h.01",
  peanut: "M12 3.5a4.5 4.5 0 0 1 3.2 7.7 5 5 0 1 1-6.4 0A4.5 4.5 0 0 1 12 3.5zM11 7.5h.01M13 15h.01M10.5 17h.01",
  tree_nut: "M12 3c4 3 6 7 6 11a6 6 0 0 1-12 0c0-4 2-8 6-11zM12 8v9",
  egg: "M12 3c3.5 0 6 5 6 9.5a6 6 0 0 1-12 0C6 8 8.5 3 12 3z",
  shellfish: "M5 10c0-3.5 3-6 7-6s7 3 7 7-3 7-7 7H8l-3 2M8 18l-1-3.5M12 4c-1 2-1 4.5 0 7M16.5 6c-2 1-3 3-3 5M15 9h.01",
} as const;

export type GlyphName = keyof typeof GLYPHS;
export const hasGlyph = (name: string): name is GlyphName => name in GLYPHS;

export function Glyph({ name, size = 16, className }: IconProps & { name: GlyphName }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden>
      <path d={GLYPHS[name]} stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
