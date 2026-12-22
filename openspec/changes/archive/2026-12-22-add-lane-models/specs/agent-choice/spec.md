# Spec Delta

## ADDED Requirements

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
