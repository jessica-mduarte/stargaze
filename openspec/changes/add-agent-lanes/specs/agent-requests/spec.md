# Spec Delta

## MODIFIED Requirements

### Requirement: Waiting reason
Each queued request that cannot start yet SHALL show why it waits: no lane is free, naming the requests the agents are working on; a conflict, naming the other request and what both need (the project code, a change folder or the whole project); or no agent is connected. A conflict SHALL be shown even when no lane is free. The reason SHALL update within a few seconds of the situation changing.

#### Scenario: Agent busy with a request
- **WHEN** the project has one lane, its agent is working on request 5 and request 6 is queued
- **THEN** request 6 says it waits for request 5

#### Scenario: Agent busy with a typed message
- **WHEN** the project has one lane, its agent is answering a typed message and request 6 is queued
- **THEN** request 6 says the agent is busy, and names no request

#### Scenario: Every lane busy
- **WHEN** two lanes are working on requests 4 and 5, and request 6 conflicts with neither
- **THEN** request 6 says no lane is free, and names requests 4 and 5

#### Scenario: Code change running
- **WHEN** implement request 5 is running and implement request 6 for another change is queued
- **THEN** request 6 says it waits for request 5, which is changing the project code

#### Scenario: Same change
- **WHEN** explore request 5 about `add-login` is running and revise request 6 for `add-login` is queued
- **THEN** request 6 says it waits for request 5, and names the `add-login` change folder

#### Scenario: No agent connected
- **WHEN** request 6 is queued and there is no running lane, no connected terminal session and no waiting agent
- **THEN** request 6 says no agent is connected

#### Scenario: Reason changes
- **WHEN** request 6 waits for request 5 and the user stops the only running session, with no other agent connected
- **THEN** request 6 says no agent is connected, without reloading the page
