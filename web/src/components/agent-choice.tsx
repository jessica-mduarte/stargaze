import { createContext, type ComponentChildren } from 'preact';
import { useContext, useState } from 'preact/hooks';
import { useApi } from '../api/hooks';
import type { AgentId, AgentsResponse } from '../api/types';

/*
 * The agent choice (add-agent-choice D3): the installed agents come from `/api/agents`, and
 * the choice is kept in this browser for the project folder. No file is written for it.
 * Product names appear only here and in the server's "not found" messages.
 */

export type AgentInfo = AgentsResponse['agents'][number];

export const agentKey = (folder: string) => `stargaze.agent:${folder}`;

/** Programs named when no agent is installed. */
export const NO_AGENT =
  'No supported agent was found. Install one of Claude Code (claude), Cursor (cursor-agent), ' +
  'OpenCode (opencode) or Codex (codex), log in once in a terminal, then reload this page.';

/** Where `openspec init` puts the skills for each agent (OpenSpec 2.3.0, project scope). */
export const SKILLS_DIRS: Record<AgentId, string[]> = {
  claude: ['.claude/skills/', '.agents/skills/'],
  cursor: ['.agents/skills/'],
  opencode: ['.agents/skills/'],
  codex: ['.agents/skills/'],
};

/** The remembered agent when it is still installed; otherwise the only installed one. */
export function pickAgent(agents: AgentInfo[], stored: string | null): AgentId | null {
  const installed = agents.filter((agent) => agent.installed);
  const remembered = installed.find((agent) => agent.id === stored);
  if (remembered) return remembered.id;
  return installed.length === 1 ? installed[0]!.id : null;
}

export interface AgentChoice {
  /** The supported agents, once loaded. */
  agents: AgentInfo[] | undefined;
  /** The chosen agent; null when none is chosen or none is installed. */
  chosen: AgentId | null;
  choose: (id: AgentId) => void;
}

// Without a provider (tests of other parts), Claude Code is chosen, as before this change.
const AgentChoiceContext = createContext<AgentChoice>({
  agents: undefined,
  chosen: 'claude',
  choose: () => {},
});

export const useAgentChoice = () => useContext(AgentChoiceContext);

function readStored(folder: string): string | null {
  try {
    return localStorage.getItem(agentKey(folder));
  } catch {
    return null;
  }
}

export function AgentChoiceProvider({
  folder,
  children,
}: {
  folder: string;
  children: ComponentChildren;
}) {
  const agents = useApi<AgentsResponse>('/api/agents').data?.agents;
  const [stored, setStored] = useState(() => readStored(folder));
  const choose = (id: AgentId) => {
    setStored(id);
    try {
      localStorage.setItem(agentKey(folder), id);
    } catch {
      // A browser that refuses storage keeps the choice until the page reloads.
    }
  };
  const chosen = agents ? pickAgent(agents, stored) : null;
  return (
    <AgentChoiceContext.Provider value={{ agents, chosen, choose }}>
      {children}
    </AgentChoiceContext.Provider>
  );
}

/** The body that tells the server which agent to use; empty when the default applies. */
export const agentBody = (choice: AgentChoice) =>
  choice.agents && choice.chosen ? { agent: choice.chosen } : {};

/**
 * The picker: a list of the installed agents when there are two or more, nothing when only
 * one is installed (it is chosen already), and the "not found" text when none is.
 */
export function AgentPicker({ disabled = false }: { disabled?: boolean }) {
  const { agents, chosen, choose } = useAgentChoice();
  if (!agents) return null;
  const installed = agents.filter((agent) => agent.installed);
  if (installed.length === 0) {
    return (
      <span role="alert" class="text-warning">
        {NO_AGENT}
      </span>
    );
  }
  if (installed.length === 1) return null;
  return (
    <label class="flex items-center gap-1">
      <span>Agent</span>
      <select
        class="rounded-md border border-border bg-surface px-1 py-0.5"
        value={chosen ?? ''}
        disabled={disabled}
        onChange={(event) => choose((event.target as HTMLSelectElement).value as AgentId)}
      >
        {!chosen && (
          <option value="" disabled>
            Choose an agent
          </option>
        )}
        {installed.map((agent) => (
          <option key={agent.id} value={agent.id}>
            {agent.name}
          </option>
        ))}
      </select>
    </label>
  );
}
