# request-models Specification

## Purpose

Lets the user decide which model does which type of work, such as one model for writing specs and another for writing code, with defaults for the project and a choice for each request.

## Requirements

### Requirement: Default models
The Project page SHALL let the user choose a default model for writing specs, used by propose and revise requests, and one for writing code, used by implement requests. Each SHALL offer the models of the installed agents, each agent's default model, and "Any free lane", which SHALL apply until the user chooses. Other kinds of request SHALL have no default model.

#### Scenario: Two defaults
- **WHEN** the user sets Opus for writing specs and Sonnet for writing code, and then sends a revise and an implement request without changing their model
- **THEN** the revise request uses Opus and the implement request uses Sonnet

#### Scenario: Nothing set
- **WHEN** the user has never chosen a default model
- **THEN** requests start in any free lane, as before

#### Scenario: Default turned off
- **WHEN** the user sets the default for writing code back to "Any free lane"
- **THEN** new implement requests start in any free lane, and the default for writing specs stays

#### Scenario: Action without a form
- **WHEN** Sonnet is the default for writing code and the user starts Implement from a button that shows no form
- **THEN** the implement request uses Sonnet

### Requirement: Saved defaults
The default models SHALL be saved in `openspec/.stargaze/models.yaml`, written only when the user changes one. A change to the file SHALL show on an open Project page without a reload. When the file cannot be used, no default SHALL apply, and the Project page SHALL say what is wrong and SHALL NOT overwrite the file.

#### Scenario: File written
- **WHEN** the user sets Opus for writing specs
- **THEN** `openspec/.stargaze/models.yaml` records it, and the choice is still there the next day

#### Scenario: Unusable file
- **WHEN** `models.yaml` is not valid YAML and the user opens the Project page
- **THEN** the page names the problem, requests start in any free lane, and choosing a default is refused until the file is fixed

### Requirement: Model of one request
The forms for propose, revise, implement, explore, verify and other requests SHALL show the model the request will use, starting with its default, and SHALL let the user choose another one or "Any free lane" for that request. The choice SHALL NOT change the defaults.

#### Scenario: Another model once
- **WHEN** Sonnet is the default for writing code and the user chooses Opus in the Implement form and sends it
- **THEN** that request uses Opus, and the next Implement form shows Sonnet again

#### Scenario: Opt out once
- **WHEN** Sonnet is the default for writing code and the user chooses "Any free lane" in the Implement form
- **THEN** that request starts in the first free lane, whatever its model

#### Scenario: Question with a chosen model
- **WHEN** the user chooses Opus in the Ask form
- **THEN** the explore request uses Opus

### Requirement: Model kept with the request
A request SHALL keep the model it was sent with. The request list SHALL show it by the name its agent gives it, which has the version, such as "Opus 5.6"; without such a name it SHALL show the model's id. Showing requests SHALL NOT start an agent. Changing a default SHALL NOT change requests already sent.

#### Scenario: Default changed while queued
- **WHEN** an implement request with Sonnet is queued and the user changes the default for writing code to Opus
- **THEN** the queued request still uses Sonnet

#### Scenario: Version shown
- **WHEN** Claude Code calls its `sonnet` model "Sonnet 5.6", and the user sends an implement request with it and opens the dashboard again
- **THEN** the request list shows "Sonnet 5.6"

### Requirement: Waiting for a model
A queued request with a model that conflicts with no other request SHALL say that it waits for that model: the lanes with it are busy, naming the requests they work on, or no running lane has it. It SHALL NOT start with another model.

#### Scenario: Lane with the model is busy
- **WHEN** the only Sonnet lane works on request 5, an Opus lane is free, and request 6 has Sonnet
- **THEN** request 6 stays queued and says it waits for Sonnet, which works on request 5

#### Scenario: No lane with the model
- **WHEN** only an Opus lane is running and request 6 has Sonnet
- **THEN** request 6 stays queued and says no running lane has Sonnet

#### Scenario: Conflict first
- **WHEN** implement request 5 is running, and implement request 6 has a model that no running lane has
- **THEN** request 6 says it waits for request 5, which is changing the project code

### Requirement: Start the missing model
When a request waits because no running lane has its model, the request list SHALL offer to start it. That SHALL start the session of a stopped lane with that model or, when there is none, add such a lane and start it. Stargaze SHALL NOT do either without the user's click.

#### Scenario: Stopped lane with the model
- **WHEN** request 6 waits for Sonnet, lane 2 has Sonnet and is stopped, and the user clicks "Start Sonnet"
- **THEN** lane 2's session starts, no lane is added, and request 6 starts there

#### Scenario: No such lane
- **WHEN** request 6 waits for Sonnet, the project's only lane runs Opus, and the user clicks "Start Sonnet"
- **THEN** a second lane with Sonnet is added and started, request 6 starts there, and the first lane is not affected

#### Scenario: Agent not installed
- **WHEN** request 6 waits for a Codex model and `codex` cannot be found
- **THEN** clicking "Start" says Codex was not found and adds no lane

### Requirement: Agents outside the dashboard
With no lane running, a request SHALL be delivered to a connected terminal session or a waiting agent as before, whatever its model. When only such an agent would receive the request, a form with a model chosen SHALL say that this agent uses its own model.

#### Scenario: Terminal session
- **WHEN** no lane is running, a terminal session is connected, and the user opens the Implement form with Sonnet as the default
- **THEN** the form says that the terminal session uses its own model, and a sent request is delivered to it
