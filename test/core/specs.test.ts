import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import {
  discoverSpecFiles,
  parseDeltaSpec,
  parseMainSpec,
  readDeltaSpecs,
  readMainSpecs,
} from '../../src/core/specs.js';

const SAMPLE = join(import.meta.dirname, '..', 'fixtures', 'sample');
const CHANGES = join(SAMPLE, 'openspec', 'changes');

const temps: string[] = [];
afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const names = (requirements: { name: string }[]) => requirements.map((r) => r.name);

describe('main specs', () => {
  // Expected counts are what `openspec list --specs --json` (OpenSpec 2.3.0) reports.
  test('sample project: ids (nested included), purposes and counts match OpenSpec', () => {
    expect(
      readMainSpecs(SAMPLE).map((s) => [s.id, s.purpose, s.requirementCount, s.warnings]),
    ).toEqual([
      ['identity/sessions', 'Keep sessions alive and safe.', 4, []],
      ['user-auth', 'Sign users in.', 2, []],
    ]);
    expect(readMainSpecs(SAMPLE)[1]?.path).toBe('openspec/specs/user-auth/spec.md');
  });

  test('requirements and scenarios with their lines', () => {
    const spec = parseMainSpec(
      [
        '# x',
        '## Purpose',
        'Why.',
        '## Requirements',
        '### Requirement: Login ###',
        'Users SHALL sign in.',
        '#### Scenario: Password',
        '- **WHEN** a',
        '#### Scenario: Empty',
        '### Requirement: Logout',
        'Users SHALL sign out.',
      ].join('\n'),
    );
    expect(spec.requirements).toEqual([
      { name: 'Login', line: 5, scenarios: [{ name: 'Password', line: 7 }] },
      { name: 'Logout', line: 10, scenarios: [] },
    ]);
    expect(spec.requirementCount).toBe(2);
  });

  test('headings inside code fences are ignored', () => {
    const spec = parseMainSpec(
      '## Purpose\nP\n## Requirements\n### Requirement: A\n```md\n### Requirement: Fake\n```\n',
    );
    expect(names(spec.requirements)).toEqual(['A']);
  });

  test('no Purpose or no Requirements section: 0 requirements and a problem, as OpenSpec', () => {
    const noPurpose = parseMainSpec('## Requirements\n### Requirement: A\n');
    expect([noPurpose.requirementCount, noPurpose.problem]).toEqual([
      0,
      'Spec has no Purpose section; OpenSpec counts 0 requirements',
    ]);
    expect(names(noPurpose.requirements)).toEqual(['A']);
    expect(parseMainSpec('## Purpose\nP\n').requirementCount).toBe(0);
  });

  test('CRLF and a byte order mark parse the same', () => {
    const spec = parseMainSpec('﻿## Purpose\r\nP\r\n## Requirements\r\n### Requirement: A\r\n');
    expect([spec.purpose, spec.requirementCount]).toEqual(['P', 1]);
  });

  test('discovery skips dot folders and a spec.md directly in specs/', () => {
    const dir = mkdtempSync(join(tmpdir(), 'stargaze-specs-'));
    temps.push(dir);
    for (const file of ['spec.md', '.hidden/spec.md', 'a/spec.md', 'a/b/spec.md', 'c/notes.md']) {
      mkdirSync(join(dir, file, '..'), { recursive: true });
      writeFileSync(join(dir, file), '## Purpose\nP\n');
    }
    expect(discoverSpecFiles(dir).map((s) => s.id)).toEqual(['a', 'a/b']);
    expect(discoverSpecFiles(join(dir, 'missing'))).toEqual([]);
  });
});

describe('delta specs', () => {
  test('spec scenario: ADDED with 2 requirements and REMOVED with 1 (add-search)', () => {
    const { deltas, warnings } = readDeltaSpecs(
      join(CHANGES, 'add-search'),
      'openspec/changes/add-search',
    );
    expect(warnings).toEqual([]);
    expect(deltas).toHaveLength(1);
    expect(deltas[0]).toMatchObject({
      id: 'search',
      path: 'openspec/changes/add-search/specs/search/spec.md',
      modified: [],
      removed: ['Legacy search'],
      renamed: [],
    });
    expect(names(deltas[0]!.added)).toEqual(['search rule 1', 'search rule 2']);
  });

  test('MODIFIED and RENAMED (add-login), matching `openspec show --deltas-only`', () => {
    const [delta] = readDeltaSpecs(join(CHANGES, 'add-login'), 'c').deltas;
    expect(delta?.modified).toEqual([
      { name: 'Login', line: 5, scenarios: [{ name: 'Passkey', line: 8 }] },
    ]);
    expect(delta?.renamed).toEqual([{ from: 'Logout', to: 'Sign out' }]);
  });

  test('section titles are case-insensitive and repeated sections add up', () => {
    const delta = parseDeltaSpec(
      '## Added Requirements\n### Requirement: A\n## ADDED Requirements ##\n### Requirement: B\n',
    );
    expect(names(delta.added)).toEqual(['A', 'B']);
  });

  test('REMOVED accepts headers and bullets; RENAMED pairs FROM with the next TO', () => {
    const delta = parseDeltaSpec(
      [
        '## REMOVED Requirements',
        '### Requirement: Old one',
        '- `### Requirement: Old two`',
        '## RENAMED Requirements',
        '- FROM: `### Requirement: Lost`',
        '- FROM: `### Requirement: A`',
        '- TO: `### Requirement: B`',
        'TO: ### Requirement: Orphan',
      ].join('\n'),
    );
    expect(delta.removed).toEqual(['Old one', 'Old two']);
    expect(delta.renamed).toEqual([{ from: 'A', to: 'B' }]);
  });

  test('other sections, fenced code and frontmatter are ignored', () => {
    const delta = parseDeltaSpec(
      [
        '---',
        'title: x',
        '---',
        '## Notes',
        '### Requirement: Not a delta',
        '## ADDED Requirements',
        '```',
        '### Requirement: In code',
        '```',
        '### Requirement: Real',
      ].join('\n'),
    );
    expect(names(delta.added)).toEqual(['Real']);
    expect(delta.added[0]?.line).toBe(10);
  });

  test('a change without specs has no deltas', () => {
    expect(readDeltaSpecs(join(CHANGES, 'add-proposal-only'), 'c')).toEqual({
      deltas: [],
      warnings: [],
    });
  });
});
