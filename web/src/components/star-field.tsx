/*
 * Decorative text stars in the side margins, outside the content column. Four-pointed
 * shapes first, plus small specks. They take the text color (dark in light mode, light in
 * dark mode), stay put while the page scrolls, and are hidden from assistive technology.
 * The layout comes from a fixed seed, so it is the same on every visit.
 */

const GLYPHS = ['✦', '✦', '✧', '✧', '⊹', '⊹', '✢', '+', '·', '·'];
const PER_SIDE = 18;

interface Star {
  glyph: string;
  /** Percent of the margin's width and of the window's height. */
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

function layout(seed: number): Star[] {
  const next = random(seed);
  return Array.from({ length: PER_SIDE }, (_, index) => {
    const glyph = GLYPHS[Math.floor(next() * GLYPHS.length)]!;
    const speck = glyph === '·' || glyph === '+';
    return {
      glyph,
      x: 10 + next() * 75,
      // One star per band of height, jittered, so they spread down the whole margin.
      y: ((index + 0.15 + next() * 0.7) / PER_SIDE) * 100,
      // Mostly small, a few large: squaring the random value skews it toward small.
      size: speck ? 8 + next() * 8 : 9 + next() ** 2 * 27,
      opacity: 0.3 + next() * 0.6,
    };
  });
}

const SIDES = [
  { side: 'left', stars: layout(7) },
  { side: 'right', stars: layout(42) },
] as const;

export function StarField() {
  return (
    <>
      {SIDES.map(({ side, stars }) => (
        <div
          key={side}
          aria-hidden="true"
          class="pointer-events-none fixed inset-y-0 hidden select-none overflow-hidden text-text xl:block"
          style={{ [side]: 0, width: 'calc((100vw - 64rem) / 2)' }}
        >
          {stars.map((star, index) => (
            <span
              key={index}
              class="absolute leading-none"
              style={{
                left: `${star.x}%`,
                top: `${star.y}%`,
                fontSize: `${star.size.toFixed(1)}px`,
                opacity: star.opacity.toFixed(2),
              }}
            >
              {star.glyph}
            </span>
          ))}
        </div>
      ))}
    </>
  );
}
