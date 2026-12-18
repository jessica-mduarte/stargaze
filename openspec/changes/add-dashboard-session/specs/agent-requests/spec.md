## MODIFIED Requirements

### Requirement: Request states
A request SHALL be in one of these states:
- `queued`: waiting for a dashboard session, a connected session or `wait`
- `sent`: delivered into the dashboard session or a session's inbox
- `taken`: printed by `stargaze request wait`
- `done`: finished through `wait --done`, or the dashboard session finished the turn the request started
- `cancelled`

The user SHALL be able to cancel or resend a queued request. A request SHALL reach only one agent.

#### Scenario: Cancel before it is delivered
- **WHEN** the user cancels queued request 4
- **THEN** request 4 shows as cancelled and no agent receives it

#### Scenario: Two waiting agents
- **WHEN** two `stargaze request wait` commands are running and one request is queued
- **THEN** exactly one of them receives it and the other keeps waiting

#### Scenario: Done when the dashboard session finishes the turn
- **WHEN** request 5 was sent to the dashboard session and the agent finishes that turn
- **THEN** request 5 shows as done

### Requirement: Agent connection status
The dashboard SHALL show whether a dashboard session is running or a terminal session is connected for this project. When neither is, it SHALL say that requests stay queued, SHALL offer to start a dashboard session, and SHALL show the `connect` line to paste into Claude Code, with a copy button. A connected terminal session SHALL be shown with the name of the project it is connected to.

#### Scenario: No session connected
- **WHEN** the user opens the dashboard, no dashboard session runs and no terminal session is connected
- **THEN** the dashboard shows "No agent connected", a "Start session" button, and `! npx openspec-stargaze connect` with a copy button

#### Scenario: Dashboard session running
- **WHEN** a dashboard session is running
- **THEN** the dashboard shows the session state instead of "No agent connected"
