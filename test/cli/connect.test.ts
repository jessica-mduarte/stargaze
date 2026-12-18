import { cpSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { connectCommand, testMessage } from '../../src/cli/connect.js';
import { readConnection, writeConnection } from '../../src/stargaze/connection.js';
import { sessionMarker } from '../../src/stargaze/dispatch.js';
import { createRequest, readRequests } from '../../src/stargaze/requests.js';
import { messagesOf, startFakeInbox, type FakeInbox } from '../stargaze/fake-inbox.js';

const FIXTURES = join(import.meta.dirname, '..', 'fixtures');

let root: string;
let home: string;
let inbox: FakeInbox;
let out: string;
let err: string;

beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'stargaze-connect-'));
  home = mkdtempSync(join(tmpdir(), 'stargaze-home-'));
  cpSync(join(FIXTURES, 'sample'), root, { recursive: true });
  inbox = await startFakeInbox();
  out = '';
  err = '';
});

afterEach(async () => {
  await inbox.close();
  rmSync(root, { recursive: true, force: true });
  rmSync(home, { recursive: true, force: true });
});

const run = (
  action: 'connect' | 'disconnect',
  env: Record<string, string | undefined> = {
    CLAUDE_CODE_MESSAGING_SOCKET: inbox.address,
    CLAUDE_CODE_MESSAGING_TOKEN: 'secret',
  },
  argv: string[] = [],
) =>
  connectCommand(action, argv, {
    cwd: join(root, 'openspec', 'changes'),
    env,
    home,
    out: (text) => (out += text),
    err: (text) => (err += text),
  });

test('connect records the session and sends one test message, in one line', async () => {
  expect(await run('connect')).toBe(0);
  expect(out.trim().split('\n')).toHaveLength(1);
  expect(readConnection(root, home)).toMatchObject({ address: inbox.address, token: 'secret' });
  const [text] = await inbox.waitFor(1);
  expect(messagesOf(text!)).toEqual({ token: 'secret', contents: [testMessage(basename(root))] });
});

test('without the inbox variables nothing is written and it points to wait', async () => {
  expect(await run('connect', {})).toBe(1);
  expect(err).toContain('cannot receive messages');
  expect(err).toContain('stargaze request wait');
  expect(readConnection(root, home)).toBeNull();
});

test('an unreachable inbox leaves the previous connection in place', async () => {
  writeConnection(root, { address: 'previous', token: 'old' }, home);
  const closed = inbox.address;
  await inbox.close();
  inbox = await startFakeInbox();
  expect(
    await run('connect', {
      CLAUDE_CODE_MESSAGING_SOCKET: closed,
      CLAUDE_CODE_MESSAGING_TOKEN: 'x',
    }),
  ).toBe(1);
  expect(err).toContain('could not reach');
  expect(readConnection(root, home)).toMatchObject({ address: 'previous', token: 'old' });
});

test('a new connect replaces the previous session', async () => {
  writeConnection(root, { address: 'previous', token: 'old' }, home);
  expect(await run('connect')).toBe(0);
  expect(readConnection(root, home)?.address).toBe(inbox.address);
});

test('disconnect removes the connection', async () => {
  await run('connect');
  out = '';
  expect(await run('disconnect')).toBe(0);
  expect(out).toBe('Disconnected: new requests stay queued.\n');
  expect(readConnection(root, home)).toBeNull();
});

test('outside a project it fails with one line', async () => {
  const outside = mkdtempSync(join(tmpdir(), 'stargaze-outside-'));
  try {
    const code = await connectCommand('connect', [], {
      cwd: outside,
      env: {},
      home,
      out: (text) => (out += text),
      err: (text) => (err += text),
    });
    expect(code).toBe(1);
    expect(err).toContain('no OpenSpec project found');
  } finally {
    rmSync(outside, { recursive: true, force: true });
  }
});

test('connect delivers requests queued before it, oldest first, and marks them sent', async () => {
  createRequest(root, { kind: 'revise', change: 'add-login', text: 'first' });
  createRequest(root, { kind: 'revise', change: 'add-login', text: 'second' });
  expect(await run('connect')).toBe(0);
  expect(out).toContain('2 queued request(s) sent now.');
  const received = await inbox.waitFor(3);
  expect(received.map((text) => messagesOf(text).contents[0]!.split('\n')[2])).toEqual([
    undefined,
    'first',
    'second',
  ]);
  expect(readRequests(root).map((request) => request.state)).toEqual(['sent', 'sent']);
  expect(existsSync(sessionMarker(root))).toBe(true);
  await run('disconnect');
  expect(existsSync(sessionMarker(root))).toBe(false);
});
