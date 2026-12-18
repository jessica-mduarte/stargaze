import { isAbsolute, relative } from 'node:path';

/*
 * One short line per tool step in the dashboard conversation (design D4), and the summary a
 * permission prompt shows. Paths inside the project are shown relative to its root.
 */

type Input = Record<string, unknown>;

const text = (value: unknown): string => (typeof value === 'string' ? value : '');

/** A path relative to the project root when it is inside it, with forward slashes. */
export function projectPath(root: string, path: string): string {
  if (!path) return '';
  if (!isAbsolute(path)) return path.replace(/\\/g, '/');
  const inside = relative(root, path);
  if (inside && !inside.startsWith('..') && !isAbsolute(inside)) return inside.replace(/\\/g, '/');
  return path.replace(/\\/g, '/');
}

export function clip(value: string, length = 80): string {
  const line = value.replace(/\s+/g, ' ').trim();
  return line.length > length ? `${line.slice(0, length - 1)}…` : line;
}

/** The line shown for a tool the agent used. */
export function toolLine(root: string, tool: string, input: Input = {}): string {
  const path = projectPath(root, text(input.file_path) || text(input.notebook_path));
  switch (tool) {
    case 'Edit':
    case 'MultiEdit':
    case 'NotebookEdit':
    case 'Write':
      return `Edited ${path}`;
    case 'Read':
      return `Read ${path}`;
    case 'Bash':
    case 'PowerShell':
      return `Ran ${clip(text(input.command))}`;
    case 'Grep':
    case 'Glob':
      return `Searched ${clip(text(input.pattern), 60)}`;
    case 'Skill':
      return `Used skill ${text(input.skill) || text(input.command)}`;
    case 'Agent':
    case 'Task':
      return `Started a subagent: ${clip(text(input.description), 60)}`;
    case 'WebFetch':
      return `Fetched ${clip(text(input.url))}`;
    case 'WebSearch':
      return `Searched the web for ${clip(text(input.query), 60)}`;
    default:
      return tool;
  }
}

/** What a permission prompt asks to do, in one line: the tool and its target. */
export function permissionSummary(root: string, tool: string, input: Input = {}): string {
  const path = projectPath(root, text(input.file_path) || text(input.notebook_path));
  if (path) return `${tool} ${path}`;
  const command = text(input.command);
  if (command) return `${tool}: ${clip(command, 120)}`;
  const url = text(input.url);
  if (url) return `${tool} ${clip(url, 120)}`;
  return tool;
}

/** Where a permission suggestion would be kept, in words. */
function where(destination: unknown): string {
  switch (destination) {
    case 'localSettings':
      return ' in this project (saved in .claude/settings.local.json)';
    case 'projectSettings':
      return " in this project (saved in .claude/settings.json, shared with the project's users)";
    case 'userSettings':
      return " in all your projects (saved in your agent's settings)";
    default:
      return ' for this session';
  }
}

/**
 * What accepting one of Claude Code's permission suggestions does, in words, so the user
 * knows whether it lasts for the session or is saved in a settings file.
 */
export function suggestionLabel(suggestion: unknown): string {
  const item = (suggestion ?? {}) as Record<string, unknown>;
  if (item.type === 'setMode') {
    return item.mode === 'acceptEdits'
      ? `accept edits${where(item.destination)}`
      : `switch to ${text(item.mode)} mode${where(item.destination)}`;
  }
  if (item.type === 'addRules' && Array.isArray(item.rules)) {
    const rules = (item.rules as { toolName?: string; ruleContent?: string }[])
      .map((rule) => (rule.ruleContent ? `${rule.toolName}(${rule.ruleContent})` : rule.toolName))
      .join(', ');
    const verb = item.behavior === 'deny' ? 'always deny' : 'always allow';
    return `${verb} ${rules}${where(item.destination)}`;
  }
  if (item.type === 'addDirectories' && Array.isArray(item.directories)) {
    return `allow access to ${(item.directories as string[]).join(', ')}${where(item.destination)}`;
  }
  return `apply the agent's suggestion${where(item.destination)}`;
}
