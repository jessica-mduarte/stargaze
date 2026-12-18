## ADDED Requirements

### Requirement: Guided setup offer
In an empty project, one with no steering, no spec, and no active or archived change, the dashboard SHALL offer a guided setup from the guide's Steering step and from the home page's steering offer. The guided setup SHALL be optional: it SHALL NOT open by itself, and the onboarding page with every field SHALL remain available.

#### Scenario: Empty project
- **WHEN** the project has no steering and no active change, and the user opens the guide
- **THEN** its Steering step offers "Set up step by step", which opens the guided setup

#### Scenario: Project with changes
- **WHEN** the project has no steering but has an active change
- **THEN** the guided setup is not offered, and the home page still links to the onboarding page

#### Scenario: Project with specs
- **WHEN** the project has no steering and no active change, but has specs or archived changes
- **THEN** the guided setup is not offered

### Requirement: Guided setup steps
The guided setup SHALL be a dialog with four steps, each showing its number of four, with Back and Next:
1. product and features, both required to continue
2. technical choices, all optional: stack, architecture, patterns, constraints, testing, artifact language
3. the first change: problem and scope, plus out of scope and constraints
4. the summary

The first change step SHALL be optional as a whole; once its problem or scope is filled, both are required.

#### Scenario: Features missing
- **WHEN** the user presses Next on the first step with the features empty
- **THEN** the dialog asks for the features and stays on that step

#### Scenario: First change skipped
- **WHEN** the user leaves every field of the first change step empty and presses Next
- **THEN** the summary is shown

#### Scenario: Problem without scope
- **WHEN** the user fills in the problem of the first change and leaves the scope empty
- **THEN** the dialog asks for the scope and stays on that step

### Requirement: Field examples
Every field of the onboarding, in the guided setup and on the onboarding page, SHALL show a filled example from one fictional project, next to its hint. Examples SHALL be shown as text, never sent and never prefilled into a field.

#### Scenario: Example shown
- **WHEN** the user reaches the Features field
- **THEN** it shows an example feature list of the fictional project, and the field itself is empty

### Requirement: Guided setup summary
The summary step SHALL show every answer under its field name, grouped by step, each editable in place, and the empty optional fields as not given. Sending SHALL create one onboarding request with the same answers. An unsent draft SHALL be kept in the browser session and shared with the onboarding page.

#### Scenario: Edit in the summary
- **WHEN** the user changes the stack in the summary and sends
- **THEN** the onboarding request carries the changed stack

#### Scenario: Closed before sending
- **WHEN** the user closes the dialog on the third step and opens the onboarding page
- **THEN** the page shows the product, features and technical choices already filled in

## MODIFIED Requirements

### Requirement: Onboarding instructions for the agent
The onboarding message SHALL ask the agent to:
- write in `openspec/config.yaml` a `context` with only what an agent cannot infer from the code, including the artifact language when given, and `rules` when the answers imply them
- leave the feature list out of the context
- then propose the project's first change: from its problem and scope when the answers describe it, otherwise with the features as its capabilities and requirements

#### Scenario: Steering and first change
- **WHEN** the agent receives the onboarding message for a product with three features
- **THEN** the message asks it to write the context without the features, and to propose a first change whose specs cover those three features

#### Scenario: First change described
- **WHEN** the answers include a first change with the problem "Customers cannot order ahead" and a scope
- **THEN** the message carries them under a First change heading and asks the agent to propose that change from them
