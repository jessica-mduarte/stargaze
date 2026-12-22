# work-order Specification

## Purpose

Lets the user set the order in which active changes are planned and implemented, and the order in which queued requests run, while refusing to implement a change before the changes it depends on are archived.

## Requirements

### Requirement: Priority order of active changes
The dashboard SHALL show the active changes in a priority list and SHALL let the user move a change up or down in it. The order SHALL be saved in `openspec/.stargaze/priorities.yaml`. A change that is not in the file SHALL be listed after the changes that are, in its usual order.

#### Scenario: Move a change up
- **WHEN** the user moves `add-search` above `add-login` in the priority list
- **THEN** the list shows `add-search` first and `openspec/.stargaze/priorities.yaml` lists it first

#### Scenario: New change not in the file
- **WHEN** a new active change is created and is not in the file
- **THEN** it is listed after the changes that are in the file

### Requirement: Declared dependencies
The user SHALL be able to declare, for each active change, the changes it depends on. Declared dependencies SHALL be saved in `openspec/.stargaze/priorities.yaml`. A dependency counts as satisfied when the named change is archived. A declared dependency that names no active or archived change SHALL be shown as unknown. The user SHALL be able to search the changes by name when choosing a dependency, with active changes listed before archived ones.

#### Scenario: Search for a dependency
- **WHEN** the user types part of a change's name while choosing a dependency
- **THEN** only the active and archived changes whose name contains that text are offered, active ones first

#### Scenario: Dependency declared
- **WHEN** the user declares `add-agent-lanes` as depending on `add-session-tool-allow`
- **THEN** the file records that dependency and the change shows it

#### Scenario: Dependency archived
- **WHEN** `add-session-tool-allow` is archived
- **THEN** `add-agent-lanes` shows that dependency as satisfied

#### Scenario: Unknown dependency
- **WHEN** a change declares a dependency with a name that matches no active or archived change
- **THEN** the change shows that dependency as unknown

### Requirement: Dependency gate on implement
An implement request for a change whose declared dependencies are not all archived SHALL be refused. The refusal SHALL name each unarchived dependency and SHALL NOT offer "Continue anyway". Planning requests (explore, revise, propose, verify) for that change SHALL be allowed and SHALL show a warning naming the unarchived dependencies.

#### Scenario: Implement blocked
- **WHEN** the user sends an implement request for `add-agent-lanes` while `add-session-tool-allow` is not archived
- **THEN** no request is created, and the refusal names `add-session-tool-allow` and offers no override

#### Scenario: Planning allowed with a warning
- **WHEN** the user sends a revise request for `add-agent-lanes` while `add-session-tool-allow` is not archived
- **THEN** the request is created and shows a warning naming `add-session-tool-allow`

#### Scenario: Dependency archived
- **WHEN** every declared dependency of `add-agent-lanes` is archived and the user sends an implement request for it
- **THEN** the request is created as usual

### Requirement: Move a queued request
The user SHALL be able to move a queued request up, down or to the top of the queue. The new position SHALL be saved in the request's `order` field. A request that is sent, taken, done or cancelled SHALL NOT be moved.

#### Scenario: Move to the top
- **WHEN** request 4 is queued behind request 3 and the user moves request 4 to the top
- **THEN** request 4 shows first in the queue, and its file records the new order

#### Scenario: Started request
- **WHEN** request 3 has been sent and the user tries to move it
- **THEN** the dashboard does not move it and says it has already started

### Requirement: Declared dependencies do not reorder groups
Declared dependencies and the priority list SHALL NOT change the order of the groups defined in `openspec/.stargaze/groups.yaml`, which stays shown and not enforced.

#### Scenario: Group order unchanged
- **WHEN** the user moves a change in the priority list
- **THEN** the groups page lists the members in the same order as before
