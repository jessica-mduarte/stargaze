import { join } from 'node:path';
import { expect, test } from 'vitest';
import { GROUPS_FILE, loadGroups, parseGroups } from '../../src/core/groups.js';

const FIXTURES = join(import.meta.dirname, '..', 'fixtures');
const messages = (text: string) => parseGroups(text).warnings.map((warning) => warning.message);

test('no groups file: no groups, no warnings', () => {
  for (const fixture of ['empty', 'sample']) {
    expect(loadGroups(join(FIXTURES, fixture))).toEqual({
      exists: false,
      groups: [],
      warnings: [],
    });
  }
});

test('the valid fixture: groups in order, unknown keys ignored, no warnings', () => {
  expect(loadGroups(join(FIXTURES, 'groups'))).toEqual({
    exists: true,
    groups: [
      {
        id: 'v1',
        title: 'Stargaze v1',
        description: 'First public version',
        changes: ['add-signup', 'add-login', 'add-search'],
      },
      {
        id: 'accounts',
        title: 'Accounts',
        description: null,
        changes: ['add-login', 'add-profile'],
      },
    ],
    warnings: [],
  });
});

test('spec scenario: broken YAML gives one warning with its line and no groups', () => {
  const loaded = loadGroups(join(FIXTURES, 'groups-broken'));
  expect(loaded.exists).toBe(true);
  expect(loaded.groups).toEqual([]);
  expect(loaded.warnings).toHaveLength(1);
  expect(loaded.warnings[0]!.path).toBe(GROUPS_FILE);
  expect(loaded.warnings[0]!.message).toMatch(
    /^Invalid YAML \(line \d+\), so no groups are shown: /,
  );
});

test('invalid groups are skipped with a warning each; valid groups and names are kept', () => {
  const loaded = loadGroups(join(FIXTURES, 'groups-invalid'));
  expect(loaded.groups).toEqual([
    { id: 'v1', title: 'Valid group', description: null, changes: ['add-login'] },
    {
      id: 'bad-names',
      title: 'Some names are not strings',
      description: null,
      changes: ['add-login'],
    },
  ]);
  expect(loaded.warnings.map((warning) => warning.message)).toEqual([
    'Group 2 (line 7) repeats the id "v1"; only the first group with it is shown',
    'Group 3 (line 10) has no "title"; it is skipped',
    'Group 4 (line 13) has no "id"; it is skipped',
    'Group "bad-names": a change name is not text (line 19); it is skipped',
    'Group "bad-names": a change name is not text (line 20); it is skipped',
  ]);
});

test('each other invalid shape is a warning, never an error', () => {
  expect(messages('')).toEqual([]);
  expect(messages('# only a comment\n')).toEqual([]);
  expect(messages('- a list\n')).toEqual(['Expected a "groups:" list (line 1)']);
  expect(messages('groups: v1\n')).toEqual(['Expected a "groups:" list (line 1)']);
  expect(messages('other: 1\n')).toEqual(['Expected a "groups:" list (line 1)']);
  expect(messages('groups:\n  - just text\n')).toEqual([
    'Group 1 (line 2) is not a mapping; it is skipped',
  ]);
  expect(messages('groups:\n  - {}\n')).toEqual([
    'Group 1 (line 2) has no "id" and "title"; it is skipped',
  ]);
  expect(messages('groups:\n  - id: "  "\n    title: T\n')).toEqual([
    'Group 1 (line 2) has no "id"; it is skipped',
  ]);
  expect(messages('groups:\n  - id: 7\n    title: T\n')).toEqual([
    'Group 1 (line 2) has no "id"; it is skipped',
  ]);
  expect(messages('groups:\n  - id: a\n    title: T\n    changes: add-x\n')).toEqual([
    'Group "a": "changes" must be a list (line 4); the group has no changes',
  ]);
  expect(messages('groups:\n  - id: a\n    title: T\n    description: [1]\n')).toEqual([
    'Group "a": "description" must be text (line 4); it is ignored',
  ]);
});

test('names are trimmed, repeated names are listed once, and a group may be empty', () => {
  const { groups, warnings } = parseGroups(
    'groups:\n  - id: " v2 "\n    title: Next\n    changes: [" add-a", add-b, add-a]\n  - id: empty\n    title: Nothing yet\n',
  );
  expect(warnings).toEqual([]);
  expect(groups).toEqual([
    { id: 'v2', title: 'Next', description: null, changes: ['add-a', 'add-b'] },
    { id: 'empty', title: 'Nothing yet', description: null, changes: [] },
  ]);
});

test('CRLF files read the same', () => {
  const text = 'groups:\r\n  - id: a\r\n    title: A\r\n    changes:\r\n      - add-x\r\n';
  expect(parseGroups(text)).toEqual({
    groups: [{ id: 'a', title: 'A', description: null, changes: ['add-x'] }],
    warnings: [],
  });
});
