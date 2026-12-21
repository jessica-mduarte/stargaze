/*
 * Decorative text stars: in the side margins outside the content column (never over it:
 * decided 2026-12-21), and in small
 * clusters in empty space beside headings: five-pointed stars, like the one in the logo's
 * pupil, plus small specks (decided 2026-12-21).
 * They take the text color (dark in light mode, light in dark mode), are hidden from
 * assistive technology and pointer events, and never cross the header. Layouts come from
 * fixed seeds, so they are the same on every visit.
 */

const GLYPHS = ['★', '★', '★', '☆', '☆', '+', '+', '·', '·', '·'];
const PER_SIDE = 30;
/** Room kept free at the top of each margin, below the header. */
const TOP_CLEARANCE = '1rem';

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
      opacity: 0.55 + next() * 0.45,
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
            // Kept inside the box: the star's own size is taken off the free width and height.
            left: `calc((100% - ${star.size.toFixed(1)}px) * ${star.x.toFixed(3)})`,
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
  { side: 'left', stars: layout(7, PER_SIDE, 'y', 30) },
  { side: 'right', stars: layout(42, PER_SIDE, 'y', 30) },
] as const;

/*
 * The margins are measured from <main>, a size container (`@container`) whose content box
 * holds the 72rem column centered, inside 1.5rem of padding. Each margin box ends 1rem
 * before the column and starts at the edge of <main>, so it fits whether or not the session
 * panel takes part of the window; stars are clipped at its edges, so none reaches the
 * content. The box runs the column's full height and its stars stay in view while scrolling
 * (sticky below the 3.5rem header).
 */
const MARGIN_WIDTH = 'calc((100cqw - 72rem) / 2 + 0.5rem)';

/**
 * Stars in both side margins, when <main> is wide enough to have them. Put it inside the
 * `relative` content column.
 */
export function StarField() {
  return (
    <>
      {SIDES.map(({ side, stars }) => (
        <div
          key={side}
          aria-hidden="true"
          class="pointer-events-none absolute inset-y-0 hidden select-none overflow-clip text-text @min-[75rem]:block"
          style={{
            [side === 'left' ? 'right' : 'left']: 'calc(100% + 1rem)',
            width: MARGIN_WIDTH,
          }}
        >
          <div class="sticky top-14 h-[calc(100vh-3.5rem)]">
            <Stars stars={stars} top={TOP_CLEARANCE} />
          </div>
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
  count = 10,
  place = 'right-0 w-1/2',
}: {
  seed: number;
  count?: number;
  /** Where across the line the cluster sits, when the right half is not empty. */
  place?: string;
}) {
  const stars = layout(seed, count, 'x', 16);
  return (
    <div
      aria-hidden="true"
      class={`pointer-events-none absolute bottom-0 -top-5 select-none text-text ${place}`}
    >
      <Stars stars={stars} />
    </div>
  );
}
