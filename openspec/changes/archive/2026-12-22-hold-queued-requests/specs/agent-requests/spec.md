# Spec Delta

## ADDED Requirements

### Requirement: Waiting reason
Each queued request that cannot start yet SHALL show why it waits: the agent is busy, naming the request it is working on when there is one, or no agent is connected. The reason SHALL update within a few seconds of the situation changing.

#### Scenario: Agent busy with a request
- **WHEN** the agent is working on request 5 and request 6 is queued
- **THEN** request 6 says it waits for request 5

#### Scenario: Agent busy with a typed message
- **WHEN** the agent is answering a typed message and request 6 is queued
- **THEN** request 6 says the agent is busy, and names no request

#### Scenario: No agent connected
- **WHEN** request 6 is queued and there is no dashboard session, no connected terminal session and no waiting agent
- **THEN** request 6 says no agent is connected

#### Scenario: Reason changes
- **WHEN** request 6 waits for request 5 and the user stops the session, with no other agent connected
- **THEN** request 6 says no agent is connected, without reloading the page

## MODIFIED Requirements

### Requirement: Request states
A request SHALL be in one of these states:
- `queued`: waiting for a dashboard session, a connected session or `wait`
- `sent`: started by the dashboard session, or delivered into a session's inbox
- `taken`: printed by `stargaze request wait`
- `done`: finished through `wait --done`, or the dashboard session finished the turn the request started
- `cancelled`

The user SHALL be able to cancel a queued request, and to resend it unless the agent is busy. A request SHALL reach only one agent.

#### Scenario: Cancel before it is delivered
- **WHEN** the user cancels queued request 4
- **THEN** request 4 shows as cancelled and no agent receives it

#### Scenario: Cancel while the agent works on another request
- **WHEN** the dashboard session is working on request 3 and the user cancels queued request 4
- **THEN** request 4 shows as cancelled, the session never receives it, and request 3 continues

#### Scenario: Two waiting agents
- **WHEN** two `stargaze request wait` commands are running and one request is queued
- **THEN** exactly one of them receives it and the other keeps waiting

#### Scenario: Done when the dashboard session finishes the turn
- **WHEN** request 5 was sent to the dashboard session and the agent finishes that turn
- **THEN** request 5 shows as done

### Requirement: Live request list
The dashboard SHALL show each request with its kind, change, text, state, times and, while it is queued, its waiting reason, which takes the place of the time it was asked (the time stays available on hover). The list SHALL update in the open dashboard within a few seconds of any request file changing. A change page SHALL show that change's requests. The home page SHALL show requests that are not finished, plus the most recent finished ones.

#### Scenario: Request delivered on connect
- **WHEN** request 3 is queued and the user connects a session while the dashboard is open
- **THEN** request 3 shows as sent within a few seconds, without reloading the page
