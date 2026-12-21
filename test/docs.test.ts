import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { APPROVAL_USAGE, EXIT } from '../src/cli/approval.js';
import { CONNECT_USAGE } from '../src/cli/connect.js';
import { REQUEST_EXIT, REQUEST_USAGE } from '../src/cli/request.js';
import { guidanceText } from '../src/cli/init.js';
import { logCommand } from '../src/cli/log.js';
import { GROUPS_FILE, parseGroups, resolveGroups } from '../src/core/groups.js';
import { readLog } from '../src/stargaze/logs.js';

/*
 * The approval, log and groups docs quote what the code prints, writes and reads. These checks fail when the
 * two drift apart.
 */

const ROOT = join(import.meta.dirname, '..');
const read = (path: string) => readFileSync(join(ROOT, path), 'utf8').replace(/\r\n/g, '\n');
const { name, version } = JSON.parse(read('package.json')) as { name: string; version: string };

test('docs/approvals.md quotes exactly the instruction stargaze init writes', () => {
  const blocks = [...read('docs/approvals.md').matchAll(/```text\n([\s\S]*?)\n```/g)].map(
    (match) => match[1]!,
  );
  const quoted = blocks.filter((block) => block.startsWith('[stargaze]'));
  expect(quoted).toEqual([guidanceText()]);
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
  expect(APPROVAL_USAGE).toContain(
    `Exit codes: ${EXIT.approved} approved,\n        ${EXIT.timeout} still pending`,
  );
  expect(APPROVAL_USAGE).toContain(`${EXIT.changesRequested} changes requested`);
  expect(APPROVAL_USAGE).toContain(`${EXIT.error} error`);
});

test('the README points to the approvals guide and installs the current release', () => {
  const readme = read('README.md');
  expect(readme).toContain('(docs/approvals.md)');
  // The release tarball npm pack makes for this version, and the command it installs.
  expect(readme).toContain(`/releases/download/v${version}/${name}-${version}.tgz\nstargaze\n`);
  expect(readme).toContain('npm link');
  expect(readme).not.toContain('npx');
});

test('the stargaze log command in docs/logs.md runs as written and prints the documented line', () => {
  const docs = read('docs/logs.md');
  const commands = [...docs.matchAll(/```bash\n([\s\S]*?)\n```/g)].map((match) => match[1]!);
  expect(commands).toHaveLength(1);
  // Split the way a shell would: words, with "double-quoted" parts kept whole.
  const words = [...commands[0]!.matchAll(/"([^"]*)"|(\S+)/g)].map(
    (match) => match[1] ?? match[2]!,
  );
  expect(words.slice(0, 2)).toEqual(['stargaze', 'log']);
  const printed = /It prints one line \(`([^`]+)`\)/.exec(docs)![1]!;

  const project = mkdtempSync(join(tmpdir(), 'stargaze-docs-log-'));
  try {
    cpSync(join(ROOT, 'test', 'fixtures', 'sample'), project, { recursive: true });
    let out = '';
    const code = logCommand(words.slice(2), {
      cwd: project,
      out: (text) => (out += text),
      err: (text) => (out += text),
      userDir: join(ROOT, 'test', 'fixtures', 'empty', 'openspec', 'specs'),
    });
    expect([code, out]).toEqual([0, `${printed}\n`]);
    const [entry] = readLog(join(project, 'openspec', 'changes', words[2]!)).entries;
    expect(entry).toMatchObject({ type: 'note', taskId: words[3], note: words[4] });
  } finally {
    rmSync(project, { recursive: true, force: true });
  }
});

test('the timeline labels described in docs/logs.md are the ones the page shows', () => {
  const docs = read('docs/logs.md');
  // The labels are drawn by web/src/log/labels.tsx from the state registry.
  const page = read('web/src/log/labels.tsx') + read('web/src/theme/states.tsx');
  const labels = [...docs.matchAll(/^\| ([A-Z][^|]*?) +\| /gm)].map((match) =>
    match[1]!.replace(/ …$/, ''),
  );
  // The first row is the table's header.
  expect(labels.shift()).toBe('Label');
  expect(labels).toEqual([
    'Checked in the same save as',
    'Completed while the dashboard was closed',
    'Reopened',
    'Statistics need git',
  ]);
  for (const label of labels) expect(page).toContain(label);
});

test('the README points to the logs guide', () => {
  expect(read('README.md')).toContain('(docs/logs.md)');
});

test('the example in docs/groups.md loads without warnings and matches as the guide says', () => {
  const docs = read('docs/groups.md');
  const examples = [...docs.matchAll(/```yaml\n([\s\S]*?)\n```/g)].map((match) => match[1]!);
  expect(examples).toHaveLength(1);
  const { groups, warnings } = parseGroups(examples[0]!);
  expect(warnings).toEqual([]);
  expect(groups.map((group) => group.id)).toEqual(['v1', 'accounts']);
  // The documented keys are the ones the reader uses.
  const keys = [...docs.matchAll(/^\| `(\w+)` +\|/gm)].map((match) => match[1]);
  expect(keys).toEqual(['id', 'title', 'description', 'changes']);
  expect(Object.keys(groups[0]!).sort()).toEqual([...keys].sort());
  // "add-login matches 2026-11-02-add-login", as the guide says.
  const [v1] = resolveGroups(groups, {
    changes: [],
    archived: [
      {
        id: '2026-11-02-add-login',
        name: 'add-login',
        archived: true,
        archivedOn: '2026-11-02',
        state: 'complete',
        progress: { completed: 1, total: 1, inProgress: 0 },
        currentTask: null,
      },
    ],
  });
  expect(v1!.members.map((member) => [member.name, member.state])).toEqual([
    ['add-login', 'archived'],
    ['add-profile', 'planned'],
    ['add-search', 'planned'],
  ]);
  expect(docs).toContain('`add-login` matches `openspec/changes/archive/2026-11-02-add-login/`');
  expect(docs).toContain(`\`${GROUPS_FILE}\``);
});

test('the actions guide uses the commands the CLI documents, and the README links to it', () => {
  const CONNECT_LINE = '! stargaze connect';
  // The dashboard shows the same line (the web app's code is not importable here).
  expect(read('web/src/components/requests.tsx')).toContain(`CONNECT_LINE = '${CONNECT_LINE}'`);
  const readme = read('README.md');
  const actions = read('docs/actions.md');
  // The README is an overview; the commands are documented in the actions guide.
  expect(actions).toContain(CONNECT_LINE);
  expect(actions).toContain('stargaze request wait');
  expect(actions).toContain('stargaze disconnect');
  expect(readme).toContain('(docs/actions.md)');
  expect(CONNECT_USAGE).toContain(CONNECT_LINE);
  expect(REQUEST_USAGE).toContain('stargaze request wait [--done <id>] [--timeout <duration>]');
  expect(actions).toContain(
    `Exit codes of \`wait\`: ${REQUEST_EXIT.request} a request was printed, ${REQUEST_EXIT.timeout} nothing arrived before \`--timeout\`, ${REQUEST_EXIT.error} error.`,
  );
});
