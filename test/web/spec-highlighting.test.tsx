// @vitest-environment happy-dom
import { cleanup, render, screen, within } from '@testing-library/preact';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { parseDeltaSpec } from '../../src/core/specs.js';
import { Markdown } from '../../web/src/markdown/markdown.js';
import { DELTA_STATES } from '../../web/src/theme/states.js';

/*
 * Spec structure highlighting on the `sample` fixture's delta specs, checked against what
 * the reader finds in the same files.
 */

const changes = join(import.meta.dirname, '..', 'fixtures', 'sample', 'openspec', 'changes');
const read = (path: string) => readFileSync(join(changes, path), 'utf8');
const search = read('add-search/specs/search/spec.md');
const login = read('add-login/specs/user-auth/spec.md');

afterEach(cleanup);

const names = (root: ParentNode, attribute: string) =>
  [...root.querySelectorAll(`[${attribute}]`)].map((element) => element.getAttribute(attribute));

test('spec scenario: ADDED and REMOVED sections are labeled and colored by operation', () => {
  render(<Markdown source={search} spec />);
  const added = screen.getByRole('region', { name: 'Added requirements' });
  const removed = screen.getByRole('region', { name: 'Removed requirements' });

  expect(within(added).getByText('Added').className).toContain(DELTA_STATES.added.badge);
  expect(added.className).not.toContain('bg-badge-'); // Only the label has color.
  expect(within(added).getByText('2 requirements')).toBeTruthy();
  expect(within(removed).getByText('Removed').className).toContain(DELTA_STATES.removed.badge);
  expect(removed.className).not.toContain('bg-badge-');
  expect(within(removed).getByText('1 requirement')).toBeTruthy();

  // The Purpose section is not part of any operation.
  expect(screen.getByRole('heading', { name: 'Purpose' }).closest('[data-operation]')).toBeNull();
});

test("spec scenario: each requirement's scenarios are grouped under it", () => {
  render(<Markdown source={search} spec />);
  const added = screen.getByRole('region', { name: 'Added requirements' });
  expect(names(added, 'data-requirement')).toEqual(['search rule 1', 'search rule 2']);

  const rule1 = within(added).getByRole('region', { name: 'Requirement: search rule 1' });
  expect(names(rule1, 'data-scenario')).toEqual(['Case 1']);
  const scenario = within(rule1).getByRole('region', { name: 'Scenario: Case 1' });
  expect(scenario.textContent).toContain('input 1');
  expect(scenario.textContent).toContain('output 1');
  // The requirement text sits in the requirement, not in its scenario.
  const text = within(rule1).getByText('The system SHALL do thing 1.');
  expect(text.closest('[data-scenario]')).toBeNull();
});

test('the grouping finds the same requirements and scenarios as the reader', () => {
  for (const source of [search, login]) {
    const { container } = render(<Markdown source={source} spec />);
    const delta = parseDeltaSpec(source);
    for (const operation of ['added', 'modified'] as const) {
      const section = container.querySelector(`[data-operation="${operation}"]`);
      const expected = delta[operation];
      expect(section ? names(section, 'data-requirement') : []).toEqual(
        expected.map((requirement) => requirement.name),
      );
      for (const requirement of expected) {
        const element = section!.querySelector(`[data-requirement="${requirement.name}"]`)!;
        expect(names(element, 'data-scenario')).toEqual(
          requirement.scenarios.map((scenario) => scenario.name),
        );
      }
    }
    const removed = container.querySelector('[data-operation="removed"]');
    expect(removed ? names(removed, 'data-requirement') : []).toEqual(delta.removed);
    cleanup();
  }
});

test('MODIFIED and RENAMED sections, with the rename list kept as content', () => {
  render(<Markdown source={login} spec />);
  const renamed = screen.getByRole('region', { name: 'Renamed requirements' });
  expect(within(renamed).getByText('Renamed').className).toContain(DELTA_STATES.renamed.badge);
  expect(renamed.textContent).toContain('### Requirement: Sign out');
  expect(
    within(screen.getByRole('region', { name: 'Modified requirements' })).getByRole('region', {
      name: 'Requirement: Login',
    }),
  ).toBeTruthy();
});

test('grouping keeps heading ids and line ranges, and is off without `spec`', () => {
  render(<Markdown source={search} spec />);
  const heading = screen.getByRole('heading', { name: 'Requirement: search rule 2' });
  expect(heading.id).toBe('h-requirement-search-rule-2');
  expect(heading.getAttribute('data-lines')).toBe('16-16');
  cleanup();

  const { container } = render(<Markdown source={search} />);
  expect(
    container.querySelector('[data-operation], [data-requirement], [data-scenario]'),
  ).toBeNull();
});
