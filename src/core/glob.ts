import { readdirSync, realpathSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

/**
 * A small glob matcher for artifact output paths such as `specs/**\/*.md`.
 *
 * Supports `*` (any characters in one folder name), `?` (one character) and `**`
 * (zero or more folders), with the same rules OpenSpec's matcher uses for them:
 * names starting with a dot are only matched by a pattern segment that starts with
 * a dot, and matches never leave the change folder. Braces, character classes and
 * extglobs are not supported; `isSupportedPattern` reports them so callers can warn.
 */

const UNSUPPORTED = /[[\]{}]|[!*+?@]\(/;

export function isGlobPattern(pattern: string): boolean {
  return /[*?[{]/.test(pattern) || /[!*+?@]\(/.test(pattern);
}

export function isSupportedPattern(pattern: string): boolean {
  return !UNSUPPORTED.test(pattern);
}

/** Compiles a supported pattern into a regular expression over `/`-separated relative paths. */
export function globToRegExp(pattern: string): RegExp {
  const segments = normalize(pattern).split('/');
  let source = '';
  segments.forEach((segment, index) => {
    const last = index === segments.length - 1;
    if (segment === '**') {
      source += last ? '(?:(?!\\.)[^/]+/)*(?!\\.)[^/]+' : '(?:(?!\\.)[^/]+/)*';
      return;
    }
    const dotGuard = segment.startsWith('.') ? '' : '(?!\\.)';
    const body = segment
      .replace(/[.+^${}()|[\]\\]/g, '\\$&')
      .replace(/\*/g, '[^/]*')
      .replace(/\?/g, '[^/]');
    source += dotGuard + body + (last ? '' : '/');
  });
  return new RegExp(`^${source}$`);
}

/** True when at least one file inside `baseDir` matches `pattern` (a literal path or a glob). */
export function anyFileMatches(baseDir: string, pattern: string): boolean {
  return findMatchingFiles(baseDir, pattern, 1).length > 0;
}

/**
 * Files inside `baseDir` that match `pattern` (a literal path or a glob), as sorted
 * `/`-separated paths relative to `baseDir`. Stops after `limit` matches.
 */
export function findMatchingFiles(baseDir: string, pattern: string, limit = Infinity): string[] {
  const normalized = normalize(pattern);
  if (!isGlobPattern(normalized)) {
    const isFile = statSync(join(baseDir, normalized), { throwIfNoEntry: false })?.isFile();
    return isFile ? [normalized] : [];
  }

  let realBase: string;
  try {
    realBase = realpathSync(baseDir);
  } catch {
    return [];
  }
  const staticPrefix = normalized
    .split('/')
    .slice(0, -1)
    .filter((segment, index, all) => !all.slice(0, index + 1).some(isGlobPattern));
  const found: string[] = [];
  walk(join(baseDir, ...staticPrefix), {
    realBase,
    baseDir,
    regex: globToRegExp(normalized),
    seen: new Set(),
    found,
    limit,
  });
  return found;
}

interface WalkState {
  realBase: string;
  baseDir: string;
  regex: RegExp;
  seen: Set<string>;
  found: string[];
  limit: number;
}

function walk(dir: string, state: WalkState): void {
  let real: string;
  try {
    real = realpathSync(dir);
  } catch {
    return;
  }
  // Symbolic links are followed only while they stay inside the change folder.
  if (real !== state.realBase && !real.startsWith(state.realBase + sep)) return;
  if (state.seen.has(real)) return;
  state.seen.add(real);

  let names: string[];
  try {
    names = readdirSync(dir);
  } catch {
    return;
  }
  for (const name of names.sort()) {
    if (state.found.length >= state.limit) return;
    const path = join(dir, name);
    const stats = statSync(path, { throwIfNoEntry: false });
    if (!stats) continue;
    if (stats.isDirectory()) {
      walk(path, state);
    } else if (stats.isFile()) {
      const relativePath = relative(state.baseDir, path).split(sep).join('/');
      if (state.regex.test(relativePath) && isInside(path, state.realBase)) {
        state.found.push(relativePath);
      }
    }
  }
}

function isInside(path: string, realBase: string): boolean {
  try {
    const real = realpathSync(path);
    return real === realBase || real.startsWith(realBase + sep);
  } catch {
    return false;
  }
}

function normalize(pattern: string): string {
  return pattern
    .replaceAll('\\', '/')
    .replace(/\/{2,}/g, '/')
    .replace(/^\.\//, '');
}
