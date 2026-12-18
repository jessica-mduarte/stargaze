import { describe, expect, test } from 'vitest';
import { findColorViolations, isThemeFile } from '../scripts/color-rules.ts';

describe('findColorViolations', () => {
  test.each([
    ['<p class="bg-blue-500">', 'bg-blue-500'],
    ['<p class="text-white">', 'text-white'],
    ['<p class="border-t-red-200">', 'border-t-red-200'],
    ['color: #3b82f6;', '#3b82f6'],
    ['color: #fff;', '#fff'],
    ['color: rgb(0 0 0 / 0.5);', 'rgb('],
    ['color: oklch(70% 0.1 200);', 'oklch('],
    ['<span class="bg-badge-amber text-badge-text">In progress</span>', 'bg-badge-amber'],
    ['<span class="text-ink-red">', 'text-ink-red'],
    ['<svg viewBox="0 0 24 24"><path d="M5 12h14" /></svg>', '<svg'],
  ])('flags %s', (source, match) => {
    expect(findColorViolations(source).map((v) => v.match)).toContain(match);
  });

  test.each([
    '<main class="p-6 bg-surface text-text-muted border-border">',
    '<h1 class="text-2xl font-semibold">',
    "document.getElementById('app')",
    '<a href="#/changes/add-login">',
    'background-color: var(--color-surface);',
  ])('allows %s', (source) => {
    expect(findColorViolations(source)).toEqual([]);
  });

  test('the logo may draw its own SVG, nothing else may', () => {
    const svg = '<svg viewBox="0 0 24 24" />';
    expect(findColorViolations(svg, 'web/src/components/logo.tsx')).toEqual([]);
    expect(findColorViolations(svg, 'web/src/pages/home.tsx')).toHaveLength(1);
  });

  test('reports the line number', () => {
    expect(findColorViolations('ok\n  color: #000000;')).toEqual([
      { line: 2, match: '#000000', reason: 'hex color' },
    ]);
  });
});

test('only files under web/src/theme/ may define colors', () => {
  expect(isThemeFile('web/src/theme/theme.css')).toBe(true);
  expect(isThemeFile('web\\src\\theme\\theme.css')).toBe(true);
  expect(isThemeFile('web/src/app.tsx')).toBe(false);
});
