import type { CSSProperties, ReactNode } from "react";

/**
 * Twiggy's food illustrations, drawn like a risograph print: a few flat inks
 * (turmeric, chilli, leaf, copper), each fill printed slightly off-register from
 * its outline, hatching instead of gloss, and one turbulence filter (InkFilter,
 * mounted once in the layout) that makes every line wobble like a pen stroke.
 * They are decoration only, so each one is aria-hidden. The motion (steam,
 * bobbing, flames, wheels) is CSS in globals.css under "Food art", and it all
 * stops for prefers-reduced-motion.
 */

const INK = {
  turmeric: "#eaa83c",
  chilli: "#d9472c",
  leaf: "#5b8f3d",
  leafDark: "#3d6b2c",
  copper: "#d07a3e",
  rice: "#f6e7c4",
  chai: "#c27a3a",
  choc: "#6b2f17",
  kraft: "#e2c48f",
  green: "#2f6b3a",
};

/** Mount once: the filter that roughens every illustration's lines. */
export function InkFilter() {
  return (
    <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden focusable="false">
      <filter id="ink" x="-10%" y="-10%" width="120%" height="120%">
        <feTurbulence type="fractalNoise" baseFrequency="0.045" numOctaves="2" seed="7" />
        <feDisplacementMap in="SourceGraphic" scale="2.4" />
      </filter>
    </svg>
  );
}

interface ArtProps {
  size?: number;
  className?: string;
  style?: CSSProperties;
}

function Art({ size = 64, className = "", style, children, viewBox = "0 0 64 64" }: ArtProps & { children: ReactNode; viewBox?: string }) {
  const [, , w, h] = viewBox.split(" ").map(Number);
  return (
    <svg viewBox={viewBox} width={(size * w) / h} height={size} className={`art ${className}`} style={style} aria-hidden focusable="false">
      <g filter="url(#ink)">{children}</g>
    </svg>
  );
}

/**
 * One printed shape: paper knocks out whatever is behind it, the colour is
 * printed a little down and right of the outline, then the ink line on top.
 */
function S({ d, fill, w = 2.2 }: { d: string; fill?: string; w?: number }) {
  return (
    <>
      {fill && <path d={d} fill="var(--art-paper)" />}
      {fill && <path d={d} fill={fill} transform="translate(1.6 1.4)" />}
      <path d={d} fill="none" stroke="var(--art-line)" strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" />
    </>
  );
}

/** A plain line, in ink unless a colour is given. */
function L({ d, w = 1.4, color = "var(--art-line)", className }: { d: string; w?: number; color?: string; className?: string }) {
  return <path d={d} className={className} fill="none" stroke={color} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" />;
}

const circle = (cx: number, cy: number, r: number) => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;
const ellipse = (cx: number, cy: number, rx: number, ry: number) =>
  `M${cx - rx} ${cy}a${rx} ${ry} 0 1 0 ${2 * rx} 0a${rx} ${ry} 0 1 0 ${-2 * rx} 0z`;
/** A leaf 14 units long starting at (x, y), pointing at `angle` degrees. */
const leafPath = (x: number, y: number, angle: number, s = 1) => {
  const a = (angle * Math.PI) / 180;
  const p = (u: number, v: number) =>
    `${(x + s * (u * Math.cos(a) - v * Math.sin(a))).toFixed(1)} ${(y + s * (u * Math.sin(a) + v * Math.cos(a))).toFixed(1)}`;
  return `M${p(0, 0)}C${p(4, -5)} ${p(11, -5)} ${p(14, 0)}C${p(10, 5)} ${p(4, 5)} ${p(0, 0)}z`;
};

/** Three wisps that rise and fade one after another. */
function Steam({ x, y }: { x: number; y: number }) {
  const wisp = (dx: number) => `M${x + dx} ${y}c-3-3 3-5 0-8s3-5 0-8`;
  return (
    <g className="art-steam">
      <path d={wisp(-6)} />
      <path d={wisp(0)} />
      <path d={wisp(6)} />
    </g>
  );
}

export function Handi({ steam = true, fire = false, ...p }: ArtProps & { steam?: boolean; fire?: boolean }) {
  return (
    <Art {...p}>
      {steam && <Steam x={32} y={15} />}
      <S d="M17 27c2-9 28-9 30 0z" fill={INK.rice} />
      <L d="M24 23l2-1M30 20.5l2 .4M36 22.6l1.6-1.4M27 25.5l1.5-.5" color={INK.turmeric} w={2.2} />
      <S d={leafPath(34, 21, -25, 0.7)} fill={INK.leaf} w={1.6} />
      <S d="M14 32h36c0 13-7 22-18 22S14 45 14 32z" fill={INK.copper} />
      <L d="M41 36l5 5M39 40l6 6M37 45l4.5 4.5" w={1.1} />
      <L d="M19 39.5h.01M23.5 40.5h.01M28 41h.01M32.5 41h.01M37 40.5h.01" w={2.4} />
      <L d="M12 34c-4 0-4 6 0 6M52 34c4 0 4 6 0 6" w={2} />
      <S d="M13 26h38a3 3 0 0 1 0 6H13a3 3 0 0 1 0-6z" fill={INK.turmeric} />
      {fire && (
        <g className="art-flame">
          <path d="M25 63c-3-3 0-6 1-8 1 3 4 4 2 8z" fill={INK.turmeric} />
          <path d="M31 63c-3-4 0-7 2-10 1 4 5 6 2 10z" fill={INK.chilli} />
          <path d="M38 63c-3-3 0-6 1-8 1 3 4 4 2 8z" fill={INK.turmeric} />
        </g>
      )}
    </Art>
  );
}

export function Chai({ steam = true, ...p }: ArtProps & { steam?: boolean }) {
  return (
    <Art {...p}>
      {steam && <Steam x={32} y={17} />}
      <path d="M20 22h24l-3 32H23z" fill="var(--art-paper)" />
      <path d="M21.6 30h21l-2.2 23H23.8z" fill={INK.chai} transform="translate(1.4 1.2)" />
      <L d="M21.4 30.5c4 1.5 17 1.5 21.2 0" w={1.6} />
      <L d="M27 24v28M32 24v29M37 24v28" w={0.9} />
      <S d="M20 22h24l-3 32H23z" />
    </Art>
  );
}

export function Dosa(p: ArtProps) {
  return (
    <Art {...p}>
      <S d={ellipse(32, 46, 27, 9)} fill="#efe6d2" />
      <S d="M9 41 50 28a5 5 0 0 1 3 9.5L13 49a4.5 4.5 0 0 1-4-8z" fill={INK.turmeric} />
      <L d="M19 42l3-1M25 40.5l2-.6M31 38.5l3-1M38 36.6l2-.6M43 35l3-1" w={1.3} />
      <S d={ellipse(51.6, 32.7, 2.4, 4.6)} fill="#f3d58f" w={1.6} />
      <S d={circle(47, 49, 4.2)} fill={INK.leaf} w={1.8} />
      <S d={circle(37, 52, 3.6)} fill={INK.chilli} w={1.8} />
    </Art>
  );
}

export function Samosa(p: ArtProps) {
  return (
    <Art {...p}>
      <S d="M32 11 53 48q1.5 4-3 4H14q-4.5 0-3-4z" fill={INK.turmeric} />
      <L d="M32 12 30 51" />
      <L d="M36 19l3-1.2M40 26l3-1.2M44 33l3-1.2M48 40l3-1.2" />
      <L d="M18 44h.01M22 38h.01M24 46h.01M26 32h.01M20 49h.01" w={2.2} />
      <S d={leafPath(42, 55, -15, 0.75)} fill={INK.leaf} w={1.5} />
    </Art>
  );
}

export function Jamun(p: ArtProps) {
  return (
    <Art {...p}>
      <S d={ellipse(32, 34, 21, 5.5)} fill={INK.turmeric} w={1.6} />
      <S d={circle(25, 31, 8)} fill={INK.choc} />
      <S d={circle(39, 31, 8)} fill={INK.choc} />
      <L className="art-shine" d="M20.5 28.5a5 5 0 0 1 3.5-3" color="var(--art-paper)" w={1.8} />
      <L className="art-shine late" d="M34.5 28.5a5 5 0 0 1 3.5-3" color="var(--art-paper)" w={1.8} />
      <S d="M10 34h44c0 11-10 18-22 18S10 45 10 34z" fill="#efe6d2" />
      <L d="M16 40l2 2 2-2 2 2 2-2 2 2 2-2 2 2 2-2 2 2 2-2 2 2 2-2 2 2 2-2 2 2" color={INK.green} w={1.5} />
    </Art>
  );
}

export function Curry({ steam = true, ...p }: ArtProps & { steam?: boolean }) {
  return (
    <Art {...p}>
      {steam && <Steam x={32} y={22} />}
      <S d={ellipse(32, 31, 21, 7)} fill={INK.chilli} />
      <S d="M21 25h7v5.5h-7z" fill={INK.rice} w={1.4} />
      <S d="M32 27h7v5.5h-7z" fill={INK.rice} w={1.4} />
      <L d="M24 31c3-2 7 1 10-1" color="var(--art-paper)" w={1.6} />
      <S d={leafPath(39, 26, -25, 0.6)} fill={INK.leaf} w={1.4} />
      <S d="M10 33h44c0 12-10 19-22 19S10 45 10 33z" fill={INK.green} />
      <L d="M40 37l5 5M38 41l5 5" w={1.1} />
    </Art>
  );
}

export function Chilli(p: ArtProps) {
  return (
    <Art {...p}>
      <g className="art-sway">
        <S d="M19 20c4 0 6 4 8 10 4 12 14 20 26 22-12 4-28-2-33-14-2-6-4-12-1-18z" fill={INK.chilli} />
        <L d="M23 30c2 6 6 10 10 13" color="var(--art-paper)" w={1.6} />
        <S d="M15 21c2-3 7-3 9 0" fill={INK.leaf} w={1.8} />
        <L d="M19 19c-1-4 1-7 5-8" color={INK.leafDark} w={2.4} />
      </g>
    </Art>
  );
}

export function CurryLeaf(p: ArtProps) {
  const leaves: [number, number, number, number][] = [
    [23, 42, -105, 1],
    [23, 42, 15, 1],
    [32, 32, -105, 1],
    [32, 32, 15, 1],
    [41, 23, -105, 0.85],
    [41, 23, 15, 0.85],
    [49, 15, -45, 0.8],
  ];
  return (
    <Art {...p}>
      <g className="art-sway">
        <L d="M14 52C24 40 36 26 50 14" color={INK.leafDark} w={2} />
        {leaves.map(([x, y, a, s], i) => (
          <S key={i} d={leafPath(x, y, a, s)} fill={INK.leaf} w={1.5} />
        ))}
      </g>
    </Art>
  );
}

const BOWL = "M10 33h44c0 12-10 19-22 19S10 45 10 33z";

export function Noodles({ steam = true, ...p }: ArtProps & { steam?: boolean }) {
  return (
    <Art {...p}>
      {steam && <Steam x={22} y={21} />}
      <S d={ellipse(32, 31, 21, 7)} fill={INK.turmeric} />
      <L d="M15 30c3-3 5 3 8 0s5 3 8 0 5 3 8 0 5 3 8 0" w={1.4} />
      <L d="M20 34c3-2 5 2 8 0s5 2 8 0 5 2 8 0" w={1.2} />
      <S d={leafPath(22, 28, -30, 0.55)} fill={INK.leaf} w={1.3} />
      <L d="M47 6 35 30M54 9 40 31" color={INK.choc} w={2.4} />
      <S d={BOWL} fill={INK.chilli} />
      <L d="M40 37l5 5M38 41l5 5" w={1.1} />
    </Art>
  );
}

export function Salad(p: ArtProps) {
  return (
    <Art {...p}>
      <g className="art-sway">
        <S d={leafPath(19, 32, -75, 1.15)} fill={INK.leaf} w={1.5} />
        <S d={leafPath(31, 32, -98, 1.35)} fill={INK.leafDark} w={1.5} />
        <S d={leafPath(42, 33, -55, 1.15)} fill={INK.leaf} w={1.5} />
      </g>
      <S d={circle(26, 29, 5)} fill={INK.chilli} w={1.6} />
      <S d="M36 25h7v6.5h-7z" fill={INK.rice} w={1.4} />
      <S d={BOWL} fill="#efe6d2" />
      <L d="M16 40l2 2 2-2 2 2 2-2 2 2 2-2 2 2 2-2 2 2 2-2 2 2 2-2 2 2 2-2 2 2" color={INK.green} w={1.5} />
    </Art>
  );
}

export function Fish(p: ArtProps) {
  return (
    <Art {...p}>
      <S d={ellipse(32, 44, 27, 9)} fill="#efe6d2" />
      <S d="M9 36c8-12 26-13 36-3l9-7v20l-9-7c-10 10-28 9-36-3z" fill={INK.copper} />
      <L d="M17 34h.01" w={3.2} />
      <L d="M24 28c3 4 3 11 0 15" />
      <L d="M31 32l3 3.5-3 3.5M38 33l2.5 2.5-2.5 2.5" w={1.2} />
      <S d={circle(49, 50, 4.5)} fill={INK.turmeric} w={1.6} />
      <S d={leafPath(13, 51, -12, 0.7)} fill={INK.leaf} w={1.4} />
    </Art>
  );
}

export function Thali(p: ArtProps) {
  return (
    <Art {...p}>
      <S d={circle(32, 33, 25)} fill="#efe6d2" />
      <L d={circle(32, 33, 21.5)} w={0.9} />
      <S d={circle(21, 25, 7)} fill={INK.chilli} w={1.7} />
      <S d={circle(37, 20, 7)} fill={INK.turmeric} w={1.7} />
      <S d={circle(46, 34, 7)} fill={INK.leaf} w={1.7} />
      <S d="M15 42c2-8 20-8 22 0 0 5-22 5-22 0z" fill={INK.rice} w={1.7} />
      <L d="M21 41l2-.8M26 39.5l2 .3M31 41l1.5-.9" color={INK.turmeric} w={2} />
      <S d="M36 47c1-4 9-5 12-1-2 5-9 6-12 1z" fill="#f3d58f" w={1.5} />
    </Art>
  );
}

/** A stuffed bun: vada pav, pav bhaji, dabeli. */
export function Pav(p: ArtProps) {
  return (
    <Art {...p}>
      <S d="M13 44h38c0 6-4 9-8 9H21c-4 0-8-3-8-9z" fill={INK.copper} />
      <S d="M11 37h42v7H11z" fill={INK.turmeric} w={1.8} />
      <L d="M11 36l4-3 4 3 4-3 4 3 4-3 4 3 4-3 4 3 4-3 4 3 3-2" color={INK.leafDark} w={2} />
      <S d="M12 33c0-15 40-15 40 0z" fill={INK.copper} />
      <L d="M24 24l1.5-1M32 21l1.5.5M40 24l1.5-1M28 28l1.5-.5M37 28l1.5.5" color="var(--art-paper)" w={1.8} />
    </Art>
  );
}

/** A flatbread with a knob of butter: paratha, bhature, kathi roll. */
export function Flatbread(p: ArtProps) {
  return (
    <Art {...p}>
      <S d={ellipse(32, 38, 26, 16)} fill="#f3d58f" />
      <L d="M14 36c8 6 28 6 36 0" w={1} />
      <L d="M20 32h.01M27 45h.01M40 30h.01M45 42h.01M24 38h.01" color={INK.copper} w={3.4} />
      <S d="M30 31l8-2 3 6-8 2z" fill={INK.turmeric} w={1.5} />
      <S d={leafPath(46, 24, -40, 0.7)} fill={INK.leaf} w={1.4} />
    </Art>
  );
}

export function Brownie(p: ArtProps) {
  return (
    <Art {...p}>
      <S d={ellipse(32, 46, 26, 9)} fill="#efe6d2" />
      <S d="M14 27l18 8v15l-18-8z" fill={INK.choc} />
      <S d="M50 27l-18 8v15l18-8z" fill={INK.choc} />
      <S d="M14 27l18-8 18 8-18 8z" fill={INK.copper} />
      <L className="art-shine" d="M22 26.5l8-3.5" color="var(--art-paper)" w={1.8} />
      <L d="M38 24c-1 3 3 3 2 6" color={INK.rice} w={2} />
    </Art>
  );
}

export function Egg(p: ArtProps) {
  return (
    <Art {...p}>
      <S d="M32 11c10 0 16 15 16 25a16 16 0 0 1-32 0c0-10 6-25 16-25z" fill={INK.rice} />
      <L className="art-shine" d="M23 31c0-6 2-10 5-13" color="var(--art-paper)" w={2.2} />
      <L d="M38 42l4 4M36 47l3 3" w={1.1} />
    </Art>
  );
}

export function Drumstick(p: ArtProps) {
  return (
    <Art {...p}>
      <S d="M25 35l5 5-11 11-5-5z" fill={INK.rice} w={1.8} />
      <S d="M39 10c10 0 16 8 14 17s-12 15-21 12c-6-2-9-9-8-15 1-8 8-14 15-14z" fill={INK.copper} />
      <L d="M44 20l4 4M41 25l5 5" w={1.1} />
      <S d={circle(12, 48, 3.8)} fill={INK.rice} w={1.8} />
      <S d={circle(16, 53, 3.8)} fill={INK.rice} w={1.8} />
    </Art>
  );
}

/** A seedling: Jain food uses nothing that grows under the ground. */
export function Sprout(p: ArtProps) {
  return (
    <Art {...p}>
      <g className="art-sway">
        <L d="M32 50V29" color={INK.leafDark} w={2.2} />
        <S d={leafPath(32, 34, -150, 1.25)} fill={INK.leaf} w={1.6} />
        <S d={leafPath(32, 30, -35, 1.35)} fill={INK.leaf} w={1.6} />
      </g>
      <S d="M16 54c4-8 28-8 32 0z" fill={INK.copper} />
    </Art>
  );
}

/** An empty plate with a leaf on it, for the empty cart. */
export function Plate(p: ArtProps) {
  return (
    <Art {...p}>
      <S d={ellipse(32, 40, 26, 10)} fill="#efe6d2" />
      <L d="M17 40c3 3 27 3 30 0" w={1.1} />
      <g className="art-sway">
        <S d={leafPath(26, 37, -20, 0.9)} fill={INK.leaf} w={1.5} />
      </g>
    </Art>
  );
}

/** The delivery scooter: wheels spin, the road scrolls, the bike rocks a little. */
export function Scooter(p: ArtProps) {
  const wheel = (cx: number) => (
    <g className="art-wheel">
      <path d={circle(cx, 48, 7.5)} fill="var(--art-paper)" stroke="var(--art-line)" strokeWidth={3.2} />
      <L d={`M${cx} 43v10M${cx - 5} 48h10`} w={1.2} />
    </g>
  );
  return (
    <Art viewBox="0 0 96 64" {...p}>
      <g className="art-road">
        <L d="M0 59h14M24 59h14M48 59h14M72 59h14M96 59h14" color="var(--muted)" w={1.6} />
      </g>
      <L className="art-speed" d="M2 26h9M0 34h6" w={2} />
      <g className="art-ride">
        {wheel(26)}
        {wheel(72)}
        <S d="M14 14h22v17H14z" fill={INK.turmeric} />
        <L d="M19 22.5h12" w={1.6} />
        <S d="M14 47c0-9 6-13 14-13h12l6 13z" fill={INK.green} />
        <L d="M30 33h13" w={4} />
        <L d="M44 47h20" color={INK.green} w={4} />
        <L d="M64 47 68 21" color={INK.green} w={4} />
        <L d="M63 21h9" w={3} />
        <L d="M63 47c0-5 4-8 9-8s9 3 9 8" color={INK.green} w={3} />
        <S d={circle(70.5, 27, 2.6)} fill={INK.turmeric} w={1.4} />
      </g>
    </Art>
  );
}

/** A paper delivery bag with a check badge that pops in. */
export function DeliveredBag(p: ArtProps) {
  return (
    <Art {...p}>
      <L d="M26 24c0-7 12-7 12 0" w={2} />
      <S d="M17 24h30l3 30H14z" fill={INK.kraft} />
      <L d="M17 24l-1 8h32l-1-8" />
      <L d="M38 37l6 6M36 42l7 7" w={1.1} />
      <g className="art-pop">
        <S d={circle(46, 47, 9)} fill={INK.green} />
        <L d="M42 47l3 3 6-6" color="var(--art-paper)" w={2.4} />
      </g>
    </Art>
  );
}

/** A dish illustration picked by keywords in the dish name, for dish cards, cart and preview lines. */
export function DishArt({ name, size = 28 }: { name: string; size?: number }) {
  const n = name.toLowerCase();
  const props = { size, className: "dish-art" };
  if (n === "chilli") return <Chilli {...props} />; // the idea chip; Chilli Paneer is a curry
  if (/noodle|manchurian|kung pao|chowmein/.test(n)) return <Noodles steam={false} {...props} />;
  if (/salad|sprout|bowl|custard/.test(n)) return <Salad {...props} />;
  if (/fish|prawn|crab|seafood/.test(n)) return <Fish {...props} />;
  if (/thali|upma/.test(n)) return <Thali {...props} />;
  if (/pav|dabeli|burger|sandwich/.test(n)) return <Pav {...props} />;
  if (/paratha|bhature|roti|naan|kulcha|roll|chikki/.test(n)) return <Flatbread {...props} />;
  if (/brownie|cake|chocolate/.test(n)) return <Brownie {...props} />;
  if (/biryani|pulao|rice|khichdi|handi/.test(n)) return <Handi steam={false} {...props} />;
  if (/dosa|uttapam|idli|vada|appam/.test(n)) return <Dosa {...props} />;
  if (/chai|tea|coffee|lassi|shake|juice|soda|drink/.test(n)) return <Chai steam={false} {...props} />;
  if (/samosa|pakora|puri|chaat|bhel|tikki|kachori|momo/.test(n)) return <Samosa {...props} />;
  if (/jamun|rasmalai|kheer|halwa|kulfi|ice cream|dessert|sweet|payasam|jalebi/.test(n)) return <Jamun {...props} />;
  return <Curry steam={false} {...props} />;
}

/** A one-shot burst of spice confetti, played when an order is placed. */
export function SpiceBurst() {
  const bits = [
    { dx: -46, dy: -30, r: -40, c: INK.chilli, s: "chilli" },
    { dx: -20, dy: -48, r: 30, c: INK.leaf, s: "leaf" },
    { dx: 18, dy: -50, r: -20, c: INK.turmeric, s: "dot" },
    { dx: 46, dy: -26, r: 60, c: INK.leaf, s: "leaf" },
    { dx: 50, dy: 8, r: -70, c: INK.chilli, s: "chilli" },
    { dx: -52, dy: 6, r: 80, c: INK.turmeric, s: "dot" },
    { dx: -30, dy: 34, r: -30, c: INK.leaf, s: "leaf" },
    { dx: 30, dy: 36, r: 45, c: INK.turmeric, s: "dot" },
  ];
  return (
    <span className="spice-burst" aria-hidden>
      {bits.map((b, i) => (
        <i
          key={i}
          className={b.s}
          style={{ "--dx": `${b.dx}px`, "--dy": `${b.dy}px`, "--r": `${b.r}deg`, "--c": b.c, "--i": i } as CSSProperties}
        />
      ))}
    </span>
  );
}
