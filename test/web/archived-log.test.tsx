// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/preact';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { ProjectReader } from '../../src/core/project.js';
import { readChangeLog } from '../../src/server/logs.js';
import { readReviews } from '../../src/server/reviews.js';
import { App } from '../../web/src/app.js';

/*
 * The whole app fed with what the server sends for the `sample` fixture, whose archived
 * change `2026-11-02-add-signup` kept its implementation log in `.stargaze/log.jsonl`.
 */

const fixtures = join(import.meta.dirname, '..', 'fixtures');
const SAMPLE = join(fixtures, 'sample');
const NO_USER_DIR = join(fixtures, 'empty', 'openspec', 'specs');
const ID = '2026-11-02-add-signup';

afterEach(cleanup);

test('spec scenario: an archived change shows its log read-only, with the same totals', async () => {
  const model = new ProjectReader(SAMPLE, { userDir: NO_USER_DIR }).model;
  const change = model.archived.find((item) => item.id === ID)!;
  const requests: string[] = [];
  window.location.hash = `#/history/${ID}`;
  render(
    <App
      live={{
        connect: () => ({ onopen: null, onmessage: null, onerror: null, close() {} }),
        fetchJson: async (path) => {
          requests.push(path);
          if (path === '/api/setup') return { setup: false, folder: '/p', cli: true };
          if (path === '/api/project') {
            return {
              name: 'sample',
              store: null,
              steering: true,
              summary: null,
              changes: [],
              warnings: [],
            };
          }
          if (path === `/api/history/${ID}`) return change;
          if (path === `/api/history/${ID}/reviews`) return readReviews(SAMPLE, change);
          if (path === `/api/history/${ID}/log`) return readChangeLog(SAMPLE, change);
          throw new Error(`unexpected ${path}`);
        },
      }}
    />,
  );

  fireEvent.click(await screen.findByRole('link', { name: 'Implementation log' }));
  expect(
    await screen.findByRole('heading', { level: 1, name: 'Implementation log: add-signup' }),
  ).toBeTruthy();
  expect(window.location.hash).toBe(`#/history/${ID}/log`);
  expect(screen.getByText('Archived change (read-only)')).toBeTruthy();

  // Same totals as for an active change: files counted once, lines summed.
  expect(document.querySelector('[data-totals]')!.textContent).toBe(
    '3 completions · 3 files, +78 −2',
  );
  const blocks = [...document.querySelectorAll('[data-task]')] as HTMLElement[];
  expect(blocks.map((block) => block.getAttribute('data-task'))).toEqual(['1.1', '1.2', '1.3']);
  expect(within(blocks[0]!).getByText(/2 files, \+48 −2/, { selector: 'p' })).toBeTruthy();
  expect(blocks[0]!.querySelector('[data-note]')!.textContent).toContain(
    'Email check left for later',
  );
  expect(
    within(blocks[2]!).getByText('Checked in the same save as 1.2; its statistics cover both'),
  ).toBeTruthy();
  // Archived tasks are complete, so nothing shows as reopened.
  expect(screen.queryByText('Reopened')).toBeNull();

  // Read-only: no buttons or form fields, and only reads were requested from the archive.
  expect(within(screen.getByRole('main')).queryAllByRole('button')).toEqual([]);
  expect(within(screen.getByRole('main')).queryAllByRole('textbox')).toEqual([]);
  expect(requests.every((path) => !path.startsWith('/api/changes/'))).toBe(true);
});
