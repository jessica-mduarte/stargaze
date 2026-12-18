## MODIFIED Requirements

### Requirement: Request kinds
The dashboard SHALL let the user create requests of these kinds:
- propose: a new change, from the structured form
- explore: a question, optionally about a change
- revise: a plan, with a message
- implement: all tasks or up to a chosen section
- verify
- other: free text about a change or the project
- onboard: the onboarding answers

Propose and explore SHALL be on the home page, onboard on the questionnaire, project-level other on health fixes, and the rest on an active change's page.

#### Scenario: Propose from the home page
- **WHEN** the user opens "New change" on the home page, fills in the form and sends it
- **THEN** a propose request is created and shown in the request list

#### Scenario: Implement up to a section
- **WHEN** the user chooses "Implement" on `add-login`, selects "up to 2. Server" and sends it
- **THEN** an implement request for `add-login` limited to section `2. Server` is created

#### Scenario: Empty request
- **WHEN** the user sends an explore, revise or other request with no text
- **THEN** the dashboard asks for the text and creates nothing

#### Scenario: Other about the project
- **WHEN** the user presses the fix button of the health problem "spec `agent-session` has no purpose"
- **THEN** an other request with no change is created, asking the agent to write that spec's purpose
