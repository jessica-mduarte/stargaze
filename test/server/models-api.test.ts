import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { createStargazeServer, HOST, type StargazeServer } from '../../src/server/server.js';
import { CLAUDE_LIST_ARGS } from '../../src/stargaze/models.js';

/* `POST /api/models`: what the installed agents offer (add-lane-models 2.3). */

const FIXTURES = join(import.meta.dirname, '..', 'fixtures');
const fake = (name: string) => ({
  file: process.execPath,
  prefix: [join(import.meta.dirname, '..', 'stargaze', name)],
});
const CLAUDE = [
  { id: 'opus', name: 'Opus 5.6' },
  { id: 'claude-sonnet-5-5', name: 'Sonnet 5.5' },
];
const ACP = [
  { id: 'x/one', name: 'One' },
  { id: 'y/two', name: 'Two' },
];

let root: string;
let stargaze: StargazeServer;
let base: string;
/** One line per start of the fake Claude Code. */
const starts = () => {
  const file = join(root, 'args.jsonl');
  return existsSync(file) ? readFileSync(file, 'utf8').trim().split('\n').map(parse) : [];
};
const parse = (line: string) => JSON.parse(line) as string[];

async function start(agents: Record<string, ReturnType<typeof fake> | null>) {
  stargaze = createStargazeServer({
    root,
    webDir: root,
    version: '0.4.0',
    userDir: join(FIXTURES, 'empty', 'openspec', 'specs'),
    home: join(root, 'home'),
    agentCommands: { claude: null, cursor: null, opencode: null, codex: null, ...agents },
    session: { mcpPollMs: 20, stopGraceMs: 500 },
    modelListTimeoutMs: 3000,
  });
  base = `http://${HOST}:${await stargaze.listen(0)}`;
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'stargaze-models-api-'));
  cpSync(join(FIXTURES, 'sample'), root, { recursive: true });
  process.env.FAKE_CLAUDE_ARGS = join(root, 'args.jsonl');
});

afterEach(async () => {
  await stargaze.close();
  delete process.env.FAKE_CLAUDE_ARGS;
  delete process.env.FAKE_ACP_MODELS;
  rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

const headers = () => ({
  Origin: base,
  'X-Stargaze-Token': stargaze.token,
  'Content-Type': 'application/json',
});
const post = (path: string, body: object = {}) =>
  fetch(base + path, { method: 'POST', headers: headers(), body: JSON.stringify(body) });
const models = async () =>
  ((await (await post('/api/models')).json()) as { models: unknown }).models;
const ready = async () => {
  for (let i = 0; i < 250; i++) {
    const session = (await (await fetch(`${base}/api/session/lane-1`)).json()) as { state: string };
    if (session.state === 'ready') return;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error('timed out');
};

test('opening the dashboard starts nothing; asking starts each agent once and is kept', async () => {
  process.env.FAKE_ACP_MODELS = 'options';
  await start({
    claude: fake('fake-claude.mjs'),
    opencode: fake('fake-acp.mjs'),
    codex: fake('fake-codex.mjs'),
  });
  for (const path of ['/api/project', '/api/agents', '/api/lanes', '/api/session/lane-1']) {
    expect((await fetch(base + path)).status).toBe(200);
  }
  expect(starts()).toEqual([]);
  const expected = {
    claude: CLAUDE,
    opencode: ACP,
    codex: [
      { id: 'gpt-big', name: 'GPT Big' },
      { id: 'gpt-small', name: 'GPT Small' },
    ],
  };
  expect(await Promise.all([models(), models()])).toEqual([expected, expected]);
  expect(await models()).toEqual(expected);
  expect(starts()).toEqual([CLAUDE_LIST_ARGS]);
});

test('models that cannot be found out are null, until a session tells them', async () => {
  process.env.FAKE_ACP_MODELS = '1';
  await start({ opencode: fake('fake-acp.mjs') });
  expect(await models()).toEqual({ opencode: null });
  await post('/api/session/lane-1/start', { agent: 'opencode' });
  await ready();
  expect(await models()).toEqual({ opencode: ACP });
});

test('a running session tells them, with no process of its own', async () => {
  await start({ claude: fake('fake-claude.mjs') });
  await post('/api/session/lane-1/start', {});
  await ready();
  expect(await models()).toEqual({ claude: CLAUDE });
  expect(starts()).toHaveLength(1);
});

test('an agent that exits or never answers gives none', async () => {
  const script = (name: string, code: string) => {
    writeFileSync(join(root, name), code);
    return { file: process.execPath, prefix: [join(root, name)] };
  };
  await start({
    claude: script('exits.mjs', 'process.exit(1);'),
    codex: script('silent.mjs', 'setInterval(() => {}, 1000);'),
  });
  expect(await models()).toEqual({ claude: null, codex: null });
});

test('the endpoint is guarded, because it starts programs', async () => {
  await start({ claude: fake('fake-claude.mjs') });
  const answer = await fetch(`${base}/api/models`, { method: 'POST', headers: { Origin: base } });
  expect(answer.status).toBe(403);
  expect(starts()).toEqual([]);
});
