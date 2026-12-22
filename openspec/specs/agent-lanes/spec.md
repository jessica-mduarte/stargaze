# agent-lanes Specification

## Purpose

Lets the user run more than one coding agent at a time for the same project, each in its own lane, while keeping code changes from overwriting each other.

## Requirements

### Requirement: Lanes
The dashboard SHALL let the user add and remove lanes for the current project. Each lane SHALL name one installed agent. A project with no lanes defined SHALL have one lane, which works as the dashboard did before lanes. Defined lanes SHALL be saved in `openspec/.stargaze/lanes.yaml`.

#### Scenario: Default lane
- **WHEN** the user has never added a lane in a project
- **THEN** the project has one lane, and no `lanes.yaml` is written

#### Scenario: Second lane added
- **WHEN** the user adds a lane with OpenCode while Claude Code is the only lane
- **THEN** the project has two lanes, and `openspec/.stargaze/lanes.yaml` lists both

#### Scenario: Only installed agents offered
- **WHEN** Claude Code and OpenCode are installed, Codex is not, and the user adds a lane
- **THEN** the form offers Claude Code and OpenCode, and does not mention Codex

#### Scenario: Only one agent installed
- **WHEN** Claude Code is the only installed agent and the user adds a lane
- **THEN** the form asks for no agent, and the new lane uses Claude Code

#### Scenario: Agent removed in the meantime
- **WHEN** the user adds a lane for Codex and `codex` can no longer be found
- **THEN** the dashboard says Codex was not found and adds no lane

### Requirement: Removing a lane
The user SHALL be able to remove a lane whose session is not running. The last lane SHALL NOT be removable, nor a lane that still has tasks in an unfinished delegated request.

#### Scenario: Lane removed
- **WHEN** a project has two lanes and the user removes the stopped one
- **THEN** the project has one lane, and the other lane's session is not affected

#### Scenario: Lane with a running session
- **WHEN** the user tries to remove a lane whose session is running
- **THEN** the lane stays, and the dashboard says to stop its session first

#### Scenario: Lane with delegated tasks
- **WHEN** queued or paused request 6 still has tasks for a stopped lane and the user tries to remove that lane
- **THEN** the lane stays, and the dashboard names request 6

### Requirement: One request per lane at a time
A lane SHALL run one request at a time. A queued request that conflicts with no other SHALL start in the first lane whose session is ready or, when the request has a model, in the first such lane whose session runs that model. A request without a model SHALL leave a lane to a queued request that needs its model when another lane is ready. A request whose next part is delegated to a lane SHALL start only in that lane. When no such lane is ready, it SHALL stay queued.

#### Scenario: Two requests, two lanes
- **WHEN** two lanes are ready and the user sends explore requests about `add-login` and `add-search`
- **THEN** both requests start, one in each lane

#### Scenario: Three requests, two lanes
- **WHEN** both lanes are working and the user sends a third request
- **THEN** the third request stays queued until a lane is ready

#### Scenario: Request with a model
- **WHEN** lane 1 runs Opus, lane 2 runs Sonnet, both are ready, and the user sends an implement request with Sonnet
- **THEN** the request starts in lane 2

#### Scenario: Lane left to the request that needs it
- **WHEN** lane 1 runs Sonnet, lane 2 runs Opus, both become ready, and an explore request for any free lane is queued ahead of an implement request with Sonnet
- **THEN** the explore request starts in lane 2 and the implement request in lane 1

#### Scenario: Another request is not held back
- **WHEN** a request with Sonnet waits for a lane, lane 1 with Opus is ready, and the user sends an explore request about another change for any free lane
- **THEN** the explore request starts in lane 1

#### Scenario: Chosen lane busy
- **WHEN** lane 1 is ready, lane 2 is working, and the next part of a delegated request belongs to lane 2
- **THEN** the request stays queued until lane 2 is ready

### Requirement: One code-writing request at a time
An implement or other request SHALL start only when no other implement or other request is running in the project. Explore, propose, revise and verify requests SHALL be able to run beside one, unless they are about the same change.

#### Scenario: Code change and a question
- **WHEN** an implement request for `add-login` is running and the user sends an explore request about `add-search`
- **THEN** the explore request starts in a ready lane while the implement request continues

#### Scenario: Two code changes
- **WHEN** an implement request for `add-login` is running and the user sends one for `add-search`
- **THEN** the second request stays queued until the first finishes, even when a lane is ready

### Requirement: One request per change at a time
Two requests about the same change SHALL NOT run at the same time.

#### Scenario: Explore and revise
- **WHEN** an explore request about `add-login` is running and the user sends a revise request for `add-login`
- **THEN** the revise request stays queued until the explore request finishes

#### Scenario: Implement and revise
- **WHEN** an implement request for `add-login` is running and the user sends a revise request for `add-login`
- **THEN** the revise request stays queued until the implement request finishes

### Requirement: Requests that run alone
An archive or onboard request SHALL start only when no other request is running, and no other request SHALL start while it runs.

#### Scenario: Archive waits
- **WHEN** an explore request about `add-search` is running and the user asks the agent to archive `add-login`
- **THEN** the archive request stays queued until the explore request finishes

#### Scenario: Nothing beside an archive
- **WHEN** an archive request is running and the user sends an explore request
- **THEN** the explore request stays queued until the archive request finishes

### Requirement: Conflicting requests keep their order
A queued request SHALL NOT start before a request ahead of it in the queue that it conflicts with. A request that conflicts with nothing ahead of it SHALL be able to start first.

#### Scenario: Revise after a waiting implement
- **WHEN** an implement request for `add-search` is running, an implement request for `add-login` is queued, and the user then sends a revise request for `add-login`
- **THEN** the revise request waits for the implement request for `add-login`

#### Scenario: Unrelated request goes first
- **WHEN** an implement request for `add-login` waits for another code change and the user sends an explore request about `add-reports`
- **THEN** the explore request starts in a ready lane
