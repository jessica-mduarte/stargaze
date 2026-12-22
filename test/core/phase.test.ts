import { describe, expect, test } from 'vitest';
import { derivePhase, PHASES, type ChangeReviewState } from '../../src/core/phase.js';
import { deriveChangeState } from '../../src/core/state.js';
import type { SchemaDefinition } from '../../src/core/schema.js';
import type { ArtifactStatus } from '../../src/core/artifacts.js';

const none = { completed: 0, total: 10, inProgress: 0 };
const REVIEWS: ChangeReviewState[] = ['none', 'pending', 'approved', 'stale', 'changes-requested'];

describe('Phase of a change', () => {
  test('the phases are in workflow order', () => {
    expect(PHASES).toEqual(['planning', 'in-review', 'approved', 'applying', 'ready-to-archive']);
  });

  test('spec scenario: plan not finished', () => {
    const schema = {
      artifacts: [{ id: 'proposal' }, { id: 'specs' }, { id: 'tasks' }],
    } as SchemaDefinition;
    const artifacts = [
      { id: 'proposal', status: 'done' },
      { id: 'specs', status: 'done' },
      { id: 'tasks', status: 'ready' },
    ] as ArtifactStatus[];
    const state = deriveChangeState(schema, artifacts, { completed: 0, total: 0 });
    for (const review of REVIEWS) {
      expect(derivePhase(state, { completed: 0, total: 0 }, review)).toBe('planning');
    }
  });

  test('spec scenario: changes requested before any work', () => {
    expect(derivePhase('ready', none, 'changes-requested')).toBe('planning');
  });

  test('spec scenario: waiting for review (not reviewed, awaiting review, changed since approval)', () => {
    expect(derivePhase('ready', none, 'none')).toBe('in-review');
    expect(derivePhase('ready', none, 'pending')).toBe('in-review');
    expect(derivePhase('ready', none, 'stale')).toBe('in-review');
  });

  test('spec scenario: approved, not started', () => {
    expect(derivePhase('ready', none, 'approved')).toBe('approved');
  });

  test('spec scenario: work started, whatever the review state', () => {
    const started = { completed: 3, total: 10, inProgress: 0 };
    for (const review of REVIEWS) {
      expect(derivePhase('in-progress', started, review)).toBe('applying');
    }
    // A task marked in progress counts as started too.
    expect(derivePhase('in-progress', { completed: 0, total: 10, inProgress: 1 }, 'none')).toBe(
      'applying',
    );
  });

  test('changes requested after work started stays Applying', () => {
    expect(
      derivePhase('in-progress', { completed: 3, total: 10, inProgress: 0 }, 'changes-requested'),
    ).toBe('applying');
  });

  test('spec scenario: all tasks done', () => {
    for (const review of REVIEWS) {
      expect(derivePhase('complete', { completed: 10, total: 10, inProgress: 0 }, review)).toBe(
        'ready-to-archive',
      );
    }
  });

  test('spec scenario: phase follows the files (unchecking a task)', () => {
    const before = { completed: 10, total: 10, inProgress: 0 };
    const after = { completed: 9, total: 10, inProgress: 0 };
    expect(derivePhase(deriveChangeState(null, [], before), before, 'approved')).toBe(
      'ready-to-archive',
    );
    expect(derivePhase(deriveChangeState(null, [], after), after, 'approved')).toBe('applying');
  });

  test('unknown schema: the phase comes from the task counts and review alone', () => {
    const phase = (tasks: { completed: number; total: number }, review: ChangeReviewState) =>
      derivePhase(deriveChangeState(null, [], tasks), tasks, review);
    expect(phase({ completed: 0, total: 0 }, 'approved')).toBe('planning');
    expect(phase({ completed: 0, total: 4 }, 'none')).toBe('in-review');
    expect(phase({ completed: 0, total: 4 }, 'approved')).toBe('approved');
    expect(phase({ completed: 2, total: 4 }, 'none')).toBe('applying');
    expect(phase({ completed: 4, total: 4 }, 'none')).toBe('ready-to-archive');
  });
});
