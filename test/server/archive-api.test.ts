import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { createStargazeServer, HOST, type StargazeServer } from '../../src/server/server.js';
import { requestsDir } from '../../src/stargaze/requests.js';

const FIXTURES = join(import.meta.dirname, '..', 'fixtures');
const NO_USER_DIR = join(FIXTURES, 'empty', 'openspec', 'specs');

let root: string;
let scripts: string;
let stargaze: StargazeServer | undefined;
let base: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'stargaze-archive-api-'));
  scripts = mkdtempSync(join(tmpdir(), 'stargaze-fake-openspec-'));
  cpSync(join(FIXTURES, 'sample'), root, { recursive: true });
  // The CLI tests below are about running the archive; the gate tests turn it back on.
  setArchiveGate(false);
});

function setArchiveGate(enabled: boolean) {
  mkdirSync(join(root, 'openspec', '.stargaze'), { recursive: true });
  writeFileSync(join(root, 'openspec', '.stargaze', 'gates.yaml'), `archive: ${enabled}\n`);
}

afterEach(async () => {
  await stargaze?.close();
  stargaze = undefined;
  rmSync(root, { recursive: true, force: true });
  rmSync(scripts, { recursive: true, force: true });
});

/**
 * Starts the server with a fake `openspec` written as a Node script. It records its
 * arguments and working folder in `args.json`, then runs `body`.
 */
async function start(body: string | null, cliTimeoutMs?: number) {
  const script = join(scripts, 'openspec.mjs');
  writeFileSync(
    script,
    `import fs from 'node:fs';\nfs.writeFileSync(${JSON.stringify(join(scripts, 'args.json'))}, JSON.stringify({ args: process.argv.slice(2), cwd: process.cwd() }));\n${body ?? ''}\n`,
  );
  stargaze = createStargazeServer({
    root,
    webDir: root,
    version: '0.0.0',
    userDir: NO_USER_DIR,
    openspecCli: body === null ? null : { file: process.execPath, prefix: [script] },
    cliTimeoutMs,
  });
  base = `http://${HOST}:${await stargaze.listen(0)}`;
}

const archive = async (change = 'add-login', body?: unknown) => {
  const response = await fetch(`${base}/api/changes/${encodeURIComponent(change)}/archive`, {
    method: 'POST',
    headers: {
      Origin: base,
      'X-Stargaze-Token': stargaze!.token,
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: response.status, body: await response.json() };
};

const SUCCESS = `
const from = 'openspec/changes/add-login';
fs.renameSync(from, 'openspec/changes/archive/2026-12-17-add-login');
console.log(JSON.stringify({ archive: { change: 'add-login', archivedAs: '2026-12-17-add-login', warnings: [] } }));
`;

test('archives with --yes --json in the project root, with no shell, and names the archived folder', async () => {
  await start(SUCCESS);
  expect((await (await fetch(`${base}/api/cli`)).json()).available).toBe(true);
  const { status, body } = await archive();
  expect(status).toBe(200);
  expect(body).toMatchObject({ ok: true, archivedAs: '2026-12-17-add-login' });
  const recorded = JSON.parse(readFileSync(join(scripts, 'args.json'), 'utf8'));
  expect(recorded.args).toEqual(['archive', 'add-login', '--yes', '--json']);
  expect(recorded.cwd.toLowerCase()).toBe(root.toLowerCase());
  expect(stargaze!.model().archived.map((change) => change.id)).toContain('2026-12-17-add-login');
  expect(existsSync(requestsDir(root))).toBe(false);
});

test('a non-zero exit shows the CLI error and the change stays active', async () => {
  await start(`
console.log(JSON.stringify({ archive: null, status: [{ severity: 'error', message: 'user-auth MODIFIED failed', fix: 'Fix the change delta specs and rerun. No files were changed.' }] }));
process.exit(1);`);
  const { body } = await archive();
  expect(body.ok).toBe(false);
  expect(body.error).toBe(
    'user-auth MODIFIED failed Fix the change delta specs and rerun. No files were changed.',
  );
  expect(body.output).toContain('user-auth MODIFIED failed');
  expect(stargaze!.model().changes.some((change) => change.id === 'add-login')).toBe(true);
});

test('a command that does not finish in time is stopped', async () => {
  await start('setTimeout(() => {}, 60_000);', 300);
  const { body } = await archive();
  expect(body).toMatchObject({ ok: false, error: 'openspec did not finish within 0.3 s' });
});

test('an unknown change name runs nothing', async () => {
  await start(SUCCESS);
  expect((await archive('add-login; rm -rf /')).status).toBe(404);
  expect((await archive('nope')).status).toBe(404);
  expect(existsSync(join(scripts, 'args.json'))).toBe(false);
});

test('a second action while one runs is refused', async () => {
  await start(`await new Promise((resolve) => setTimeout(resolve, 500));${SUCCESS}`);
  const first = archive();
  await new Promise((resolve) => setTimeout(resolve, 100));
  const second = await archive();
  expect(second.status).toBe(409);
  expect(second.body.error).toBe('An OpenSpec action is already running');
  expect((await first).body.ok).toBe(true);
});

describe('archive gate', () => {
  beforeEach(() => setArchiveGate(true));

  test('without consent, a closed gate refuses with what is missing and runs nothing', async () => {
    await start(SUCCESS);
    const { status, body } = await archive();
    expect(status).toBe(409);
    expect(body).toMatchObject({
      gate: 'archive',
      missing: ['7 tasks are not done', 'The plan is not approved yet'],
    });
    expect(existsSync(join(scripts, 'args.json'))).toBe(false);
    expect(existsSync(join(root, 'openspec', 'changes', 'add-login', '.stargaze', 'gates'))).toBe(
      false,
    );
  });

  test('with consent, the skip is recorded and ends up in the archived change folder', async () => {
    await start(SUCCESS);
    const { status, body } = await archive('add-login', {
      continueAnyway: { reason: 'tracked in the PR' },
    });
    expect(status).toBe(200);
    expect(body).toMatchObject({ ok: true, archivedAs: '2026-12-17-add-login' });
    const gates = join(
      root,
      'openspec',
      'changes',
      'archive',
      '2026-12-17-add-login',
      '.stargaze',
      'gates',
    );
    const [file, ...rest] = readdirSync(gates);
    expect(rest).toEqual([]);
    expect(file).toMatch(/^\d{4}-\d{2}-\d{2}T[\d-]+Z-archive\.json$/);
    expect(JSON.parse(readFileSync(join(gates, file!), 'utf8'))).toMatchObject({
      gate: 'archive',
      missing: ['7 tasks are not done', 'The plan is not approved yet'],
      reason: 'tracked in the PR',
    });
  });

  test('a disabled gate archives directly and records nothing', async () => {
    setArchiveGate(false);
    await start(SUCCESS);
    expect((await archive()).body.ok).toBe(true);
    expect(
      existsSync(
        join(root, 'openspec', 'changes', 'archive', '2026-12-17-add-login', '.stargaze', 'gates'),
      ),
    ).toBe(false);
  });
});

test('without the CLI the action is unavailable and names the terminal command', async () => {
  await start(null);
  expect((await (await fetch(`${base}/api/cli`)).json()).available).toBe(false);
  const { status, body } = await archive();
  expect(status).toBe(503);
  expect(body.error).toContain('openspec archive add-login');
});
