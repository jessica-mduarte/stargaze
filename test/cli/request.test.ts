import { cpSync, existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { invokingCommand, requestCommand, waitOutput } from '../../src/cli/request.js';
import { writeConnection } from '../../src/stargaze/connection.js';
import {
  claimRequest,
  createRequest,
  isAgentWaiting,
  readRequest,
  requestsDir,
  type AgentRequest,
} from '../../src/stargaze/requests.js';

const FIXTURES = join(import.meta.dirname, '..', 'fixtures');

let root: string;
let home: string;
let out: string;
let err: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'stargaze-request-'));
  home = mkdtempSync(join(tmpdir(), 'stargaze-home-'));
  cpSync(join(FIXTURES, 'sample'), root, { recursive: true });
  out = '';
  err = '';
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
  rmSync(home, { recursive: true, force: true });
});

const run = (args: string[]) =>
  requestCommand(args, {
    cwd: join(root, 'openspec'),
    env: {},
    home,
    out: (text) => (out += text),
    err: (text) => (err += text),
    pollMs: 50,
  });

const implement = { kind: 'implement' as const, change: 'add-login', text: '' };

test('a queued request is taken and printed at once', async () => {
  createRequest(root, implement);
  expect(await run(['request', 'wait'].slice(1))).toBe(0);
  expect(readRequest(root, 1)?.state).toBe('taken');
  expect(out).toBe(
    'Use openspec-apply-change on change add-login.\n\n' +
      '(sent by the user from Stargaze, request 1)\n' +
      'Then: stargaze request wait --done 1\n',
  );
});

test('finishing one request prints the next', async () => {
  createRequest(root, implement);
  claimRequest(root, 1);
  createRequest(root, { kind: 'verify', change: 'add-login', text: '' });
  expect(await run(['wait', '--done', '1'])).toBe(0);
  expect(readRequest(root, 1)?.state).toBe('done');
  expect(readRequest(root, 2)?.state).toBe('taken');
  expect(out).toContain('request 2');
});

test('it prints nothing until a request arrives, and marks itself waiting meanwhile', async () => {
  const waiting = run(['wait']);
  await new Promise((resolve) => setTimeout(resolve, 150));
  expect(out).toBe('');
  expect(isAgentWaiting(root)).toBe(true);
  createRequest(root, implement);
  expect(await waiting).toBe(0);
  expect(out).toContain('request 1');
  expect(isAgentWaiting(root)).toBe(false);
  expect(readdirSync(requestsDir(root)).some((name) => name.startsWith('waiting-'))).toBe(false);
});

test('nothing before the timeout: one line and exit code 2', async () => {
  expect(await run(['wait', '--timeout', '200ms'])).toBe(2);
  expect(out).toBe('No request arrived; run the same command again to keep waiting.\n');
});

test('an unknown or untaken id records nothing', async () => {
  createRequest(root, implement);
  expect(await run(['wait', '--done', '99'])).toBe(1);
  expect(err).toBe('stargaze: request 99 is not taken; nothing recorded.\n');
  expect(await run(['wait', '--done', '1'])).toBe(1);
  expect(readRequest(root, 1)?.state).toBe('queued');
});

test('two waiting agents: exactly one receives the request', async () => {
  const outputs: string[] = ['', ''];
  const start = (index: number) =>
    requestCommand(['wait', '--timeout', '600ms'], {
      cwd: root,
      env: {},
      home,
      out: (text) => (outputs[index] += text),
      err: () => {},
      pollMs: 30,
    });
  const both = Promise.all([start(0), start(1)]);
  await new Promise((resolve) => setTimeout(resolve, 100));
  createRequest(root, implement);
  expect((await both).sort()).toEqual([0, 2]);
  expect(outputs.filter((text) => text.includes('request 1'))).toHaveLength(1);
});

test('status is one line', async () => {
  createRequest(root, implement);
  createRequest(root, implement);
  claimRequest(root, 2);
  expect(await run(['status'])).toBe(0);
  expect(out).toBe('1 queued, 1 taken; no session connected.\n');
  writeConnection(root, { address: 'x', token: 'y' }, home);
  out = '';
  await run(['status']);
  expect(out).toBe('1 queued, 1 taken; a session is connected.\n');
});

test('the lines added around the text stay under 200 characters, in the invoking form', () => {
  const request: AgentRequest = {
    id: 123,
    kind: 'implement',
    change: 'add-dashboard-actions',
    text: 'x'.repeat(5000),
    options: { section: '5. Dashboard' },
    state: 'taken',
    order: 123,
    scope: ['code', 'change:add-dashboard-actions'],
    createdAt: '',
  };
  const command = invokingCommand({ npm_command: 'exec' });
  expect(command).toBe('npx openspec-stargaze');
  const added = waitOutput(request, command).replace(request.text, '');
  expect(added.length).toBeLessThan(200);
  expect(added).toContain('npx openspec-stargaze request wait --done 123');
});

test('wait creates no request folder content beyond its marker', async () => {
  expect(existsSync(requestsDir(root))).toBe(false);
  await run(['wait', '--timeout', '100ms']);
  expect(readdirSync(requestsDir(root))).toEqual([]);
});

test('spec scenario: a delegated request is left in the queue for its lanes', async () => {
  createRequest(root, { ...implement, options: { delegate: { lane: 'lane-1' } } });
  createRequest(root, { kind: 'explore', change: 'add-login', text: 'Why?' });
  expect(await run(['wait'])).toBe(0);
  expect(out).toContain('request 2');
  expect(readRequest(root, 1)?.state).toBe('queued');
  expect(await run(['wait', '--done', '2', '--timeout', '200ms'])).toBe(2);
});
