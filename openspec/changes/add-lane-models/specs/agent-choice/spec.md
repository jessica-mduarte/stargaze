# Spec Delta

## ADDED Requirements

### Requirement: Choosing the model
For each lane, the dashboard SHALL let the user choose one of the models the lane's agent offers, or the agent's default, which SHALL be chosen until the user picks another. When the agent's models cannot be found out, no model choice SHALL be shown and the default SHALL be used.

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
- **WHEN** a lane's agent gives no list of models
- **THEN** the lane shows no model choice, and its session uses the agent's default

### Requirement: Remembered model
A lane's model SHALL be saved in `openspec/.stargaze/lanes.yaml`, and SHALL apply when the lane's session starts. It SHALL NOT be changeable while that session runs. Changing the lane's agent SHALL return the model to the new agent's default.

#### Scenario: Next day
- **WHEN** the user chooses a model for a lane and opens the dashboard the next day
- **THEN** that model is still chosen

#### Scenario: Agent changed
- **WHEN** a lane uses Claude Code with a chosen model and the user changes the lane's agent to Codex
- **THEN** the lane uses Codex's default model

#### Scenario: Model no longer offered
- **WHEN** a lane's saved model is refused by its agent when the session starts
- **THEN** the session shows as ended with the agent's message, and no other model is used in its place
