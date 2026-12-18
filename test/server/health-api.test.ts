import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import type { HealthProblem } from '../../src/core/health.js';
import { createStargazeServer, HOST, type StargazeServer } from '../../src/server/server.js';

const FIXTURES = join(import.meta.dirname, '..', 'fixtures');
const NO_USER_DIR = join(FIXTURES, 'empty', 'openspec', 'specs');

let root: string;
let stargaze: StargazeServer;
let base: string;

beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'stargaze-health-api-'));
  cpSync(join(FIXTURES, 'sample'), root, { recursive: true });
  stargaze = createStargazeServer({ root, webDir: root, version: '0.0.0', userDir: NO_USER_DIR });
  base = `http://${HOST}:${await stargaze.listen(0)}`;
});

afterEach(async () => {
  await stargaze.close();
  rmSync(root, { recursive: true, force: true });
});

const problems = async () =>
  (
    (await (await fetch(`${base}/api/project-health`)).json()) as { problems: HealthProblem[] }
  ).problems
    .map((problem) => problem.id)
    .filter((id) => !id.startsWith('stale:'));

test('problems appear and disappear as the project files change', async () => {
  expect(await problems()).toEqual(['steering']);

  const config = join(root, 'openspec', 'config.yaml');
  writeFileSync(config, 'schema: spec-driven\ncontext: |\n  Node 22.\n');
  const spec = join(root, 'openspec', 'specs', 'user-auth', 'spec.md');
  const original = readFileSync(spec, 'utf8');
  writeFileSync(spec, original.replace('Sign users in.', 'TBD - created by archiving change x.'));
  stargaze.refresh();
  expect(await problems()).toEqual(['spec-purpose:user-auth']);

  writeFileSync(spec, original);
  stargaze.refresh();
  expect(await problems()).toEqual([]);
});
