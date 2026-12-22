// @vitest-environment happy-dom
import { specImpact } from '../../src/server/server.js';
import { cleanup, render, screen, waitFor, within } from '@testing-library/preact';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { ProjectReader } from '../../src/core/project.js';
import { changeStatus, readReviews } from '../../src/server/reviews.js';
import { LiveContext } from '../../web/src/api/hooks.js';
import { LiveData } from '../../web/src/api/live.js';
import { ChangePage } from '../../web/src/pages/change.js';

/*
 * The change page fed with what the server sends for the `sample` fixture, whose archived
 * change `2026-11-02-add-signup` kept two review rounds in `.stargaze/reviews/`.
 */

const fixtures = join(import.meta.dirname, '..', 'fixtures');
const SAMPLE = join(fixtures, 'sample');
/** A folder without schemas, so the user's own OpenSpec schemas do not affect the test. */
const NO_USER_DIR = join(fixtures, 'empty', 'openspec', 'specs');

function renderChange(id: string, archived: boolean) {
  const model = new ProjectReader(SAMPLE, { userDir: NO_USER_DIR }).model;
  const change = (archived ? model.archived : model.changes).find((item) => item.id === id)!;
  const live = new LiveData({
    connect: () => ({ onopen: null, onmessage: null, onerror: null, close() {} }),
    fetchJson: async (path) =>
      path.endsWith('/reviews')
        ? readReviews(SAMPLE, change)
        : {
            ...change,
            groups: [],
            impact: specImpact(change),
            ...(archived ? {} : changeStatus(SAMPLE, change)),
          },
  });
  return render(
    <LiveContext.Provider value={live}>
      <ChangePage id={id} archived={archived} />
    </LiveContext.Provider>,
  );
}

afterEach(cleanup);

test('spec scenario: an archived change still shows its review history, newest first', async () => {
  renderChange('2026-11-02-add-signup', true);
  const history = await screen.findByRole('region', { name: 'Review history' });
  const rounds = [...history.querySelectorAll('[data-round]')] as HTMLElement[];
  expect(rounds.map((round) => round.getAttribute('data-round'))).toEqual([
    '2026-11-01T15-30-00-000Z-d4e5f6',
    '2026-10-30T09-00-00-000Z-a1b2c3',
  ]);

  const [approved, requested] = rounds.map((round) => within(round));
  expect(approved!.getByText('Approved')).toBeTruthy();
  expect(approved!.getByText('Whole change')).toBeTruthy();
  expect(
    approved!.getByText('Requested by agent on 2026-11-01 · decided on 2026-11-01'),
  ).toBeTruthy();

  expect(requested!.getByText('Changes requested')).toBeTruthy();
  expect(requested!.getByText('Number the requirements.')).toBeTruthy();
  const comment = requested!.getByRole('list', { name: 'Comments' }).firstElementChild!;
  expect(comment.textContent).toBe(
    'specs/user-auth/spec.md:9 — “Requirement: user-auth rule” — Which rule?',
  );
  // Comments open the document in the archived change's read-only viewer.
  expect(
    within(comment as HTMLElement)
      .getByRole('link')
      .getAttribute('href'),
  ).toMatch(/\/history\/2026-11-02-add-signup\/docs\/specs\/user-auth\/spec\.md$/);
});

test('the archived history is read-only: final state badge, no review controls', async () => {
  renderChange('2026-11-02-add-signup', true);
  await screen.findByRole('region', { name: 'Review history' });
  const header = screen.getByRole('heading', { level: 1 }).closest('header')!;
  // The files still match the approved snapshots, so the final state is approved.
  await waitFor(() => expect(header.querySelector('[data-review]')?.textContent).toBe('Approved'));
  expect(header.querySelector('[data-review]')!.tagName).toBe('SPAN');
  expect(screen.queryByRole('button')).toBeNull();
  expect(screen.queryByRole('textbox')).toBeNull();
});

test('a change without reviews has no history section', async () => {
  renderChange('add-login', false);
  await screen.findByRole('heading', { level: 1, name: 'add-login' });
  await waitFor(() => expect(document.querySelector('header [data-review]')).not.toBeNull());
  expect(screen.queryByRole('region', { name: 'Review history' })).toBeNull();
});
