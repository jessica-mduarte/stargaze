# Spec Delta

## Purpose

Lets the user run more than one coding agent at a time for the same project, each in its own lane, while keeping code changes from overwriting each other and showing why each request waits.

## ADDED Requirements

### Requirement: Lanes
The dashboard SHALL let the user define lanes for the current project. Each lane SHALL name one installed agent and one model that agent offers. A project with no lanes defined SHALL have one lane, with the agent and model the user chose before lanes existed. Lanes SHALL be saved in `openspec/.stargaze/lanes.yaml`.

#### Scenario: Default lane
- **WHEN** the user has never defined a lane for a project
- **THEN** the project has one lane, and the dashboard works as it did before lanes

#### Scenario: Second lane added
- **WHEN** the user adds a lane with OpenCode and a model it offers, while Claude Code is the only lane
- **THEN** the project has two lanes, and `openspec/.stargaze/lanes.yaml` lists both

#### Scenario: Agent not installed
- **WHEN** the user tries to add a lane for Codex and `codex` cannot be found
- **THEN** the dashboard says Codex was not found and adds no lane

### Requirement: One request per lane at a time
A lane SHALL run one request at a time. A queued request SHALL start in the first free lane that accepts its kind of work. A request that finds no free lane SHALL stay queued.

#### Scenario: Two requests, two lanes
- **WHEN** two lanes are running and two read-only requests are queued
- **THEN** both requests start, one in each lane

#### Scenario: Three requests, two lanes
- **WHEN** two lanes are busy and a third request is queued
- **THEN** the third request stays queued and shows that no lane is free

### Requirement: One code-writing request at a time
A request that writes project code, such as implement, SHALL start only when no other code-writing request is running in the project. Read-only requests, such as explore, validate and revise, MAY run in parallel with it.

#### Scenario: Code change and a question
- **WHEN** an implement request is running and the user sends an explore request
- **THEN** the explore request starts in a free lane while the implement request continues

#### Scenario: Two code changes
- **WHEN** an implement request is running and the user sends an implement request for another change
- **THEN** the second request stays queued and shows that a code change is running

### Requirement: Path reservations
Before a request starts, the dashboard SHALL compare the files and change folder it will touch with those of the requests already running. A request that would touch the same file or the same change folder as a running request SHALL stay queued and name that request and the shared path.

#### Scenario: Same change folder
- **WHEN** an explore request about `add-login` is running and the user sends a revise request for `add-login`
- **THEN** the revise request stays queued and names the explore request and the `add-login` change folder

#### Scenario: Different changes
- **WHEN** an implement request for `add-login` is running and an explore request about `add-search` is sent
- **THEN** the explore request starts in a free lane

### Requirement: One implement request per change
The dashboard SHALL refuse a new implement request for a change that already has an implement request queued or running. The refusal SHALL name the existing request. When the existing request is still queued, the refusal SHALL offer "Cancel the queued request and send this one", which cancels the existing request and creates the new one in its place. A running request SHALL NOT be cancelled by this offer.

#### Scenario: Duplicate refused
- **WHEN** implement request 6 for `add-session-tool-allow` is queued and the user sends another implement request for that change
- **THEN** the dashboard creates no request, names request 6 and offers to cancel it and send the new one

#### Scenario: Replace a queued request
- **WHEN** the user chooses "Cancel the queued request and send this one" for request 6
- **THEN** request 6 shows as cancelled and the new implement request is created and queued

#### Scenario: Running request not replaced
- **WHEN** implement request 6 for `add-session-tool-allow` is running and the user sends another implement request for that change
- **THEN** the dashboard creates no request, names request 6 and offers no replacement

#### Scenario: After cancelling
- **WHEN** the user cancels request 6 and then sends an implement request for the same change
- **THEN** the new request is created and queued

### Requirement: Waiting reason
Each queued request SHALL show why it is waiting: no lane is free, a code-writing request is running, a path conflicts with a named running request, or no agent is connected to any lane. The reason SHALL update when the situation changes.

#### Scenario: Waiting for a free lane
- **WHEN** a request is queued and every lane is busy
- **THEN** the request shows "No lane free" with the lanes' current requests

#### Scenario: No agent connected
- **WHEN** a request is queued and no lane has a running session
- **THEN** the request shows that no agent is connected and offers to start a session
