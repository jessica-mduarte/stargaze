import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { Document, isMap, parseDocument } from 'yaml';
import { OPENSPEC_DIR } from '../core/root.js';
import { type AgentId, isAgentId } from './agents.js';
import { isModelId } from './models.js';
import type { RequestKind } from './requests.js';

/*
 * The project's default models by type of work (add-request-models D1):
 * `openspec/.stargaze/models.yaml` maps `planning` and `coding` to an agent and one of its
 * models. A missing key means any free lane. A file that cannot be used gives a problem and no
 * defaults, and is never written over.
 */

export const MODELS_FILE = `${OPENSPEC_DIR}/.stargaze/models.yaml`;

/** An agent and one of its models; the agent's default without a model. */
export interface ModelChoice {
  agent: AgentId;
  model?: string;
}

/** The types of work, by the file's keys. */
export const WORK_TYPES = ['planning', 'coding'] as const;
export type WorkType = (typeof WORK_TYPES)[number];

const WORK_OF: Partial<Record<RequestKind, WorkType>> = {
  propose: 'planning',
  revise: 'planning',
  implement: 'coding',
};

/** What `GET /api/models/defaults` sends. */
export interface ModelDefaults extends Partial<Record<WorkType, ModelChoice>> {
  /** Why the file could not be used; no default applies then. */
  problem?: string;
}

/**
 * Whether both are the same agent with the same chosen model. The agent's default matches only
 * itself: which model it stands for is the agent's own setting (D3).
 */
export function sameChoice(
  a: { agent?: AgentId | null; model?: string | null },
  b: ModelChoice,
): boolean {
  return a.agent === b.agent && (a.model ?? null) === (b.model ?? null);
}

/** The value as a choice, or null when it is not one. */
export function asModelChoice(value: unknown): ModelChoice | null {
  if (typeof value !== 'object' || value === null) return null;
  const { agent, model } = value as Record<string, unknown>;
  if (!isAgentId(agent)) return null;
  if (model === undefined || model === null) return { agent };
  return isModelId(model) ? { agent, model } : null;
}

const pathOf = (root: string) => join(root, ...MODELS_FILE.split('/'));

function read(root: string): { document: Document; defaults: ModelDefaults } {
  const unusable = (problem: string) => ({
    document: new Document({}),
    defaults: { problem: `${MODELS_FILE} ${problem}` },
  });
  let text: string;
  try {
    text = readFileSync(pathOf(root), 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      return unusable(`could not be read (${(error as Error).message})`);
    }
    const document = new Document({});
    document.commentBefore =
      ' The default models: "planning" writes the specs, "coding" writes the code.\n' +
      ' Without one, requests go to any free lane. Written by Stargaze.';
    return { document, defaults: {} };
  }
  const document = parseDocument(text) as unknown as Document;
  if (document.errors.length > 0) return unusable('is not valid YAML');
  if (document.contents === null) document.contents = document.createNode({}) as never;
  if (!isMap(document.contents)) return unusable('must map "planning" and "coding" to a model');
  const values = document.toJS() as Record<string, unknown>;
  const defaults: ModelDefaults = {};
  for (const type of WORK_TYPES) {
    if (values[type] === undefined || values[type] === null) continue;
    const choice = asModelChoice(values[type]);
    if (!choice) return unusable(`must give "${type}" a known agent and, if any, a model name`);
    defaults[type] = choice;
  }
  return { document, defaults };
}

/** The project's defaults. Never throws for bad content. */
export function readModelDefaults(root: string): ModelDefaults {
  return read(root).defaults;
}

/** The default model for a request of this kind; undefined for any free lane. */
export function defaultModel(root: string, kind: RequestKind): ModelChoice | undefined {
  const type = WORK_OF[kind];
  return type && readModelDefaults(root)[type];
}

/**
 * Sets the given defaults, or clears those given as null, and keeps the rest of the file: keys
 * this version does not know and comments. Returns the defaults, with a `problem` and nothing
 * written when the file cannot be used.
 */
export function writeModelDefaults(
  root: string,
  change: Partial<Record<WorkType, ModelChoice | null>>,
): ModelDefaults {
  const { document, defaults } = read(root);
  if (defaults.problem) return defaults;
  let changed = false;
  for (const type of WORK_TYPES) {
    const choice = change[type];
    if (choice === undefined) continue;
    if (choice === null ? !defaults[type] : defaults[type] && sameChoice(defaults[type], choice)) {
      continue;
    }
    changed = true;
    if (choice === null) {
      document.delete(type);
      delete defaults[type];
    } else {
      document.set(type, document.createNode(choice));
      defaults[type] = choice;
    }
  }
  if (changed) {
    const path = pathOf(root);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, document.toString());
  }
  return defaults;
}
