import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import {
  AgentSession,
  DENY_MESSAGE,
  type Entry,
  type SessionEvent,
  type SessionOptions,
  type SessionState,
} from '../../src/stargaze/session.js';

const FAKE = join(import.meta.dirname, 'fake-claude.mjs');

let dir: string;
let session: AgentSession;
let events: SessionEvent[];

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'stargaze-session-'));
  events = [];
});

afterEach(async () => {
  await session?.stop('shutdown');
  rmSync(dir, { recursive: true, force: true });
});

function startSession(options: Partial<SessionOptions> = {}, env: Record<string, string> = {}) {
  Object.assign(process.env, { FAKE_CLAUDE_LOG: join(dir, 'received.jsonl'), ...env });
  session = new AgentSession({
    root: dir,
    command: { file: process.execPath, prefix: [FAKE] },
    mcpPollMs: 20,
    stopGraceMs: 500,
    ...options,
  });
  session.subscribe((event) => events.push(event));
  session.start();
  for (const key of Object.keys(env)) delete process.env[key];
}

/** Every line the fake received, parsed. */
// The fields the tests read from the lines the fake received.
interface Received {
  type?: string;
  request?: { subtype?: string };
  response: {
    request_id?: string;
    response: { updatedPermissions?: unknown } & Record<string, unknown>;
  };
}

const received = (): Received[] =>
  readFileSync(join(dir, 'received.jsonl'), 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line));

async function until(check: () => boolean, ms = 5000) {
  const deadline = Date.now() + ms;
  while (!check()) {
    if (Date.now() > deadline) throw new Error('timed out');
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

const state = () => session.snapshot().state;
const waitState = (target: SessionState) => until(() => state() === target);
const entries = (kind?: Entry['kind']) =>
  session.snapshot().entries.filter((entry) => !kind || entry.kind === kind);
const turns = () => entries('turn').length;
const lastPrompt = () => entries('prompt').at(-1) as Extract<Entry, { kind: 'prompt' }>;

// 3.1: process, stream, transcript, states, queue, stderr

test('one turn: the message goes in as a user message and the answer comes back', async () => {
  startSession();
  await waitState('ready');
  session.send('say:Hello there');
  expect(state()).toBe('busy');
  await until(() => turns() === 1);
  expect(state()).toBe('ready');
  expect(entries().map((entry) => [entry.kind, 'text' in entry ? entry.text : ''])).toEqual([
    ['notice', 'Session started.'],
    ['user', 'say:Hello there'],
    ['assistant', 'Hello there'],
    ['turn', ''],
  ]);
  const snapshot = session.snapshot();
  expect(snapshot.sessionId).toBe('fake-session');
  expect(snapshot.agentVersion).toBe('9.9.9-fake');
  expect(snapshot.cost).toBe(0.01);
  // The account from `initialize` is never kept.
  expect(JSON.stringify(snapshot)).not.toContain('secret@example.com');
  const sent = received().filter((line) => line.type === 'user');
  expect(sent).toEqual([{ type: 'user', message: { role: 'user', content: 'say:Hello there' } }]);
});

test('the first message waits until no MCP server is pending', async () => {
  startSession({}, { FAKE_CLAUDE_PENDING_MCP: '3' });
  session.send('say:first');
  expect(state()).toBe('starting');
  expect(session.snapshot().waiting).toBe(1);
  await until(() => turns() === 1);
  const lines = received();
  const polls = lines.filter((line) => line.request?.subtype === 'mcp_status').length;
  expect(polls).toBe(4);
  expect(lines.findIndex((line) => line.type === 'user')).toBeGreaterThan(
    lines.findLastIndex((line) => line.request?.subtype === 'mcp_status'),
  );
});

test('the MCP wait gives up after its limit', async () => {
  startSession({ mcpWaitMs: 150 }, { FAKE_CLAUDE_PENDING_MCP: '1000' });
  await waitState('ready');
});

test('two messages sent during a turn go out in order, one per turn', async () => {
  startSession();
  await waitState('ready');
  session.send('slow');
  session.send('say:one');
  session.send('say:two');
  expect(session.snapshot().waiting).toBe(2);
  session.interrupt();
  await until(() => turns() === 3);
  expect(entries('user').map((entry) => (entry as { text: string }).text)).toEqual([
    'slow',
    'say:one',
    'say:two',
  ]);
  expect(entries('assistant').map((entry) => (entry as { text: string }).text)).toEqual([
    'one',
    'two',
  ]);
});

test('the session is free only when ready with no message waiting, and names its request', async () => {
  startSession();
  expect(state()).toBe('starting');
  expect(session.free).toBe(false);
  await waitState('ready');
  expect(session.free).toBe(true);

  session.send('edit:design.md', 5);
  expect(state()).toBe('busy');
  expect([session.free, session.requestId]).toEqual([false, 5]);
  await waitState('waiting');
  expect([session.free, session.requestId]).toEqual([false, 5]);

  // The state is ready for a moment between turns, but the typed message goes first.
  const freeWhenReady: boolean[] = [];
  session.subscribe((event) => {
    if (event.type === 'state' && event.snapshot.state === 'ready')
      freeWhenReady.push(session.free);
  });
  session.send('say:typed');
  session.answer(lastPrompt().id, { kind: 'allow' });
  await until(() => turns() === 2);
  expect(freeWhenReady).toEqual([false, true]);
  expect([session.free, session.requestId]).toEqual([true, undefined]);

  await session.stop('user');
  expect(session.free).toBe(false);
});

test('no request is named once its session stopped or ended during the turn', async () => {
  startSession();
  await waitState('ready');
  session.send('slow', 5);
  expect(session.requestId).toBe(5);
  await session.stop('user');
  expect(session.requestId).toBeUndefined();

  session.start();
  await waitState('ready');
  session.send('crash', 6);
  expect(session.requestId).toBe(6);
  await waitState('ended');
  expect(session.requestId).toBeUndefined();
});

test('an unparsable line is ignored', async () => {
  startSession();
  await waitState('ready');
  session.send('garbage');
  await until(() => turns() === 1);
  expect(entries('assistant')).toHaveLength(1);
  expect(state()).toBe('ready');
});

test('an unexpected exit ends the session with the last stderr lines', async () => {
  startSession();
  await waitState('ready');
  session.send('crash');
  await waitState('ended');
  expect(session.snapshot().reason).toBe('boom: something broke\nsecond line');
  expect(entries('notice').at(-1)).toMatchObject({ text: expect.stringContaining('boom') });
  expect(session.running).toBe(false);
});

test('not logged in ends the session with Claude Code message', async () => {
  startSession();
  await waitState('ready');
  session.send('nologin');
  await waitState('ended');
  expect(session.snapshot().reason).toBe('Not logged in · Please run /login');
});

test('a program that cannot be started ends the session', async () => {
  session = new AgentSession({
    root: dir,
    command: { file: join(dir, 'missing-claude.exe'), prefix: [] },
  });
  session.start();
  await waitState('ended');
  expect(session.snapshot().reason).toMatch(/ENOENT/);
});

test('control requests Stargaze does not support are answered with an error', async () => {
  startSession();
  await waitState('ready');
  session.send('hook');
  await until(() => turns() === 1);
  await until(() => received().some((line) => line.response?.request_id === 'hook-1'));
  expect(received().find((line) => line.response?.request_id === 'hook-1')).toEqual({
    type: 'control_response',
    response: { subtype: 'error', request_id: 'hook-1', error: 'Not supported by Stargaze.' },
  });
});

test('the transcript is capped and events carry every entry in order', async () => {
  startSession({ maxEntries: 3 });
  await waitState('ready');
  const ended = () =>
    events.filter((event) => event.type === 'entry' && event.entry.kind === 'turn').length;
  session.send('say:a');
  await until(() => ended() === 1);
  session.send('say:b');
  await until(() => ended() === 2);
  expect(session.snapshot().entries.map((entry) => entry.seq)).toEqual([5, 6, 7]);
  const seqs = events.flatMap((event) => (event.type === 'entry' ? [event.entry.seq] : []));
  expect(seqs).toEqual([1, 2, 3, 4, 5, 6, 7]);
  expect(session.snapshot(6).entries.map((entry) => entry.seq)).toEqual([7]);
});

test('usage is on each turn that reported it, and the snapshot has the session totals', async () => {
  startSession({ maxEntries: 3 });
  await waitState('ready');
  expect(session.snapshot().usage).toBeNull();
  session.send('say:none');
  await until(() => turns() === 1);
  expect(entries('turn')[0]).not.toHaveProperty('usage');
  expect(session.snapshot().usage).toBeNull();
  const once = { input: 12000, output: 1500, cacheRead: 40000, cacheWrite: 300 };
  const twice = { input: 24000, output: 3000, cacheRead: 80000, cacheWrite: 600 };
  session.send('tokens');
  await until(() => session.snapshot().usage?.input === 12000);
  expect(entries('turn').at(-1)).toMatchObject({ usage: once });
  // The totals also count turns the capped transcript has dropped.
  session.send('tokens');
  await until(() => session.snapshot().usage?.input === 24000);
  expect(session.snapshot().usage).toEqual(twice);
  // The page gets the totals with the state that follows the turn.
  const last = events.findLast((event) => event.type === 'state');
  expect(last).toMatchObject({ snapshot: { state: 'ready', usage: twice } });
  // A new session starts at none.
  await session.stop();
  session.start();
  expect(session.snapshot().usage).toBeNull();
});

// 3.2: permission and question prompts

const responseTo = (id: string) =>
  received().find((line) => line.type === 'control_response' && line.response.request_id === id);

test('allow: the exact control response, and the turn continues', async () => {
  startSession();
  await waitState('ready');
  session.send(`edit:${join(dir, 'design.md')}`);
  await waitState('waiting');
  const prompt = lastPrompt();
  expect(prompt).toMatchObject({
    tool: 'Write',
    summary: 'Write design.md',
    status: 'open',
    suggestions: ['accept edits for this session', 'always allow Write for this session'],
  });
  expect(session.answer(prompt.id, { kind: 'allow' })).toBe('ok');
  await until(() => turns() === 1);
  expect(responseTo('perm-1')).toEqual({
    type: 'control_response',
    response: {
      subtype: 'success',
      request_id: 'perm-1',
      response: {
        behavior: 'allow',
        updatedInput: { file_path: join(dir, 'design.md'), content: 'x' },
      },
    },
  });
  expect(lastPrompt().status).toBe('allowed');
  expect(entries('assistant').at(-1)).toMatchObject({ text: 'edited' });
});

test('the tool line of a call that asks permission is replaced by its prompt', async () => {
  startSession();
  await waitState('ready');
  const events: SessionEvent[] = [];
  session.subscribe((event) => events.push(event));
  session.send(`edit:${join(dir, 'design.md')}`);
  await waitState('waiting');
  expect(entries('tool')).toMatchObject([{ text: 'Edited design.md', replaced: true }]);
  expect(events).toContainEqual({
    type: 'update',
    entry: expect.objectContaining({ kind: 'tool', replaced: true }),
  });
});

test('deny: the agent is told the user refused', async () => {
  startSession();
  await waitState('ready');
  session.send('edit:notes.md');
  await waitState('waiting');
  session.answer(lastPrompt().id, { kind: 'deny' });
  await until(() => turns() === 1);
  expect(responseTo('perm-1')!.response.response).toEqual({
    behavior: 'deny',
    message: DENY_MESSAGE,
  });
  expect(lastPrompt().status).toBe('denied');
  expect(entries('assistant').at(-1)).toMatchObject({ text: 'refused' });
  // The denial is shown by the prompt, not repeated as a tool error.
  expect(entries('tool').filter((entry) => (entry as { error?: boolean }).error)).toEqual([]);
});

test('accept edits for the session passes the suggestions back', async () => {
  startSession();
  await waitState('ready');
  session.send('edit:a.md');
  await waitState('waiting');
  session.answer(lastPrompt().id, { kind: 'allow', suggestion: 0 });
  await until(() => turns() === 1);
  expect(responseTo('perm-1')!.response.response.updatedPermissions).toEqual([
    { type: 'setMode', mode: 'acceptEdits', destination: 'session' },
  ]);
  expect(session.snapshot().permissionMode).toBe('acceptEdits');
  expect(lastPrompt().applied).toBe('accept edits for this session');
});

test('a tool allowed for the session stops asking until the session ends', async () => {
  startSession();
  await waitState('ready');
  session.send('ps:one');
  await waitState('waiting');
  const { id, suggestions } = lastPrompt();
  const choice = suggestions.indexOf('always allow PowerShell for this session');
  session.answer(id, { kind: 'allow', suggestion: choice });
  await until(() => turns() === 1);
  session.send('ps:two');
  await until(() => turns() === 2);
  expect(entries('assistant').at(-1)).toMatchObject({ text: 'ran two' });
  expect(entries('prompt')).toHaveLength(1);
  // A new session starts without the rule.
  await session.stop();
  session.start();
  await waitState('ready');
  session.send('ps:three');
  await waitState('waiting');
  expect(lastPrompt()).toMatchObject({ summary: 'PowerShell: three', status: 'open' });
});

test('a question gets the answers keyed by question text', async () => {
  startSession();
  await waitState('ready');
  session.send('ask');
  await waitState('waiting');
  const prompt = lastPrompt();
  expect(prompt.questions?.[0]?.question).toBe('Which storage?');
  session.answer(prompt.id, { kind: 'answers', answers: { 'Which storage?': 'SQLite' } });
  await until(() => turns() === 1);
  expect(entries('assistant').at(-1)).toMatchObject({
    text: 'answers: {"Which storage?":"SQLite"}',
  });
  expect(lastPrompt().status).toBe('answered');
  // The AskUserQuestion tool use is shown as its prompt, not as a tool line.
  expect(entries('tool')).toEqual([]);
});

test('the first answer wins; a second one is refused', async () => {
  startSession();
  await waitState('ready');
  session.send('edit:a.md');
  await waitState('waiting');
  const { id } = lastPrompt();
  expect(session.answer(id, { kind: 'allow' })).toBe('ok');
  expect(session.answer(id, { kind: 'deny' })).toBe('answered');
  expect(session.answer('unknown', { kind: 'deny' })).toBe('not-found');
  await until(() => turns() === 1);
  expect(received().filter((line) => line.response?.request_id === id)).toHaveLength(1);
});

// 3.4: stop, interrupt, idle stop, shutdown

test('interrupt stops the turn and keeps the session usable', async () => {
  startSession();
  await waitState('ready');
  session.send('slow');
  await until(() => entries('tool').length === 1);
  expect(session.interrupt()).toBe(true);
  await until(() => turns() === 1);
  expect(entries('turn').at(-1)).toMatchObject({ outcome: 'stopped' });
  expect(received().some((line) => line.request?.subtype === 'interrupt')).toBe(true);
  expect(state()).toBe('ready');
  session.send('say:still here');
  await until(() => turns() === 2);
  expect(entries('assistant').at(-1)).toMatchObject({ text: 'still here' });
});

test('interrupt cancels an open prompt', async () => {
  startSession();
  await waitState('ready');
  session.send('edit:a.md');
  await waitState('waiting');
  expect(session.interrupt()).toBe(true);
  expect(lastPrompt().status).toBe('cancelled');
  expect(state()).toBe('busy');
  await until(() => turns() === 1);
  expect(entries('turn').at(-1)).toMatchObject({ outcome: 'stopped' });
  expect(session.interrupt()).toBe(false); // Nothing left to stop once the turn is over.
});

test('idle stop fires only when no turn runs and no prompt is open', async () => {
  startSession({ idleMs: 150 });
  await waitState('ready');
  session.send('edit:a.md');
  await waitState('waiting');
  await new Promise((resolve) => setTimeout(resolve, 300));
  expect(state()).toBe('waiting');
  session.answer(lastPrompt().id, { kind: 'allow' });
  await waitState('stopped');
  expect(session.snapshot().reason).toBe('idle');
  expect(entries('notice').at(-1)).toMatchObject({
    text: 'Session stopped after being idle for an hour.',
  });
});

test('stop by the user ends the process and keeps the transcript', async () => {
  startSession();
  await waitState('ready');
  session.send('say:hi');
  await until(() => turns() === 1);
  await session.stop('user');
  expect(state()).toBe('stopped');
  expect(session.running).toBe(false);
  expect(entries('assistant')).toHaveLength(1);
  expect(() => session.send('say:again')).toThrow('No session is running.');
});

test('stop kills a process that ignores its closed input', async () => {
  startSession({ stopGraceMs: 100 });
  await waitState('ready');
  session.send('slow');
  await until(() => entries('tool').length === 1);
  const started = Date.now();
  await session.stop('shutdown');
  expect(state()).toBe('stopped');
  expect(Date.now() - started).toBeLessThan(3000);
});

test('a second start while running is refused; after a stop it starts fresh', async () => {
  startSession();
  await waitState('ready');
  expect(() => session.start()).toThrow('already running');
  await session.stop();
  session.start();
  await waitState('ready');
  expect(entries().map((entry) => entry.kind)).toEqual(['notice']);
});
