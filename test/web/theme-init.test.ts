// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { COLOR_MODE_KEY } from '../../web/src/components/color-mode.js';

/* theme-init.js picks the color mode before the app loads, so the page never flashes. */

const WEB = join(import.meta.dirname, '..', '..', 'web');

function fakeSystem(dark: boolean) {
  vi.stubGlobal('matchMedia', () => ({ matches: dark }));
}

beforeEach(() => localStorage.clear());

const INIT = readFileSync(join(WEB, 'public', 'theme-init.js'), 'utf8');

function runInit() {
  document.documentElement.removeAttribute('data-theme');
  new Function(INIT)();
  return document.documentElement.getAttribute('data-theme');
}

describe('before the app loads', () => {
  afterEach(() => vi.unstubAllGlobals());

  test('with no choice, the system setting decides', () => {
    fakeSystem(true);
    expect(runInit()).toBe('dark');
    fakeSystem(false);
    expect(runInit()).toBe('light');
  });

  test('a remembered choice wins over the system setting', () => {
    fakeSystem(false);
    localStorage.setItem(COLOR_MODE_KEY, 'dark');
    expect(runInit()).toBe('dark');
    fakeSystem(true);
    localStorage.setItem(COLOR_MODE_KEY, 'light');
    expect(runInit()).toBe('light');
  });

  test('blocked storage falls back to the system setting', () => {
    fakeSystem(true);
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(runInit()).toBe('dark');
    vi.restoreAllMocks();
  });

  test('the page runs it in <head>, before the app script, so it never flashes', () => {
    const html = readFileSync(join(WEB, 'index.html'), 'utf8');
    const init = html.indexOf('<script src="/theme-init.js"></script>');
    expect(init).toBeGreaterThan(-1);
    expect(init).toBeLessThan(html.indexOf('</head>'));
    expect(init).toBeLessThan(html.indexOf('type="module"'));
  });
});
