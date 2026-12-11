import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { readDocument } from '../../src/server/documents.js';
import { HttpError } from '../../src/server/router.js';
import { createStargazeServer, HOST, type StargazeServer } from '../../src/server/server.js';

let sandbox: string;
let root: string;

function write(path: string, content = 'content') {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

beforeAll(() => {
  sandbox = mkdtempSync(join(tmpdir(), 'stargaze-docs-'));
  root = join(sandbox, 'project');
  const openspec = join(root, 'openspec');
  write(join(openspec, 'config.yaml'), 'schema: spec-driven\n');
  write(join(openspec, 'changes', 'add-login', 'design.md'), '# Design');
  write(join(openspec, 'changes', 'add-login', '.openspec.yaml'), 'schema: spec-driven\n');
  write(join(openspec, 'changes', 'add-login', 'notes.txt'));
  write(join(openspec, 'changes', 'add-login', 'data.JSON'), '{}');
  write(join(openspec, 'specs', 'user-auth', 'spec.md'), '# Spec');
  write(join(openspec, 'schemas', 'lean', 'schema.yaml'));
  write(join(openspec, 'README.md'));
  write(join(root, 'secrets.env'), 'TOKEN=1');
  write(join(root, 'package.json'), '{}');
  write(join(sandbox, 'outside', 'secret.md'), 'secret');
  // Directory junctions work on Windows without extra rights, and as symlinks elsewhere.
  symlinkSync(
    join(sandbox, 'outside'),
    join(openspec, 'changes', 'add-login', 'escape'),
    'junction',
  );
  symlinkSync(
    join(openspec, 'specs'),
    join(openspec, 'changes', 'add-login', 'linked-specs'),
    'junction',
  );
  symlinkSync(
    join(openspec, 'schemas'),
    join(openspec, 'changes', 'add-login', 'linked-schemas'),
    'junction',
  );
});

afterAll(() => rmSync(sandbox, { recursive: true, force: true }));

function statusOf(path: string): number {
  try {
    readDocument(root, path);
    return 200;
  } catch (error) {
    if (error instanceof HttpError) return error.status;
    throw error;
  }
}

describe('served', () => {
  test.each([
    'openspec/changes/add-login/design.md',
    'openspec/changes/add-login/.openspec.yaml',
    'openspec/changes/add-login/data.JSON',
    'openspec/specs/user-auth/spec.md',
    'openspec/config.yaml',
    'openspec\\changes\\add-login\\design.md',
    './openspec/specs/user-auth/spec.md',
    'openspec/changes/add-login/linked-specs/user-auth/spec.md',
  ])('%s', (path) => {
    expect(statusOf(path)).toBe(200);
  });

  test('content, path and modification time', () => {
    const document = readDocument(root, 'openspec\\changes\\add-login\\design.md');
    expect(document.content).toBe('# Design');
    expect(document.path).toBe('openspec/changes/add-login/design.md');
    expect(Number.isNaN(Date.parse(document.modified))).toBe(false);
  });
});

describe('rejected as malformed (400)', () => {
  test.each([
    '../../secrets.env',
    '../project/openspec/config.yaml',
    'openspec/changes/../../secrets.env',
    'openspec\\..\\secrets.env',
    '/etc/passwd',
    '\\\\server\\share\\spec.md',
    'C:\\Windows\\win.ini',
    'c:/project/openspec/config.yaml',
    'openspec/specs/user-auth/spec.md\0.png',
    '',
  ])('%j', (path) => {
    expect(statusOf(path)).toBe(400);
  });
});

describe('not served (404)', () => {
  test.each([
    ['a file outside openspec/', 'secrets.env'],
    ['a JSON file outside openspec/', 'package.json'],
    ['a type that is not allowed', 'openspec/changes/add-login/notes.txt'],
    ['a folder', 'openspec/changes/add-login.md'],
    ['a file directly in openspec/', 'openspec/README.md'],
    ['a schema file', 'openspec/schemas/lean/schema.yaml'],
    ['a missing file', 'openspec/changes/add-login/missing.md'],
    ['a link escaping the project', 'openspec/changes/add-login/escape/secret.md'],
    [
      'a link into a folder that is not allowed',
      'openspec/changes/add-login/linked-schemas/lean/schema.yaml',
    ],
  ])('%s', (_label, path) => {
    expect(statusOf(path)).toBe(404);
  });
});

describe('over HTTP', () => {
  let stargaze: StargazeServer;
  let base: string;

  beforeAll(async () => {
    stargaze = createStargazeServer({
      root,
      webDir: join(sandbox, 'no-web'),
      version: '0',
      userDir: join(sandbox, 'no-user-schemas'),
    });
    base = `http://${HOST}:${await stargaze.listen(0)}`;
  });
  afterAll(() => stargaze.close());

  test('spec scenario: ../../secrets.env is rejected and no content is returned', async () => {
    const response = await fetch(
      `${base}/api/documents?path=${encodeURIComponent('../../secrets.env')}`,
    );
    const text = await response.text();
    expect(response.status).toBe(400);
    expect(text).not.toContain('TOKEN');
  });

  test('a link escaping the project returns no content', async () => {
    const response = await fetch(
      `${base}/api/documents?path=${encodeURIComponent('openspec/changes/add-login/escape/secret.md')}`,
    );
    expect(response.status).toBe(404);
    expect(await response.text()).not.toContain('secret"');
  });
});
