import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { resolveChangeSchema } from '../../src/core/change-schema.js';
import { discoverChanges, type ChangeLocation } from '../../src/core/changes.js';
import {
  BUILTIN_SCHEMAS,
  loadSchema,
  resolveSchemaName,
  userSchemasDir,
  validateSchema,
} from '../../src/core/schema.js';

const SAMPLE = join(import.meta.dirname, '..', 'fixtures', 'sample');
/** An empty folder as the user schema dir, so the real machine's schemas never leak into tests. */
const NO_USER_DIR = join(import.meta.dirname, '..', 'fixtures', 'empty', 'openspec', 'specs');

const temps: string[] = [];
function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'stargaze-schema-'));
  temps.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function sampleChange(id: string): ChangeLocation {
  const change = discoverChanges(SAMPLE).active.find((c) => c.id === id);
  if (!change) throw new Error(`fixture change ${id} not found`);
  return change;
}

const resolve = (id: string, configSchema?: string) =>
  resolveChangeSchema(sampleChange(id), SAMPLE, configSchema, { userDir: NO_USER_DIR });

describe('resolveSchemaName', () => {
  test('change metadata wins over config', () => {
    expect(resolveSchemaName('lean', 'spec-driven')).toEqual({ name: 'lean', from: 'change' });
  });
  test('config is used when the change names none', () => {
    expect(resolveSchemaName(undefined, 'lean')).toEqual({ name: 'lean', from: 'config' });
  });
  test('spec-driven is the default', () => {
    expect(resolveSchemaName(undefined, undefined)).toEqual({
      name: 'spec-driven',
      from: 'default',
    });
  });
});

describe('resolveChangeSchema on fixtures', () => {
  test('default: a change without metadata uses the built-in spec-driven', () => {
    const result = resolve('no-metadata');
    expect(result).toMatchObject({ name: 'spec-driven', from: 'default', source: 'builtin' });
    expect(result.schema?.artifacts.map((a) => a.id)).toEqual([
      'proposal',
      'specs',
      'design',
      'tasks',
    ]);
    expect(result.warnings).toEqual([]);
  });

  test('a change without metadata follows the config schema', () => {
    expect(resolve('no-metadata', 'lean')).toMatchObject({ name: 'lean', from: 'config' });
  });

  test('custom: a project-local schema is read from openspec/schemas/', () => {
    const result = resolve('lean-change');
    expect(result).toMatchObject({ name: 'lean', from: 'change', source: 'project' });
    expect(result.schema).toEqual({
      name: 'lean',
      artifacts: [
        { id: 'proposal', generates: 'proposal.md', requires: [] },
        { id: 'tasks', generates: 'tasks.md', requires: ['proposal'] },
      ],
      apply: { requires: ['tasks'], tracks: 'tasks.md' },
    });
  });

  test('unknown: the change is kept, with no schema and a warning', () => {
    const result = resolve('unknown-schema');
    expect(result).toMatchObject({ name: 'does-not-exist', schema: null, source: null });
    expect(result.warnings.map((w) => w.message)).toEqual([
      'Unknown schema "does-not-exist": artifact status is unknown, documents are still viewable',
    ]);
  });

  test('broken metadata falls back to the default schema with a warning', () => {
    const result = resolve('broken-metadata');
    expect(result).toMatchObject({ name: 'spec-driven', from: 'default', source: 'builtin' });
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]?.path).toBe('openspec/changes/broken-metadata/.openspec.yaml');
    expect(result.warnings[0]?.message).toMatch(/^Invalid YAML, using the default schema: /);
  });

  test('skip_specs is read from metadata', () => {
    expect(resolve('refactor-internals').metadata).toEqual({
      schema: 'spec-driven',
      created: '2026-12-01',
      skipSpecs: true,
    });
  });
});

describe('loadSchema lookup order', () => {
  function writeSchema(dir: string, name: string, artifactId: string) {
    mkdirSync(join(dir, name), { recursive: true });
    writeFileSync(
      join(dir, name, 'schema.yaml'),
      `name: ${name}\nversion: 1\nartifacts:\n  - id: ${artifactId}\n    generates: ${artifactId}.md\n    description: x\n    template: x.md\n`,
    );
  }

  test('project beats user, user beats built-in', () => {
    const root = tempDir();
    const projectDir = join(root, 'openspec', 'schemas');
    const userDir = tempDir();
    writeSchema(userDir, 'spec-driven', 'from-user');
    expect(loadSchema('spec-driven', root, { userDir })).toMatchObject({ source: 'user' });
    writeSchema(projectDir, 'spec-driven', 'from-project');
    const result = loadSchema('spec-driven', root, { userDir });
    expect(result.source).toBe('project');
    expect(result.schema?.artifacts[0]?.id).toBe('from-project');
  });

  test('an invalid project schema is reported, not silently replaced by the built-in', () => {
    const root = tempDir();
    mkdirSync(join(root, 'openspec', 'schemas', 'spec-driven'), { recursive: true });
    writeFileSync(join(root, 'openspec', 'schemas', 'spec-driven', 'schema.yaml'), 'name: [x\n');
    const result = loadSchema('spec-driven', root, { userDir: NO_USER_DIR });
    expect(result).toMatchObject({ schema: null, source: 'project' });
    expect(result.warnings[0]?.path).toBe('openspec/schemas/spec-driven/schema.yaml');
  });

  test('names that are not a single folder never leave the schema folders', () => {
    for (const name of ['../escape', '..', 'a/b', '__proto__', 'constructor']) {
      expect(loadSchema(name, SAMPLE, { userDir: NO_USER_DIR }).schema).toBeNull();
    }
  });
});

describe('validateSchema', () => {
  const base = { name: 'x', version: 1, artifacts: [{ id: 'a', generates: 'a.md' }] };

  test('accepts a minimal schema and defaults requires to empty', () => {
    expect(validateSchema(base).schema?.artifacts).toEqual([
      { id: 'a', generates: 'a.md', requires: [] },
    ]);
  });

  test.each([
    ['an absolute generates path', { artifacts: [{ id: 'a', generates: '/etc/passwd' }] }],
    ['a drive letter', { artifacts: [{ id: 'a', generates: 'C:\\x.md' }] }],
    ['a parent segment', { artifacts: [{ id: 'a', generates: '../x.md' }] }],
    ['an unknown requirement', { artifacts: [{ id: 'a', generates: 'a.md', requires: ['b'] }] }],
    [
      'duplicate ids',
      {
        artifacts: [
          { id: 'a', generates: 'a.md' },
          { id: 'a', generates: 'b.md' },
        ],
      },
    ],
    ['no artifacts', { artifacts: [] }],
    ['an unsafe apply.tracks', { apply: { requires: ['a'], tracks: '../tasks.md' } }],
  ])('rejects %s', (_label, override) => {
    expect(validateSchema({ ...base, ...override }).problem).toBeTruthy();
  });

  test('the built-in spec-driven passes its own validation', () => {
    expect(validateSchema({ ...BUILTIN_SCHEMAS['spec-driven'], version: 1 }).schema).toEqual(
      BUILTIN_SCHEMAS['spec-driven'],
    );
  });
});

describe('userSchemasDir', () => {
  test('XDG_DATA_HOME wins on every platform', () => {
    expect(userSchemasDir({ env: { XDG_DATA_HOME: '/data' }, platform: 'linux', home: '/h' })).toBe(
      '/data/openspec/schemas',
    );
  });
  test('Windows uses LOCALAPPDATA', () => {
    expect(
      userSchemasDir({ env: { LOCALAPPDATA: 'C:\\Users\\u\\AppData\\Local' }, platform: 'win32' }),
    ).toBe('C:\\Users\\u\\AppData\\Local\\openspec\\schemas');
  });
  test('Linux and macOS use ~/.local/share', () => {
    expect(userSchemasDir({ env: {}, platform: 'darwin', home: '/Users/u' })).toBe(
      '/Users/u/.local/share/openspec/schemas',
    );
  });
});
