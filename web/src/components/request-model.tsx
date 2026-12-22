import { useApi, useLanes } from '../api/hooks';
import type { AgentStatus, ModelChoice, ModelDefaultsResponse, RequestKind } from '../api/types';
import { type AgentChoice, choiceBody, ModelPicker, useAgentChoice } from './agent-choice';
import { isRunning } from './session';

/*
 * The model of a request (add-request-models): the list with "Any free lane" first, used by the
 * forms and by the defaults on the Project page, and the name a model is shown with.
 */

/** A model's name as its agent gives it, once the models are loaded. */
export function modelName(
  { agent, model }: ModelChoice,
  { agents, models }: Pick<AgentChoice, 'agents' | 'models'>,
): string {
  if (model) return models?.[agent]?.find((item) => item.id === model)?.name ?? model;
  return `${agents?.find((item) => item.id === agent)?.name ?? 'Agent'}'s default`;
}

/** A model, or null for any free lane. */
export function ModelOrAny({
  value,
  onChange,
  upwards,
}: {
  value: ModelChoice | null;
  onChange: (value: ModelChoice | null) => void;
  upwards?: boolean;
}) {
  return (
    <ModelPicker
      choice={{
        ...useAgentChoice(),
        chosen: value?.agent ?? null,
        model: value?.model ?? null,
        choose: (agent, model) => onChange(choiceBody(agent, model) as ModelChoice),
      }}
      onAny={() => onChange(null)}
      upwards={upwards}
    />
  );
}

/** Beside Send: the kind's default until the user chooses (`undefined`), for this request only. */
export function RequestModel({
  kind,
  value,
  onChange,
}: {
  kind: RequestKind;
  value: ModelChoice | null | undefined;
  onChange: (value: ModelChoice | null) => void;
}) {
  const defaults = useApi<ModelDefaultsResponse>('/api/models/defaults').data;
  const agent = useApi<AgentStatus>('/api/agent').data;
  const lanes = useLanes()?.some((lane) => isRunning(lane.session));
  const type =
    kind === 'implement' ? 'coding' : kind === 'propose' || kind === 'revise' ? 'planning' : null;
  const shown = value === undefined ? ((type && defaults?.[type]) ?? null) : value;
  const other = agent?.waiting ? 'waiting agent' : !lanes && agent?.connected && 'terminal session';
  return (
    <>
      <ModelOrAny value={shown} onChange={onChange} upwards />
      {shown && other && (
        <span class="basis-full text-text-muted">The {other} uses its own model.</span>
      )}
    </>
  );
}
