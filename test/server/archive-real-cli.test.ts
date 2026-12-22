import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { createStargazeServer, HOST, type StargazeServer } from '../../src/server/server.js';
import { findOpenSpecCli } from '../../src/stargaze/openspec-cli.js';

/*
 * Archives a fixture change through the dashboard endpoint with the real `openspec` CLI,
 * so CI checks the whole path on Linux and Windows. CI installs the CLI for this test.
 * Skipped where no `openspec` is installed.
 */

const FIXTURES = join(import.meta.dirname, '..', 'fixtures');
const NO_USER_DIR = join(FIXTURES, 'empty', 'openspec', 'specs');
const cli = findOpenSpecCli(process.cwd());

let root: string;
let stargaze: StargazeServer | undefined;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'stargaze-archive-real-'));
  cpSync(join(FIXTURES, 'sample'), root, { recursive: true });
});

afterEach(async () => {
  await stargaze?.close();
  stargaze = undefined;
  rmSync(root, { recursive: true, force: true });
});

test.skipIf(cli === null)(
  'archives a finished change with the real openspec CLI and updates the specs',
  async () => {
    stargaze = createStargazeServer({
      root,
      webDir: root,
      version: '0.0.0',
      userDir: NO_USER_DIR,
      openspecCli: cli,
    });
    const base = `http://${HOST}:${await stargaze.listen(0)}`;
    // add-export is unreviewed with open tasks, so the archive gate needs Continue anyway.
    const response = await fetch(`${base}/api/changes/add-export/archive`, {
      method: 'POST',
      headers: {
        Origin: base,
        'X-Stargaze-Token': stargaze.token,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ continueAnyway: { reason: 'fixture' } }),
    });
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.ok).toBe(true);
    expect(body.archivedAs).toMatch(/^\d{4}-\d{2}-\d{2}-add-export$/);

    const spec = readFileSync(join(root, 'openspec', 'specs', 'export', 'spec.md'), 'utf8');
    expect(spec).toContain('### Requirement: export rule 1');
    const model = stargaze.model();
    expect(model.archived.map((change) => change.id)).toContain(body.archivedAs);
    expect(model.changes.map((change) => change.id)).not.toContain('add-export');
  },
  60_000,
);
