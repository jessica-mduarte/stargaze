import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import type { AgentId } from '../../src/stargaze/agents.js';
import { ALWAYS_LABEL, LOGIN_HINT, NO_MODEL_CHOICE } from '../../src/stargaze/drivers/acp.js';
import { CODEX_LOGIN, SESSION_LABEL } from '../../src/stargaze/drivers/codex.js';
import {
  AgentSession,
  type Entry,
  SESSION_ARGS,
  type SessionState,
} from '../../src/stargaze/session.js';
import type { AgentModel } from '../../src/stargaze/models.js';

/*
 * The ACP and Codex drivers through the real session core, against fake agents that speak
 * each protocol (add-agent-choice design D9).
 */

let dir: string;
let session: AgentSession;
let learned: [AgentId, AgentModel[]][];

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'stargaze-drivers-'));
  learned = [];
});

afterEach(async () => {
  await session?.stop('shutdown');
  delete process.env.FAKE_AGENT_NOLOGIN;
  delete process.env.FAKE_ACP_MODELS;
  delete process.env.FAKE_CLAUDE_ARGS;
  rmSync(dir, { recursive: true, force: true });
});

function start(agent: AgentId, fake: string, env: Record<string, string> = {}, model?: string) {
  const log = join(dir, 'received.jsonl');
  Object.assign(process.env, { FAKE_AGENT_LOG: log, FAKE_CLAUDE_LOG: log, ...env });
  session = new AgentSession({
    root: dir,
    command: { file: process.execPath, prefix: [] },
    clientVersion: '0.4.0',
    stopGraceMs: 500,
    onModels: (id, models) => learned.push([id, models]),
  });
  session.start({
    agent,
    model,
    command: { file: process.execPath, prefix: [join(import.meta.dirname, fake)] },
  });
}

/** A line the fake received: only the fields the tests read. */
interface Received {
  jsonrpc?: string;
  method?: string;
  params?: Record<string, unknown>;
  result?: { outcome?: unknown; decision?: unknown };
  response?: { request_id?: string; response?: Record<string, unknown> };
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
const turns = () => entries('turn') as Extract<Entry, { kind: 'turn' }>[];
const prompts = () => entries('prompt') as Extract<Entry, { kind: 'prompt' }>[];
const texts = () =>
  entries()
    .filter((entry) => entry.kind !== 'turn' && entry.kind !== 'prompt')
    .map((entry) => [
      entry.kind,
      'text' in entry ? entry.text : '',
      'error' in entry && entry.error ? 'error' : '',
    ]);

const usages = () => turns().map((turn) => turn.usage);

describe('Claude Code', () => {
  test('the usage of the result message is the turn usage; without one there is none', async () => {
    start('claude', 'fake-claude.mjs');
    await waitState('ready');
    session.send('tokens');
    session.send('say:hi');
    await until(() => turns().length === 2);
    expect(usages()).toEqual([
      { input: 12000, output: 1500, cacheRead: 40000, cacheWrite: 300 },
      undefined,
    ]);
  });
});

describe('the chosen model (add-lane-models 2.2)', () => {
  const params = (method: string) => received().find((line) => line.method === method)?.params;
  const args = async (model?: string) => {
    const file = join(dir, 'args.jsonl');
    start('claude', 'fake-claude.mjs', { FAKE_CLAUDE_ARGS: file }, model);
    await waitState('ready');
    return JSON.parse(readFileSync(file, 'utf8')) as string[];
  };

  test('Claude Code gets it as an argument, and reports what it offers', async () => {
    expect(await args('opus')).toEqual([...SESSION_ARGS, '--model', 'opus']);
    expect(session.snapshot().model).toBe('opus');
    expect(learned).toEqual([
      [
        'claude',
        [
          { id: 'opus', name: 'Opus 5.6' },
          { id: 'claude-sonnet-5-5', name: 'Sonnet 5.5' },
        ],
      ],
    ]);
  });

  test('Claude Code without one starts as before', async () => {
    expect(await args()).toEqual(SESSION_ARGS);
    expect(session.snapshot().model).toBeNull();
  });

  test.each(['cursor', 'opencode'] as const)(
    '%s gets it before the first message',
    async (agent) => {
      start(agent, 'fake-acp.mjs', { FAKE_ACP_MODELS: '1' }, 'y/two');
      await waitState('ready');
      expect(params('session/set_config_option')).toEqual({
        sessionId: 'acp-session',
        configId: 'the-model',
        value: 'y/two',
      });
      expect(learned).toEqual([
        [
          agent,
          [
            { id: 'x/one', name: 'One' },
            { id: 'y/two', name: 'Two' },
          ],
        ],
      ]);
    },
  );

  test('ACP without one sets nothing, and one it cannot take ends the session', async () => {
    start('opencode', 'fake-acp.mjs', { FAKE_ACP_MODELS: '1' });
    await waitState('ready');
    expect(params('session/set_config_option')).toBeUndefined();
    await session.stop();
    delete process.env.FAKE_ACP_MODELS;
    start('opencode', 'fake-acp.mjs', {}, 'y/two');
    await waitState('ended');
    expect(session.snapshot().reason).toBe(NO_MODEL_CHOICE);
  });

  test('Codex gets it with the new thread, and nothing without one', async () => {
    start('codex', 'fake-codex.mjs', {}, 'gpt-small');
    await waitState('ready');
    expect(params('thread/start')).toEqual({ cwd: dir, model: 'gpt-small' });
    await session.stop();
    rmSync(join(dir, 'received.jsonl'));
    start('codex', 'fake-codex.mjs');
    await waitState('ready');
    expect(params('thread/start')).toEqual({ cwd: dir });
  });

  test.each([
    ['opencode', 'fake-acp.mjs'],
    ['codex', 'fake-codex.mjs'],
  ] as const)('spec scenario: %s refuses the model and the session ends', async (agent, fake) => {
    start(agent, fake, { FAKE_ACP_MODELS: '1' }, 'bad-model');
    await waitState('ended');
    expect(session.snapshot().reason).toContain('Unknown model bad-model');
  });
});

describe('Claude Code permission choices', () => {
  const SESSION_ALLOW = 'always allow PowerShell for this session';
  const ask = async (text: string) => {
    start('claude', 'fake-claude.mjs');
    await waitState('ready');
    session.send(text);
    await until(() => prompts().length === 1);
    return prompts()[0]!;
  };

  test('allowing the whole tool for the session is added after the agent own choices', async () => {
    const prompt = await ask('ps:npm test');
    // Neither a rule for one command nor one saved in a file is the same choice.
    expect(prompt.suggestions).toEqual([
      'always allow PowerShell(npm test) for this session',
      'always allow PowerShell in this project (saved in .claude/settings.local.json)',
      SESSION_ALLOW,
    ]);
    session.answer(prompt.id, { kind: 'allow', suggestion: 2 });
    await until(() => turns().length === 1);
    expect(prompts()[0]).toMatchObject({ status: 'allowed', applied: SESSION_ALLOW });
    const answer = received().find((line) => line.response?.request_id === prompt.id);
    expect(answer!.response!.response).toEqual({
      behavior: 'allow',
      updatedInput: { command: 'npm test' },
      updatedPermissions: [
        {
          type: 'addRules',
          rules: [{ toolName: 'PowerShell' }],
          behavior: 'allow',
          destination: 'session',
        },
      ],
    });
  });

  test('it is shown once when the agent already offers it', async () => {
    expect((await ask('psoffered:npm test')).suggestions).toEqual([SESSION_ALLOW]);
  });

  test.each(['ask', 'plan'])('it is not offered on the "%s" prompt', async (text) => {
    expect((await ask(text)).suggestions).toEqual([]);
  });
});

describe('ACP (Cursor, OpenCode)', () => {
  test('usage comes only from a usage block the agent sent for the turn', async () => {
    start('opencode', 'fake-acp.mjs');
    await waitState('ready');
    for (const text of ['tokens', 'endtokens', 'context', 'say:hi']) session.send(text);
    await until(() => turns().length === 4);
    expect(usages()).toEqual([
      // Two model calls added up; cached tokens are taken out of the input.
      { input: 750, output: 200, cacheRead: 1200, cacheWrite: 50 },
      { input: 400, output: 100, cacheRead: 600, cacheWrite: null },
      undefined,
      undefined,
    ]);
  });

  test('handshake with no file system or terminal, then a turn with streamed text', async () => {
    start('opencode', 'fake-acp.mjs');
    await waitState('ready');
    const [init, created] = received();
    expect(init).toMatchObject({
      jsonrpc: '2.0',
      method: 'initialize',
      params: {
        protocolVersion: 1,
        clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false },
        clientInfo: { name: 'stargaze', version: '0.4.0' },
      },
    });
    expect(created).toMatchObject({ method: 'session/new', params: { cwd: dir, mcpServers: [] } });
    expect(session.snapshot()).toMatchObject({
      agent: 'opencode',
      agentVersion: '1.2.3',
      sessionId: 'acp-session',
    });

    session.send('say:Hello there');
    await until(() => turns().length === 1);
    expect(turns()[0]!.outcome).toBe('done');
    // Thoughts are not shown; the two chunks are one entry.
    expect(texts()).toEqual([
      ['notice', 'Session started.', ''],
      ['user', 'say:Hello there', ''],
      ['assistant', 'Hello there', ''],
    ]);
    // The text goes in unchanged.
    expect(received().find((line) => line.method === 'session/prompt')!.params).toEqual({
      sessionId: 'acp-session',
      prompt: [{ type: 'text', text: 'say:Hello there' }],
    });
  });

  test('a permission prompt: Allow picks allow_once; the tool line is replaced by the card', async () => {
    start('cursor', 'fake-acp.mjs');
    await waitState('ready');
    session.send('edit:design.md');
    await until(() => prompts().length === 1);
    expect(state()).toBe('waiting');
    expect(prompts()[0]).toMatchObject({
      tool: 'edit',
      summary: 'Edit design.md',
      input: { path: 'design.md' },
      suggestions: [ALWAYS_LABEL],
      status: 'open',
    });
    expect(entries('tool')[0]).toMatchObject({ text: 'Edit design.md', replaced: true });
    expect(session.answer(prompts()[0]!.id, { kind: 'allow' })).toBe('ok');
    await until(() => turns().length === 1);
    expect(entries('assistant').at(-1)).toMatchObject({ text: 'edited with once' });
    expect(prompts()[0]!.status).toBe('allowed');
    const answer = received().find((line) => line.result?.outcome);
    expect(answer!.result).toEqual({ outcome: { outcome: 'selected', optionId: 'once' } });
  });

  test('the "always" choice and Deny', async () => {
    start('cursor', 'fake-acp.mjs');
    await waitState('ready');
    session.send('edit:a.md');
    await until(() => prompts().length === 1);
    session.answer(prompts()[0]!.id, { kind: 'allow', suggestion: 0 });
    await until(() => turns().length === 1);
    expect(prompts()[0]).toMatchObject({ status: 'allowed', applied: ALWAYS_LABEL });
    expect(entries('assistant').at(-1)).toMatchObject({ text: 'edited with always' });

    session.send('edit:b.md');
    await until(() => prompts().length === 2);
    session.answer(prompts()[1]!.id, { kind: 'deny' });
    await until(() => turns().length === 2);
    expect(prompts()[1]!.status).toBe('denied');
    expect(entries('assistant').at(-1)).toMatchObject({ text: 'denied' });
  });

  test('Stop sends session/cancel and answers open permission requests as cancelled', async () => {
    start('opencode', 'fake-acp.mjs');
    await waitState('ready');
    session.send('edit:c.md');
    await until(() => prompts().length === 1);
    expect(session.interrupt()).toBe(true);
    await until(() => turns().length === 1);
    expect(turns()[0]!.outcome).toBe('stopped');
    expect(prompts()[0]!.status).toBe('cancelled');
    const lines = received();
    expect(lines.find((line) => line.method === 'session/cancel')!.params).toEqual({
      sessionId: 'acp-session',
    });
    expect(lines.find((line) => line.result?.outcome)!.result).toEqual({
      outcome: { outcome: 'cancelled' },
    });
    // The session stays usable.
    session.send('say:again');
    await until(() => turns().length === 2);
    expect(turns()[1]!.outcome).toBe('done');
  });

  test('a stop during a running tool ends the turn as stopped', async () => {
    start('opencode', 'fake-acp.mjs');
    await waitState('ready');
    session.send('slow');
    await until(() => entries('tool').length === 1);
    expect(entries('tool')[0]).toMatchObject({ text: 'Run `npm test`' });
    session.interrupt();
    await until(() => turns().length === 1);
    expect(turns()[0]!.outcome).toBe('stopped');
  });

  test('a client method Stargaze does not offer gets an error, and the turn goes on', async () => {
    start('opencode', 'fake-acp.mjs');
    await waitState('ready');
    session.send('fs');
    await until(() => turns().length === 1);
    expect(entries('assistant').at(-1)).toMatchObject({ text: 'fs error -32601' });
  });

  test('a refusal ends the turn as an error with its reason; garbage lines are ignored', async () => {
    start('opencode', 'fake-acp.mjs');
    await waitState('ready');
    session.send('refuse');
    await until(() => turns().length === 1);
    expect(turns()[0]).toMatchObject({ outcome: 'error', error: 'The agent refused to continue.' });
    session.send('garbage');
    await until(() => turns().length === 2);
    expect(turns()[1]!.outcome).toBe('done');
  });

  test('auth required ends the session with the agent message and the login hint', async () => {
    start('opencode', 'fake-acp.mjs', { FAKE_AGENT_NOLOGIN: '1' });
    await waitState('ended');
    expect(session.snapshot().reason).toBe(`Authentication required. ${LOGIN_HINT}`);
  });

  test('an unexpected exit ends the session with the stderr lines', async () => {
    start('cursor', 'fake-acp.mjs');
    await waitState('ready');
    session.send('crash');
    await waitState('ended');
    expect(session.snapshot().reason).toBe('agent failure line 1\nagent failure line 2');
  });
});

describe('Codex app-server', () => {
  test('a turn usage is the growth of the thread total over all its model calls', async () => {
    start('codex', 'fake-codex.mjs');
    await waitState('ready');
    for (const text of ['tokens', 'say:hi', 'tokens']) session.send(text);
    await until(() => turns().length === 3);
    const each = { input: 800, output: 200, cacheRead: 1200, cacheWrite: 100 };
    expect(usages()).toEqual([each, undefined, each]);
  });

  test('handshake without the jsonrpc field, account check, thread, and a streamed turn', async () => {
    start('codex', 'fake-codex.mjs');
    await waitState('ready');
    const lines = received();
    expect(lines.map((line) => line.method)).toEqual([
      'initialize',
      'initialized',
      'account/read',
      'thread/start',
    ]);
    expect(lines.every((line) => !('jsonrpc' in line))).toBe(true);
    expect(lines[0]!.params).toEqual({
      clientInfo: { name: 'stargaze', title: 'Stargaze', version: '0.4.0' },
    });
    expect(lines[3]!.params).toEqual({ cwd: dir });
    const snapshot = session.snapshot();
    expect(snapshot).toMatchObject({
      agent: 'codex',
      agentVersion: 'codex_fake/0.9.0',
      sessionId: 'thr_fake',
    });
    // The account is never kept.
    expect(JSON.stringify(snapshot)).not.toContain('secret@example.com');

    session.send('say:Hello Codex');
    await until(() => turns().length === 1);
    expect(turns()[0]!.outcome).toBe('done');
    expect(texts()).toEqual([
      ['notice', 'Session started.', ''],
      ['user', 'say:Hello Codex', ''],
      ['assistant', 'Hello Codex', ''],
    ]);
    expect(received().find((line) => line.method === 'turn/start')!.params).toEqual({
      threadId: 'thr_fake',
      input: [{ type: 'text', text: 'say:Hello Codex' }],
    });
  });

  test('a command approval: Allow is accept, the session choice is acceptForSession', async () => {
    start('codex', 'fake-codex.mjs');
    await waitState('ready');
    session.send('run:npm test');
    await until(() => prompts().length === 1);
    expect(prompts()[0]).toMatchObject({
      tool: 'command',
      summary: 'Run npm test',
      suggestions: [SESSION_LABEL],
    });
    expect(entries('tool')[0]).toMatchObject({ text: 'Ran npm test', replaced: true });
    session.answer(prompts()[0]!.id, { kind: 'allow' });
    await until(() => turns().length === 1);
    expect(entries('assistant').at(-1)).toMatchObject({ text: 'decision accept' });

    session.send('run:npm run build');
    await until(() => prompts().length === 2);
    session.answer(prompts()[1]!.id, { kind: 'allow', suggestion: 0 });
    await until(() => turns().length === 2);
    expect(prompts()[1]).toMatchObject({ status: 'allowed', applied: SESSION_LABEL });
    expect(entries('assistant').at(-1)).toMatchObject({ text: 'decision acceptForSession' });
  });

  test('a file change approval names the files; Deny is decline', async () => {
    start('codex', 'fake-codex.mjs');
    await waitState('ready');
    session.send(`edit:${join(dir, 'openspec', 'design.md')}`);
    await until(() => prompts().length === 1);
    expect(prompts()[0]).toMatchObject({ tool: 'edit', summary: 'Edit openspec/design.md' });
    session.answer(prompts()[0]!.id, { kind: 'deny' });
    await until(() => turns().length === 1);
    expect(entries('assistant').at(-1)).toMatchObject({ text: 'decision decline' });
    // A declined change is not shown as a failure.
    expect(entries('tool').every((entry) => !('error' in entry && entry.error))).toBe(true);
  });

  test('Stop answers open approvals with cancel and sends turn/interrupt', async () => {
    start('codex', 'fake-codex.mjs');
    await waitState('ready');
    session.send('run:rm -rf build');
    await until(() => prompts().length === 1);
    session.interrupt();
    await until(() => turns().length === 1);
    expect(turns()[0]!.outcome).toBe('stopped');
    const lines = received();
    expect(lines.find((line) => line.result?.decision)!.result).toEqual({ decision: 'cancel' });
    expect(lines.find((line) => line.method === 'turn/interrupt')!.params).toEqual({
      threadId: 'thr_fake',
      turnId: 'turn_1',
    });
  });

  test('a failed turn shows its error; a crash ends the session with stderr', async () => {
    start('codex', 'fake-codex.mjs');
    await waitState('ready');
    session.send('fail');
    await until(() => turns().length === 1);
    expect(turns()[0]).toMatchObject({ outcome: 'error', error: 'Model overloaded.' });
    session.send('crash');
    await waitState('ended');
    expect(session.snapshot().reason).toBe('codex failure line 1\ncodex failure line 2');
  });

  test('no account ends the session with the login message', async () => {
    start('codex', 'fake-codex.mjs', { FAKE_AGENT_NOLOGIN: '1' });
    await waitState('ended');
    expect(session.snapshot().reason).toBe(CODEX_LOGIN);
    expect(received().some((line) => line.method === 'thread/start')).toBe(false);
  });
});
