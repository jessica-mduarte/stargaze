import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { isMap, parseDocument } from 'yaml';
import { GATE_IDS, type GateId } from '../core/gates.js';
import { OPENSPEC_DIR } from '../core/root.js';

/*
 * Gate skips and the project's gate settings.
 *
 * A skip ("Continue anyway") is one JSON file in `<change>/.stargaze/gates/`, named
 * `<ISO time>-<gate>.json`. Like review rounds, separate files merge cleanly in git and
 * move with the change on archive.
 *
 * The settings are `openspec/.stargaze/gates.yaml`, with `implement` and `archive` set to
 * true or false. A missing file or key means enabled; a file that cannot be read as
 * settings leaves both enabled and gives a warning.
 */

export interface GateSkip {
  gate: GateId;
  /** ISO time of the skip. */
  at: string;
  /** What the gate was missing when it was skipped. */
  missing: string[];
  reason?: string;
}

export function gatesDir(changeDir: string): string {
  return join(changeDir, '.stargaze', 'gates');
}

/** Writes a skip record; returns its file name. Never overwrites an existing record. */
export function recordSkip(
  changeDir: string,
  skip: Omit<GateSkip, 'at'>,
  now = new Date(),
): string {
  const dir = gatesDir(changeDir);
  mkdirSync(dir, { recursive: true });
  const record: GateSkip = {
    gate: skip.gate,
    at: now.toISOString(),
    missing: skip.missing,
    ...(skip.reason ? { reason: skip.reason } : {}),
  };
  // No `:` in file names, for Windows.
  const stem = `${record.at.replace(/[:.]/g, '-')}-${skip.gate}`;
  for (let attempt = 1; ; attempt++) {
    const name = attempt === 1 ? `${stem}.json` : `${stem}-${attempt}.json`;
    try {
      writeFileSync(join(dir, name), `${JSON.stringify(record, null, 2)}\n`, { flag: 'wx' });
      return name;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    }
  }
}

/** Whether the change has at least one skip record. One directory read. */
export function hasSkips(changeDir: string): boolean {
  try {
    return readdirSync(gatesDir(changeDir)).some((name) => name.endsWith('.json'));
  } catch {
    return false;
  }
}

export const GATES_FILE = `${OPENSPEC_DIR}/.stargaze/gates.yaml`;

export type GateSettings = Record<GateId, boolean>;

/** What `GET /api/gates` sends. */
export interface GateSettingsResponse extends GateSettings {
  /** Set when the file could not be read as settings; both gates are then enabled. */
  warning?: string;
}

const ENABLED: GateSettings = { implement: true, archive: true };

function settingsPath(root: string): string {
  return join(root, ...GATES_FILE.split('/'));
}

/** The project's gate settings. Never throws for bad content. */
export function readGateSettings(root: string): GateSettingsResponse {
  let text: string;
  try {
    text = readFileSync(settingsPath(root), 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { ...ENABLED };
    return invalid(`could not be read (${(error as Error).message})`);
  }
  const document = parseDocument(text);
  if (document.errors.length > 0) return invalid('is not valid YAML');
  const contents = document.contents;
  if (contents === null) return { ...ENABLED };
  if (!isMap(contents)) return invalid('must map "implement" and "archive" to true or false');
  const settings = { ...ENABLED };
  for (const id of GATE_IDS) {
    const value: unknown = contents.get(id);
    if (value === undefined || value === null) continue;
    if (typeof value !== 'boolean') return invalid(`must set "${id}" to true or false`);
    settings[id] = value;
  }
  return settings;
}

function invalid(problem: string): GateSettingsResponse {
  return { ...ENABLED, warning: `${GATES_FILE} ${problem}, so both gates are enabled.` };
}

/**
 * Merges `change` into the current settings and writes the whole file. Unreadable current
 * settings count as both enabled, so writing replaces a broken file.
 */
export function writeGateSettings(root: string, change: Partial<GateSettings>): GateSettings {
  const current = readGateSettings(root);
  const next: GateSettings = {
    implement: change.implement ?? current.implement,
    archive: change.archive ?? current.archive,
  };
  const path = settingsPath(root);
  mkdirSync(join(path, '..'), { recursive: true });
  writeFileSync(
    path,
    [
      '# Dashboard gates: whether Implement waits for an approved plan, and whether',
      '# Archive waits for all tasks done and an approved plan. Written by Stargaze.',
      `implement: ${next.implement}`,
      `archive: ${next.archive}`,
      '',
    ].join('\n'),
  );
  return next;
}
