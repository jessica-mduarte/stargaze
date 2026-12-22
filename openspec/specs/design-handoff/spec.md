# design-handoff Specification

## Purpose

Lets the user settle a design decision that comes up during implementation with the model that writes the specs, and has the coding model continue from the plan that results.

## Requirements

### Requirement: Implement requests pause with work left
When an implement request in a lane ends its turn with tasks it covers not ticked, or its turn is stopped or fails, the request SHALL pause. The dashboard SHALL say why, show the agent's last message of that turn, name the tasks left, and offer to continue, discuss or cancel. Stargaze SHALL NOT continue on its own.

#### Scenario: Agent stops to ask
- **WHEN** Sonnet implements `add-login`, ends its turn at task 2.3 and asks whether sessions belong in the database or in memory
- **THEN** the request is paused, and shows the question and that task 2.3 and the ones after it are left

#### Scenario: Everything done
- **WHEN** the turn ends and every task the request covers is ticked
- **THEN** the request is done

#### Scenario: Limited to a section
- **WHEN** a request to implement up to section `2. Server` ends with sections 1 and 2 complete and section 3 open
- **THEN** the request is done

#### Scenario: Outside the dashboard
- **WHEN** an implement request was delivered to a terminal session or taken by a waiting agent
- **THEN** it never pauses, because Stargaze does not see how its turn ends

### Requirement: Discuss a paused request
A paused request SHALL offer "Discuss", which opens a question form about the same change with the agent's last message filled in and the default model for writing specs chosen. The user SHALL be able to change both before sending. The paused request SHALL stay paused, and SHALL link to the lane of its discussion.

#### Scenario: Discuss with the planning model
- **WHEN** Opus is the default for writing specs and the user chooses "Discuss" on the paused request and sends the form
- **THEN** a question about `add-login` with Sonnet's message goes to a lane that runs Opus, and Sonnet receives nothing

#### Scenario: Question changed first
- **WHEN** the user shortens the text and adds a constraint before sending
- **THEN** the agent receives the user's version

#### Scenario: No default model
- **WHEN** no default for writing specs is set
- **THEN** the form shows "Any free lane", and the user can choose a model

#### Scenario: Several messages
- **WHEN** the user and Opus exchange more messages in the discussion's conversation
- **THEN** the implement request stays paused

### Requirement: Discuss a question from a popup
While an agent working on an implement request asks a question in a popup, the popup SHALL offer "Discuss" beside its answers, with the question and its choices filled in the form. Sending the form SHALL stop that turn, so the request pauses, and then send the discussion. Closing the form SHALL leave the popup open and unanswered.

#### Scenario: Discuss instead of answering
- **WHEN** Sonnet asks "Which storage?" with the choices "SQLite" and "JSON files", and the user chooses "Discuss" and sends the form
- **THEN** Sonnet's turn stops, its request is paused, and Opus receives the question with both choices

#### Scenario: Changed their mind
- **WHEN** the user opens the form from the popup and closes it
- **THEN** the popup can still be answered, and Sonnet continues with the answer

### Requirement: Write the decision into the plan
A paused request with a discussion SHALL offer "Write the decision into the plan", which sends a revise request to the lane of the discussion, so that the agent still has the conversation. The user SHALL be able to edit its text first. When that conversation has ended, the form SHALL say so and ask the user to describe the decision, and the request SHALL then go to a lane by its model.

#### Scenario: Same conversation
- **WHEN** the discussion took place in lane 1, which is ready, and the user chooses "Write the decision into the plan"
- **THEN** lane 1 receives a revise request for `add-login`, even when another lane with the same model is free

#### Scenario: Conversation ended
- **WHEN** the session of the discussion was stopped, and the user chooses "Write the decision into the plan"
- **THEN** the form says that the conversation has ended and sends nothing until the user has described the decision

#### Scenario: No change needed
- **WHEN** the discussion ends with keeping the plan as it is
- **THEN** the user can continue the paused request without writing anything

### Requirement: Continue with the changed plan
When the plan files changed since the request paused, continuing it SHALL first pass the plan approval gate, as a new implement request does. The message to the coding agent SHALL then say that the plan changed and ask it to read the plan again. Ticking a task SHALL NOT count as a change of the plan.

#### Scenario: Decision applied
- **WHEN** Opus wrote the decision into the design and tasks, the user approved the plan and continues the request
- **THEN** Sonnet is told that the plan changed and to read it again, and continues with the tasks left

#### Scenario: Not approved yet
- **WHEN** the plan changed and is not approved, the gate is on, and the user continues the request
- **THEN** the request stays paused and the gate notice is shown, with "Continue anyway"

#### Scenario: Plan not changed
- **WHEN** the user continues a paused request whose plan did not change
- **THEN** the request continues without passing the gate again, and its message has no line about the plan

#### Scenario: Plan still being written
- **WHEN** the revise request for `add-login` is still running and the user continues the paused request
- **THEN** the request waits until the revise request is finished

### Requirement: The user moves work between agents
Stargaze SHALL NOT send an agent's message to another agent, start a discussion, write a decision into the plan or continue a request unless the user asks for it.

#### Scenario: Agent asks for the other model
- **WHEN** Sonnet's last message says that Opus should decide
- **THEN** nothing is sent to any lane until the user chooses "Discuss"
