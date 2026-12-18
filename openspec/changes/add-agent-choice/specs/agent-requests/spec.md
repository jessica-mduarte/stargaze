## MODIFIED Requirements

### Requirement: Agent connection status
The dashboard SHALL show whether a dashboard session is running or a terminal session is connected for this project. When neither is, it SHALL say that requests stay queued and SHALL offer to start a dashboard session. When the chosen agent is Claude Code, it SHALL also show the `connect` line to paste into Claude Code, with a copy button. A connected terminal session SHALL be shown with the name of the project it is connected to.

#### Scenario: No session connected
- **WHEN** the user opens the dashboard with Claude Code chosen, no dashboard session runs and no terminal session is connected
- **THEN** the dashboard shows "No agent connected", a "Start session" button, and `! npx openspec-stargaze connect` with a copy button

#### Scenario: Another agent chosen
- **WHEN** no session runs and the chosen agent is Codex
- **THEN** the dashboard shows "No agent connected" and a "Start session" button, without the `connect` line

#### Scenario: Dashboard session running
- **WHEN** a dashboard session is running
- **THEN** the dashboard shows the session state instead of "No agent connected"
