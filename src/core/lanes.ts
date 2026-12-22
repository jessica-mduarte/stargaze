import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { isMap, isSeq, parseDocument, stringify } from 'yaml';
import { type AgentId, isAgentId } from '../stargaze/agents.js';
import { isModelId } from '../stargaze/models.js';
import { OPENSPEC_DIR } from './root.js';

/*
 * The agent lanes: `openspec/.stargaze/lanes.yaml` lists each lane's id, agent
 * and, when one was chosen, model (add-agent-lanes D1, add-lane-models D6). Without the file the project has one lane, whose agent and
 * model are chosen in the browser. A file that cannot be used gives a problem and that same one lane.
 */

export const LANES_FILE = `${OPENSPEC_DIR}/.stargaze/lanes.yaml`;

export interface Lane {
  id: string;
  /** Null for the only lane of a project without a lanes file: the browser remembers it. */
  agent: AgentId | null;
  /** Absent for the agent's default. */
  model?: string;
}

/** A lane as the file has it. */
export type SavedLane = Lane & { agent: AgentId };

export type Lanes =
  /** The lanes come from the file. */
  | { defined: true; lanes: SavedLane[] }
  /** The default lane; `problem` says why the file could not be used. */
  | { defined: false; lanes: [Lane]; problem?: string };

export const DEFAULT_LANE: Lane = { id: 'lane-1', agent: null };

const pathOf = (root: string) => join(root, ...LANES_FILE.split('/'));

/** Never throws for bad content. */
export function readLanes(root: string): Lanes {
  const unusable = (problem: string): Lanes => ({
    defined: false,
    lanes: [DEFAULT_LANE],
    problem: `${LANES_FILE} ${problem}`,
  });
  let text: string;
  try {
    text = readFileSync(pathOf(root), 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return { defined: false, lanes: [DEFAULT_LANE] };
    }
    return unusable(`could not be read (${(error as Error).message})`);
  }
  const document = parseDocument(text);
  if (document.errors.length > 0) return unusable('is not valid YAML');
  const list = isMap(document.contents) ? document.contents.get('lanes', true) : undefined;
  if (!isSeq(list) || list.items.length === 0) return unusable('must list at least one lane');

  const lanes: SavedLane[] = [];
  for (const item of list.toJSON() as unknown[]) {
    const { id, agent, model } = (item ?? {}) as Record<string, unknown>;
    if (typeof id !== 'string' || !/^[a-z0-9][a-z0-9-]*$/.test(id)) {
      return unusable('must give each lane an id of lowercase letters, digits and dashes');
    }
    if (lanes.some((lane) => lane.id === id)) return unusable(`has two lanes named "${id}"`);
    if (!isAgentId(agent)) return unusable(`names an unknown agent for "${id}"`);
    if (model !== undefined && !isModelId(model)) {
      return unusable(`has a model for "${id}" that is not a name`);
    }
    lanes.push({ id, agent, ...(model !== undefined ? { model } : {}) });
  }
  return { defined: true, lanes };
}

/** Writes the whole file. */
export function writeLanes(root: string, lanes: readonly SavedLane[]): void {
  const path = pathOf(root);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(
    path,
    '# The agent lanes: each one runs its own session of its agent. Written by Stargaze.\n' +
      stringify({
        lanes: lanes.map(({ id, agent, model }) => ({ id, agent, ...(model ? { model } : {}) })),
      }),
  );
}

/** The id for one more lane: `lane-<n>`, above every number in use. */
export function nextLaneId(ids: readonly string[]): string {
  const numbers = ids.map((id) => Number(/^lane-(\d+)$/.exec(id)?.[1] ?? 0));
  return `lane-${Math.max(0, ...numbers) + 1}`;
}
