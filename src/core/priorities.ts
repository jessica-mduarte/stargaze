import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { isMap, isScalar, isSeq, parseDocument, stringify, type Node } from 'yaml';
import { OPENSPEC_DIR } from './root.js';

/*
 * The work order: `openspec/.stargaze/priorities.yaml` holds the order of the active changes
 * and the changes each one depends on. A missing file means no order and no dependencies. A
 * file that cannot be read gives a problem instead: the dependencies are then unknown, so
 * implement waits, as it does for a dependency that names no change (add-work-order D5).
 */

export const PRIORITIES_FILE = `${OPENSPEC_DIR}/.stargaze/priorities.yaml`;

export interface Priorities {
  /** Names of active changes, first to work on first. */
  order: string[];
  /** For a change, the names of the changes it depends on. */
  dependsOn: Map<string, string[]>;
  /** Identifies the file's content, so a save can tell that it changed; empty without a file. */
  version: string;
  /** Why the file could not be used; `order` and `dependsOn` are then empty. */
  problem?: string;
}

const pathOf = (root: string) => join(root, ...PRIORITIES_FILE.split('/'));

/** Never throws for bad content. */
export function readPriorities(root: string): Priorities {
  let text: string;
  try {
    text = readFileSync(pathOf(root), 'utf8');
  } catch (error) {
    const missing = (error as NodeJS.ErrnoException).code === 'ENOENT';
    return {
      order: [],
      dependsOn: new Map(),
      version: '',
      ...(missing
        ? {}
        : { problem: `${PRIORITIES_FILE} could not be read (${(error as Error).message})` }),
    };
  }
  return { version: createHash('sha1').update(text).digest('hex'), ...parse(text) };
}

function parse(text: string): Omit<Priorities, 'version'> {
  const invalid = (problem: string) => ({
    order: [],
    dependsOn: new Map<string, string[]>(),
    problem: `${PRIORITIES_FILE} ${problem}`,
  });
  const document = parseDocument(text);
  if (document.errors.length > 0) return invalid('is not valid YAML');
  const contents = document.contents;
  if (contents === null) return { order: [], dependsOn: new Map() };
  if (!isMap(contents)) return invalid('must have "order" and "dependsOn"');

  const order = names(contents.get('order', true));
  if (!order) return invalid('must give "order" as a list of change names');
  const dependsOn = new Map<string, string[]>();
  const declared = contents.get('dependsOn', true);
  if (!isEmpty(declared)) {
    if (!isMap(declared)) return invalid('must map change names to lists under "dependsOn"');
    for (const { key, value } of declared.items) {
      const change = isScalar(key) ? String(key.value) : '';
      const list = names(value);
      if (!list) return invalid(`must give what "${change}" depends on as a list of change names`);
      if (list.length > 0) dependsOn.set(change, list);
    }
  }
  return { order, dependsOn };
}

const isEmpty = (node: unknown) =>
  node === undefined || node === null || (isScalar(node) && node.value === null);

/** A list of names without duplicates; empty when absent, null when it is something else. */
function names(node: unknown): string[] | null {
  if (isEmpty(node)) return [];
  if (!isSeq<Node>(node)) return null;
  const list: string[] = [];
  for (const item of node.items) {
    if (!isScalar(item) || typeof item.value !== 'string' || !item.value.trim()) return null;
    const name = item.value.trim();
    if (!list.includes(name)) list.push(name);
  }
  return list;
}

/** Writes the whole file. */
export function writePriorities(
  root: string,
  { order, dependsOn }: Pick<Priorities, 'order' | 'dependsOn'>,
): void {
  const path = pathOf(root);
  mkdirSync(dirname(path), { recursive: true });
  const declared = [...dependsOn].filter(([, list]) => list.length > 0);
  writeFileSync(
    path,
    '# The order of the active changes, and the changes each one depends on: Implement waits\n' +
      '# until they are archived. Written by Stargaze.\n' +
      stringify({ order, dependsOn: Object.fromEntries(declared) }),
  );
}

/** The active changes in priority order: those in the file first, the others as given. */
export function orderChanges(active: readonly string[], order: readonly string[]): string[] {
  const listed = order.filter((name) => active.includes(name));
  return [...listed, ...active.filter((name) => !listed.includes(name))];
}

/** `active`: exists and is not archived yet. `unknown`: no change has this name. */
export type DependencyState = 'archived' | 'active' | 'unknown';

export interface Dependency {
  name: string;
  state: DependencyState;
}

interface Names {
  changes: readonly { name: string }[];
  archived: readonly { name: string }[];
}

/** Each dependency with its state. Only an archived one is satisfied. */
export function resolveDependencies(dependencies: readonly string[], project: Names): Dependency[] {
  const has = (list: Names['changes'], name: string) => list.some((change) => change.name === name);
  return dependencies.map((name) => ({
    name,
    state: has(project.changes, name)
      ? 'active'
      : has(project.archived, name)
        ? 'archived'
        : 'unknown',
  }));
}
