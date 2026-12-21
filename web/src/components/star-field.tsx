/*
 * Decorative text stars: in the side margins outside the content column, and in small
 * clusters in empty space beside headings. Four-pointed shapes first, plus small specks.
 * They take the text color (dark in light mode, light in dark mode), are hidden from
 * assistive technology and pointer events, and never cross the header. Layouts come from
 * fixed seeds, so they are the same on every visit.
 */

const GLYPHS = ['✦', '✦', '✧', '✧', '⊹', '⊹', '✢', '+', '·', '·'];
const PER_SIDE = 18;
/** Room kept free under the top of the window, so no margin star sits by the header. */
const HEADER_CLEARANCE = '4rem';

interface Star {
  glyph: string;
  /** Fractions (0–1) of the box's width and height. */
  x: number;
  y: number;
  size: number;
  opacity: number;
}

/** A small deterministic random generator (mulberry32). */
function random(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * `count` stars spread over a box: one per band along `spread` ('y' down the box, 'x'
 * across it), jittered. Sizes are mostly small with a few large ones, up to `maxSize` px.
 */
function layout(seed: number, count: number, spread: 'x' | 'y', maxSize: number): Star[] {
  const next = random(seed);
  return Array.from({ length: count }, (_, index) => {
    const glyph = GLYPHS[Math.floor(next() * GLYPHS.length)]!;
    const speck = glyph === '·' || glyph === '+';
    const band = (index + 0.15 + next() * 0.7) / count;
    const free = 0.1 + next() * 0.75;
    return {
      glyph,
      x: spread === 'y' ? free : band,
      y: spread === 'y' ? band : free,
      // Squaring the random value skews sizes toward small.
      size: speck ? 5 + next() * 5 : 6 + next() ** 2 * (maxSize - 6),
      opacity: 0.3 + next() * 0.6,
    };
  });
}

function Stars({ stars, top = '0px' }: { stars: Star[]; top?: string }) {
  return (
    <>
      {stars.map((star, index) => (
        <span
          key={index}
          class="absolute leading-none"
          style={{
            left: `${(star.x * 100).toFixed(1)}%`,
            // Kept inside the box: the star's own size is taken off the free height.
            top: `calc(${top} + (100% - ${top} - ${star.size.toFixed(1)}px) * ${star.y.toFixed(3)})`,
            fontSize: `${star.size.toFixed(1)}px`,
            opacity: star.opacity.toFixed(2),
          }}
        >
          {star.glyph}
        </span>
      ))}
    </>
  );
}

const SIDES = [
  { side: 'left', stars: layout(7, PER_SIDE, 'y', 22) },
  { side: 'right', stars: layout(42, PER_SIDE, 'y', 22) },
] as const;

/** Stars in both side margins, when the window is wide enough to have them. */
export function StarField() {
  return (
    <>
      {SIDES.map(({ side, stars }) => (
        <div
          key={side}
          aria-hidden="true"
          class="pointer-events-none fixed inset-y-0 hidden select-none overflow-hidden text-text min-[1120px]:block"
          style={{ [side]: 0, width: 'calc((100vw - 64rem) / 2)' }}
        >
          <Stars stars={stars} top={HEADER_CLEARANCE} />
        </div>
      ))}
    </>
  );
}

/**
 * A few small stars in the empty right part of a heading's line and the gap above it.
 * Put it inside a `relative` element that holds the heading; it covers the right half of
 * that element (or the part given by `place`) plus the 20 px above it (inside the page's own
 * spacing, below the header).
 */
export function StarCluster({
  seed,
  count = 7,
  place = 'right-0 w-1/2',
}: {
  seed: number;
  count?: number;
  /** Where across the line the cluster sits, when the right half is not empty. */
  place?: string;
}) {
  const stars = layout(seed, count, 'x', 12);
  return (
    <div
      aria-hidden="true"
      class={`pointer-events-none absolute bottom-0 -top-5 select-none text-text ${place}`}
    >
      <Stars stars={stars} />
    </div>
  );
}
