import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import {
  AGENT_IDS,
  AGENTS,
  findAgent,
  installedAgents,
  isAgentId,
} from '../../src/stargaze/agents.js';
import { spawnArgs } from '../../src/stargaze/command.js';

let base: string;
let root: string;
let home: string;

beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), 'stargaze-agents-'));
  root = join(base, 'project');
  home = join(base, 'home');
  mkdirSync(root);
});

afterEach(() => rmSync(base, { recursive: true, force: true }));

function file(path: string, content = '', mode?: number) {
  mkdirSync(join(path, '..'), { recursive: true });
  writeFileSync(path, content);
  if (mode !== undefined) chmodSync(path, mode);
}

const env = (...dirs: string[]) => ({ PATH: dirs.join(delimiter) });

test('the four agents, their protocols and the openspec --tools values', () => {
  expect(AGENT_IDS).toEqual(['claude', 'cursor', 'opencode', 'codex']);
  expect(
    AGENT_IDS.map((id) => [AGENTS[id].protocol, AGENTS[id].args, AGENTS[id].openspecTool]),
  ).toEqual([
    ['claude', [], 'claude'],
    ['acp', ['acp'], 'cursor'],
    ['acp', ['acp'], 'opencode'],
    ['codex', ['app-server'], 'codex'],
  ]);
  expect(isAgentId('codex')).toBe(true);
  expect(isAgentId('gemini')).toBe(false);
  expect(isAgentId(3)).toBe(false);
});

test('each "not found" message names the program and how to log in', () => {
  expect(AGENTS.codex.notFound).toContain('Codex was not found');
  expect(AGENTS.codex.notFound).toContain('"codex login"');
  expect(AGENTS.cursor.notFound).toContain('"cursor-agent login"');
  expect(AGENTS.opencode.notFound).toContain('"opencode auth login"');
});

test('Windows: an npm .cmd shim for Codex runs its bin script with Node', () => {
  const npm = join(base, 'npm');
  const packageDir = join(npm, 'node_modules', '@openai', 'codex');
  file(join(npm, 'codex.cmd'));
  file(join(packageDir, 'package.json'), JSON.stringify({ bin: { codex: 'bin/codex.js' } }));
  file(join(packageDir, 'bin', 'codex.js'));
  expect(findAgent('codex', root, env(npm), 'win32', home)).toEqual({
    file: process.execPath,
    prefix: [join(packageDir, 'bin', 'codex.js')],
  });
});

test('Windows: OpenCode is found in its npm package or its own folder', () => {
  const npm = join(base, 'npm');
  const packageDir = join(npm, 'node_modules', 'opencode-ai');
  file(join(npm, 'opencode.cmd'));
  file(join(packageDir, 'package.json'), JSON.stringify({ bin: { opencode: 'bin/opencode' } }));
  file(join(packageDir, 'bin', 'opencode'));
  expect(findAgent('opencode', root, env(npm), 'win32', home)?.prefix).toEqual([
    join(packageDir, 'bin', 'opencode'),
  ]);
  file(join(home, '.opencode', 'bin', 'opencode.exe'));
  expect(findAgent('opencode', root, env(join(base, 'empty')), 'win32', home)).toEqual({
    file: join(home, '.opencode', 'bin', 'opencode.exe'),
    prefix: [],
  });
});

test("Windows: Cursor's .cmd launcher in LOCALAPPDATA runs through cmd.exe", () => {
  const local = join(base, 'local');
  file(join(local, 'cursor-agent', 'cursor-agent.cmd'));
  const command = findAgent(
    'cursor',
    root,
    { ...env(join(base, 'empty')), LOCALAPPDATA: local },
    'win32',
    home,
  );
  const launcher = join(local, 'cursor-agent', 'cursor-agent.cmd');
  expect(command).toEqual({ file: 'cmd.exe', prefix: [], cmdLauncher: launcher });
  expect(spawnArgs(command!, ['acp'], 'C:\\Windows\\cmd.exe')).toEqual({
    file: 'C:\\Windows\\cmd.exe',
    args: ['/d', '/s', '/c', `""${launcher}" acp"`],
    windowsVerbatimArguments: true,
  });
});

test('Windows: a .cmd with no npm package is skipped for agents that are npm packages', () => {
  const npm = join(base, 'npm');
  file(join(npm, 'codex.cmd'));
  expect(findAgent('codex', root, env(npm), 'win32', home)).toBeNull();
});

test.skipIf(process.platform === 'win32')(
  'Linux: an executable on the PATH or in ~/.local/bin',
  () => {
    const bin = join(base, 'bin');
    file(join(bin, 'opencode'), '', 0o755);
    file(join(home, '.local', 'bin', 'cursor-agent'), '', 0o755);
    expect(findAgent('opencode', root, env(bin), 'linux', home)).toEqual({
      file: join(bin, 'opencode'),
      prefix: [],
    });
    expect(findAgent('cursor', root, env(bin), 'linux', home)?.file).toBe(
      join(home, '.local', 'bin', 'cursor-agent'),
    );
    expect(findAgent('codex', root, env(bin), 'linux', home)).toBeNull();
  },
);

test('installedAgents lists every agent in order with whether it was found', () => {
  const found = new Set(['claude', 'opencode']);
  expect(installedAgents(root, (id) => (found.has(id) ? { file: id, prefix: [] } : null))).toEqual([
    { id: 'claude', name: 'Claude Code', installed: true },
    { id: 'cursor', name: 'Cursor', installed: false },
    { id: 'opencode', name: 'OpenCode', installed: true },
    { id: 'codex', name: 'Codex', installed: false },
  ]);
});

test('spawnArgs runs other commands directly, with their prefix', () => {
  expect(spawnArgs({ file: 'node', prefix: ['cli.js'] }, ['app-server'])).toEqual({
    file: 'node',
    args: ['cli.js', 'app-server'],
    windowsVerbatimArguments: false,
  });
});
