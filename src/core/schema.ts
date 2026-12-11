import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { isAbsolute, join, posix, win32 } from 'node:path';
import { parseDocument } from 'yaml';
import { OPENSPEC_DIR } from './root.js';
import type { ReaderWarning } from './warnings.js';

/** The parts of a workflow schema that status and progress depend on. */
export interface SchemaArtifact {
  id: string;
  /** Output path or glob, relative to the change folder (for example `specs/**\/*.md`). */
  generates: string;
  requires: string[];
}

export interface SchemaDefinition {
  name: string;
  artifacts: SchemaArtifact[];
  apply?: {
    requires: string[];
    /** The tasks file whose checkboxes are counted, or null/absent when the schema tracks none. */
    tracks?: string | null;
  };
}

export type SchemaSource = 'project' | 'user' | 'builtin';

export const DEFAULT_SCHEMA = 'spec-driven';

/**
 * OpenSpec's built-in `spec-driven` schema (OpenSpec 2.3.x), structure only.
 * Templates and instructions are not needed to compute status.
 */
export const BUILTIN_SCHEMAS: Readonly<Record<string, SchemaDefinition>> = {
  'spec-driven': {
    name: 'spec-driven',
    artifacts: [
      { id: 'proposal', generates: 'proposal.md', requires: [] },
      { id: 'specs', generates: 'specs/**/*.md', requires: ['proposal'] },
      { id: 'design', generates: 'design.md', requires: ['proposal'] },
      { id: 'tasks', generates: 'tasks.md', requires: ['specs', 'design'] },
    ],
    apply: { requires: ['tasks'], tracks: 'tasks.md' },
  },
};

/** Where a change's schema name came from: its `.openspec.yaml`, the project config, or the default. */
export function resolveSchemaName(
  metadataSchema: string | undefined,
  configSchema: string | undefined,
): { name: string; from: 'change' | 'config' | 'default' } {
  if (metadataSchema) return { name: metadataSchema, from: 'change' };
  if (configSchema) return { name: configSchema, from: 'config' };
  return { name: DEFAULT_SCHEMA, from: 'default' };
}

export interface UserDirOptions {
  env?: NodeJS.ProcessEnv;
  platform?: NodeJS.Platform;
  home?: string;
}

/** The user's global OpenSpec schema folder, located the same way OpenSpec does. */
export function userSchemasDir(options: UserDirOptions = {}): string {
  const env = options.env ?? process.env;
  const platform = options.platform ?? process.platform;
  const pathApi = platform === 'win32' ? win32 : posix;
  const home = options.home ?? homedir();
  let dataDir: string;
  if (env.XDG_DATA_HOME) dataDir = pathApi.join(env.XDG_DATA_HOME, 'openspec');
  else if (platform === 'win32') {
    dataDir = pathApi.join(env.LOCALAPPDATA || pathApi.join(home, 'AppData', 'Local'), 'openspec');
  } else dataDir = pathApi.join(home, '.local', 'share', 'openspec');
  return pathApi.join(dataDir, 'schemas');
}

export interface LoadedSchema {
  /** Null when the schema exists nowhere or its file is invalid: artifact status is then unknown. */
  schema: SchemaDefinition | null;
  source: SchemaSource | null;
  warnings: ReaderWarning[];
}

/**
 * Finds a schema by name, in OpenSpec's order: the project's `openspec/schemas/`,
 * then the user's global schema folder, then the built-in schemas.
 */
export function loadSchema(
  name: string,
  root: string,
  options: { userDir?: string } = {},
): LoadedSchema {
  const candidates: [SchemaSource, string, string][] = [
    [
      'project',
      join(root, OPENSPEC_DIR, 'schemas', name, 'schema.yaml'),
      `${OPENSPEC_DIR}/schemas/${name}/schema.yaml`,
    ],
  ];
  const userDir = options.userDir ?? userSchemasDir();
  const userFile = join(userDir, name, 'schema.yaml');
  candidates.push(['user', userFile, userFile.replaceAll('\\', '/')]);

  for (const [source, file, displayPath] of candidates) {
    if (!isSafeSchemaName(name) || !existsSync(file)) continue;
    const { schema, problem } = parseSchemaFile(file);
    if (schema) return { schema, source, warnings: [] };
    return {
      schema: null,
      source,
      warnings: [
        { path: displayPath, message: `Invalid schema, artifact status unknown: ${problem}` },
      ],
    };
  }

  const builtin = Object.hasOwn(BUILTIN_SCHEMAS, name) ? BUILTIN_SCHEMAS[name] : undefined;
  if (builtin) return { schema: builtin, source: 'builtin', warnings: [] };
  return { schema: null, source: null, warnings: [] };
}

/** A schema name is one folder name: it may not climb out of the schema folders. */
function isSafeSchemaName(name: string): boolean {
  return name !== '.' && name !== '..' && !/[\\/]/.test(name) && !name.includes('\0');
}

function parseSchemaFile(file: string): { schema?: SchemaDefinition; problem?: string } {
  let text: string;
  try {
    text = readFileSync(file, 'utf8');
  } catch (error) {
    return { problem: `could not read file: ${(error as Error).message}` };
  }
  const document = parseDocument(text);
  const [firstError] = document.errors;
  if (firstError) return { problem: `invalid YAML: ${firstError.message.split(/\r?\n/, 1)[0]}` };
  return validateSchema(document.toJS());
}

/** Checks only what status needs; descriptions, templates and instructions are not required here. */
export function validateSchema(data: unknown): { schema?: SchemaDefinition; problem?: string } {
  if (!isRecord(data)) return { problem: 'expected a YAML mapping' };
  if (typeof data.name !== 'string' || data.name === '') return { problem: '"name" is required' };
  if (!Array.isArray(data.artifacts) || data.artifacts.length === 0) {
    return { problem: '"artifacts" must be a non-empty list' };
  }

  const artifacts: SchemaArtifact[] = [];
  for (const [index, item] of data.artifacts.entries()) {
    if (!isRecord(item) || typeof item.id !== 'string' || item.id === '') {
      return { problem: `artifact ${index + 1} needs an "id"` };
    }
    if (typeof item.generates !== 'string' || !isRelativeInside(item.generates)) {
      return {
        problem: `artifact "${item.id}" needs a relative "generates" path inside the change`,
      };
    }
    const requires = item.requires ?? [];
    if (!isStringList(requires)) {
      return { problem: `artifact "${item.id}" has an invalid "requires" list` };
    }
    artifacts.push({ id: item.id, generates: item.generates, requires });
  }

  const ids = new Set(artifacts.map((artifact) => artifact.id));
  if (ids.size !== artifacts.length) return { problem: 'artifact ids must be unique' };
  for (const artifact of artifacts) {
    const missing = artifact.requires.find((id) => !ids.has(id));
    if (missing) return { problem: `artifact "${artifact.id}" requires unknown "${missing}"` };
  }

  const schema: SchemaDefinition = { name: data.name, artifacts };
  if (data.apply !== undefined && data.apply !== null) {
    const apply = data.apply;
    if (!isRecord(apply) || !isStringList(apply.requires)) {
      return { problem: '"apply.requires" must be a list of artifact ids' };
    }
    const tracks = apply.tracks;
    if (
      tracks !== undefined &&
      tracks !== null &&
      (typeof tracks !== 'string' || !isRelativeInside(tracks))
    ) {
      return { problem: '"apply.tracks" must be a relative path inside the change' };
    }
    schema.apply = { requires: apply.requires, tracks: tracks ?? null };
  }
  return { schema };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isStringList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

/** Same rule as OpenSpec: no absolute paths, drive letters, `..` segments, or NUL bytes. */
function isRelativeInside(path: string): boolean {
  if (path === '' || path.includes('\0')) return false;
  if (
    isAbsolute(path) ||
    posix.isAbsolute(path) ||
    win32.isAbsolute(path) ||
    /^[A-Za-z]:/.test(path)
  ) {
    return false;
  }
  return !path.split(/[\\/]+/).includes('..');
}
