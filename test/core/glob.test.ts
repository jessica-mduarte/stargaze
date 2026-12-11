import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import {
  anyFileMatches,
  globToRegExp,
  isGlobPattern,
  isSupportedPattern,
} from '../../src/core/glob.js';

const temps: string[] = [];
function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'stargaze-glob-'));
  temps.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function withFiles(...paths: string[]): string {
  const dir = tempDir();
  for (const path of paths) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), 'x');
  }
  return dir;
}

describe('globToRegExp', () => {
  const specs = globToRegExp('specs/**/*.md');

  test.each(['specs/user-auth/spec.md', 'specs/identity/sessions/spec.md', 'specs/spec.md'])(
    'specs/**/*.md matches %s',
    (path) => expect(specs.test(path)).toBe(true),
  );

  test.each([
    'specs/user-auth/spec.txt',
    'specs/.hidden/spec.md',
    'specs/user-auth/.spec.md',
    'other/spec.md',
    'specs',
  ])('specs/**/*.md does not match %s', (path) => expect(specs.test(path)).toBe(false));

  test('? matches exactly one character', () => {
    expect(globToRegExp('notes-?.md').test('notes-1.md')).toBe(true);
    expect(globToRegExp('notes-?.md').test('notes-12.md')).toBe(false);
  });

  test('regex characters in names are literal', () => {
    expect(globToRegExp('a+b.md').test('a+b.md')).toBe(true);
    expect(globToRegExp('a+b.md').test('aab.md')).toBe(false);
  });

  test('a trailing ** matches any file below', () => {
    expect(globToRegExp('docs/**').test('docs/a/b.md')).toBe(true);
  });
});

describe('pattern support', () => {
  test('detects globs', () => {
    expect(isGlobPattern('tasks.md')).toBe(false);
    expect(isGlobPattern('specs/**/*.md')).toBe(true);
  });
  test('braces, classes and extglobs are reported as unsupported', () => {
    expect(isSupportedPattern('specs/**/*.md')).toBe(true);
    for (const pattern of ['*.{md,txt}', 'spec[0-9].md', '!(draft).md', '@(a|b).md']) {
      expect(isSupportedPattern(pattern)).toBe(false);
    }
  });
});

describe('anyFileMatches', () => {
  test('a literal path must be an existing file', () => {
    const dir = withFiles('proposal.md');
    mkdirSync(join(dir, 'design.md'));
    expect(anyFileMatches(dir, 'proposal.md')).toBe(true);
    expect(anyFileMatches(dir, 'design.md')).toBe(false);
    expect(anyFileMatches(dir, 'tasks.md')).toBe(false);
  });

  test('a glob needs at least one matching file', () => {
    expect(anyFileMatches(withFiles('specs/a/spec.md'), 'specs/**/*.md')).toBe(true);
    expect(anyFileMatches(withFiles('specs/a/notes.txt'), 'specs/**/*.md')).toBe(false);
    expect(anyFileMatches(withFiles('proposal.md'), 'specs/**/*.md')).toBe(false);
  });

  test('an empty folder matching the pattern does not count', () => {
    const dir = tempDir();
    mkdirSync(join(dir, 'specs', 'a.md'), { recursive: true });
    expect(anyFileMatches(dir, 'specs/**/*.md')).toBe(false);
  });

  test('backslashes in a pattern work like slashes', () => {
    expect(anyFileMatches(withFiles('specs/a/spec.md'), 'specs\\**\\*.md')).toBe(true);
  });

  test('a link to a folder outside the change is not followed', () => {
    const outside = withFiles('spec.md');
    const change = tempDir();
    mkdirSync(join(change, 'specs'));
    try {
      symlinkSync(outside, join(change, 'specs', 'escape'), 'junction');
    } catch {
      return; // the platform does not allow creating the link; nothing to check
    }
    expect(anyFileMatches(change, 'specs/**/*.md')).toBe(false);
  });
});
