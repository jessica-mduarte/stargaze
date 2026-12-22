# practice-guidance Specification

## Purpose

Guide developers toward good OpenSpec practice at the place where they act: point out practice problems in the project, validate it on demand, show each change's next step, suggest splitting large changes, and offer to keep lasting decisions in the steering. Every fix goes to the agent as a normal request.

## Requirements

### Requirement: Project health
The home page SHALL list the project's health problems, each with a sentence on why it matters and a button that sends a request asking the agent to fix it. The list SHALL update when the project changes, and SHALL be hidden when there are no problems.

#### Scenario: Healthy project
- **WHEN** no check finds a problem
- **THEN** the home page shows no health list

### Requirement: Health checks
The health list SHALL report:
- steering missing
- a context longer than 2,000 characters
- a main spec whose Purpose starts with "TBD"
- an active change with no tasks
- an active change with no file changed for 14 days
- two active changes whose deltas change the same requirement

#### Scenario: Spec without a purpose
- **WHEN** `openspec/specs/agent-session/spec.md` has the Purpose "TBD - created by archiving change add-dashboard-session"
- **THEN** the health list shows that the spec `agent-session` has no purpose, with a button that asks the agent to write one

#### Scenario: Two changes on one requirement
- **WHEN** `add-login` and `add-sso` both modify the requirement "Session expiry" of `user-auth`
- **THEN** the health list names both changes and the requirement, and says that archiving one will conflict with the other

### Requirement: Strict validation on demand
The home page SHALL offer "Validate", which runs the user's own `openspec validate --all --strict` without using tokens and lists each item that fails, with its issues and a button that asks the agent to fix them. It SHALL run only when the user presses the button.

#### Scenario: A failing change
- **WHEN** the user presses "Validate" and `add-login` has a requirement without a scenario
- **THEN** the result lists `add-login` with that issue and a button that sends a revise request for `add-login` with the issue text

#### Scenario: Everything valid
- **WHEN** every item passes
- **THEN** the result says that all items are valid and how many were checked

#### Scenario: OpenSpec CLI missing
- **WHEN** the `openspec` CLI is not installed
- **THEN** "Validate" is not offered, and the dashboard says how to install the CLI

### Requirement: Next step for each change
Each active change SHALL show its next step in the OpenSpec cycle, following from its phase, with the button that does it:

| Phase | Next step |
|---|---|
| Planning, artifacts missing | finish the plan |
| Planning, changes requested | revise with the review comments |
| In review | review the plan |
| Approved or Applying | implement |
| Ready to archive | verify, then archive |

It SHALL be shown on the change page.

#### Scenario: Plan waiting for review
- **WHEN** `add-login` has every planning artifact and no approval
- **THEN** its next step says to review the plan and links to its documents

#### Scenario: Changes requested
- **WHEN** the latest review of `add-login` requested changes
- **THEN** its next step offers to revise the plan with the review comments

### Requirement: Split hint for large changes
A change whose spec impact is Large or that has more than 25 tasks SHALL show a hint that focused changes are easier to review and archive, with a button that asks the agent to suggest how to split it. The hint SHALL NOT block any action.

#### Scenario: Large change
- **WHEN** `add-billing` adds and modifies 12 requirements
- **THEN** its change page shows the split hint, and the button sends an explore request for `add-billing` asking for a split

### Requirement: Steering after archive
After a change is archived from the dashboard, the dashboard SHALL ask whether the change settled a decision that future work must follow. When the user answers yes, it SHALL send a request asking the agent to update the context or rules in `openspec/config.yaml` with that decision, keeping only constraints. When the user answers no, nothing is sent.

#### Scenario: Decision kept
- **WHEN** the user archives `add-dashboard-session` and answers "Yes" to the steering question
- **THEN** a request is created asking the agent to add the decisions of `add-dashboard-session` that constrain future work to the steering

#### Scenario: No decision
- **WHEN** the user answers "No"
- **THEN** no request is created

### Requirement: Primary action follows the phase
On the change page, the action of the change's next step SHALL be the primary button of the Actions bar. The other actions SHALL stay available as secondary buttons.

#### Scenario: Approved change
- **WHEN** the user opens the change page of `add-login` in phase Approved
- **THEN** Implement is the primary button of the Actions bar, and Revise plan, Verify, Other and Archive are secondary

#### Scenario: Ready to archive
- **WHEN** the user opens the change page of `add-login` in phase Ready to archive
- **THEN** Archive is the primary button, and Implement is still available as a secondary button
