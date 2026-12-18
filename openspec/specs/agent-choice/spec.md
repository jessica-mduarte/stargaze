# agent-choice Specification

## Purpose

Let the user choose which coding agent the dashboard session runs: Claude Code, Cursor, OpenCode or Codex, each through the program the user already has installed and logged in. Stargaze finds the installed agents without starting them, remembers the choice in the browser for each project, and names a product only where the user chooses or where a program is missing.

## Requirements

### Requirement: Supported agents
The dashboard session SHALL be able to run these coding agents, each through its own program the user already has installed and logged in: Claude Code (`claude`), Cursor (`cursor-agent`), OpenCode (`opencode`) and Codex (`codex`). Stargaze SHALL NOT require any other program, adapter or package to run them.

#### Scenario: Agent without an adapter
- **WHEN** the user has Codex installed and nothing else
- **THEN** the dashboard can start a Codex session without the user installing anything more

### Requirement: Installed agents
The server SHALL report, for each supported agent, whether its program is installed, by looking for it the same way it looks for the `openspec` CLI. It SHALL start no process to find out.

#### Scenario: Two agents installed
- **WHEN** `claude` and `opencode` are on the PATH and `cursor-agent` and `codex` are not
- **THEN** the dashboard lists Claude Code and OpenCode as installed, and Cursor and Codex as not installed

#### Scenario: No agent installed
- **WHEN** none of the four programs is found
- **THEN** the dashboard says no supported agent was found, names the four programs, and offers no "Start session"

### Requirement: Choosing the agent
The dashboard SHALL let the user choose among the installed agents beside "Start session" and on the setup page. When only one agent is installed, it SHALL be chosen already. The choice SHALL be remembered in the browser for that project folder, and Stargaze SHALL write no file for it. A running session SHALL keep its agent until it stops.

#### Scenario: Choice remembered
- **WHEN** the user chooses OpenCode, starts a session, and opens the dashboard for the same project the next day
- **THEN** OpenCode is still chosen

#### Scenario: Choice during a session
- **WHEN** a Claude Code session is running
- **THEN** the agent choice cannot be changed until the session stops

#### Scenario: Remembered agent removed
- **WHEN** the remembered agent is no longer installed
- **THEN** no agent is chosen until the user picks an installed one, unless only one is installed

### Requirement: Agent names in the dashboard
The dashboard SHALL call the running agent "the agent" in its text. It SHALL name an agent's product only where the user chooses between agents and where it says which program is missing.

#### Scenario: Picker and messages
- **WHEN** the user chooses Codex and the agent asks for permission
- **THEN** the picker shows "Codex", and the permission card starts with "The agent wants to use", without naming Codex
