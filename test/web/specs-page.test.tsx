// @vitest-environment happy-dom
import { cleanup, render, screen, within } from '@testing-library/preact';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { ProjectReader } from '../../src/core/project.js';
import { LiveContext } from '../../web/src/api/hooks.js';
import { LiveData } from '../../web/src/api/live.js';
import type { SpecsResponse } from '../../web/src/api/types.js';
import { SpecsPage } from '../../web/src/pages/specs.js';

/*
 * The specs page fed with what the reader produces for the `sample` fixture, which has a
 * nested capability (`identity/sessions`) and a spec touched by an active change.
 */

const fixtures = join(import.meta.dirname, '..', 'fixtures');
const sample = join(fixtures, 'sample');
/** A folder without schemas, so the user's own OpenSpec schemas do not affect the test. */
const NO_USER_DIR = join(fixtures, 'empty', 'openspec', 'specs');
const readSpecs = () => new ProjectReader(sample, { userDir: NO_USER_DIR }).model.specs;

function renderSpecs(response: SpecsResponse) {
  const live = new LiveData({
    connect: () => ({ onopen: null, onmessage: null, onerror: null, close() {} }),
    fetchJson: async () => response,
  });
  return render(
    <LiveContext.Provider value={live}>
      <SpecsPage />
    </LiveContext.Provider>,
  );
}

const row = (id: string) => within(document.querySelector(`[data-spec="${id}"]`) as HTMLElement);

afterEach(cleanup);

test('lists the fixture specs, including the nested capability', async () => {
  renderSpecs({ specs: readSpecs() });
  const list = await screen.findByRole('list', { name: 'Main specs' });
  const ids = [...list.querySelectorAll('[data-spec]')].map((item) =>
    item.getAttribute('data-spec'),
  );
  expect(ids).toEqual(['identity/sessions', 'user-auth']);

  const nested = row('identity/sessions');
  const link = nested.getByRole('link', { name: 'identity/sessions' });
  expect(link.getAttribute('href')).toContain('/specs/identity/sessions');
  expect(link.getAttribute('title')).toBe('openspec/specs/identity/sessions/spec.md');
  expect(nested.getByText('Keep sessions alive and safe.')).toBeTruthy();
  expect(nested.getByText('4 requirements')).toBeTruthy();
  expect(nested.queryByRole('list', { name: 'In-flight changes' })).toBeNull();
});

test('spec scenario: a spec touched by an active change lists it as in flight', async () => {
  renderSpecs({ specs: readSpecs() });
  await screen.findByRole('list', { name: 'Main specs' });
  const changes = row('user-auth').getByRole('list', { name: 'In-flight changes' });
  const links = within(changes).getAllByRole('link');
  expect(links.map((link) => link.textContent)).toEqual(['add-login']);
  expect(links[0]!.getAttribute('href')).toContain('/changes/add-login');
});

test('the heading totals specs and requirements, and warnings show on their spec', async () => {
  const specs = readSpecs();
  const total = specs.reduce((sum, spec) => sum + spec.requirementCount, 0);
  renderSpecs({
    specs: specs.map((spec) =>
      spec.id === 'user-auth'
        ? { ...spec, warnings: [{ path: spec.path, message: 'No Purpose section' }] }
        : spec,
    ),
  });
  expect(await screen.findByText(`2 specs, ${total} requirements`)).toBeTruthy();
  expect(row('user-auth').getByRole('list', { name: 'Warnings' }).textContent).toContain(
    'No Purpose section',
  );
  expect(row('identity/sessions').queryByRole('list', { name: 'Warnings' })).toBeNull();
});

test('a project without main specs explains where they come from', async () => {
  renderSpecs({ specs: [] });
  expect(await screen.findByText(/No main specs yet/)).toBeTruthy();
  expect(screen.queryByRole('list', { name: 'Main specs' })).toBeNull();
});
