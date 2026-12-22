import { expect, test } from 'vitest';
import { parseTasks } from '../../src/core/tasks.js';
import {
  assignable,
  type Delegation,
  delegatedProgress,
  leftOf,
  partsOf,
} from '../../src/stargaze/delegation.js';

/* The parts of a delegated request (add-task-delegation 1.1, 1.2). */

const PLAN = `## 1. Setup

- [ ] 1.1 Module
- [ ] 1.2 Config

## 2. Server

- [ ] 2.1 Routes
- [ ] 2.2 Session
  - [ ] 2.2.1 Cookie
- [ ] 2.3 Limit

## 3. Docs

- [ ] 3.1 Guide
`;
/** The plan with these tasks ticked. */
const done = (...ids: string[]) =>
  parseTasks(ids.reduce((plan, id) => plan.replace(`[ ] ${id} `, `[x] ${id} `), PLAN));
const tasks = parseTasks(PLAN);
/** Each part as "lane: what it names". */
const run = (...args: Parameters<typeof partsOf>) =>
  partsOf(...args).map(({ lane, sections, tasks: numbers }) =>
    [lane, ...sections, ...numbers].join(' | '),
  );

// Parts run in order

test('two lanes: each section in turn', () => {
  const delegate = { lane: 'one', sections: { '2. Server': 'two' } };
  expect(run(tasks, delegate)).toEqual(['one | 1. Setup', 'two | 2. Server', 'one | 3. Docs']);
  // The next part is the first unfinished one.
  expect(run(done('1.1', '1.2'), delegate)).toEqual(['two | 2. Server', 'one | 3. Docs']);
  expect(run(parseTasks(PLAN.replaceAll('[ ]', '[x]')), delegate)).toEqual([]);
});

test('neighbouring sections with the same lane are one part', () => {
  expect(run(tasks, { lane: 'one', sections: { '3. Docs': 'two' } })).toEqual([
    'one | 1. Setup | 2. Server',
    'two | 3. Docs',
  ]);
  expect(run(tasks, { lane: 'two' })).toEqual(['two | 1. Setup | 2. Server | 3. Docs']);
});

test('a task in the middle of a section makes three parts', () => {
  const delegate = { lane: 'one', tasks: { '2.2': 'two' } };
  expect(run(done('1.1', '1.2', '3.1'), delegate)).toEqual(['one | 2.1', 'two | 2.2', 'one | 2.3']);
});

test("a task's lane wins over its section's, and the section's over the change's", () => {
  const delegate = { lane: 'one', sections: { '2. Server': 'two' }, tasks: { '2.3': 'three' } };
  expect(run(tasks, delegate)).toEqual([
    'one | 1. Setup',
    'two | 2.1 | 2.2',
    'three | 2.3',
    'one | 3. Docs',
  ]);
});

test('more was done than asked: the finished part is left out', () => {
  const delegate = { lane: 'one', sections: { '2. Server': 'two', '3. Docs': 'three' } };
  const after = done('1.1', '1.2', '2.1', '2.2', '2.2.1', '2.3');
  expect(run(after, delegate)).toEqual(['three | 3. Docs']);
});

test('a part mixes whole sections and single tasks, and knows the numbers in its sections', () => {
  const [first] = partsOf(tasks, { lane: 'one', tasks: { '2.2': 'two' } });
  expect(first).toEqual({
    lane: 'one',
    sections: ['1. Setup'],
    tasks: ['2.1'],
    within: ['1.1', '1.2'],
    unclear: [],
  });
});

// Tasks changed while it runs

test('a task added gets the lane of its section, or of the change', () => {
  const plan = parseTasks(`${PLAN}- [ ] 3.4 Images\n\n## 4. Later\n\n- [ ] 4.1 More\n`);
  const parts = partsOf(plan, { lane: 'one', sections: { '3. Docs': 'two' } });
  expect(parts.map((part) => [part.lane, part.within])).toEqual([
    ['one', ['1.1', '1.2', '2.1', '2.2', '2.3']],
    ['two', ['3.1', '3.4']],
    ['one', ['4.1']],
  ]);
});

test('a task removed is skipped, with the lane it had', () => {
  const plan = parseTasks(PLAN.replace('- [ ] 2.3 Limit\n', ''));
  expect(run(plan, { lane: 'one', tasks: { '2.3': 'two' } })).toEqual([
    'one | 1. Setup | 2. Server | 3. Docs',
  ]);
});

test('a task that can no longer be named is reported, not left out', () => {
  const plan = parseTasks(PLAN.replace('- [ ] 2.3 Limit', '- [ ] Limit the rate'));
  const parts = partsOf(plan, { lane: 'one', tasks: { '2.1': 'two' } });
  expect(parts.map((part) => part.unclear)).toEqual([[], [], ['Limit the rate']]);
});

// Up to a section

test('limited to a section, nothing after it is a part or counted', () => {
  const delegate = { lane: 'one', sections: { '2. Server': 'two' } };
  expect(run(tasks, delegate, '2. Server')).toEqual(['one | 1. Setup', 'two | 2. Server']);
  const both = done('1.1', '1.2', '2.1', '2.2', '2.2.1', '2.3');
  expect(run(both, delegate, '2. Server')).toEqual([]);
  expect(delegatedProgress(both, '2. Server')).toEqual({ completed: 6, total: 6 });
  expect(delegatedProgress(both)).toEqual({ completed: 6, total: 7 });
  expect(run(tasks, delegate, 'Gone')).toEqual([]);
});

// What a part left

test('left of a part: its open tasks, not those added elsewhere or removed', () => {
  const [part] = partsOf(tasks, { lane: 'one', sections: { '2. Server': 'two' } });
  expect(leftOf(done('1.1'), part!)).toEqual(['1.2']);
  expect(leftOf(done('1.1', '1.2'), part!)).toEqual([]);
  expect(leftOf(parseTasks(PLAN.replace(/- \[ \] 1\..*\n/g, '')), part!)).toEqual([]);
  const extra = PLAN.replace('- [ ] 1.1 Module\n- [ ] 1.2 Config', '- [x] 1.1 M\n- [ ] 1.3 New');
  expect(leftOf(parseTasks(extra), part!)).toEqual([]);
});

test('an open sub-task keeps its task open', () => {
  const [part] = partsOf(tasks, { lane: 'one' }, '2. Server');
  expect(leftOf(done('1.1', '1.2', '2.1', '2.2', '2.3'), part!)).toEqual(['2.2']);
});

test('tasks without numbers are left while their section has an open one', () => {
  const plan = '## Docs\n\n- [ ] Guide\n- [ ] Images\n';
  const [part] = partsOf(parseTasks(plan), { lane: 'one' });
  expect(part).toMatchObject({ sections: ['Docs'], tasks: [], within: [], unclear: [] });
  // Reworded but not done: still left, so it is not sent again and again.
  const reworded = plan.replace('[ ] Guide', '[x] Guide').replace('Images', 'Images (partly)');
  expect(leftOf(parseTasks(reworded), part!)).toEqual(['Images (partly)']);
});

// What can be assigned

const offered = (plan: string) => {
  const result = assignable(parseTasks(plan));
  return 'problem' in result
    ? result.problem
    : result.sections.map((s) => [s.heading, s.assignable, s.tasks.map((task) => task.number)]);
};

test('finished sections and tasks are not offered, and sub-tasks go with their task', () => {
  const plan = PLAN.replaceAll('[ ] 1.', '[x] 1.').replace('[ ] 2.1', '[x] 2.1');
  expect(offered(plan)).toEqual([
    ['2. Server', true, ['2.2', '2.3']],
    ['3. Docs', true, ['3.1']],
  ]);
  expect(offered(PLAN.replaceAll('[ ]', '[x]'))).toBe('No task is left to do.');
});

test('without numbers, or with repeated ones, only the section can be given', () => {
  expect(offered('## 3. Docs\n\n- [ ] Guide\n- [ ] 3.2 Images\n')).toEqual([['3. Docs', true, []]]);
  expect(offered('## A\n\n- [ ] 1 One\n\n## B\n\n- [ ] 1 Again\n- [ ] 2 Two\n')).toEqual([
    ['A', true, []],
    ['B', true, []],
  ]);
});

test('without a heading, or with a repeated one, only numbered tasks can be given', () => {
  expect(offered('- [ ] 0.1 First\n\n## A\n\n- [ ] 1.1 One\n')).toEqual([
    [null, false, ['0.1']],
    ['A', true, ['1.1']],
  ]);
  const repeated = '## A\n\n- [ ] 1.1 One\n\n## B\n\n- [ ] 2.1 Two\n\n## A\n\n- [ ] 3.1 Three\n';
  expect(offered(repeated)).toEqual([
    ['A', false, ['1.1']],
    ['B', true, ['2.1']],
    ['A', false, ['3.1']],
  ]);
  expect(run(parseTasks(repeated), { lane: 'one' })).toEqual(['one | B | 1.1 | 3.1']);
});

test('spec scenario: work that cannot be named stops the delegation and says which', () => {
  expect(offered('- [ ] Decide the name\n\n## A\n\n- [ ] 1.1 One\n')).toBe(
    'Task "Decide the name" needs a number or a section of its own, unique in the change.',
  );
  // Once it is done, it does not matter.
  expect(offered('- [x] Decide the name\n\n## A\n\n- [ ] 1.1 One\n')).toEqual([
    ['A', true, ['1.1']],
  ]);
});

test('with two tasks files, the same heading or number in both cannot be used', () => {
  const both = [
    ...parseTasks('## Work\n\n- [ ] 1 One\n- [ ] 2 Two\n', 'a.md'),
    ...parseTasks('## Work\n\n- [ ] 3 Three\n', 'b.md'),
  ];
  expect(assignable(both)).toEqual({
    sections: [
      {
        heading: 'Work',
        assignable: false,
        tasks: [
          { number: '1', text: 'One' },
          { number: '2', text: 'Two' },
        ],
      },
      { heading: 'Work', assignable: false, tasks: [{ number: '3', text: 'Three' }] },
    ],
  });
  const same = [...parseTasks('- [ ] 1 One', 'a.md'), ...parseTasks('- [ ] 1 One', 'b.md')];
  expect(assignable(same)).toHaveProperty('problem');
});

test('a heading that is also a property of every object has no lane of its own', () => {
  const plan = parseTasks('## constructor\n\n- [ ] 1.1 One\n');
  const delegate: Delegation = { lane: 'one', sections: {}, tasks: {} };
  expect(run(plan, delegate)).toEqual(['one | constructor']);
});
