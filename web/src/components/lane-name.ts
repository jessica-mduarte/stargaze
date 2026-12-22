import type { LaneSession } from '../api/live';
import type { AgentChoice } from './agent-choice';
import { modelName } from './request-model';

/* How a lane is named. */

export const laneName = (id: string) => id.replace(/^lane-/, 'Lane ');

/** The lane with its model, "Lane 2 · Sonnet 5.6"; `known` is the name the server has for it. */
export function laneWithModel(
  id: string,
  lanes: readonly LaneSession[] | undefined,
  choice: Pick<AgentChoice, 'agents' | 'models'>,
  known?: string,
): string {
  const lane = lanes?.find((item) => item.id === id);
  if (!lane?.agent) return laneName(id);
  const model = known ?? modelName({ agent: lane.agent, model: lane.model }, choice);
  // Two agents can offer models with alike names.
  const several = new Set(lanes!.map((item) => item.agent)).size > 1;
  const agent = several && lane.model && choice.agents?.find((item) => item.id === lane.agent);
  return [laneName(id), ...(agent ? [agent.name] : []), model].join(' · ');
}
