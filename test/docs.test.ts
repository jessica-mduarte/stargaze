import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { APPROVAL_USAGE, EXIT } from '../src/cli/approval.js';
import { guidanceText } from '../src/cli/init.js';

/*
 * The approval docs quote what the code prints and writes. These checks fail when the
 * two drift apart.
 */

const ROOT = join(import.meta.dirname, '..');
const read = (path: string) => readFileSync(join(ROOT, path), 'utf8').replace(/\r\n/g, '\n');
const { name } = JSON.parse(read('package.json')) as { name: string };

test('docs/approvals.md quotes exactly the instruction stargaze init writes', () => {
  const blocks = [...read('docs/approvals.md').matchAll(/```text\n([\s\S]*?)\n```/g)].map(
    (match) => match[1]!,
  );
  const quoted = blocks.filter((block) => block.startsWith('[stargaze]'));
  expect(quoted).toEqual([guidanceText(name)]);
  expect(name).toBe('openspec-stargaze');
});

test('the documented exit codes match the command', () => {
  const docs = read('docs/approvals.md');
  const rows = Object.fromEntries(
    [...docs.matchAll(/^\| `(\d)` +\| ([^.|]+)/gm)].map((match) => [Number(match[1]), match[2]!]),
  );
  expect(rows).toEqual({
    [EXIT.approved]: 'Approved',
    [EXIT.error]: 'Error: no such change, no OpenSpec project, or a bad option',
    [EXIT.timeout]: 'Still pending when the timeout ran out',
    [EXIT.changesRequested]: 'Changes requested',
  });
  expect(read('README.md')).toContain(
    `# ${EXIT.approved} approved, ${EXIT.timeout} still waiting, ${EXIT.changesRequested} changes requested`,
  );
  expect(APPROVAL_USAGE).toContain(
    `Exit codes: ${EXIT.approved} approved,\n        ${EXIT.timeout} still pending`,
  );
  expect(APPROVAL_USAGE).toContain(`${EXIT.changesRequested} changes requested`);
  expect(APPROVAL_USAGE).toContain(`${EXIT.error} error`);
});

test('the README points to the approvals guide and the package name it is run with', () => {
  const readme = read('README.md');
  expect(readme).toContain('[`docs/approvals.md`](docs/approvals.md)');
  expect(readme).toContain(`npx ${name}\n`);
});
