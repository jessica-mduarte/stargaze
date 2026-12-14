// @vitest-environment happy-dom
import { cleanup, render, screen, waitFor, within } from '@testing-library/preact';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { ProjectReader } from '../../src/core/project.js';
import { readReviews } from '../../src/server/reviews.js';
import { decide } from '../../src/stargaze/reviews.js';
import { LiveContext } from '../../web/src/api/hooks.js';
import { LiveData } from '../../web/src/api/live.js';
import { ChangePage } from '../../web/src/pages/change.js';

/*
 * Review history survives `openspec archive`: reviews are recorded on an active change of
 * a copy of the `sample` fixture, the real OpenSpec CLI archives it, and the archived
 * change's page shows them. Runs only where `openspec` is installed (it is not in CI);
 * its usage statistics and update check are turned off so the test makes no network call.
 */

const FIXTURES = join(import.meta.dirname, '..', 'fixtures');
const NO_USER_DIR = join(FIXTURES, 'empty', 'openspec', 'specs');
const ENV = {
  ...process.env,
  OPENSPEC_TELEMETRY: '0',
  DO_NOT_TRACK: '1',
  OPENSPEC_NO_UPDATE_CHECK: '1',
};

function openspec(args: string[], cwd: string) {
  // On Windows the CLI is an `openspec.cmd` shim, which needs a shell to start.
  return spawnSync('openspec', args, {
    cwd,
    env: ENV,
    encoding: 'utf8',
    shell: process.platform === 'win32',
    timeout: 60_000,
  });
}

const version = openspec(['--version'], FIXTURES);
const installed = version.status === 0 ? version.stdout.trim() : null;

let root: string | undefined;
afterEach(() => {
  cleanup();
  if (root) rmSync(root, { recursive: true, force: true });
  root = undefined;
});

describe.skipIf(!installed)(`archiving with openspec ${installed ?? '(not installed)'}`, () => {
  test('spec scenario: an archived change keeps its review history', async () => {
    root = mkdtempSync(join(tmpdir(), 'stargaze-archive-'));
    cpSync(join(FIXTURES, 'sample'), root, { recursive: true });
    const project = root;
    const changeDir = join(project, 'openspec', 'changes', 'add-search');
    const files = ['proposal.md', 'specs/search/spec.md'];
    const read = (path: string) => readFileSync(join(changeDir, path), 'utf8');
    decide(
      changeDir,
      {
        scope: { type: 'change' },
        status: 'changes-requested',
        message: 'Say what is searched',
        comments: [
          { file: 'proposal.md', startLine: 1, endLine: 1, quote: 'Proposal', text: 'Scope?' },
        ],
      },
      files,
      read,
      new Date('2026-12-10T10:00:00.000Z'),
    );
    decide(
      changeDir,
      { scope: { type: 'change' }, status: 'approved' },
      files,
      read,
      new Date('2026-12-11T10:00:00.000Z'),
    );

    const archived = openspec(['archive', 'add-search', '--yes'], project);
    expect(archived.status, archived.stdout + archived.stderr).toBe(0);
    expect(existsSync(changeDir)).toBe(false);

    const model = new ProjectReader(project, { userDir: NO_USER_DIR }).model;
    const change = model.archived.find((item) => item.name === 'add-search')!;
    expect(change.path).toMatch(/^openspec\/changes\/archive\/\d{4}-\d{2}-\d{2}-add-search$/);
    const reviews = readReviews(project, change);
    expect(reviews.rounds.map((round) => round.status)).toEqual(['changes-requested', 'approved']);
    // Archiving moved the files without changing them, so the approval is still current.
    expect(reviews.change.state).toBe('approved');

    const live = new LiveData({
      connect: () => ({ onopen: null, onmessage: null, onerror: null, close() {} }),
      fetchJson: async (path) => (path.endsWith('/reviews') ? reviews : change),
    });
    render(
      <LiveContext.Provider value={live}>
        <ChangePage id={change.id} archived />
      </LiveContext.Provider>,
    );
    const history = await screen.findByRole('region', { name: 'Review history' });
    const rounds = [...history.querySelectorAll('[data-round]')] as HTMLElement[];
    expect(
      rounds.map((round) => within(round).getByText(/^(Approved|Changes requested)$/).textContent),
    ).toEqual(['Approved', 'Changes requested']);
    expect(within(rounds[1]!).getByText('Say what is searched')).toBeTruthy();
    expect(within(rounds[1]!).getByRole('list', { name: 'Comments' }).textContent).toBe(
      'proposal.md:1 — “Proposal” — Scope?',
    );
    const header = screen.getByRole('heading', { level: 1 }).closest('header')!;
    await waitFor(() =>
      expect(header.querySelector('[data-review]')?.textContent).toBe('Approved'),
    );
  });
});
