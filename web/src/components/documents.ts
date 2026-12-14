import type { Change } from '../api/types';

/*
 * A change's documents and the routes of the document page, shared by the change page
 * and the document page.
 */

export interface DocumentEntry {
  label: string;
  /** Path relative to the project root, as `/api/documents` takes it. */
  path: string;
  /** A file no artifact or delta spec accounts for (notes, or any file of an unknown schema). */
  other?: true;
}

/** Route prefix of a change's documents: `/changes/<id>/docs` or `/history/<id>/docs`. */
export function docsBase(id: string, archived: boolean): string {
  return `${archived ? '/history' : '/changes'}/${encodeURIComponent(id)}/docs`;
}

/** Link to the document page for a file given relative to the project root. */
export function docHref(base: string, change: Pick<Change, 'path'>, projectPath: string): string {
  const prefix = `${change.path}/`;
  const inChange = projectPath.startsWith(prefix) ? projectPath.slice(prefix.length) : projectPath;
  return `${base}/${encodePath(inChange)}`;
}

/** Encodes each segment of a `/`-separated path for use in a route. */
export function encodePath(path: string): string {
  return path.split('/').map(encodeURIComponent).join('/');
}

/** Artifacts whose output is one plain file, as opposed to a glob pattern (the delta specs). */
function isSingleFile(generates: string): boolean {
  return !/[*?[\]{}]/.test(generates);
}

/**
 * The change's documents in schema order. A glob artifact (the delta specs) is replaced by
 * the files it matched; delta specs no artifact accounts for follow, then every other
 * document file of the change, marked `other`.
 */
export function documentList(change: Change): DocumentEntry[] {
  const deltas = change.deltas.map((delta) => ({ label: `spec: ${delta.id}`, path: delta.path }));
  const documents: DocumentEntry[] = [];
  let deltasListed = false;
  for (const artifact of change.artifacts) {
    if (artifact.status !== 'done') continue;
    if (isSingleFile(artifact.generates)) {
      documents.push({ label: artifact.id, path: `${change.path}/${artifact.generates}` });
    } else if (!deltasListed) {
      documents.push(...deltas);
      deltasListed = true;
    }
  }
  if (!deltasListed) documents.push(...deltas);
  const listed = new Set(documents.map((document) => document.path));
  for (const file of change.files) {
    const path = `${change.path}/${file}`;
    if (!listed.has(path)) documents.push({ label: file, path, other: true });
  }
  return documents;
}

/**
 * Resolves a relative link found in a document at `fromDir` (a `/`-separated folder path)
 * to a path in the same tree, or null when it climbs above the tree's root.
 */
export function resolveRelative(fromDir: string, href: string): string | null {
  const target = href.split(/[?#]/)[0]!;
  if (target === '' || target.startsWith('/')) return null;
  const parts = fromDir === '' ? [] : fromDir.split('/');
  for (const segment of target.split('/')) {
    if (segment === '..') {
      if (parts.length === 0) return null;
      parts.pop();
    } else if (segment !== '.' && segment !== '') {
      parts.push(segment);
    }
  }
  return parts.join('/');
}
