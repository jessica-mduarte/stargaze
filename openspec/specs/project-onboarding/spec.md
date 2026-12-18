# project-onboarding Specification

## Purpose

Help developers start a project the OpenSpec way from the dashboard: set up OpenSpec in a folder with the user's own CLI, collect the product and its features so the agent writes the steering and the first change, and show a short guide to the OpenSpec cycle.

## Requirements

### Requirement: Set up OpenSpec from the dashboard
In setup mode, the dashboard SHALL show the folder's full path, the agent choice, and an offer to set up OpenSpec there with the user's own `openspec` CLI for the chosen agent. It SHALL run `openspec init` only after the user confirms. While it runs, the page SHALL say so, and when it ends the page SHALL show the outcome. When it succeeds, the dashboard SHALL switch to the project without a restart and open the onboarding questionnaire.

#### Scenario: Set up a folder
- **WHEN** the user opens the dashboard for `C:\work\shop`, which has no `openspec/` folder, and confirms "Set up OpenSpec here"
- **THEN** `openspec init` runs in `C:\work\shop`, and the dashboard shows the project with the onboarding questionnaire open

#### Scenario: Set up for the chosen agent
- **WHEN** the user chooses Cursor on the setup page and confirms
- **THEN** `openspec init --tools cursor --scope project` runs, and the OpenSpec skills are created where Cursor reads them

#### Scenario: Not confirmed
- **WHEN** the user opens the setup page and leaves without confirming
- **THEN** no file is created in the folder

#### Scenario: OpenSpec CLI missing
- **WHEN** the `openspec` CLI is not installed
- **THEN** the setup page explains how to install it, and the confirm button is not offered

#### Scenario: Setup fails
- **WHEN** `openspec init` exits with an error
- **THEN** the setup page shows its message and stays in setup mode

### Requirement: Steering detection
The dashboard SHALL consider a project's steering missing when `openspec/config.yaml` does not exist, has no `context`, or has a `context` with only blank lines. Comments SHALL NOT count as steering.

#### Scenario: Fresh config
- **WHEN** `config.yaml` holds only `schema: spec-driven` and the comments `openspec init` writes
- **THEN** the steering is missing

#### Scenario: Written context
- **WHEN** `config.yaml` has a `context` with text
- **THEN** the steering is present, and the dashboard does not offer the questionnaire on its own

### Requirement: Onboarding questionnaire
When the steering is missing, the dashboard SHALL offer the onboarding questionnaire from the home page. The questionnaire SHALL require:
- what the product is and who it is for
- a Features section that describes what the application must do

It SHALL offer these as optional fields, never required:
- stack
- architecture style
- patterns
- constraints
- testing
- the language for artifacts

Each field SHALL carry a short hint on what makes a good answer.

#### Scenario: Required answers missing
- **WHEN** the user sends the questionnaire with the Features section empty
- **THEN** the dashboard asks for the features and sends nothing

#### Scenario: Only required answers
- **WHEN** the user fills in the product and the features and leaves every optional field empty
- **THEN** the questionnaire is sent

#### Scenario: Steering already written
- **WHEN** the project's `config.yaml` has a context
- **THEN** the home page does not offer the questionnaire

### Requirement: Onboarding request
Sending the questionnaire SHALL create one onboarding request, delivered like any other request. Its message SHALL carry the user's answers unchanged under their field names, with the instructions for the agent. Stargaze SHALL NOT write the steering or the proposal itself.

#### Scenario: Answers sent
- **WHEN** the user sends the questionnaire
- **THEN** one onboarding request is created, and its message carries each answer under its field name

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

### Requirement: Stack and architecture suggestions
When the questionnaire leaves stack or architecture empty, the onboarding message SHALL ask the agent to suggest them in the first change's design, with the alternatives considered, for the user to approve. When they are given, it SHALL ask the agent to keep them as constraints in the context.

#### Scenario: Features without a stack
- **WHEN** the user describes the product and its features and leaves stack and architecture empty
- **THEN** one onboarding request is created whose message carries the answers and asks the agent to suggest a stack and an architecture in the first change's design

#### Scenario: Stack given
- **WHEN** the user also fills in "Stack: TypeScript, Node 22, PostgreSQL"
- **THEN** the message carries that answer, and asks the agent to keep it as a constraint in the context

### Requirement: Tutorial
On first use, the dashboard SHALL show a short tutorial of five steps: steering, propose, review, apply and archive. Each step SHALL say in one or two sentences what to do in the dashboard and the good practice behind it. The user SHALL be able to close it, to dismiss it for good, and to reopen it from the dashboard at any time. The tutorial SHALL be remembered in the browser only and SHALL write nothing to the project.

#### Scenario: First visit
- **WHEN** the user opens the dashboard for the first time in this browser
- **THEN** the tutorial's first step is shown

#### Scenario: Dismissed
- **WHEN** the user chooses "Don't show again" and reloads the page
- **THEN** the tutorial is not shown, and it can still be opened from the dashboard

#### Scenario: Nothing written
- **WHEN** the user goes through the whole tutorial
- **THEN** no file in the project changes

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
