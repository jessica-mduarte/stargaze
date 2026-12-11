import { readdirSync, type Dirent } from 'node:fs';
import { join } from 'node:path';
import { OPENSPEC_DIR } from './root.js';
import type { ReaderWarning } from './warnings.js';

export interface ChangeLocation {
  /** Folder name: unique among active changes, and among archived ones. */
  id: string;
  /** Change name: the folder name, without the archive date prefix. */
  name: string;
  archived: boolean;
  /** Archive date (`YYYY-MM-DD`) taken from the folder name, or null when it has none. */
  archivedOn: string | null;
  /** Absolute path of the change folder. */
  dir: string;
  /** Path relative to the project root, with forward slashes. */
  path: string;
}

export interface DiscoveredChanges {
  active: ChangeLocation[];
  archived: ChangeLocation[];
  warnings: ReaderWarning[];
}

const CHANGES_PATH = `${OPENSPEC_DIR}/changes`;
const ARCHIVE_PATH = `${CHANGES_PATH}/archive`;
const ARCHIVE_NAME = /^(\d{4})-(\d{2})-(\d{2})-(.+)$/;

/** Splits `2026-11-02-add-signup` into its date and name; a folder without a valid date keeps its name. */
export function parseArchiveFolderName(folder: string): {
  name: string;
  archivedOn: string | null;
} {
  const match = ARCHIVE_NAME.exec(folder);
  if (!match) return { name: folder, archivedOn: null };
  const [, year, month, day, name] = match as unknown as [string, string, string, string, string];
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  const valid =
    date.getUTCFullYear() === Number(year) &&
    date.getUTCMonth() === Number(month) - 1 &&
    date.getUTCDate() === Number(day);
  return valid
    ? { name, archivedOn: `${year}-${month}-${day}` }
    : { name: folder, archivedOn: null };
}

/**
 * Lists changes the way `openspec list` does: every folder directly under
 * `openspec/changes/` except `archive` is active, and every folder under
 * `openspec/changes/archive/` that does not start with a dot is archived.
 */
export function discoverChanges(root: string): DiscoveredChanges {
  const warnings: ReaderWarning[] = [];
  const changesDir = join(root, OPENSPEC_DIR, 'changes');

  const active = listFolders(changesDir, CHANGES_PATH, warnings)
    .filter((folder) => folder !== 'archive')
    .map((folder) => location(folder, folder, false, null, changesDir, CHANGES_PATH));

  const archiveDir = join(changesDir, 'archive');
  const archived = listFolders(archiveDir, ARCHIVE_PATH, warnings)
    .filter((folder) => !folder.startsWith('.'))
    .map((folder) => {
      const { name, archivedOn } = parseArchiveFolderName(folder);
      return location(folder, name, true, archivedOn, archiveDir, ARCHIVE_PATH);
    });

  return { active, archived, warnings };
}

function location(
  id: string,
  name: string,
  archived: boolean,
  archivedOn: string | null,
  parentDir: string,
  parentPath: string,
): ChangeLocation {
  return { id, name, archived, archivedOn, dir: join(parentDir, id), path: `${parentPath}/${id}` };
}

/** Folder names in `dir`, sorted; a missing folder is simply empty. */
function listFolders(dir: string, path: string, warnings: ReaderWarning[]): string[] {
  let entries: Dirent[];
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code !== 'ENOENT') {
      warnings.push({ path, message: `Could not read folder: ${(error as Error).message}` });
    }
    return [];
  }
  return entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}
