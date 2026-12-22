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
The server SHALL report, for each supported agent, whether its program is installed, by looking for it the same way it looks for the `openspec` CLI. It SHALL start no process to find out. Wherever the user chooses an agent, the dashboard SHALL list only the installed ones.

#### Scenario: Two agents installed
- **WHEN** `claude` and `opencode` are on the PATH and `cursor-agent` and `codex` are not
- **THEN** the dashboard offers Claude Code and OpenCode, and does not list Cursor or Codex

#### Scenario: No agent installed
- **WHEN** none of the four programs is found
- **THEN** the dashboard says no supported agent was found, names the four programs, and offers no "Start session"

### Requirement: Choosing the agent
The dashboard SHALL let the user choose, for each lane, among the installed agents beside "Start session", and on the setup page for the first lane. When only one agent is installed, it SHALL be chosen already and no agent choice SHALL be shown. While the project has no lanes defined, the choice SHALL be remembered in the browser for that project folder, and Stargaze SHALL write no file for it. A running session SHALL keep its agent until it stops.

#### Scenario: Choice remembered
- **WHEN** the user chooses OpenCode, starts a session, and opens the dashboard for the same project the next day
- **THEN** OpenCode is still chosen

#### Scenario: Choice during a session
- **WHEN** a Claude Code session is running in a lane
- **THEN** that lane's agent cannot be changed until the session stops

#### Scenario: Remembered agent removed
- **WHEN** a lane's agent is no longer installed
- **THEN** no agent is chosen for that lane until the user picks an installed one, unless only one is installed

### Requirement: Agent names in the dashboard
The dashboard SHALL call the running agent "the agent" in its text. It SHALL name an agent's product only where the user chooses between agents and where it says which program is missing.

#### Scenario: Picker and messages
- **WHEN** the user chooses Codex and the agent asks for permission
- **THEN** the picker shows "Codex", and the permission card starts with "The agent wants to use", without naming Codex

### Requirement: Agent saved for each lane
Once lanes are defined for a project, each lane's agent SHALL be saved in `openspec/.stargaze/lanes.yaml`, and the choice remembered in the browser SHALL no longer be used for that project.

#### Scenario: Choice for a second lane
- **WHEN** a project has two lanes and the user chooses Codex for the second one
- **THEN** `openspec/.stargaze/lanes.yaml` records Codex for that lane, and the first lane keeps its agent

### Requirement: Choosing the model
For each lane, beside "Start session" and when adding a lane, the dashboard SHALL let the user choose one of the models the installed agents offer, or an agent's default, which SHALL be chosen until the user picks another. When several agents are installed, the models SHALL be listed by agent, and choosing one SHALL also choose its agent. When an agent's models cannot be found out, only its default SHALL be offered, and with no other choice to make no list SHALL be shown.

#### Scenario: One agent installed
- **WHEN** Claude Code is the only installed agent and the user opens the choice for a stopped lane
- **THEN** the list has "Agent's default" and the models Claude Code offers, and asks for no agent

#### Scenario: Several agents installed
- **WHEN** Claude Code and OpenCode are installed and the user chooses a model listed under OpenCode
- **THEN** the lane uses OpenCode with that model

#### Scenario: Choose a model
- **WHEN** the user chooses a model that OpenCode offers for a lane and starts that lane's session
- **THEN** the session runs OpenCode with that model

#### Scenario: Two lanes with the same agent
- **WHEN** two lanes use Claude Code, each with a different model, and both sessions start
- **THEN** each session runs with its own lane's model

#### Scenario: Nothing chosen
- **WHEN** the user never chooses a model for a lane
- **THEN** the session starts as it did before models could be chosen

#### Scenario: Models cannot be found out
- **WHEN** the only installed agent gives no list of models
- **THEN** no choice is shown, and the lane's session uses the agent's default

### Requirement: Searching the models
The model list SHALL have a search field that narrows it by model name, and SHALL be usable with the keyboard alone.

#### Scenario: Search the models
- **WHEN** the user opens the list and types "son"
- **THEN** only the models with "son" in their name are listed, and Enter chooses the highlighted one

### Requirement: Remembered model
Once lanes are defined for a project, a lane's model SHALL be saved in `openspec/.stargaze/lanes.yaml`. Before that, it SHALL be remembered in the browser for that project folder, and Stargaze SHALL write no file for it. The model SHALL apply when the lane's session starts, and SHALL NOT be changeable while that session runs. Changing the lane's agent without choosing a model SHALL return the model to the new agent's default.

#### Scenario: Second lane added
- **WHEN** the user has chosen a model for a project's only lane and adds a second lane
- **THEN** `lanes.yaml` records the first lane with that model

#### Scenario: Next day
- **WHEN** the user chooses a model for a lane and opens the dashboard the next day
- **THEN** that model is still chosen

#### Scenario: Agent changed
- **WHEN** a lane uses Claude Code with a chosen model and the user chooses Codex's default for that lane
- **THEN** the lane uses Codex's default model

#### Scenario: Model no longer offered
- **WHEN** a lane's saved model is refused by its agent when the session starts
- **THEN** the session shows as ended with the agent's message, and no other model is used in its place

#### Scenario: Model refused at the first message
- **WHEN** an agent accepts the saved model at the start and refuses it at the first message
- **THEN** the conversation shows the agent's message, no other model is used in its place, and the user can stop the session and choose another model
