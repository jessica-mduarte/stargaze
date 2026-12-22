import { expect, test } from 'vitest';
import { archiveGate, changeGates, implementGate } from '../../src/core/gates.js';

const done = { completed: 4, total: 4, inProgress: 0 };

test('implement gate: open when the whole change is approved', () => {
  expect(implementGate({ review: 'approved', progress: done })).toEqual({
    open: true,
    missing: [],
  });
});

test('implement gate: missing approval, with a sentence per review state', () => {
  const missing = (review: Parameters<typeof implementGate>[0]['review']) =>
    implementGate({ review, progress: done });
  expect(missing('none')).toEqual({ open: false, missing: ['The plan is not approved yet'] });
  expect(missing('pending')).toEqual({ open: false, missing: ['The plan is not approved yet'] });
  expect(missing('stale').missing).toEqual(['The plan changed since it was approved']);
  expect(missing('changes-requested').missing).toEqual(['Changes were requested on the plan']);
});

test('archive gate: open when every task is done and the plan is approved', () => {
  expect(archiveGate({ review: 'approved', progress: done })).toEqual({ open: true, missing: [] });
});

test('archive gate: open tasks', () => {
  expect(
    archiveGate({ review: 'approved', progress: { completed: 2, total: 4, inProgress: 0 } }),
  ).toEqual({ open: false, missing: ['2 tasks are not done'] });
  expect(
    archiveGate({ review: 'approved', progress: { completed: 3, total: 4, inProgress: 0 } })
      .missing,
  ).toEqual(['1 task is not done']);
  expect(
    archiveGate({ review: 'approved', progress: { completed: 0, total: 0, inProgress: 0 } })
      .missing,
  ).toEqual(['The change has no tasks']);
});

test('archive gate: missing approval', () => {
  expect(archiveGate({ review: 'none', progress: done })).toEqual({
    open: false,
    missing: ['The plan is not approved yet'],
  });
});

test('archive gate: both missing together, tasks first', () => {
  expect(archiveGate({ review: 'none', progress: { completed: 1, total: 4 } })).toEqual({
    open: false,
    missing: ['3 tasks are not done', 'The plan is not approved yet'],
  });
});

test('changeGates returns both', () => {
  expect(changeGates({ review: 'approved', progress: done })).toEqual({
    implement: { open: true, missing: [] },
    archive: { open: true, missing: [] },
  });
});
