import { homedir } from 'node:os';
import { join } from 'node:path';
import { type Command, type CommandSpec, findCommand } from './command.js';

/*
 * The coding agents the dashboard session can run (add-agent-choice, design D2), and how
 * each one is found. Finding an agent only looks for files: no process is started.
 */

export const AGENT_IDS = ['claude', 'cursor', 'opencode', 'codex'] as const;
export type AgentId = (typeof AGENT_IDS)[number];

/** The protocol a driver speaks (design D1, D5, D6). */
export type AgentProtocol = 'claude' | 'acp' | 'codex';

export interface AgentSpec {
  id: AgentId;
  /** The product name, shown only in the picker and in "not found" messages. */
  name: string;
  protocol: AgentProtocol;
  /** Arguments after the program for ACP and Codex; the Claude driver has its own. */
  args: string[];
  /** The `openspec init --tools` value. */
  openspecTool: string;
  /** Where the OpenSpec skills land for this agent (OpenSpec 2.3.0, `--scope project`). */
  skillsDir: string;
  /** Shown when the program is missing. */
  notFound: string;
  command(home: string, env: Record<string, string | undefined>): CommandSpec;
}

const notFound = (name: string, url: string, login: string) =>
  `${name} was not found. Install it (see ${url}), log in once with "${login}", then start ` +
  'the session again.';

export const AGENTS: Record<AgentId, AgentSpec> = {
  claude: {
    id: 'claude',
    name: 'Claude Code',
    protocol: 'claude',
    args: [],
    openspecTool: 'claude',
    skillsDir: '.claude/skills/',
    notFound: notFound('Claude Code', 'https://claude.com/claude-code', 'claude'),
    // An npm install, or the native installer's `~/.local/bin`, searched even off the PATH.
    command: (home) => ({
      name: 'claude',
      packagePath: ['@anthropic-ai', 'claude-code'],
      extraDirs: [join(home, '.local', 'bin')],
    }),
  },
  cursor: {
    id: 'cursor',
    name: 'Cursor',
    protocol: 'acp',
    args: ['acp'],
    openspecTool: 'cursor',
    skillsDir: '.agents/skills/',
    notFound: notFound('The Cursor CLI', 'https://cursor.com/cli', 'cursor-agent login'),
    // Not an npm package: the installer's own folder on each platform (design, Findings).
    command: (home, env) => ({
      name: 'cursor-agent',
      packagePath: [],
      extraDirs: [
        join(home, '.local', 'bin'),
        ...(env.LOCALAPPDATA ? [join(env.LOCALAPPDATA, 'cursor-agent')] : []),
      ],
      cmdLauncher: true,
    }),
  },
  opencode: {
    id: 'opencode',
    name: 'OpenCode',
    protocol: 'acp',
    args: ['acp'],
    openspecTool: 'opencode',
    skillsDir: '.agents/skills/',
    notFound: notFound('OpenCode', 'https://opencode.ai', 'opencode auth login'),
    command: (home) => ({
      name: 'opencode',
      packagePath: ['opencode-ai'],
      extraDirs: [join(home, '.opencode', 'bin')],
    }),
  },
  codex: {
    id: 'codex',
    name: 'Codex',
    protocol: 'codex',
    args: ['app-server'],
    openspecTool: 'codex',
    skillsDir: '.agents/skills/',
    notFound: notFound('Codex', 'https://developers.openai.com/codex/cli', 'codex login'),
    command: () => ({ name: 'codex', packagePath: ['@openai', 'codex'] }),
  },
};

export function isAgentId(value: unknown): value is AgentId {
  return typeof value === 'string' && (AGENT_IDS as readonly string[]).includes(value);
}

export function findAgent(
  id: AgentId,
  root: string,
  env: Record<string, string | undefined> = process.env,
  platform: NodeJS.Platform = process.platform,
  home: string = homedir(),
): Command | null {
  return findCommand(AGENTS[id].command(home, env), root, env, platform);
}

export interface InstalledAgent {
  id: AgentId;
  name: string;
  installed: boolean;
}

/** Every supported agent and whether its program was found, in the picker's order. */
export function installedAgents(
  root: string,
  find: (id: AgentId) => Command | null = (id) => findAgent(id, root),
): InstalledAgent[] {
  return AGENT_IDS.map((id) => ({ id, name: AGENTS[id].name, installed: find(id) !== null }));
}
