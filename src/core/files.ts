import { readdirSync, realpathSync, statSync } from 'node:fs';
import { extname, join, sep } from 'node:path';

/** File types the dashboard lists and its document viewer serves. */
export const DOCUMENT_EXTENSIONS = new Set(['.md', '.yaml', '.yml', '.json']);

/**
 * Every document file in a change folder, relative to it with `/` separators and sorted,
 * so files outside the schema's artifacts (notes, or everything when the schema is
 * unknown) can still be opened. As in spec discovery, names starting with a dot (such as
 * `.openspec.yaml`) are skipped and links that lead outside the folder are ignored.
 */
export function listChangeFiles(changeDir: string): string[] {
  let realRoot: string;
  try {
    realRoot = realpathSync(changeDir);
  } catch {
    return [];
  }
  const found: string[] = [];
  const walk = (dir: string, prefix: string) => {
    let names: string[];
    try {
      names = readdirSync(dir);
    } catch {
      return;
    }
    for (const name of names) {
      if (name.startsWith('.')) continue;
      const path = join(dir, name);
      const stats = statSync(path, { throwIfNoEntry: false });
      if (!stats || !isInside(path, realRoot)) continue;
      if (stats.isDirectory()) walk(path, `${prefix}${name}/`);
      else if (stats.isFile() && DOCUMENT_EXTENSIONS.has(extname(name).toLowerCase())) {
        found.push(`${prefix}${name}`);
      }
    }
  };
  walk(changeDir, '');
  return found.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

function isInside(path: string, realRoot: string): boolean {
  try {
    const real = realpathSync(path);
    return real === realRoot || real.startsWith(realRoot + sep);
  } catch {
    return false;
  }
}
