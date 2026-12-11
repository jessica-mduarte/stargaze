import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { resolveChangeSchema } from '../../src/core/change-schema.js';
import { discoverChanges } from '../../src/core/changes.js';
import type { SchemaDefinition } from '../../src/core/schema.js';
import { parseTasks, readChangeTasks, trackedTaskFiles } from '../../src/core/tasks.js';

const SAMPLE = join(import.meta.dirname, '..', 'fixtures', 'sample');
const NO_USER_DIR = join(import.meta.dirname, '..', 'fixtures', 'empty', 'openspec', 'specs');

const temps: string[] = [];
afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const summary = (content: string) =>
  parseTasks(content).map((t) => [t.id, t.text, t.done, t.inProgress]);

describe('spec scenarios', () => {
  test('mixed checkboxes: 3 tasks, 1 complete, 1 in progress, link not counted', () => {
    const tasks = parseTasks('- [x] 1.1 A\n- [ ] 1.2 B\n- [~] 1.3 C\n- [Link](url)\n');
    expect(tasks).toHaveLength(3);
    expect(tasks.filter((t) => t.done)).toHaveLength(1);
    expect(tasks.filter((t) => t.inProgress)).toHaveLength(1);
  });

  test('numbered task under a section', () => {
    const [task] = parseTasks('# Tasks\n\n## 2. Server\n\n- [ ] 2.1 Add routes\n');
    expect(task).toEqual({
      file: 'tasks.md',
      line: 5,
      marker: '',
      done: false,
      inProgress: false,
      id: '2.1',
      text: 'Add routes',
      level: 0,
      section: '2. Server',
    });
  });
});

describe('checkbox rule (OpenSpec 2.3)', () => {
  test('only x or X counts as done, with any padding', () => {
    expect(parseTasks('- [x] a\n- [X] b\n- [ x ] c\n- [ x] d\n').every((t) => t.done)).toBe(true);
  });

  test('every other single marker, and an empty box, is a task that is not done', () => {
    const tasks = parseTasks('- [ ] a\n- [] b\n- [?] c\n- [1] d\n- [-] e\n');
    expect(tasks.map((t) => [t.text, t.done])).toEqual([
      ['a', false],
      ['b', false],
      ['c', false],
      ['d', false],
      ['e', false],
    ]);
  });

  test('all list bullets count', () => {
    expect(parseTasks('- [ ] a\n* [ ] b\n+ [ ] c\n1. [ ] d\n2) [x] e\n')).toHaveLength(5);
  });

  test('links and multi-character labels are not tasks', () => {
    expect(
      parseTasks('- [Design](./design.md)\n- [A](https://x)\n- [1][ref]\n- [WIP] x\n'),
    ).toEqual([]);
  });

  test('a whitespace box followed by a link still counts, as in OpenSpec', () => {
    expect(parseTasks('- [ ](./x.md) read this\n')).toHaveLength(1);
  });

  test('a checkbox without a bullet is not a task', () => {
    expect(parseTasks('[ ] not a list item\n')).toEqual([]);
  });

  test('CRLF files parse the same', () => {
    expect(summary('## 1. A\r\n\r\n- [x] 1.1 One\r\n- [ ] 1.2 Two\r\n')).toEqual([
      ['1.1', 'One', true, false],
      ['1.2', 'Two', false, false],
    ]);
    expect(parseTasks('## 1. A\r\n- [ ] 1.1 One\r\n')[0]?.section).toBe('1. A');
  });
});

describe('structure', () => {
  test('continuation lines join the task text, a blank line ends it', () => {
    expect(summary('- [ ] 1.1 First line\n  second line\n\nparagraph\n')).toEqual([
      ['1.1', 'First line second line', false, false],
    ]);
  });

  test('a trailing backslash hard break is removed when joining', () => {
    expect(parseTasks('- [ ] a \\\n  b\n')[0]?.text).toBe('a b');
  });

  test('nesting levels follow indentation and reset at sections', () => {
    const tasks = parseTasks(
      '## 1. A\n- [ ] 1.1 a\n  - [ ] 1.1.1 b\n    - [ ] 1.1.1.1 c\n  - [ ] 1.1.2 d\n- [ ] 1.2 e\n## 2. B\n  - [ ] 2.1 f\n',
    );
    expect(tasks.map((t) => [t.id, t.level])).toEqual([
      ['1.1', 0],
      ['1.1.1', 1],
      ['1.1.1.1', 2],
      ['1.1.2', 1],
      ['1.2', 0],
      ['2.1', 0],
    ]);
  });

  test('tasks before the first ## heading have no section; ### does not start one', () => {
    const tasks = parseTasks('- [ ] a\n## 1. A\n### Detail\n- [ ] b\n');
    expect(tasks.map((t) => t.section)).toEqual([null, '1. A']);
  });

  test('tasks without a number keep their whole text', () => {
    expect(summary('- [ ] Write docs\n- [ ] 3.1. With trailing dot\n')).toEqual([
      [null, 'Write docs', false, false],
      ['3.1', 'With trailing dot', false, false],
    ]);
  });

  test('inside fenced code, tasks still count (as in OpenSpec) but headings do not', () => {
    const tasks = parseTasks('## 1. Real\n```\n## Not a section\n- [ ] 1.1 counted\n```\n');
    expect(tasks.map((t) => [t.id, t.section])).toEqual([['1.1', '1. Real']]);
  });
});

describe('the add-login fixture', () => {
  const content = readFileSync(
    join(SAMPLE, 'openspec', 'changes', 'add-login', 'tasks.md'),
    'utf8',
  );
  const tasks = parseTasks(content);

  test('11 tasks, 4 done, 2 in progress', () => {
    expect([tasks.length, tasks.filter((t) => t.done).length]).toEqual([11, 4]);
    expect(tasks.filter((t) => t.inProgress).map((t) => t.id)).toEqual(['2.2', '2.3']);
  });

  test('ids, sections, levels and lines', () => {
    expect(tasks.map((t) => `${t.id}|${t.section}|${t.level}|${t.line}`)).toEqual([
      '1.1|1. Setup|0|10',
      '1.2|1. Setup|0|11',
      '1.3|1. Setup|0|12',
      '2.1|2. Server|0|16',
      '2.2|2. Server|0|17',
      '2.3|2. Server|0|18',
      '2.3.1|2. Server|1|19',
      '2.4|2. Server|0|20',
      '2.5|2. Server|0|21',
      '2.6|2. Server|0|22',
      '2.7|2. Server|0|23',
    ]);
  });
});

describe('tracked task files', () => {
  function change(...files: string[]): string {
    const dir = mkdtempSync(join(tmpdir(), 'stargaze-tasks-'));
    temps.push(dir);
    for (const file of files) {
      mkdirSync(join(dir, file, '..'), { recursive: true });
      writeFileSync(join(dir, file), '- [x] done\n- [ ] open\n');
    }
    return dir;
  }

  test('falls back to tasks.md without a schema', () => {
    expect(trackedTaskFiles(null, change())).toEqual(['tasks.md']);
  });

  test('a glob in apply.tracks sums every matching file', () => {
    const schema: SchemaDefinition = {
      name: 'multi',
      artifacts: [{ id: 'plan', generates: 'plan/*.md', requires: [] }],
      apply: { requires: ['plan'], tracks: 'plan/*.md' },
    };
    const dir = change('plan/a.md', 'plan/b.md');
    expect(trackedTaskFiles(schema, dir)).toEqual(['plan/a.md', 'plan/b.md']);
    expect(readChangeTasks(schema, dir, 'c')).toMatchObject({ total: 4, completed: 2 });
  });
});

// Expected counts are what `openspec list --json` (OpenSpec 2.3.0) reports for the fixtures.
test('task counts of every sample change match OpenSpec', () => {
  const expected: Record<string, [number, number]> = {
    'add-export': [0, 3],
    'add-login': [4, 11],
    'add-profile': [2, 2],
    'add-proposal-only': [0, 0],
    'add-search': [0, 0],
    'broken-metadata': [0, 0],
    'lean-change': [0, 1],
    'no-metadata': [0, 0],
    'refactor-internals': [1, 2],
    'unknown-schema': [0, 0],
  };
  const actual = Object.fromEntries(
    discoverChanges(SAMPLE).active.map((change) => {
      const { schema } = resolveChangeSchema(change, SAMPLE, 'spec-driven', {
        userDir: NO_USER_DIR,
      });
      const { completed, total } = readChangeTasks(schema, change.dir, change.path);
      return [change.id, [completed, total]];
    }),
  );
  expect(actual).toEqual(expected);
});
