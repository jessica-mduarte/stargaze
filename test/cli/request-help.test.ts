import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { CONNECT_USAGE, connectCommand } from '../../src/cli/connect.js';
import { REQUEST_EXIT, REQUEST_USAGE, requestCommand } from '../../src/cli/request.js';

const ROOT = join(import.meta.dirname, '..', '..');

test('request --help and connect --help print their usage and exit 0', async () => {
  let out = '';
  const deps = { cwd: ROOT, env: {}, out: (text: string) => (out += text), err: () => {} };
  expect(await requestCommand(['--help'], deps)).toBe(0);
  expect(out).toBe(REQUEST_USAGE);
  out = '';
  expect(await connectCommand('connect', ['--help'], deps)).toBe(0);
  expect(out).toBe(CONNECT_USAGE);
});

test('the request usage states the exit codes the command uses', () => {
  expect(REQUEST_USAGE).toContain(
    `Exit codes: ${REQUEST_EXIT.request} a request was printed, ${REQUEST_EXIT.timeout} nothing arrived`,
  );
  expect(REQUEST_USAGE).toContain(`${REQUEST_EXIT.error} error`);
  expect(CONNECT_USAGE).toContain('! npx openspec-stargaze connect');
});

test('the main usage lists the new commands', () => {
  // The source is checked, not the build, so this runs without `npm run build`.
  const source = readFileSync(join(ROOT, 'src', 'cli', 'index.ts'), 'utf8');
  expect(source).toContain('       stargaze connect|disconnect\n');
  expect(source).toContain('       stargaze request wait|status [options]\n');
  expect(source).toContain('"stargaze request --help"');
});
