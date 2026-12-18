import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { createStargazeServer, HOST, type StargazeServer } from '../../src/server/server.js';
import { VALIDATE_ARGS } from '../../src/server/validate.js';
import { findOpenSpecCli, type OpenSpecCli } from '../../src/stargaze/openspec-cli.js';

const FIXTURES = join(import.meta.dirname, '..', 'fixtures');
const NO_USER_DIR = join(FIXTURES, 'empty', 'openspec', 'specs');

let root: string;
let scripts: string;
let stargaze: StargazeServer | undefined;
let base: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'stargaze-validate-api-'));
  scripts = mkdtempSync(join(tmpdir(), 'stargaze-fake-validate-'));
  cpSync(join(FIXTURES, 'sample'), root, { recursive: true });
});

afterEach(async () => {
  await stargaze?.close();
  stargaze = undefined;
  rmSync(root, { recursive: true, force: true });
  rmSync(scripts, { recursive: true, force: true });
});

async function start(cli: OpenSpecCli | null, cliTimeoutMs?: number) {
  stargaze = createStargazeServer({
    root,
    webDir: root,
    version: '0.0.0',
    userDir: NO_USER_DIR,
    openspecCli: cli,
    cliTimeoutMs,
  });
  base = `http://${HOST}:${await stargaze.listen(0)}`;
}

/** A fake `openspec` that records its arguments, then runs `body`. */
function fake(body: string): OpenSpecCli {
  const script = join(scripts, 'openspec.mjs');
  writeFileSync(
    script,
    `import fs from 'node:fs';\nfs.writeFileSync(${JSON.stringify(join(scripts, 'args.json'))}, JSON.stringify(process.argv.slice(2)));\n${body}\n`,
  );
  return { file: process.execPath, prefix: [script] };
}

async function validate() {
  const response = await fetch(`${base}/api/validate`, {
    method: 'POST',
    headers: {
      Origin: base,
      'X-Stargaze-Token': stargaze!.token,
      'Content-Type': 'application/json',
    },
    body: '{}',
  });
  return { status: response.status, body: (await response.json()) as Record<string, unknown> };
}

const json = (items: unknown[]) => `console.log(${JSON.stringify(JSON.stringify({ items }))});`;

test('spec scenario: everything valid reports how many items were checked', async () => {
  await start(fake(json([{ id: 'add-login', type: 'change', valid: true, issues: [] }])));
  expect(await validate()).toEqual({ status: 200, body: { ok: true, checked: 1, failed: [] } });
  expect(JSON.parse(readFileSync(join(scripts, 'args.json'), 'utf8'))).toEqual(VALIDATE_ARGS);
});

test('spec scenario: failures are listed with their issues, though the CLI exits with 1', async () => {
  const issue = {
    level: 'ERROR',
    path: 'user-auth/spec.md',
    message: 'Requirement has no scenario',
  };
  await start(
    fake(
      json([
        { id: 'add-login', type: 'change', valid: false, issues: [issue], durationMs: 3 },
        { id: 'user-auth', type: 'spec', valid: true, issues: [] },
      ]) + '\nprocess.exitCode = 1;',
    ),
  );
  expect((await validate()).body).toEqual({
    ok: true,
    checked: 2,
    failed: [{ id: 'add-login', type: 'change', issues: [issue] }],
  });
});

test('output that is not JSON, and a run that does not finish, are reported', async () => {
  await start(fake(`console.error('boom'); process.exit(2);`));
  expect((await validate()).body).toEqual({
    ok: false,
    error: 'openspec validate exited with code 2',
    output: 'boom',
  });
  await stargaze!.close();
  await start(fake(`setTimeout(() => {}, 60_000);`), 300);
  expect((await validate()).body).toMatchObject({
    ok: false,
    error: 'openspec did not finish within 0.3 s',
  });
});

test('one run at a time, and none without a CLI', async () => {
  await start(fake(`setTimeout(() => {}, 1500);`));
  const results = await Promise.all([validate(), validate()]);
  expect(results.map((result) => result.status).sort()).toEqual([200, 409]);
  await stargaze!.close();
  await start(null);
  expect((await validate()).status).toBe(503);
});

const realCli = findOpenSpecCli(process.cwd());
test.skipIf(realCli === null)(
  'validates the sample project with the real openspec CLI',
  async () => {
    await start(realCli);
    const { body } = await validate();
    expect(body.ok).toBe(true);
    expect(body.checked).toBeGreaterThan(0);
    expect(body.failed).toContainEqual(
      expect.objectContaining({ id: 'add-login', type: 'change' }),
    );
  },
  60_000,
);
