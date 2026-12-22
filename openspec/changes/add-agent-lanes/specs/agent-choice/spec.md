# Spec Delta

## MODIFIED Requirements

### Requirement: Choosing the agent
The dashboard SHALL let the user choose, for each lane, one of the installed agents and one model that agent offers, beside "Start session" and on the setup page. When only one agent is installed, it SHALL be chosen already. The lanes SHALL be saved in `openspec/.stargaze/lanes.yaml`, and a running session SHALL keep its agent and model until it stops.

#### Scenario: Choice remembered
- **WHEN** the user chooses OpenCode with a model for a lane, and opens the dashboard for the same project the next day
- **THEN** that lane still uses OpenCode with the same model

#### Scenario: Choice during a session
- **WHEN** a Claude Code session is running in a lane
- **THEN** that lane's agent and model cannot be changed until the session stops

#### Scenario: Remembered agent removed
- **WHEN** a lane's agent is no longer installed
- **THEN** that lane has no agent until the user picks an installed one, unless only one agent is installed
