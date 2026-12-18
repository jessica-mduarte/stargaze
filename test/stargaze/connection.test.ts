import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import {
  connectionPath,
  isReachable,
  readConnection,
  removeConnection,
  writeConnection,
} from '../../src/stargaze/connection.js';
import { startFakeInbox } from './fake-inbox.js';

let home: string;
let root: string;

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'stargaze-home-'));
  root = mkdtempSync(join(tmpdir(), 'stargaze-project-'));
});

afterEach(() => {
  rmSync(home, { recursive: true, force: true });
  rmSync(root, { recursive: true, force: true });
});

test('the connection is written in the home folder, read back, replaced and removed', () => {
  expect(readConnection(root, home)).toBeNull();
  writeConnection(root, { address: 'one', token: 'a' }, home, new Date('2026-12-17T10:00:00Z'));
  expect(connectionPath(root, home).startsWith(join(home, '.stargaze', 'connections'))).toBe(true);
  expect(readConnection(root, home)).toEqual({
    root,
    address: 'one',
    token: 'a',
    connectedAt: '2026-12-17T10:00:00.000Z',
  });
  writeConnection(root, { address: 'two', token: 'b' }, home);
  expect(readConnection(root, home)?.address).toBe('two');
  expect(removeConnection(root, home)).toBe(true);
  expect(readConnection(root, home)).toBeNull();
  expect(removeConnection(root, home)).toBe(false);
});

test.skipIf(process.platform === 'win32')('the file is readable by the user only', () => {
  writeConnection(root, { address: 'one', token: 'a' }, home);
  expect(statSync(connectionPath(root, home)).mode & 0o777).toBe(0o600);
});

test('a live inbox is reachable and receives nothing from the check', async () => {
  const inbox = await startFakeInbox();
  try {
    expect(await isReachable(inbox.address)).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(inbox.connections).toBe(1);
    expect(inbox.received).toEqual([]);
  } finally {
    await inbox.close();
  }
});

test('a closed inbox is not reachable', async () => {
  const inbox = await startFakeInbox();
  await inbox.close();
  expect(await isReachable(inbox.address)).toBe(false);
});
