import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { sectionProgress } from '../../src/core/sections.js';
import { parseTasks } from '../../src/core/tasks.js';

const SAMPLE = join(import.meta.dirname, '..', 'fixtures', 'sample');

const brief = (content: string) =>
  sectionProgress(parseTasks(content)).map(
    (s) =>
      `${s.heading}:${s.completed}/${s.total}${s.complete ? ':complete' : ''}${s.inProgress ? ':in-progress' : ''}`,
  );

test('spec scenario: two sections, the first finished', () => {
  const content =
    '## 1. Setup\n- [x] 1.1 a\n- [x] 1.2 b\n- [x] 1.3 c\n\n## 2. Server\n- [x] 2.1 d\n- [ ] 2.2 e\n- [ ] 2.3 f\n- [ ] 2.4 g\n';
  expect(brief(content)).toEqual(['1. Setup:3/3:complete', '2. Server:1/4']);
});

test('spec scenario: tasks before any section form an unnamed section listed first', () => {
  expect(brief('- [ ] a\n- [x] b\n\n## 1. Later\n- [ ] c\n')).toEqual(['null:1/2', '1. Later:0/1']);
});

test('a section with a task in progress is flagged', () => {
  expect(brief('## 1. A\n- [~] 1.1 a\n- [ ] 1.2 b\n')).toEqual(['1. A:0/2:in-progress']);
});

test('sub-tasks count toward their section', () => {
  expect(brief('## 1. A\n- [x] 1.1 a\n  - [ ] 1.1.1 b\n')).toEqual(['1. A:1/2']);
});

test('sections without tasks are left out', () => {
  expect(brief('## 1. A\n- [x] 1.1 a\n\n## Workflow follow-up\n\n- Archive the change.\n')).toEqual(
    ['1. A:1/1:complete'],
  );
});

test('no tasks means no sections', () => {
  expect(sectionProgress([])).toEqual([]);
});

test('the same heading in two tasks files stays two sections', () => {
  const tasks = [
    ...parseTasks('## 1. A\n- [x] a\n', 'a.md'),
    ...parseTasks('## 1. A\n- [ ] b\n', 'b.md'),
  ];
  expect(sectionProgress(tasks).map((s) => `${s.file}:${s.completed}/${s.total}`)).toEqual([
    'a.md:1/1',
    'b.md:0/1',
  ]);
});

test('the add-login fixture', () => {
  const content = readFileSync(
    join(SAMPLE, 'openspec', 'changes', 'add-login', 'tasks.md'),
    'utf8',
  );
  expect(brief(content)).toEqual(['1. Setup:3/3:complete', '2. Server:1/8:in-progress']);
});
