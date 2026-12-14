import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { readProject } from '../src/core/project.js';

/*
 * Parity with the real OpenSpec CLI. Runs only where `openspec` is installed (it is not
 * in CI); elsewhere the tests are skipped. OpenSpec's usage statistics and update check
 * are turned off so the test makes no network call.
 */

const FIXTURES = join(import.meta.dirname, 'fixtures');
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
    timeout: 30_000,
  });
}

const version = openspec(['--version'], FIXTURES);
const installed = version.status === 0 ? version.stdout.trim() : null;

// The broken-config fixture is left out on purpose: OpenSpec refuses a config.yaml that
// is not valid YAML, while Stargaze reads the project with default settings and a warning.
// `groups` checks that OpenSpec ignores the Stargaze groups file.
const PROJECTS = ['sample', 'empty', 'store', 'groups'];

describe.skipIf(!installed)(`parity with openspec ${installed ?? '(not installed)'}`, () => {
  test.each(PROJECTS)(
    '%s: same changes and task totals as `openspec list --json --all`',
    (project) => {
      const root = join(FIXTURES, project);
      const result = openspec(['list', '--json', '--all'], root);
      expect(result.status, result.stderr).toBe(0);
      const theirs = (
        JSON.parse(result.stdout) as {
          changes: {
            name: string;
            completedTasks: number;
            totalTasks: number;
            archived: boolean;
          }[];
        }
      ).changes
        .map((c) => [c.name, c.archived, c.completedTasks, c.totalTasks])
        .sort((a, b) => String(a[0]).localeCompare(String(b[0])));

      const model = readProject(root, { userDir: NO_USER_DIR });
      const ours = [...model.changes, ...model.archived]
        .map((c) => [c.id, c.archived, c.progress.completed, c.progress.total])
        .sort((a, b) => String(a[0]).localeCompare(String(b[0])));

      expect(ours).toEqual(theirs);
    },
  );

  test('sample: same specs and requirement counts as `openspec list --specs --json`', () => {
    const root = join(FIXTURES, 'sample');
    const result = openspec(['list', '--specs', '--json'], root);
    expect(result.status, result.stderr).toBe(0);
    const theirs = (
      JSON.parse(result.stdout) as { specs: { id: string; requirementCount: number }[] }
    ).specs;
    const ours = readProject(root, { userDir: NO_USER_DIR }).specs.map((s) => ({
      id: s.id,
      requirementCount: s.requirementCount,
    }));
    expect(ours).toEqual(theirs);
  });
});
