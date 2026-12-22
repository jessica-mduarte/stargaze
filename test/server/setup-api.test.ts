import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { createStargazeServer, HOST, type StargazeServer } from '../../src/server/server.js';
import type { Scope } from '../../src/core/project.js';
import { INIT_ARGS, initArgs } from '../../src/server/setup.js';
import { findOpenSpecCli } from '../../src/stargaze/openspec-cli.js';

const NO_USER_DIR = join(import.meta.dirname, '..', 'fixtures', 'empty', 'openspec', 'specs');

let folder: string;
let scripts: string;
let stargaze: StargazeServer;
let base: string;

async function start(cli: { file: string; prefix: string[] } | null = null, cliTimeoutMs?: number) {
  stargaze = createStargazeServer({
    cliTimeoutMs,
    root: folder,
    webDir: folder,
    version: '0.0.0',
    userDir: NO_USER_DIR,
    openspecCli: cli,
    watch: { settleMs: 20, coalesceMs: 20 },
  });
  base = `http://${HOST}:${await stargaze.listen(0)}`;
}

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'stargaze-setup-'));
  scripts = mkdtempSync(join(tmpdir(), 'stargaze-fake-init-'));
});

afterEach(async () => {
  await stargaze.close();
  rmSync(folder, { recursive: true, force: true });
  rmSync(scripts, { recursive: true, force: true });
});

/** A fake `openspec` that records its arguments and folder, then runs `body`. */
function fakeCli(body: string) {
  const script = join(scripts, 'openspec.mjs');
  writeFileSync(
    script,
    `import fs from 'node:fs';\nfs.writeFileSync(${JSON.stringify(join(scripts, 'args.json'))}, JSON.stringify({ args: process.argv.slice(2), cwd: process.cwd() }));\n${body}\n`,
  );
  return { file: process.execPath, prefix: [script] };
}

const CREATE = `fs.mkdirSync('openspec/specs', { recursive: true }); fs.writeFileSync('openspec/config.yaml', 'schema: spec-driven\\n'); console.log('OpenSpec Setup Complete');`;

async function post(path: string, body: unknown = {}) {
  const response = await fetch(base + path, {
    method: 'POST',
    headers: {
      Origin: base,
      'X-Stargaze-Token': stargaze.token,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: (await response.json()) as Record<string, unknown> };
}

const getJson = async (path: string) => {
  const response = await fetch(base + path);
  return { status: response.status, body: (await response.json()) as Record<string, unknown> };
};

test('a folder without openspec/ is served in setup mode and nothing is created', async () => {
  await start({ file: process.execPath, prefix: [] });
  expect(await getJson('/api/setup')).toEqual({
    status: 200,
    body: { setup: true, folder, cli: true },
  });
  for (const path of ['/api/project', '/api/specs', '/api/requests', '/api/session/lane-1']) {
    expect((await getJson(path)).status, path).toBe(409);
  }
  expect((await getJson('/api/health')).status).toBe(200);
  expect(readdirSync(folder)).toEqual([]);
});

test('setup reports when no OpenSpec CLI is found', async () => {
  await start(null);
  expect((await getJson('/api/setup')).body).toMatchObject({ setup: true, cli: false });
});

test('once openspec/ exists, the project is served and live updates start', async () => {
  await start();
  mkdirSync(join(folder, 'openspec', 'changes', 'add-shop'), { recursive: true });
  writeFileSync(join(folder, 'openspec', 'config.yaml'), 'schema: spec-driven\n');
  writeFileSync(join(folder, 'openspec', 'changes', 'add-shop', 'proposal.md'), '# Proposal\n');
  expect((await getJson('/api/setup')).body).toMatchObject({ setup: false });
  const project = await getJson('/api/project');
  expect(project.status).toBe(200);
  expect((project.body.changes as { id: string }[]).map((change) => change.id)).toEqual([
    'add-shop',
  ]);

  const seen: Scope[][] = [];
  stargaze.onInvalidate((scopes) => seen.push(scopes));
  await expect
    .poll(async () => {
      writeFileSync(join(folder, 'openspec', 'changes', 'add-shop', 'tasks.md'), '- [ ] 1.1 x\n');
      return seen.length;
    })
    .toBeGreaterThan(0);
});

test('spec scenario: setting up runs openspec init in the folder and leaves setup mode', async () => {
  await start(fakeCli(CREATE));
  const result = await post('/api/setup/init');
  expect(result).toEqual({
    status: 200,
    body: { ok: true, output: 'OpenSpec Setup Complete' },
  });
  expect(JSON.parse(readFileSync(join(scripts, 'args.json'), 'utf8'))).toEqual({
    args: INIT_ARGS,
    cwd: folder,
  });
  expect((await getJson('/api/setup')).body).toMatchObject({ setup: false });
  expect((await getJson('/api/project')).status).toBe(200);
  expect((await post('/api/setup/init')).status).toBe(409);
});

test('spec scenario: setup for the chosen agent passes its --tools value', async () => {
  await start(fakeCli(CREATE));
  expect((await post('/api/setup/init', { agent: 'cursor' })).status).toBe(200);
  expect(JSON.parse(readFileSync(join(scripts, 'args.json'), 'utf8')).args).toEqual([
    'init',
    '--tools',
    'cursor',
    '--scope',
    'project',
    '--no-animation',
  ]);
  expect(initArgs('codex')).toContain('codex');
});

test('the agent list is served in setup mode, for the picker', async () => {
  await start(fakeCli(CREATE));
  const agents = await getJson('/api/agents');
  expect(agents.status).toBe(200);
  expect((agents.body.agents as { id: string }[]).map((agent) => agent.id)).toEqual([
    'claude',
    'cursor',
    'opencode',
    'codex',
  ]);
});

test('setup refuses an unknown agent and runs nothing', async () => {
  await start(fakeCli(CREATE));
  expect(await post('/api/setup/init', { agent: 'gemini' })).toEqual({
    status: 400,
    body: { error: 'Unknown agent' },
  });
  expect(existsSync(join(scripts, 'args.json'))).toBe(false);
});

test('spec scenario: a failed init shows its message and stays in setup mode', async () => {
  await start(fakeCli(`console.error('Permission denied'); process.exit(2);`));
  expect(await post('/api/setup/init')).toEqual({
    status: 200,
    body: { ok: false, error: 'openspec init exited with code 2', output: 'Permission denied' },
  });
  expect((await getJson('/api/setup')).body).toMatchObject({ setup: true });
});

test('an init that does not finish is stopped after the time limit', async () => {
  await start(fakeCli(`setTimeout(() => {}, 60_000);`), 300);
  const result = await post('/api/setup/init');
  expect(result.body).toMatchObject({ ok: false, error: 'openspec did not finish within 0.3 s' });
  expect(existsSync(join(folder, 'openspec'))).toBe(false);
});

test('only one init runs at a time, and none without a CLI', async () => {
  await start(fakeCli(`setTimeout(() => {}, 1500);`));
  const [first, second] = await Promise.all([post('/api/setup/init'), post('/api/setup/init')]);
  expect([first.status, second.status].sort()).toEqual([200, 409]);
  await stargaze.close();
  await start(null);
  expect((await post('/api/setup/init')).status).toBe(503);
});

const realCli = findOpenSpecCli(process.cwd());
test.skipIf(realCli === null)(
  'sets up a folder with the real openspec CLI',
  async () => {
    await start(realCli);
    const result = await post('/api/setup/init');
    expect(result.body.ok, String(result.body.output)).toBe(true);
    expect(readFileSync(join(folder, 'openspec', 'config.yaml'), 'utf8')).toContain('schema:');
    expect(existsSync(join(folder, '.claude', 'skills', 'openspec-propose', 'SKILL.md'))).toBe(
      true,
    );
    expect((await getJson('/api/setup')).body).toMatchObject({ setup: false });
  },
  60_000,
);

test('the project reports whether its steering is written', async () => {
  mkdirSync(join(folder, 'openspec'));
  writeFileSync(join(folder, 'openspec', 'config.yaml'), 'schema: spec-driven\n');
  await start();
  expect((await getJson('/api/project')).body.steering).toBe(false);
  writeFileSync(
    join(folder, 'openspec', 'config.yaml'),
    'schema: spec-driven\ncontext: |\n  Node 22.\n',
  );
  stargaze.refresh();
  expect((await getJson('/api/project')).body.steering).toBe(true);
});
