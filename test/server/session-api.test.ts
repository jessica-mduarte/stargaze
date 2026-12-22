import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { createStargazeServer, HOST, type StargazeServer } from '../../src/server/server.js';
import { readRequest } from '../../src/stargaze/requests.js';
import type { Entry, SessionSnapshot } from '../../src/stargaze/session.js';

const FIXTURES = join(import.meta.dirname, '..', 'fixtures');
const NO_USER_DIR = join(FIXTURES, 'empty', 'openspec', 'specs');
const FAKE = join(import.meta.dirname, '..', 'stargaze', 'fake-claude.mjs');

let root: string;
let home: string;
let stargaze: StargazeServer;
let base: string;

async function start(
  claude: { file: string; prefix: string[] } | null = { file: process.execPath, prefix: [FAKE] },
) {
  stargaze = createStargazeServer({
    root,
    webDir: root,
    version: '0.0.0',
    userDir: NO_USER_DIR,
    home,
    deliveryGapMs: 0,
    claudeCli: claude,
    session: { mcpPollMs: 20, stopGraceMs: 500 },
  });
  base = `http://${HOST}:${await stargaze.listen(0)}`;
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'stargaze-session-api-'));
  home = mkdtempSync(join(tmpdir(), 'stargaze-session-home-'));
  cpSync(join(FIXTURES, 'sample'), root, { recursive: true });
});

afterEach(async () => {
  await stargaze.close();
  rmSync(root, { recursive: true, force: true });
  rmSync(home, { recursive: true, force: true });
});

async function post(path: string, body: unknown = {}, origin = base) {
  const response = await fetch(base + path, {
    method: 'POST',
    headers: {
      Origin: origin,
      'X-Stargaze-Token': stargaze.token,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: (await response.json()) as Record<string, unknown> };
}

const get = async (path = '/api/session/lane-1') =>
  (await (await fetch(base + path)).json()) as SessionSnapshot;

async function until(check: () => Promise<boolean>, ms = 5000) {
  const deadline = Date.now() + ms;
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error('timed out');
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}
const stateIs = (state: SessionSnapshot['state']) => async () => (await get()).state === state;
const turnCount = async () => (await get()).entries.filter((entry) => entry.kind === 'turn').length;

test('no session yet: the snapshot says none', async () => {
  await start();
  expect(await get()).toMatchObject({ state: 'none', entries: [] });
});

test('start, message, answer a prompt, interrupt and stop', async () => {
  await start();
  expect((await post('/api/session/lane-1/start')).status).toBe(200);
  expect((await post('/api/session/lane-1/start')).status).toBe(409);
  await until(stateIs('ready'));

  expect((await post('/api/session/lane-1/message', { text: 'say:hello' })).status).toBe(202);
  await until(async () => (await turnCount()) === 1);
  expect(
    (await get()).entries.some((entry) => entry.kind === 'assistant' && entry.text === 'hello'),
  ).toBe(true);

  await post('/api/session/lane-1/message', { text: 'edit:design.md' });
  await until(stateIs('waiting'));
  const prompt = (await get()).entries.find((entry) => entry.kind === 'prompt') as Extract<
    Entry,
    { kind: 'prompt' }
  >;
  expect(
    (await post(`/api/session/lane-1/prompts/${prompt.id}`, { answer: { kind: 'allow' } })).status,
  ).toBe(200);
  expect(
    (await post(`/api/session/lane-1/prompts/${prompt.id}`, { answer: { kind: 'deny' } })).status,
  ).toBe(409);
  expect(
    (await post('/api/session/lane-1/prompts/nope', { answer: { kind: 'deny' } })).status,
  ).toBe(404);
  await until(async () => (await turnCount()) === 2);

  expect((await post('/api/session/lane-1/interrupt')).status).toBe(409);
  await post('/api/session/lane-1/message', { text: 'slow' });
  await until(async () =>
    (await get()).entries.some((entry) => entry.kind === 'tool' && entry.text.startsWith('Ran')),
  );
  expect((await post('/api/session/lane-1/interrupt')).status).toBe(202);
  await until(async () => (await turnCount()) === 3);

  const stopped = await post('/api/session/lane-1/stop');
  expect(stopped.status).toBe(200);
  expect(stopped.body.state).toBe('stopped');
  expect((await post('/api/session/lane-1/message', { text: 'say:late' })).status).toBe(409);
});

test('bad bodies are refused', async () => {
  await start();
  await post('/api/session/lane-1/start');
  expect((await post('/api/session/lane-1/message', { text: '   ' })).status).toBe(400);
  expect((await post('/api/session/lane-1/message', {})).status).toBe(400);
  expect((await post('/api/session/lane-1/prompts/x', { answer: { kind: 'maybe' } })).status).toBe(
    400,
  );
  expect(
    (await post('/api/session/lane-1/prompts/x', { answer: { kind: 'allow', suggestion: -1 } }))
      .status,
  ).toBe(400);
  expect(
    (
      await post('/api/session/lane-1/prompts/x', {
        answer: { kind: 'answers', answers: { a: 1 } },
      })
    ).status,
  ).toBe(400);
  expect((await fetch(`${base}/api/session/lane-1?after=-1`)).status).toBe(400);
});

test('the transcript can be read from a sequence number', async () => {
  await start();
  await post('/api/session/lane-1/start');
  await post('/api/session/lane-1/message', { text: 'say:one' });
  await until(async () => (await turnCount()) === 1);
  const all = (await get()).entries;
  const last = all.at(-1)!.seq;
  expect(
    (await get(`/api/session/lane-1?after=${last - 1}`)).entries.map((entry) => entry.seq),
  ).toEqual([last]);
});

test('Claude Code not found: 503 with how to install it, and nothing starts', async () => {
  await start(null);
  const response = await post('/api/session/lane-1/start');
  expect(response.status).toBe(503);
  expect(String(response.body.error)).toContain('Claude Code was not found');
  expect((await get()).state).toBe('none');
});

test('a post from another origin is refused and reaches no session', async () => {
  await start();
  await post('/api/session/lane-1/start');
  await until(stateIs('ready'));
  const response = await post(
    '/api/session/lane-1/message',
    { text: 'say:evil' },
    'http://evil.example',
  );
  expect(response.status).toBe(403);
  await new Promise((resolve) => setTimeout(resolve, 100));
  expect((await get()).entries.filter((entry) => entry.kind === 'user')).toEqual([]);
});

test('a request created while the session runs goes to it and is done when the turn ends', async () => {
  await start();
  await post('/api/session/lane-1/start');
  await until(stateIs('ready'));
  const created = await post('/api/requests', { kind: 'explore', text: 'Which tasks are open?' });
  expect(created.status).toBe(201);
  const id = created.body.id as number;
  expect(created.body.state).toBe('sent');
  await until(async () => readRequest(root, id)?.state === 'done');
  const user = (await get()).entries.find((entry) => entry.kind === 'user') as Extract<
    Entry,
    { kind: 'user' }
  >;
  expect(user).toMatchObject({
    text: 'Use openspec-explore on the text below.\n\nWhich tasks are open?',
    requestId: id,
  });
});

test('a request queued before the session starts is sent to it on start', async () => {
  await start();
  const created = await post('/api/requests', { kind: 'explore', text: 'Earlier question' });
  expect(created.body.state).toBe('queued');
  await post('/api/session/lane-1/start');
  await until(async () => readRequest(root, created.body.id as number)?.state === 'done');
});

const ask = async (text: string) =>
  (await post('/api/requests', { kind: 'explore', text })).body.id as number;
const requestState = (id: number) => readRequest(root, id)?.state;
const isDone = (id: number) => async () => requestState(id) === 'done';
const userEntries = async () =>
  (await get()).entries.flatMap((entry) => (entry.kind === 'user' ? [entry] : []));
/** Starts a session and a turn that lasts until it is interrupted. */
async function startBusy() {
  await start();
  await post('/api/session/lane-1/start');
  await until(stateIs('ready'));
  await post('/api/session/lane-1/message', { text: 'slow' });
  await until(stateIs('busy'));
}

test('spec scenario: requests wait for the turn and run in order, after a typed message', async () => {
  await startBusy();
  const first = await ask('first');
  const second = await ask('second');
  await post('/api/session/lane-1/message', { text: 'say:typed' });
  expect([requestState(first), requestState(second)]).toEqual(['queued', 'queued']);
  await post('/api/session/lane-1/interrupt');
  await until(isDone(second));
  expect(requestState(first)).toBe('done');
  expect((await userEntries()).map((entry) => entry.requestId ?? entry.text)).toEqual([
    'slow',
    'say:typed',
    first,
    second,
  ]);
});

test('spec scenario: a request cancelled during a turn never reaches the session', async () => {
  await startBusy();
  const cancelled = await ask('cancel me');
  const kept = await ask('keep me');
  expect((await post(`/api/requests/${cancelled}/cancel`)).body.state).toBe('cancelled');
  expect((await get()).state).toBe('busy');
  await post('/api/session/lane-1/interrupt');
  await until(isDone(kept));
  expect(requestState(cancelled)).toBe('cancelled');
  expect((await userEntries()).map((entry) => entry.requestId)).toEqual([undefined, kept]);
});

test('spec scenario: a waiting request outlives the session and goes to the next one', async () => {
  await startBusy();
  const id = await ask('later');
  await post('/api/session/lane-1/stop');
  expect(requestState(id)).toBe('queued');
  await post('/api/session/lane-1/start');
  await until(isDone(id));
});

test('spec scenario: a session that ends before it is ready leaves the request queued', async () => {
  // The program exits at once, as when the agent refuses to open a session.
  await start({ file: process.execPath, prefix: ['-e', 'process.exit(1)', '--'] });
  const id = await ask('Which tasks are open?');
  await post('/api/session/lane-1/start');
  await until(stateIs('ended'));
  expect(requestState(id)).toBe('queued');
});

const waitingOf = async (id: number) => {
  const { requests } = (await (await fetch(`${base}/api/requests`)).json()) as {
    requests: { id: number; waiting?: unknown }[];
  };
  return requests.find((request) => request.id === id)?.waiting;
};

test('spec scenario: the waiting reason follows the session', async () => {
  await startBusy();
  const id = await ask('edit something');
  // A typed message is running: the agent is busy, with no request to name.
  expect(await waitingOf(id)).toEqual({ reason: 'no-lane', requests: [] });
  await post('/api/session/lane-1/stop');
  expect(await waitingOf(id)).toEqual({ reason: 'no-agent' });
});

/** An agent that never ends a turn, so a request keeps running. */
function silentAgent(): string {
  const silent = join(root, 'silent.mjs');
  writeFileSync(
    silent,
    `import(${JSON.stringify(pathToFileURL(FAKE).href)});
const write = process.stdout.write.bind(process.stdout);
process.stdout.write = (line) => (line.includes('"type":"result"') ? true : write(line));`,
  );
  return silent;
}

test('spec scenario: a request behind another one names it', async () => {
  await start({ file: process.execPath, prefix: [silentAgent()] });
  await post('/api/session/lane-1/start');
  await until(stateIs('ready'));
  const first = await ask('first');
  const second = await ask('second');
  expect(requestState(first)).toBe('sent');
  expect(await waitingOf(second)).toEqual({ reason: 'no-lane', requests: [first] });
  expect(await waitingOf(first)).toBeUndefined();
});

test('spec scenario: an implement request the agent is working on is not replaced', async () => {
  const consent = { continueAnyway: {} };
  const implement = (extra = {}) =>
    post('/api/requests', { kind: 'implement', change: 'add-login', ...consent, ...extra });
  await startBusy();
  const id = (await implement()).body.id as number;
  expect((await implement()).body).toMatchObject({ existing: id, replaceable: true });

  // It starts between the refusal and the user's choice to replace it, in a session whose
  // agent keeps working on it.
  await post('/api/session/lane-1/stop');
  await stargaze.close();
  await start({ file: process.execPath, prefix: [silentAgent()] });
  await post('/api/session/lane-1/start');
  await until(async () => requestState(id) === 'sent');
  const refused = await implement({ replace: id });
  expect(refused.status).toBe(409);
  expect(refused.body).toMatchObject({ existing: id, replaceable: false });
  expect(requestState(id)).toBe('sent');

  // Once the session stops, it pauses and can be replaced.
  await post('/api/session/lane-1/stop');
  expect(requestState(id)).toBe('paused');
  expect((await implement()).body).toMatchObject({ existing: id, replaceable: true });
  expect((await implement({ replace: id })).status).toBe(201);
  expect(requestState(id)).toBe('cancelled');
});

test('the page is told to read the requests again when a turn starts and when it ends', async () => {
  await start();
  await post('/api/session/lane-1/start');
  await until(stateIs('ready'));
  const seen: string[] = [];
  stargaze.onInvalidate((scopes) => {
    if (scopes.includes('requests')) seen.push('requests');
  });
  await post('/api/session/lane-1/message', { text: 'slow' });
  await until(stateIs('busy'));
  await until(async () => seen.length > 0);
  seen.length = 0;
  await post('/api/session/lane-1/interrupt');
  await until(stateIs('ready'));
  await until(async () => seen.length > 0);
});

/** A minimal SSE client over fetch. */
async function events() {
  const controller = new AbortController();
  const response = await fetch(`${base}/api/events`, { signal: controller.signal });
  const reader = response.body!.getReader();
  const decoder = new TextDecoder();
  let text = '';
  const parsed = () =>
    text
      .split('\n\n')
      .filter((block) => block.startsWith('data: '))
      .map(
        (block) =>
          JSON.parse(block.slice('data: '.length)) as {
            type: string;
            event?: { type: string; entry?: Entry };
          },
      );
  const waitFor = async (predicate: () => boolean) => {
    const deadline = Date.now() + 8000;
    while (!predicate()) {
      if (Date.now() > deadline) throw new Error(`timed out: ${text}`);
      const { value } = await reader.read();
      text += decoder.decode(value, { stream: true });
    }
  };
  return { parsed, waitFor, close: () => controller.abort() };
}

test('session entries reach event clients in order, and changed events still work', async () => {
  await start();
  const client = await events();
  await post('/api/session/lane-1/start');
  await until(stateIs('ready'));
  await post('/api/session/lane-1/message', { text: 'say:streamed' });
  const sessionEntries = () =>
    client
      .parsed()
      .flatMap((message) =>
        message.type === 'session' && message.event?.type === 'entry' ? [message.event.entry!] : [],
      );
  await client.waitFor(() => sessionEntries().some((entry) => entry.kind === 'turn'));
  expect(sessionEntries().map((entry) => entry.kind)).toEqual([
    'notice',
    'user',
    'assistant',
    'turn',
  ]);
  const seqs = sessionEntries().map((entry) => entry.seq);
  expect(seqs).toEqual([...seqs].sort((a, b) => a - b));
  expect(
    client
      .parsed()
      .some((message) => message.type === 'session' && message.event?.type === 'state'),
  ).toBe(true);

  stargaze.refresh(['groups']);
  await client.waitFor(() => client.parsed().some((message) => message.type === 'changed'));
  client.close();
});

test('closing the server stops the session and leaves no process behind', async () => {
  const pidFile = join(root, 'fake.pid');
  process.env.FAKE_CLAUDE_PID = pidFile;
  try {
    await start();
    await post('/api/session/lane-1/start');
    await until(stateIs('ready'));
  } finally {
    delete process.env.FAKE_CLAUDE_PID;
  }
  await post('/api/session/lane-1/message', { text: 'slow' });
  await until(stateIs('busy'));
  const pid = Number(readFileSync(pidFile, 'utf8'));
  expect(isAlive(pid)).toBe(true);
  await stargaze.close();
  expect(isAlive(pid)).toBe(false);
  await start(); // A fresh server so afterEach has one to close.
});

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}
