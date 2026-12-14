import { discoverChanges } from '../core/changes.js';
import { loadProjectConfig } from '../core/config.js';
import { readChange, type ChangeModel, type ReadOptions } from '../core/project.js';
import { findOpenSpecRoot } from '../core/root.js';

/**
 * Finds an active change for an agent command, from the folder the command runs in.
 * Returns an error message (without the `stargaze:` prefix) when there is none; for an
 * archived change, `archivedNote` says why the command does not apply.
 */
export function findActiveChange(
  cwd: string,
  name: string,
  options: ReadOptions,
  archivedNote: string,
): { root: string; change: ChangeModel } | string {
  const root = findOpenSpecRoot(cwd);
  if (!root) return 'no OpenSpec project found here (no openspec/ folder at or above this folder).';
  const discovered = discoverChanges(root);
  const location = discovered.active.find((change) => change.id === name);
  if (!location) {
    if (discovered.archived.some((change) => change.id === name || change.name === name)) {
      return `change "${name}" is archived; ${archivedNote}`;
    }
    return `no active change named "${name}".`;
  }
  const change = readChange(location, root, loadProjectConfig(root).config.schema, options);
  return { root, change };
}
