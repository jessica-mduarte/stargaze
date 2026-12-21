# artifact-approvals Specification

## Purpose

Lets a person review a change's planning documents in the dashboard — approve them or request changes with comments — and lets an AI agent wait for that decision with one cheap command instead of polling or relying on chat replies.

## Requirements

### Requirement: Review scope
A review SHALL cover either a whole change (all of its existing planning artifact files) or a single artifact of that change. A change-scoped approval SHALL count as approval of every artifact it covered.

#### Scenario: Approve the whole plan
- **WHEN** the user approves change `add-login` with change scope
- **THEN** proposal, specs, design, and tasks of `add-login` all show as approved

#### Scenario: Approve one artifact
- **WHEN** the user approves only `proposal` of `add-login`
- **THEN** proposal shows approved and the other artifacts show no decision

### Requirement: Decisions from the dashboard
From a change's review view, the user SHALL be able to approve or request changes, with an optional overall message. Requesting changes SHALL require at least one comment or a message.

#### Scenario: Request changes
- **WHEN** the user clicks "Request changes" on `design.md` with the message "Use SQLite instead of JSON files"
- **THEN** a decision `changes-requested` with that message is recorded with the current time

#### Scenario: Empty change request
- **WHEN** the user clicks "Request changes" with no message and no comments
- **THEN** the dashboard asks for a message and records nothing

### Requirement: Anchored comments
While reviewing a document, the user SHALL be able to attach comments to a specific rendered block (heading, paragraph, list item, table, or code block); each comment SHALL record the file, the source line range, and a short quote of the commented text, and SHALL be included in the next decision.

#### Scenario: Comment on a requirement
- **WHEN** the user comments "add a lockout scenario" on the `### Requirement: Login` heading in a delta spec
- **THEN** the comment stores that file, the heading's line number, and the quoted heading text

### Requirement: Storage inside the change folder
Review requests, decisions, comments, and a snapshot of each reviewed file's content at decision time SHALL be stored as human-readable JSON files under `<change>/.stargaze/reviews/`, written atomically, so they are versioned with the project and travel with the change when it is archived.

#### Scenario: Decision written
- **WHEN** the user approves `add-login`
- **THEN** a new JSON file appears under `openspec/changes/add-login/.stargaze/reviews/` containing the decision, scope, comments, and file snapshots

#### Scenario: Archived change keeps its reviews
- **WHEN** `add-login` is archived with `openspec archive`
- **THEN** its review history is still shown on the archived change's page

### Requirement: Approvals go stale on edit
An approval SHALL become `stale` when any file it covered no longer matches the content recorded at decision time; stale approvals SHALL be shown as needing re-review and SHALL NOT satisfy an agent's wait.

#### Scenario: Plan edited after approval
- **WHEN** `design.md` is edited after the whole change was approved
- **THEN** the change's approval badge shows "changed since approval" and design shows stale

### Requirement: Changes since last review
For a document that was reviewed before, the review view SHALL offer a diff between the snapshot from the latest decision and the current file.

#### Scenario: Revised after feedback
- **WHEN** the agent revises `design.md` after a `changes-requested` decision
- **THEN** the review view highlights the added and removed lines since that decision

### Requirement: Agent waits with one command
`stargaze approval wait <change> [--artifact <id>] [--timeout <duration>]` SHALL record a pending review request when no current decision exists, then block until a decision is recorded or the timeout elapses, without requiring the dashboard server to be running. It SHALL return immediately when a current, non-stale approval already exists.

#### Scenario: Approved while waiting
- **WHEN** an agent runs `stargaze approval wait add-login` and the user approves in the dashboard
- **THEN** the command prints a one-line approved result and exits with code 0

#### Scenario: Changes requested while waiting
- **WHEN** the user requests changes with two comments
- **THEN** the command prints the decision, the overall message, and each comment as `file:line — quote — comment`, and exits with code 3

#### Scenario: Timeout
- **WHEN** no decision is made before the timeout (default 5 minutes)
- **THEN** the command prints that the review is still pending and exits with code 2, and the request stays pending

#### Scenario: Waiting again after timeout
- **WHEN** the agent runs the same wait command again after a timeout
- **THEN** it resumes waiting on the existing pending request without creating a duplicate

#### Scenario: Already approved
- **WHEN** `add-login` was approved and nothing changed since
- **THEN** the command exits immediately with code 0 and records no new request

### Requirement: Compact, token-light agent output
All agent-facing approval commands SHALL print plain text with no decoration, progress animation, or repeated content, and SHALL keep a no-comment result to a single line. `stargaze approval status <change>` SHALL print the current decision state without blocking.

#### Scenario: Status check
- **WHEN** an agent runs `stargaze approval status add-login` while a request is pending
- **THEN** the output is a single line stating `add-login: pending`

#### Scenario: Unknown change
- **WHEN** an agent runs `stargaze approval wait no-such-change`
- **THEN** the command prints that the change does not exist, lists nothing else, and exits with code 1

### Requirement: Review state is visible
The home page change list and the change page SHALL show a badge for each change with a pending request, a current approval, a stale approval, or a changes-requested decision, linking to the review view. Changes with no decision SHALL show no badge on the home list.

#### Scenario: Awaiting review
- **WHEN** an agent is waiting for approval on `add-login`
- **THEN** its row on the home page shows an "awaiting review" badge that links to the review view

#### Scenario: Approved and then edited
- **WHEN** `add-login` was approved and `proposal.md` was edited afterwards
- **THEN** its badge shows "changed since approval" on both the home page and the change page

### Requirement: New requests are announced
A new pending review request SHALL appear in the open dashboard within a few seconds, and the browser SHALL show a notification for it if the user has allowed notifications.

#### Scenario: Agent asks for review
- **WHEN** an agent starts waiting on `add-login` while the dashboard is open
- **THEN** `add-login` shows "awaiting review" within a few seconds and a notification appears if permitted

### Requirement: Approval is optional
The dashboard and OpenSpec workflow SHALL work unchanged when no review is ever requested; a change without decisions SHALL simply show "not reviewed".

#### Scenario: No reviews used
- **WHEN** a project never uses approvals
- **THEN** no `.stargaze/reviews/` folders are created and changes show "not reviewed"

### Requirement: Optional agent setup
`stargaze init` SHALL add a short, clearly marked approval-gate instruction to `openspec/config.yaml` (for apply-time guidance) after showing the exact text it will add, and SHALL be idempotent. The instruction SHALL tell the agent to run `stargaze approval wait <change>`, the installed command, not an npx form that needs the npm registry. The dashboard and approvals SHALL work fully without running `init`.

#### Scenario: First init
- **WHEN** the user runs `stargaze init` in a project without the Stargaze instruction and confirms
- **THEN** the instruction is added to `openspec/config.yaml`, other content of that file is preserved, and the file still parses as valid YAML

#### Scenario: Repeated init
- **WHEN** the user runs `stargaze init` again
- **THEN** the command reports that the instruction is already present and changes nothing

#### Scenario: Non-interactive init
- **WHEN** the user runs `stargaze init --yes`
- **THEN** the instruction is added without a confirmation prompt

#### Scenario: Instruction names the installed command
- **WHEN** the user runs `stargaze init` and confirms
- **THEN** the added instruction contains `stargaze approval wait <change> --timeout 90s` and does not contain `npx`
