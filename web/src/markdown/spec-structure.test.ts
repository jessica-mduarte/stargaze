import { expect, test } from 'vitest';
import { groupSpecBlocks, type SpecNode } from './spec-structure';

/** Blocks written as `#n text` for headings and plain text otherwise. */
function group(blocks: string[]) {
  return groupSpecBlocks(blocks, (block) => {
    const match = /^#(\d) (.*)$/.exec(block);
    return match ? { depth: Number(match[1]), text: match[2]! } : undefined;
  });
}

/** A compact picture of the tree: groups as `kind:name[children]`, blocks as their text. */
function shape(nodes: SpecNode<string>[]): string[] {
  return nodes.map((node) => {
    if (node.kind === 'block') return node.block;
    const name = node.kind === 'operation' ? node.operation : node.name;
    return `${node.kind}:${name}[${shape(node.children).join(', ')}]`;
  });
}

test('operations hold requirements, requirements hold scenarios', () => {
  const tree = group([
    '#1 Spec Delta',
    '#2 Purpose',
    'why',
    '#2 ADDED Requirements',
    '#3 Requirement: Login',
    'Users SHALL sign in.',
    '#4 Scenario: Valid password',
    'WHEN / THEN',
    '#4 Scenario: Wrong password',
    'WHEN / THEN',
    '#3 Requirement: Logout',
    'Users SHALL sign out.',
    '#2 removed requirements',
    '#3 Requirement: Basic auth',
    'Reason',
  ]);
  expect(shape(tree)).toEqual([
    '#1 Spec Delta',
    '#2 Purpose',
    'why',
    'operation:added[' +
      'requirement:Login[Users SHALL sign in., scenario:Valid password[WHEN / THEN], scenario:Wrong password[WHEN / THEN]], ' +
      'requirement:Logout[Users SHALL sign out.]]',
    'operation:removed[requirement:Basic auth[Reason]]',
  ]);
});

test('a main spec groups requirements under its plain Requirements section', () => {
  const tree = group([
    '#1 user-auth Specification',
    '#2 Requirements',
    '#3 Requirement: Login',
    '#4 Valid password',
    'text',
  ]);
  // `####` without the "Scenario:" prefix is still a scenario, as in the reader.
  expect(shape(tree)).toEqual([
    '#1 user-auth Specification',
    '#2 Requirements',
    'requirement:Login[scenario:Valid password[text]]',
  ]);
});

test('other headings close the groups at their level and stay plain', () => {
  const tree = group([
    '#2 MODIFIED Requirements',
    '#3 Requirement: A',
    '#4 Scenario: S',
    '#3 Notes',
    'note',
    '#4 Not a scenario',
    '#2 Appendix',
    'end',
  ]);
  expect(shape(tree)).toEqual([
    'operation:modified[requirement:A[scenario:S[]], #3 Notes, note, #4 Not a scenario]',
    '#2 Appendix',
    'end',
  ]);
});

test('RENAMED sections keep their FROM/TO list as content', () => {
  const tree = group(['#2 RENAMED Requirements', '- FROM: ### Requirement: A']);
  expect(shape(tree)).toEqual(['operation:renamed[- FROM: ### Requirement: A]']);
});
