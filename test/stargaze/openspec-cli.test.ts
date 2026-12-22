import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { findAgent } from '../../src/stargaze/agents.js';
import { findOpenSpecCli } from '../../src/stargaze/openspec-cli.js';

let base: string;
let root: string;

beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), 'stargaze-cli-lookup-'));
  root = join(base, 'project');
  mkdirSync(root);
});

afterEach(() => rmSync(base, { recursive: true, force: true }));

function file(path: string, content = '', mode?: number) {
  mkdirSync(join(path, '..'), { recursive: true });
  writeFileSync(path, content);
  if (mode !== undefined) chmodSync(path, mode);
}

function npmPackage(packageDir: string) {
  file(join(packageDir, 'package.json'), JSON.stringify({ bin: { openspec: 'bin/openspec.js' } }));
  file(join(packageDir, 'bin', 'openspec.js'));
}

const env = (...dirs: string[]) => ({ PATH: dirs.join(delimiter) });

test('Windows: a standalone openspec.exe on the PATH is run directly', () => {
  const programs = join(base, 'Programs', 'openspec');
  file(join(programs, 'openspec.exe'));
  expect(findOpenSpecCli(root, env(join(base, 'empty'), programs), 'win32')).toEqual({
    file: join(programs, 'openspec.exe'),
    prefix: [],
  });
});

test('Windows: a global npm .cmd shim runs the package bin script with Node', () => {
  const npm = join(base, 'AppData', 'Roaming', 'npm');
  file(join(npm, 'openspec.cmd'));
  npmPackage(join(npm, 'node_modules', '@fission-ai', 'openspec'));
  expect(findOpenSpecCli(root, env(npm), 'win32')).toEqual({
    file: process.execPath,
    prefix: [join(npm, 'node_modules', '@fission-ai', 'openspec', 'bin', 'openspec.js')],
  });
});

test('Windows: the project install in node_modules/.bin comes before the PATH', () => {
  const programs = join(base, 'Programs');
  file(join(programs, 'openspec.exe'));
  file(join(root, 'node_modules', '.bin', 'openspec.cmd'));
  npmPackage(join(root, 'node_modules', '@fission-ai', 'openspec'));
  expect(findOpenSpecCli(root, env(programs), 'win32')?.prefix).toEqual([
    join(root, 'node_modules', '@fission-ai', 'openspec', 'bin', 'openspec.js'),
  ]);
});

test('Windows: a .cmd shim without its package is skipped', () => {
  const npm = join(base, 'npm');
  file(join(npm, 'openspec.cmd'));
  expect(findOpenSpecCli(root, env(npm), 'win32')).toBeNull();
});

test.skipIf(process.platform === 'win32')(
  'Linux: an executable openspec script is run directly',
  () => {
    const bin = join(base, 'bin');
    file(join(bin, 'openspec'), '#!/bin/sh\n', 0o755);
    file(join(base, 'other', 'openspec'), '', 0o644);
    expect(findOpenSpecCli(root, env(join(base, 'other'), bin), 'linux')).toEqual({
      file: join(bin, 'openspec'),
      prefix: [],
    });
  },
);

test('not found anywhere', () => {
  expect(findOpenSpecCli(root, env(join(base, 'nothing')), 'win32')).toBeNull();
  expect(findOpenSpecCli(root, env(join(base, 'nothing')), 'linux')).toBeNull();
});

describe('claude', () => {
  test('Windows: the native installer folder is searched even when it is not on the PATH', () => {
    const home = join(base, 'home');
    file(join(home, '.local', 'bin', 'claude.exe'));
    expect(findAgent('claude', root, env(join(base, 'empty')), 'win32', home)).toEqual({
      file: join(home, '.local', 'bin', 'claude.exe'),
      prefix: [],
    });
  });

  test('Windows: an npm .cmd shim runs the claude-code bin script with Node', () => {
    const npm = join(base, 'npm');
    const packageDir = join(npm, 'node_modules', '@anthropic-ai', 'claude-code');
    file(join(npm, 'claude.cmd'));
    file(join(packageDir, 'package.json'), JSON.stringify({ bin: { claude: 'cli.js' } }));
    file(join(packageDir, 'cli.js'));
    expect(findAgent('claude', root, env(npm), 'win32', join(base, 'home'))).toEqual({
      file: process.execPath,
      prefix: [join(packageDir, 'cli.js')],
    });
  });

  test('Windows: an npm package whose bin is a native executable runs it directly', () => {
    const npm = join(base, 'npm');
    const packageDir = join(npm, 'node_modules', '@anthropic-ai', 'claude-code');
    file(join(npm, 'claude.cmd'));
    file(join(packageDir, 'package.json'), JSON.stringify({ bin: { claude: 'bin/claude.exe' } }));
    file(join(packageDir, 'bin', 'claude.exe'));
    expect(findAgent('claude', root, env(npm), 'win32', join(base, 'home'))).toEqual({
      file: join(packageDir, 'bin', 'claude.exe'),
      prefix: [],
    });
  });

  test.skipIf(process.platform === 'win32')('Linux: ~/.local/bin/claude is run directly', () => {
    const home = join(base, 'home');
    file(join(home, '.local', 'bin', 'claude'), '#!/bin/sh\n', 0o755);
    expect(findAgent('claude', root, env(join(base, 'empty')), 'linux', home)).toEqual({
      file: join(home, '.local', 'bin', 'claude'),
      prefix: [],
    });
  });

  test('not found anywhere', () => {
    const home = join(base, 'home');
    expect(findAgent('claude', root, env(join(base, 'nothing')), 'win32', home)).toBeNull();
    expect(findAgent('claude', root, env(join(base, 'nothing')), 'linux', home)).toBeNull();
  });
});
