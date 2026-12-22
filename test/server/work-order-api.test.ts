import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { PRIORITIES_FILE, readPriorities } from '../../src/core/priorities.js';
import type { Scope } from '../../src/core/project.js';
import { createStargazeServer, HOST, type StargazeServer } from '../../src/server/server.js';
import { scopesForPath } from '../../src/server/watcher.js';
import type { WorkOrder } from '../../src/server/work-order.js';

const FIXTURES = join(import.meta.dirname, '..', 'fixtures');

let root: string;
let stargaze: StargazeServer;
let base: string;
let events: Scope[][];
const file = () => join(root, ...PRIORITIES_FILE.split('/'));

beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'stargaze-work-order-'));
  cpSync(join(FIXTURES, 'groups'), root, { recursive: true });
  stargaze = createStargazeServer({
    root,
    webDir: root,
    version: '0.0.0',
    userDir: join(FIXTURES, 'empty', 'openspec', 'specs'),
  });
  base = `http://${HOST}:${await stargaze.listen(0)}`;
  events = [];
  stargaze.onInvalidate((scopes) => events.push(scopes));
});

afterEach(async () => {
  await stargaze.close();
  rmSync(root, { recursive: true, force: true });
});

const read = async (path = '/api/priorities') => (await fetch(base + path)).json();
const get = async () => (await read()) as WorkOrder;
async function save(body: Record<string, unknown>) {
  const response = await fetch(`${base}/api/priorities`, {
    method: 'POST',
    headers: {
      Origin: base,
      'X-Stargaze-Token': stargaze.token,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  return {
    status: response.status,
    body: (await response.json()) as WorkOrder & { error: string },
  };
}
const names = (order: WorkOrder) => order.changes.map((change) => change.name);

test('without a file every active change is listed, and nothing is written', async () => {
  const order = await get();
  expect(order.changes.length).toBeGreaterThan(1);
  expect(order.changes.every((change) => change.dependsOn.length === 0)).toBe(true);
  expect(order.version).toBe('');
  expect(existsSync(file())).toBe(false);
});

test('spec scenarios: a move is saved, and the groups keep their order', async () => {
  const before = await get();
  const groups = await read('/api/groups');
  const second = names(before)[1]!;
  const { status, body } = await save({ change: second, move: 'up', version: before.version });
  expect(status).toBe(200);
  expect(names(body)[0]).toBe(second);
  expect(readPriorities(root).order).toEqual(names(body));
  expect(events).toContainEqual(['priorities']);
  expect(await read('/api/groups')).toEqual(groups);
  // At the top already: nothing changes.
  expect((await save({ change: second, move: 'up', version: body.version })).body).toEqual(body);
});

test('spec scenarios: a dependency is declared, shown with its state, and removed', async () => {
  const before = await get();
  const [first, second] = names(before) as [string, string];
  const archived = before.names.find((name) => !names(before).includes(name))!;
  const { body } = await save({
    change: first,
    dependsOn: [second, archived],
    version: before.version,
  });
  expect(body.changes[0]!.dependsOn).toEqual([
    { name: second, state: 'active' },
    { name: archived, state: 'archived' },
  ]);
  // No order was chosen, so none is saved.
  expect(readPriorities(root).order).toEqual([]);
  const cleared = await save({ change: first, dependsOn: [], version: body.version });
  expect(cleared.body.changes[0]!.dependsOn).toEqual([]);
});

test('spec scenario: an unknown name in the file is shown, can stay, and can be removed', async () => {
  const [first, second] = names(await get()) as [string, string];
  writeFileSync(file(), `dependsOn:\n  ${first}: [typo]\n`);
  const order = await get();
  const unknown = { name: 'typo', state: 'unknown' };
  expect(order.changes[0]!.dependsOn).toEqual([unknown]);
  const kept = await save({ change: first, dependsOn: ['typo', second], version: order.version });
  expect(kept.body.changes[0]!.dependsOn).toEqual([unknown, { name: second, state: 'active' }]);
});

test('bad saves are refused and write nothing', async () => {
  const [first] = names(await get());
  expect((await save({ change: first, dependsOn: ['nope'], version: '' })).status).toBe(400);
  expect((await save({ change: first, dependsOn: [first], version: '' })).status).toBe(400);
  expect((await save({ change: first, dependsOn: 'x', version: '' })).status).toBe(400);
  expect((await save({ change: first, move: 'left', version: '' })).status).toBe(400);
  expect((await save({ change: 'nope', move: 'up', version: '' })).status).toBe(404);
  expect(existsSync(file())).toBe(false);
});

test('a file changed since the page read it, or a broken one, is never overwritten', async () => {
  const before = await get();
  const change = names(before)[1]!;
  writeFileSync(file(), 'order: []\n');
  const stale = await save({ change, move: 'up', version: before.version });
  expect(stale.status).toBe(409);
  expect(stale.body.error).toContain('Reload');
  writeFileSync(file(), 'order: [a\n');
  const broken = await get();
  expect(broken.problem).toContain('not valid YAML');
  expect((await save({ change, move: 'up', version: broken.version })).status).toBe(409);
  expect(readFileSync(file(), 'utf8')).toBe('order: [a\n');
});

test('the file has its own scope', () => {
  expect(scopesForPath('.stargaze/priorities.yaml')).toEqual(['priorities']);
});
