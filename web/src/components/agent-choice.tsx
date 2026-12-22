import { createContext, type ComponentChildren } from 'preact';
import { useContext, useEffect, useState } from 'preact/hooks';
import { useApi, useLane } from '../api/hooks';
import { postJson } from '../api/post';
import type { AgentId, AgentsResponse, ModelsResponse } from '../api/types';
import { readStored, store } from '../stored';
import { type PickerGroup, SearchPicker } from './search-picker';

/*
 * The agent choice (add-agent-choice D3): the installed agents come from `/api/agents`, and
 * the choice is kept in this browser for the project folder. No file is written for it.
 * Once the project has lanes of its own, each lane's agent is saved with it instead
 * (add-agent-lanes D1). Product names appear only here, in the lane list and in the server's
 * "not found" messages.
 *
 * For a session the list is by model (add-lane-models D5), and choosing one chooses its agent
 * too. The models are asked for when that list is shown, never when the dashboard opens.
 */

export type AgentInfo = AgentsResponse['agents'][number];

export const agentKey = (folder: string) => `stargaze.agent:${folder}`;
/** The model chosen with that agent; empty for the agent's default. */
export const modelKey = (folder: string) => `stargaze.model:${folder}`;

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
  /** The chosen agent's model; null for its default. */
  model: string | null;
  /** Without a model, the agent's default. */
  choose: (id: AgentId, model?: string | null) => void;
  /** What each installed agent offers (null: unknown), once loaded. */
  models: ModelsResponse['models'] | undefined;
  loadModels: () => void;
}

// Without a provider (tests of other parts), Claude Code is chosen, as before this change.
const AgentChoiceContext = createContext<AgentChoice>({
  agents: undefined,
  chosen: 'claude',
  model: null,
  choose: () => {},
  models: undefined,
  loadModels: () => {},
});

export const useAgentChoice = () => useContext(AgentChoiceContext);

/**
 * The agent and model of the lane shown (LaneContext): the lane's own once lanes are defined, otherwise
 * this browser's choice.
 */
export function useLaneChoice(): AgentChoice {
  const browser = useAgentChoice();
  const lane = useLane();
  if (!lane?.agent) return browser;
  const { id, agent } = lane;
  const chosen = browser.agents ? pickAgent(browser.agents, agent) : agent;
  return {
    ...browser,
    chosen,
    model: (chosen === agent && lane.model) || null,
    // A refusal is rare (another tab started the lane) and shows again on Start session.
    choose: (next, model) =>
      void postJson(`/api/lanes/${id}`, choiceBody(next, model)).catch(() => {}),
  };
}

export function AgentChoiceProvider({
  folder,
  children,
}: {
  folder: string;
  children: ComponentChildren;
}) {
  const agents = useApi<AgentsResponse>('/api/agents').data?.agents;
  const [stored, setStored] = useState(() => readStored(agentKey(folder)));
  const [storedModel, setModel] = useState(() => readStored(modelKey(folder)));
  const [models, setModels] = useState<ModelsResponse['models']>();
  const choose = (id: AgentId, model?: string | null) => {
    setStored(id);
    store(agentKey(folder), id);
    setModel(model ?? null);
    store(modelKey(folder), model ?? '');
  };
  const loadModels = () =>
    void postJson<ModelsResponse>('/api/models', {}).then(
      (answer) => setModels(answer.models ?? {}),
      () => setModels({}),
    );
  const chosen = agents ? pickAgent(agents, stored) : null;
  const model = (chosen === stored && storedModel) || null;
  return (
    <AgentChoiceContext.Provider value={{ agents, chosen, model, choose, models, loadModels }}>
      {children}
    </AgentChoiceContext.Provider>
  );
}

/** The body that tells the server which agent to use; empty when the default applies. */
export const agentBody = (choice: AgentChoice) =>
  choice.agents && choice.chosen ? { agent: choice.chosen } : {};

export const choiceBody = (agent: AgentId | null, model?: string | null) => ({
  agent,
  ...(model ? { model } : {}),
});

const NoAgent = () => (
  <span role="alert" class="text-warning">
    {NO_AGENT}
  </span>
);

/**
 * Setup's picker: a list of the installed agents when there are two or more, nothing when
 * only one is installed (it is chosen already), and the "not found" text when none is.
 */
export function AgentPicker({ disabled = false }: { disabled?: boolean }) {
  const { agents, chosen, choose } = useAgentChoice();
  if (!agents) return null;
  const installed = agents.filter((agent) => agent.installed);
  if (installed.length === 0) return <NoAgent />;
  if (installed.length === 1) return null;
  return (
    <label class="flex items-center gap-1">
      <span>Agent</span>
      <select
        class="rounded-md border border-border bg-surface px-1 py-0.5"
        value={chosen ?? ''}
        disabled={disabled}
        onChange={(event) => choose(event.currentTarget.value as AgentId)}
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

/**
 * The models of the installed agents, by agent when there are several, each list starting with
 * the agent's default. Nothing is shown when that default is all there is.
 */
export function ModelPicker({
  choice: { agents, chosen, model, choose, models, loadModels },
  onAny,
  upwards = false,
}: {
  choice: AgentChoice;
  /** Adds "Any free lane" first, chosen without an agent (add-request-models). */
  onAny?: (() => void) | undefined;
  /** Opens above its button, for the bottom of the window. */
  upwards?: boolean | undefined;
}) {
  // Only what is shown asks: opening the dashboard starts no agent (design D3).
  useEffect(loadModels, []);
  if (!agents) return null;
  // A teammate's default stays visible without its agent; a lane's agent is always installed.
  const listed = agents.filter((agent) => agent.installed || (onAny && agent.id === chosen));
  if (listed.length === 0) return onAny ? null : <NoAgent />;
  const several = listed.length > 1;
  const groups: PickerGroup[] = listed.map(({ id, name }) => {
    const offered = models?.[id] ?? [];
    const saved = id === chosen && model && !offered.some((item) => item.id === model);
    return {
      ...(several ? { label: name } : {}),
      options: [
        { value: id as string, name: several ? `${name}'s default` : "Agent's default" },
        ...offered.map((item) => ({ value: `${id} ${item.id}`, name: item.name })),
        // A saved model stays visible even when the agent does not list it (design D4).
        ...(saved ? [{ value: `${id} ${model}`, name: model }] : []),
      ],
    };
  });
  if (onAny) groups.unshift({ options: [{ value: '', name: 'Any free lane' }] });
  const options = groups.flatMap((group) => group.options);
  if (models && options.length === 1) return null;
  const value = chosen ? (model ? `${chosen} ${model}` : chosen) : '';
  const text = options.find((option) => option.value === value)?.name ?? 'Choose a model';
  return (
    <span class="relative flex min-w-0 items-center gap-1.5">
      <span>Model</span>
      <SearchPicker
        label={`Model: ${text}`}
        search="Search models"
        list="Models"
        icon="chevron-down"
        text={text}
        groups={groups}
        value={value}
        note={models ? undefined : 'Looking for models…'}
        wrapper="min-w-0"
        popup={upwards ? 'bottom-full mb-1 w-60' : 'top-full mt-1 w-full'}
        // Short, and shorter still in a conversation window made small.
        height="max-h-[min(12rem,calc(var(--chat-h,36rem)-13rem))]"
        onChoose={(next) => {
          if (!next) return onAny?.();
          // An agent's id has no space; a model's may.
          const [id, ...rest] = next.split(' ');
          choose(id as AgentId, rest.join(' ') || null);
        }}
      />
    </span>
  );
}
