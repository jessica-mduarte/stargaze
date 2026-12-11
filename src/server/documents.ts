import { readFileSync, realpathSync, statSync } from 'node:fs';
import { extname, join, relative, sep } from 'node:path';
import { CONFIG_FILE_NAMES, OPENSPEC_DIR } from '../core/root.js';
import { HttpError } from './router.js';

export interface DocumentFile {
  /** Path relative to the project root, with `/` separators. */
  path: string;
  content: string;
  /** Modification time (ISO 8601). */
  modified: string;
}

/** File types the viewer serves. */
export const DOCUMENT_EXTENSIONS = new Set(['.md', '.yaml', '.yml', '.json']);

/** Folders inside `openspec/` whose files can be served (plus the config file itself). */
const DOCUMENT_FOLDERS = ['changes', 'specs'];

const NOT_FOUND = 'Document not found';

/**
 * Reads a planning document. `requested` is a path relative to the project root, such as
 * `openspec/changes/add-login/design.md`. It is served only when:
 * - it is a plain relative path (no `..`, no drive letter, no leading slash, no NUL);
 * - its extension is `.md`, `.yaml`, `.yml` or `.json`;
 * - its real location, after following links, is a file in `openspec/changes/`,
 *   `openspec/specs/`, or is `openspec/config.yaml` / `config.yml`.
 * Every refusal for a well-formed path answers 404, so the response never tells
 * whether a file outside the allowed folders exists.
 */
export function readDocument(root: string, requested: string): DocumentFile {
  const normalized = requested.replaceAll('\\', '/');
  if (
    normalized === '' ||
    normalized.includes('\0') ||
    normalized.startsWith('/') ||
    /^[A-Za-z]:/.test(normalized) ||
    normalized.split('/').some((segment) => segment === '..')
  ) {
    throw new HttpError(400, 'Document path must be relative to the project and stay inside it');
  }
  if (!DOCUMENT_EXTENSIONS.has(extname(normalized).toLowerCase())) {
    throw new HttpError(404, NOT_FOUND);
  }

  let real: string;
  let realOpenspec: string;
  try {
    real = realpathSync(join(root, normalized));
    realOpenspec = realpathSync(join(root, OPENSPEC_DIR));
  } catch {
    throw new HttpError(404, NOT_FOUND);
  }
  if (!isAllowed(real, realOpenspec)) throw new HttpError(404, NOT_FOUND);

  const stats = statSync(real, { throwIfNoEntry: false });
  if (!stats?.isFile()) throw new HttpError(404, NOT_FOUND);
  return {
    path: relative(root, join(root, normalized)).split(sep).join('/'),
    content: readFileSync(real, 'utf8'),
    modified: stats.mtime.toISOString(),
  };
}

/** Checks the real (link-resolved) location, so a link cannot lead out of the allowed set. */
function isAllowed(real: string, realOpenspec: string): boolean {
  if (!DOCUMENT_EXTENSIONS.has(extname(real).toLowerCase())) return false;
  const inside = relative(realOpenspec, real).split(sep);
  if (inside[0] === '..' || inside[0] === '' || /^[A-Za-z]:/.test(inside[0] ?? '')) return false;
  if (inside.length === 1) return (CONFIG_FILE_NAMES as readonly string[]).includes(inside[0]!);
  return DOCUMENT_FOLDERS.includes(inside[0]!);
}
