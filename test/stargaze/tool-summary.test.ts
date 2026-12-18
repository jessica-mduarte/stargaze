import { join, resolve, sep } from 'node:path';
import { expect, test } from 'vitest';
import {
  permissionSummary,
  projectPath,
  suggestionLabel,
  toolLine,
} from '../../src/stargaze/tool-summary.js';

// An absolute root on either system: C:\work\app on Windows, /work/app elsewhere.
const root = resolve(sep, 'work', 'app');
const elsewhere = resolve(sep, 'elsewhere', 'x.md');
const inside = join(root, 'openspec', 'changes', 'add-login', 'tasks.md');

test('paths inside the project are relative with forward slashes; others stay whole', () => {
  expect(projectPath(root, inside)).toBe('openspec/changes/add-login/tasks.md');
  expect(projectPath(root, elsewhere)).toBe(elsewhere.replace(/\\/g, '/'));
  expect(projectPath(root, 'docs\\a.md')).toBe('docs/a.md');
  expect(projectPath(root, '')).toBe('');
});

test.each([
  ['Edit', { file_path: inside }, 'Edited openspec/changes/add-login/tasks.md'],
  ['MultiEdit', { file_path: inside }, 'Edited openspec/changes/add-login/tasks.md'],
  ['Write', { file_path: inside }, 'Edited openspec/changes/add-login/tasks.md'],
  ['NotebookEdit', { notebook_path: join(root, 'n.ipynb') }, 'Edited n.ipynb'],
  ['Read', { file_path: inside }, 'Read openspec/changes/add-login/tasks.md'],
  ['Bash', { command: 'npm   test\n--run' }, 'Ran npm test --run'],
  ['PowerShell', { command: 'Get-ChildItem' }, 'Ran Get-ChildItem'],
  ['Grep', { pattern: 'TODO' }, 'Searched TODO'],
  ['Glob', { pattern: '**/*.md' }, 'Searched **/*.md'],
  ['Skill', { skill: 'openspec-propose' }, 'Used skill openspec-propose'],
  ['Agent', { description: 'Explore the repo' }, 'Started a subagent: Explore the repo'],
  ['WebFetch', { url: 'https://example.com' }, 'Fetched https://example.com'],
  ['WebSearch', { query: 'openspec' }, 'Searched the web for openspec'],
  ['mcp__x__do', {}, 'mcp__x__do'],
])('%s', (tool, input, line) => {
  expect(toolLine(root, tool, input)).toBe(line);
});

test('long commands are clipped to 80 characters', () => {
  const line = toolLine(root, 'Bash', { command: 'x'.repeat(200) });
  expect(line).toBe(`Ran ${'x'.repeat(79)}…`);
});

test('permission summaries name the tool and its target', () => {
  expect(permissionSummary(root, 'Write', { file_path: inside })).toBe(
    'Write openspec/changes/add-login/tasks.md',
  );
  expect(permissionSummary(root, 'PowerShell', { command: 'npm install' })).toBe(
    'PowerShell: npm install',
  );
  expect(permissionSummary(root, 'WebFetch', { url: 'https://example.com' })).toBe(
    'WebFetch https://example.com',
  );
  expect(permissionSummary(root, 'Other', {})).toBe('Other');
});

test.each([
  [
    { type: 'setMode', mode: 'acceptEdits', destination: 'session' },
    'accept edits for this session',
  ],
  [
    { type: 'setMode', mode: 'plan', destination: 'session' },
    'switch to plan mode for this session',
  ],
  [
    {
      type: 'addRules',
      rules: [{ toolName: 'Skill', ruleContent: 'openspec' }],
      behavior: 'allow',
      destination: 'localSettings',
    },
    'always allow Skill(openspec) in this project (saved in .claude/settings.local.json)',
  ],
  [
    {
      type: 'addRules',
      rules: [{ toolName: 'WebFetch', ruleContent: 'domain:example.com' }, { toolName: 'Read' }],
      behavior: 'allow',
      destination: 'userSettings',
    },
    'always allow WebFetch(domain:example.com), Read in all your projects (saved in your Claude Code settings)',
  ],
  [
    {
      type: 'addRules',
      rules: [{ toolName: 'Bash', ruleContent: 'rm:*' }],
      behavior: 'deny',
      destination: 'projectSettings',
    },
    "always deny Bash(rm:*) in this project (saved in .claude/settings.json, shared with the project's users)",
  ],
  [
    { type: 'addDirectories', directories: ['C:/data'], destination: 'session' },
    'allow access to C:/data for this session',
  ],
  [{ type: 'somethingNew' }, "apply Claude Code's suggestion for this session"],
])('suggestion %j reads "%s"', (suggestion, label) => {
  expect(suggestionLabel(suggestion)).toBe(label);
});
