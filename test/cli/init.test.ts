import {
  cpSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { parse } from 'yaml';
import { addGuidance, guidanceText, initCommand, MARKER } from '../../src/cli/init.js';

const FIXTURES = join(import.meta.dirname, '..', 'fixtures');
const ENTRY = guidanceText('openspec-stargaze');

let root: string;
let out: string;
let err: string;
let confirm: ReturnType<typeof vi.fn<(question: string) => Promise<boolean>>> | null;

const configPath = () => join(root, 'openspec', 'config.yaml');
const config = () => readFileSync(configPath(), 'utf8');

function run(args: string[] = []) {
  return initCommand(args, {
    cwd: join(root, 'openspec'),
    packageName: 'openspec-stargaze',
    out: (text) => (out += text),
    err: (text) => (err += text),
    confirm,
  });
}

/** A project whose config has comments, quoting styles and existing guidance. */
const COMMENTED = [
  '# Project settings, kept by hand.',
  'schema: spec-driven # the default',
  '',
  '# Context for every artifact.',
  'context: |',
  '  Use plain English.',
  '',
  'rules:',
  '  proposal:',
  '    - "Name the changes this one depends on"',
  "    - 'Keep it short'",
  '',
  'operations:',
  '  apply:',
  '    guidance:',
  '      - Do not commit # the owner commits',
  '# The end.',
  '',
].join('\n');

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'stargaze-init-'));
  cpSync(join(FIXTURES, 'sample'), root, { recursive: true });
  out = '';
  err = '';
  confirm = vi.fn(async () => true);
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

test('the instruction names the package for npx and carries the marker', () => {
  expect(ENTRY).toBe(
    '[stargaze] Before implementing, run "npx openspec-stargaze approval wait <change> --timeout 90s". ' +
      'Exit 0: proceed. Exit 2: still waiting — run it again. ' +
      'Exit 3: revise the plan using the printed comments, then run it again.',
  );
  expect(ENTRY.startsWith(MARKER)).toBe(true);
});

test('spec scenario: first init shows the text, adds it after confirmation, and keeps everything else', async () => {
  writeFileSync(configPath(), COMMENTED);
  expect(await run()).toBe(0);
  expect(out).toContain(`under operations.apply.guidance:\n\n  - ${ENTRY}\n`);
  expect(out.indexOf(ENTRY)).toBeLessThan(out.indexOf('Added to openspec/config.yaml'));
  expect(confirm).toHaveBeenCalledWith('Add it? [y/N] ');

  const text = config();
  // Every original line is still there, in order; the only new content is the entry.
  const lines = text.split('\n');
  expect(lines.filter((line) => line.includes(MARKER))).toHaveLength(1);
  // (The yaml library may add a blank line before a closing comment of the file.)
  const content = (all: string[]) => all.filter((line) => line.trim() !== '');
  expect(content(lines.filter((line) => !line.includes(MARKER)))).toEqual(
    content(COMMENTED.split('\n')),
  );
  // It still parses, with the old content and the entry after the existing guidance.
  expect(parse(text)).toEqual({
    schema: 'spec-driven',
    context: 'Use plain English.\n',
    rules: { proposal: ['Name the changes this one depends on', 'Keep it short'] },
    operations: { apply: { guidance: ['Do not commit', ENTRY] } },
  });
});

test('spec scenario: repeated init reports the instruction is present and changes nothing', async () => {
  expect(await run()).toBe(0);
  const first = config();
  out = '';
  confirm!.mockClear();
  expect(await run()).toBe(0);
  expect(out).toBe(
    'The Stargaze instruction is already in openspec/config.yaml. Nothing changed.\n',
  );
  expect(confirm).not.toHaveBeenCalled();
  expect(config()).toBe(first);
});

test('an older or edited Stargaze line counts as present', async () => {
  writeFileSync(
    configPath(),
    'operations:\n  apply:\n    guidance:\n      - "[stargaze] my own wording"\n',
  );
  const before = config();
  expect(await run()).toBe(0);
  expect(out).toContain('already in');
  expect(config()).toBe(before);
});

test('spec scenario: --yes adds it without asking', async () => {
  expect(await run(['--yes'])).toBe(0);
  expect(confirm).not.toHaveBeenCalled();
  expect(parse(config()).operations).toEqual({ apply: { guidance: [ENTRY] } });
  expect(parse(config()).schema).toBe('spec-driven');
});

test('declining, or having no terminal without --yes, changes nothing', async () => {
  const before = config();
  confirm = vi.fn(async () => false);
  expect(await run()).toBe(0);
  expect(out).toContain('Nothing changed.');
  confirm = null;
  expect(await run()).toBe(1);
  expect(err).toBe('stargaze: no terminal to confirm in; run "stargaze init --yes" to add it.\n');
  expect(config()).toBe(before);
});

test('CRLF line endings are kept', async () => {
  writeFileSync(configPath(), COMMENTED.replace(/\n/g, '\r\n'));
  expect(await run(['--yes'])).toBe(0);
  const text = config();
  expect(text.replace(/\r\n/g, '')).not.toContain('\n');
  expect(parse(text).operations.apply.guidance).toEqual(['Do not commit', ENTRY]);
});

test('a project without a config file gets one with only the instruction; config.yml is used when present', async () => {
  rmSync(configPath());
  expect(await run(['--yes'])).toBe(0);
  expect(out).toContain('A new file will be created at openspec/config.yaml');
  expect(parse(config())).toEqual({ operations: { apply: { guidance: [ENTRY] } } });

  rmSync(configPath());
  writeFileSync(join(root, 'openspec', 'config.yml'), 'schema: spec-driven\n');
  out = '';
  expect(await run(['--yes'])).toBe(0);
  expect(existsSync(configPath())).toBe(false);
  expect(
    parse(readFileSync(join(root, 'openspec', 'config.yml'), 'utf8')).operations.apply.guidance,
  ).toEqual([ENTRY]);
});

test('files that cannot be edited safely are refused and left alone', async () => {
  const cases: [string, string][] = [
    ['schema: [unclosed\n', 'it is not valid YAML'],
    ['- a list\n', 'it is not a YAML mapping'],
    ['operations: apply\n', '"operations" is not a mapping'],
    ['operations:\n  apply: [x]\n', '"operations.apply" is not a mapping'],
    [
      'operations:\n  apply:\n    guidance: just text\n',
      '"operations.apply.guidance" is not a list',
    ],
  ];
  for (const [text, reason] of cases) {
    writeFileSync(configPath(), text);
    err = '';
    expect([text, await run(['--yes'])]).toEqual([text, 1]);
    expect(err).toContain(reason);
    expect(err).toContain('Nothing changed.');
    expect(config()).toBe(text);
  }
  expect(readdirSync(join(root, 'openspec')).filter((name) => name.endsWith('.tmp'))).toEqual([]);
});

test('outside an OpenSpec project it explains and writes nothing', async () => {
  const empty = mkdtempSync(join(tmpdir(), 'stargaze-init-empty-'));
  try {
    const code = await initCommand(['--yes'], {
      cwd: empty,
      packageName: 'openspec-stargaze',
      out: (text) => (out += text),
      err: (text) => (err += text),
      confirm,
    });
    expect(code).toBe(1);
    expect(err).toContain('no OpenSpec project found');
    expect(readdirSync(empty)).toEqual([]);
  } finally {
    rmSync(empty, { recursive: true, force: true });
  }
});

test('flow-style guidance is extended too', () => {
  const edit = addGuidance('operations: { apply: { guidance: ["one"] } }\n', ENTRY);
  expect(edit.status).toBe('edit');
  expect(parse((edit as { text: string }).text)).toEqual({
    operations: { apply: { guidance: ['one', ENTRY] } },
  });
});
