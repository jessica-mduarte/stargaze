import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';

/*
 * Checks every text and background pair the theme defines, in light and in dark mode, against
 * the WCAG ratios: 4.5:1 for text, 3:1 for borders, the focus ring, icons and bars.
 */

const CSS = readFileSync(
  join(import.meta.dirname, '..', 'web', 'src', 'theme', 'theme.css'),
  'utf8',
);

function block(start: string): string {
  const from = CSS.indexOf(start);
  if (from < 0) throw new Error(`theme.css has no ${start} block`);
  const open = CSS.indexOf('{', from);
  let depth = 0;
  for (let i = open; i < CSS.length; i++) {
    if (CSS[i] === '{') depth++;
    if (CSS[i] === '}' && --depth === 0) return CSS.slice(open + 1, i);
  }
  throw new Error(`theme.css block ${start} is not closed`);
}

function colors(body: string): Map<string, string> {
  const found = new Map<string, string>();
  for (const [, name = '', value = ''] of body.matchAll(/--color-([a-z0-9-]+):\s*([^;]+);/g)) {
    found.set(name, value.trim());
  }
  return found;
}

const LIGHT = colors(block('@theme'));
const DARK = new Map([...LIGHT, ...colors(block("[data-theme='dark']"))]);

function resolve(mode: Map<string, string>, name: string): string {
  let value = mode.get(name);
  for (let hops = 0; value?.startsWith('var('); hops++) {
    if (hops > 10) throw new Error(`--color-${name} refers to itself`);
    value = mode.get(value.slice('var(--color-'.length, -1));
  }
  if (!value || !/^#[0-9a-f]{6}$/i.test(value))
    throw new Error(`--color-${name} is not a hex color`);
  return value;
}

function luminance(hex: string): number {
  const channel = (i: number) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

function ratio(a: string, b: string): number {
  const [la, lb] = [luminance(a), luminance(b)];
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

const INKS = ['violet', 'blue', 'amber', 'green', 'cyan', 'orange', 'red', 'gray'].map(
  (hue) => `ink-${hue}`,
);
const BADGES = [...LIGHT.keys()].filter((name) => /^badge-/.test(name) && name !== 'badge-text');

// [foreground, background, minimum ratio]
const PAIRS: [string, string, number][] = [
  ...['text', 'text-muted', 'warning', 'error', ...INKS].flatMap(
    (fg): [string, string, number][] => [
      [fg, 'surface', 4.5],
      [fg, 'surface-muted', fg.startsWith('ink-') ? 3 : 4.5],
    ],
  ),
  ['accent-contrast', 'accent', 4.5],
  ['accent', 'surface-muted', 3],
  ['border', 'surface', 3],
  ['focus', 'surface', 3],
  // Passed marks on the phase track.
  ['done', 'surface', 3],
  ['done', 'surface-muted', 3],
  ['text', 'diff-added', 4.5],
  ['text', 'diff-removed', 4.5],
  ['text-muted', 'diff-added', 4.5],
  ['text-muted', 'diff-removed', 4.5],
  ...BADGES.map((fill): [string, string, number] => ['badge-text', fill, 4.5]),
];

describe.each([
  ['light', LIGHT],
  ['dark', DARK],
] as const)('%s mode', (_name, mode) => {
  test.each(PAIRS)('%s on %s is at least %s:1', (fg, bg, minimum) => {
    expect(ratio(resolve(mode, fg), resolve(mode, bg))).toBeGreaterThanOrEqual(minimum);
  });
});

test('every badge fill and ink is checked', () => {
  expect(BADGES).toHaveLength(8);
  expect(INKS.every((ink) => LIGHT.has(ink) && DARK.has(ink))).toBe(true);
});

test('whatever the keyboard reaches gets a visible ring in the focus color', () => {
  const rule = CSS.match(/:focus-visible\s*\{([^}]*)\}/)?.[1] ?? '';
  expect(rule).toMatch(/outline:\s*2px solid var\(--color-focus\)/);
  expect(CSS).not.toMatch(/outline:\s*(?:none|0)\b/);
});
