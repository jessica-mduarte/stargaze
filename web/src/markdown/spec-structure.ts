/*
 * The structure of an OpenSpec spec or delta spec, recovered from its headings:
 * `## ADDED|MODIFIED|REMOVED|RENAMED Requirements` sections, `### Requirement: …`
 * and the `####` scenarios inside a requirement, by the same heading rules as the reader
 * (src/core/specs.ts).
 */

export type Operation = 'added' | 'modified' | 'removed' | 'renamed';

export interface StructureHeading {
  depth: number;
  text: string;
}

export type SpecNode<B> =
  | { kind: 'block'; block: B }
  | { kind: 'operation'; operation: Operation; heading: B; children: SpecNode<B>[] }
  | { kind: 'requirement'; name: string; heading: B; children: SpecNode<B>[] }
  | { kind: 'scenario'; name: string; heading: B; children: SpecNode<B>[] };

type Group<B> = Exclude<SpecNode<B>, { kind: 'block' }>;

const OPERATION = /^(ADDED|MODIFIED|REMOVED|RENAMED)\s+Requirements\s*$/i;
const REQUIREMENT = /^Requirement:\s*(.+)$/i;
const SCENARIO_PREFIX = /^Scenario:\s*/i;
const LEVEL: Record<Group<unknown>['kind'], number> = { operation: 2, requirement: 3, scenario: 4 };

/**
 * Nests blocks under the operation, requirement and scenario headings that own them.
 * A heading closes every open group at its level or deeper; blocks before the first
 * group (title, Purpose) stay at the top.
 */
export function groupSpecBlocks<B>(
  blocks: B[],
  headingOf: (block: B) => StructureHeading | undefined,
): SpecNode<B>[] {
  const root: SpecNode<B>[] = [];
  const open: Group<B>[] = [];
  const close = (depth: number) => {
    while (open.length > 0 && LEVEL[open[open.length - 1]!.kind] >= depth) open.pop();
  };
  const add = (node: SpecNode<B>) => (open[open.length - 1]?.children ?? root).push(node);

  for (const block of blocks) {
    const heading = headingOf(block);
    if (!heading) {
      add({ kind: 'block', block });
      continue;
    }
    close(heading.depth);
    const text = heading.text.trim();
    let group: Group<B> | null = null;
    const operation = heading.depth === 2 ? OPERATION.exec(text) : null;
    const requirement = heading.depth === 3 ? REQUIREMENT.exec(text) : null;
    // As in the reader, any `####` heading inside a requirement is a scenario.
    const scenario = heading.depth === 4 && open.some((g) => g.kind === 'requirement');
    if (operation) {
      group = {
        kind: 'operation',
        operation: operation[1]!.toLowerCase() as Operation,
        heading: block,
        children: [],
      };
    } else if (requirement) {
      group = { kind: 'requirement', name: requirement[1]!.trim(), heading: block, children: [] };
    } else if (scenario) {
      group = {
        kind: 'scenario',
        name: text.replace(SCENARIO_PREFIX, '').trim(),
        heading: block,
        children: [],
      };
    }
    if (group) {
      add(group);
      open.push(group);
    } else {
      add({ kind: 'block', block });
    }
  }
  return root;
}
