// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/preact';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { ProjectReader } from '../../src/core/project.js';
import { listItem } from '../../src/server/server.js';
import { LiveContext } from '../../web/src/api/hooks.js';
import { LiveData } from '../../web/src/api/live.js';
import type { ChangeListItem, HistoryResponse } from '../../web/src/api/types.js';
import { HistoryPage } from '../../web/src/pages/history.js';

/*
 * The history page fed with what `/api/history` sends for the `sample` fixture, which has
 * one archive with a date prefix and one without. Only the temporary copies are written to.
 */

const fixtures = join(import.meta.dirname, '..', 'fixtures');
/** A folder without schemas, so the user's own OpenSpec schemas do not affect the test. */
const NO_USER_DIR = join(fixtures, 'empty', 'openspec', 'specs');

function readHistory(root: string): HistoryResponse {
  const model = new ProjectReader(root, { userDir: NO_USER_DIR }).model;
  return { changes: model.archived.map(listItem) as ChangeListItem[] };
}

function renderHistory(response: HistoryResponse) {
  const live = new LiveData({
    connect: () => ({ onopen: null, onmessage: null, onerror: null, close() {} }),
    fetchJson: async () => response,
  });
  return render(
    <LiveContext.Provider value={live}>
      <HistoryPage />
    </LiveContext.Provider>,
  );
}

const rowIds = () =>
  [...document.querySelectorAll('[data-change]')].map((row) => row.getAttribute('data-change'));
const row = (id: string) => within(document.querySelector(`[data-change="${id}"]`) as HTMLElement);

/**
 * A copy of the `sample` fixture with two more archives, one older and one newer than
 * `2026-11-02-add-signup`, created out of order.
 */
function sampleWithMoreArchives(): string {
  const root = mkdtempSync(join(tmpdir(), 'stargaze-history-'));
  temporary.push(root);
  cpSync(join(fixtures, 'sample'), root, { recursive: true });
  for (const folder of ['2026-10-15-add-search', '2026-12-01-add-export']) {
    const dir = join(root, 'openspec', 'changes', 'archive', folder);
    mkdirSync(dir);
    writeFileSync(join(dir, 'proposal.md'), '# Proposal\n');
  }
  return root;
}

const temporary: string[] = [];

afterEach(() => {
  for (const dir of temporary.splice(0)) rmSync(dir, { recursive: true, force: true });
});
afterEach(cleanup);

test('lists the fixture archives newest first, undated last, with date and final tasks', async () => {
  const history = readHistory(join(fixtures, 'sample'));
  renderHistory(history);
  await screen.findByRole('region', { name: 'Archived changes' });
  expect(rowIds()).toEqual(['2026-11-02-add-signup', 'old-experiment']);
  expect(screen.getByText('2 archived changes')).toBeTruthy();

  const signup = row('2026-11-02-add-signup');
  const link = signup.getByRole('link', { name: 'add-signup' });
  expect(link.getAttribute('href')).toContain('/history/2026-11-02-add-signup');
  expect(signup.getByText('Archived 2026-11-02').getAttribute('datetime')).toBe('2026-11-02');
  const { completed, total } = history.changes[0]!.progress;
  expect(total).toBeGreaterThan(0);
  expect(signup.getByText(`${completed}/${total}`)).toBeTruthy();

  expect(row('old-experiment').getByText('No archive date')).toBeTruthy();
  expect(row('old-experiment').getByText('No tasks')).toBeTruthy();
});

test('spec scenario: archives are listed newest archive date first', async () => {
  renderHistory(readHistory(sampleWithMoreArchives()));
  await screen.findByRole('region', { name: 'Archived changes' });
  expect(rowIds()).toEqual([
    '2026-12-01-add-export',
    '2026-11-02-add-signup',
    '2026-10-15-add-search',
    'old-experiment',
  ]);
});

test('the name filter narrows the list', async () => {
  renderHistory(readHistory(sampleWithMoreArchives()));
  const input = await screen.findByRole('searchbox', { name: 'Filter by name' });
  fireEvent.input(input, { target: { value: 'ADD-S' } });
  expect(rowIds()).toEqual(['2026-11-02-add-signup', '2026-10-15-add-search']);
  fireEvent.input(input, { target: { value: 'nothing' } });
  expect(rowIds()).toEqual([]);
  expect(screen.getByText('No archived changes match this filter.')).toBeTruthy();
});

test('a project without archives explains how changes get there', async () => {
  renderHistory(readHistory(join(fixtures, 'empty')));
  expect(await screen.findByText(/No archived changes yet/)).toBeTruthy();
  expect(screen.queryByRole('searchbox')).toBeNull();
});
