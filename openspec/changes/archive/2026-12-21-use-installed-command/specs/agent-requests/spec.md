## MODIFIED Requirements

### Requirement: Connecting a Claude Code session
`stargaze connect`, run inside a Claude Code session, SHALL record that session's inbox address and token for the current OpenSpec project in a file under the user's home `.stargaze/` folder, never inside the project. It SHALL then send a short test message to that session and print one line. When the session's inbox variables are missing, `connect` SHALL say so, record nothing, and point to `stargaze request wait`.

#### Scenario: Connect from the session
- **WHEN** the user types `! stargaze connect` in a Claude Code session opened in the project
- **THEN** the connection is recorded, the session shows the test message, and the dashboard shows the agent as connected within a few seconds

#### Scenario: No inbox available
- **WHEN** `stargaze connect` runs where `CLAUDE_CODE_MESSAGING_SOCKET` is not set
- **THEN** it prints that this session cannot receive messages, suggests `stargaze request wait`, writes no file and exits with code 1

### Requirement: Agent connection status
The dashboard SHALL show whether a dashboard session is running or a terminal session is connected for this project. When neither is, it SHALL say that requests stay queued and SHALL offer to start a dashboard session. When the chosen agent is Claude Code, it SHALL also show the `connect` line to paste into Claude Code, with a copy button. A connected terminal session SHALL be shown with the name of the project it is connected to.

#### Scenario: No session connected
- **WHEN** the user opens the dashboard with Claude Code chosen, no dashboard session runs and no terminal session is connected
- **THEN** the dashboard shows "No agent connected", a "Start session" button, and `! stargaze connect` with a copy button

#### Scenario: Another agent chosen
- **WHEN** no session runs and the chosen agent is Codex
- **THEN** the dashboard shows "No agent connected" and a "Start session" button, without the `connect` line

#### Scenario: Dashboard session running
- **WHEN** a dashboard session is running
- **THEN** the dashboard shows the session state instead of "No agent connected"
