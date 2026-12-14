import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { listChangeFiles } from '../../src/core/files.js';
import { readProject } from '../../src/core/project.js';

const FIXTURES = join(import.meta.dirname, '..', 'fixtures');
const CHANGES = join(FIXTURES, 'sample', 'openspec', 'changes');
const NO_USER_DIR = join(FIXTURES, 'empty', 'openspec', 'specs');

const temporary: string[] = [];
afterEach(() => {
  for (const dir of temporary.splice(0)) rmSync(dir, { recursive: true, force: true });
});

test('lists the document files of a change, nested ones included, without dot files', () => {
  expect(listChangeFiles(join(CHANGES, 'add-login'))).toEqual([
    'design.md',
    'proposal.md',
    'specs/user-auth/spec.md',
    'tasks.md',
  ]);
});

test('spec scenario: a change with an unknown schema keeps its markdown files listed', () => {
  const model = readProject(join(FIXTURES, 'sample'), { userDir: NO_USER_DIR });
  const change = model.changes.find((item) => item.id === 'unknown-schema')!;
  expect(change.artifacts).toEqual([]);
  expect(change.files).toEqual(['notes.md', 'proposal.md']);
});

test('only document types are listed, and links leading outside the change are ignored', () => {
  const sandbox = mkdtempSync(join(tmpdir(), 'stargaze-files-'));
  temporary.push(sandbox);
  const change = join(sandbox, 'change');
  mkdirSync(join(change, 'specs', 'auth'), { recursive: true });
  mkdirSync(join(sandbox, 'outside'));
  writeFileSync(join(sandbox, 'outside', 'secret.md'), 'x');
  for (const name of ['a.md', 'b.YAML', 'c.yml', 'd.json', 'e.txt', 'f.png', '.hidden.md']) {
    writeFileSync(join(change, name), 'x');
  }
  writeFileSync(join(change, 'specs', 'auth', 'spec.md'), 'x');
  // Directory junctions work on Windows without extra rights, and as symlinks elsewhere.
  symlinkSync(join(sandbox, 'outside'), join(change, 'escape'), 'junction');
  symlinkSync(join(change, 'specs'), join(change, 'inside'), 'junction');

  expect(listChangeFiles(change)).toEqual([
    'a.md',
    'b.YAML',
    'c.yml',
    'd.json',
    'inside/auth/spec.md',
    'specs/auth/spec.md',
  ]);
});

test('a missing folder has no files', () => {
  expect(listChangeFiles(join(CHANGES, 'does-not-exist'))).toEqual([]);
});
