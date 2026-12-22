# Spec Delta

## ADDED Requirements

### Requirement: Agent saved for each lane
Once lanes are defined for a project, each lane's agent SHALL be saved in `openspec/.stargaze/lanes.yaml`, and the choice remembered in the browser SHALL no longer be used for that project.

#### Scenario: Choice for a second lane
- **WHEN** a project has two lanes and the user chooses Codex for the second one
- **THEN** `openspec/.stargaze/lanes.yaml` records Codex for that lane, and the first lane keeps its agent

## MODIFIED Requirements

### Requirement: Choosing the agent
The dashboard SHALL let the user choose, for each lane, among the installed agents beside "Start session", and on the setup page for the first lane. When only one agent is installed, it SHALL be chosen already. While the project has no lanes defined, the choice SHALL be remembered in the browser for that project folder, and Stargaze SHALL write no file for it. A running session SHALL keep its agent until it stops.

#### Scenario: Choice remembered
- **WHEN** the user chooses OpenCode, starts a session, and opens the dashboard for the same project the next day
- **THEN** OpenCode is still chosen

#### Scenario: Choice during a session
- **WHEN** a Claude Code session is running in a lane
- **THEN** that lane's agent cannot be changed until the session stops

#### Scenario: Remembered agent removed
- **WHEN** a lane's agent is no longer installed
- **THEN** no agent is chosen for that lane until the user picks an installed one, unless only one is installed
