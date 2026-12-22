import { expectTypeOf, test } from 'vitest';
import type { GroupsOverview, ResolvedGroup } from '../src/core/groups.js';
import type { ChangeModel, ProjectSummary, SpecModel } from '../src/core/project.js';
import type { ChangedEvent as ServerChangedEvent } from '../src/server/events.js';
import type { DocumentFile } from '../src/server/documents.js';
import type { ChangeLog, LogSearch } from '../src/server/logs.js';
import type { LanesOverview } from '../src/server/lanes.js';
import type { ModelsOverview } from '../src/server/server.js';
import type { WorkOrder } from '../src/server/work-order.js';
import type { UsageOverview } from '../src/server/usage.js';
import type { ReviewOverview } from '../src/stargaze/reviews.js';
import type { ListedRequest as ServerRequest } from '../src/server/requests.js';
import type { AgentStatus as ServerAgentStatus } from '../src/server/requests.js';
import type { ArchiveResult as ServerArchiveResult } from '../src/server/archive.js';
import type { InitResult as ServerInitResult } from '../src/server/setup.js';
import type { ValidateResult as ServerValidateResult } from '../src/server/validate.js';
import type { HealthProblem as ServerHealthProblem } from '../src/core/health.js';
import type { InstalledAgent } from '../src/stargaze/agents.js';
import type { SessionStreamEvent as ServerSessionStreamEvent } from '../src/server/events.js';
import type {
  Entry as ServerEntry,
  PromptAnswer as ServerPromptAnswer,
  SessionSnapshot as ServerSessionSnapshot,
} from '../src/stargaze/session.js';
import type { ChangeStatus as ServerChangeStatus } from '../src/server/reviews.js';
import type { GateSettingsResponse as ServerGateSettings } from '../src/stargaze/gates.js';
import type { ModelDefaults } from '../src/stargaze/model-defaults.js';
import type {
  Change,
  ChangeStatus,
  GateSettingsResponse,
  ChangedEvent,
  AgentRequest,
  AgentStatus,
  ArchiveResult,
  ChangeLogResponse,
  DocumentResponse,
  Group,
  GroupsResponse,
  HealthProblem,
  InitResult,
  ValidateResult,
  LogSearchResponse,
  ProjectSummary as WebProjectSummary,
  ReviewsResponse,
  PromptAnswer,
  SessionEntry,
  SessionSnapshot,
  SessionStreamEvent,
  Spec,
  AgentsResponse,
  LanesResponse,
  ModelDefaultsResponse,
  ModelsResponse,
  UsageResponse,
  WorkOrderResponse,
} from '../web/src/api/types.js';

/*
 * The web app declares its own copy of the API types (it cannot import server modules).
 * These checks run in `npm run typecheck` and fail when the two drift apart.
 */
test('web API types match what the server sends', () => {
  expectTypeOf<ChangeModel>().toEqualTypeOf<Change>();
  expectTypeOf<ProjectSummary>().toEqualTypeOf<WebProjectSummary>();
  expectTypeOf<SpecModel>().toEqualTypeOf<Spec>();
  expectTypeOf<DocumentFile>().toEqualTypeOf<DocumentResponse>();
  expectTypeOf<ServerChangedEvent>().toEqualTypeOf<ChangedEvent>();
  expectTypeOf<ReviewOverview>().toEqualTypeOf<ReviewsResponse>();
  expectTypeOf<ChangeLog>().toEqualTypeOf<ChangeLogResponse>();
  expectTypeOf<LogSearch>().toEqualTypeOf<LogSearchResponse>();
  expectTypeOf<UsageOverview>().toEqualTypeOf<UsageResponse>();
  expectTypeOf<ResolvedGroup>().toEqualTypeOf<Group>();
  expectTypeOf<ServerEntry>().toEqualTypeOf<SessionEntry>();
  expectTypeOf<ModelsOverview>().toEqualTypeOf<ModelsResponse>();
  expectTypeOf<ServerSessionSnapshot>().toEqualTypeOf<SessionSnapshot>();
  expectTypeOf<{ agents: InstalledAgent[] }>().toEqualTypeOf<AgentsResponse>();
  expectTypeOf<ServerPromptAnswer>().toEqualTypeOf<PromptAnswer>();
  expectTypeOf<ServerSessionStreamEvent>().toEqualTypeOf<SessionStreamEvent>();
  expectTypeOf<GroupsOverview>().toEqualTypeOf<GroupsResponse>();
  expectTypeOf<ServerRequest>().toEqualTypeOf<AgentRequest>();
  expectTypeOf<ServerAgentStatus>().toEqualTypeOf<AgentStatus>();
  expectTypeOf<ServerArchiveResult>().toEqualTypeOf<ArchiveResult>();
  expectTypeOf<ServerInitResult>().toEqualTypeOf<InitResult>();
  expectTypeOf<ServerHealthProblem>().toEqualTypeOf<HealthProblem>();
  expectTypeOf<ServerValidateResult>().toEqualTypeOf<ValidateResult>();
  expectTypeOf<ServerChangeStatus>().toEqualTypeOf<ChangeStatus>();
  expectTypeOf<LanesOverview>().toEqualTypeOf<LanesResponse>();
  expectTypeOf<ModelDefaults>().toEqualTypeOf<ModelDefaultsResponse>();
  expectTypeOf<WorkOrder>().toEqualTypeOf<WorkOrderResponse>();
  expectTypeOf<ServerGateSettings>().toEqualTypeOf<GateSettingsResponse>();
});
