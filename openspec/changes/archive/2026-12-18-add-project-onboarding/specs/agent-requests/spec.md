## MODIFIED Requirements

### Requirement: Request kinds
The dashboard SHALL let the user create requests of these kinds:
- propose: a new change, from the structured form
- explore: a question, optionally about a change
- revise: a plan, with a message
- implement: all tasks or up to a chosen section
- verify
- other: free text about a change
- onboard: the onboarding answers

Propose and explore SHALL be available from the home page, onboard from the onboarding questionnaire, and the others from an active change's page.

#### Scenario: Propose from the home page
- **WHEN** the user opens "New change" on the home page, fills in the form and sends it
- **THEN** a propose request is created and shown in the request list

#### Scenario: Implement up to a section
- **WHEN** the user chooses "Implement" on `add-login`, selects "up to 2. Server" and sends it
- **THEN** an implement request for `add-login` limited to section `2. Server` is created

#### Scenario: Empty request
- **WHEN** the user sends an explore, revise or other request with no text
- **THEN** the dashboard asks for the text and creates nothing

## ADDED Requirements

### Requirement: Structured new change form
The "New change" form SHALL ask for Problem and Scope, both required, and Out of scope and Constraints, both optional, each with a short hint. The request text SHALL be the filled-in fields as Markdown headings in that order, so the agent gets the same shape every time.

#### Scenario: Structured propose from the home page
- **WHEN** the user opens "New change" on the home page, enters the problem "Users cannot get their reports out of the app" and the scope "Export a report as CSV from the report page", and sends it
- **THEN** a propose request is created whose text has a "Problem" heading and a "Scope" heading with those answers, and it is shown in the request list

#### Scenario: Optional fields left empty
- **WHEN** the user sends a new change with Out of scope and Constraints empty
- **THEN** the request text has no heading for them

#### Scenario: Problem or scope missing
- **WHEN** the user sends a new change without a problem or without a scope
- **THEN** the dashboard asks for what is missing and creates nothing
