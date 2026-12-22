# cli-actions Specification

## Purpose

Let the dashboard run the OpenSpec CLI actions that need no agent, such as archiving a finished change, through the user's own installed openspec command, with the outcome shown in the dashboard.

## Requirements

### Requirement: Archive from the dashboard
The change page of an active change SHALL offer "Archive". Before running anything, the dashboard SHALL show a confirmation with:
- the change name
- the specs it will update, with the requirements added, modified, removed and renamed
- its task completion
- its review state

On confirmation, the server SHALL run `openspec archive <change> --yes` in the project root, with no AI agent involved.

#### Scenario: Archive a finished change
- **WHEN** every task of `add-login` is done and the user confirms "Archive" on its change page
- **THEN** Stargaze runs `openspec archive add-login --yes`, and when it succeeds the dashboard shows the archived change's page and `add-login` appears in history

#### Scenario: Cancel the confirmation
- **WHEN** the user opens "Archive" and then cancels
- **THEN** nothing runs and nothing changes

### Requirement: Unfinished work needs explicit consent
The archive confirmation SHALL list the archive gate's conditions, each marked as met or saying what is missing: all tasks done, and the whole change approved. When the archive gate is enabled and a condition is not met, the confirm button SHALL be replaced by "Continue anyway" with an optional reason, which records the skip and then archives. When the gate is disabled, the conditions SHALL still be listed and "Archive" SHALL run directly.

#### Scenario: Incomplete tasks
- **WHEN** `add-login` has 8 of 10 tasks done and the user opens "Archive"
- **THEN** the confirmation says 2 tasks are not done and offers "Continue anyway" instead of "Archive"

#### Scenario: Not reviewed
- **WHEN** every task of `add-login` is done but its plan was never reviewed, and the user opens "Archive"
- **THEN** the confirmation says the plan is not approved and offers "Continue anyway"

#### Scenario: Everything met
- **WHEN** every task of `add-login` is done and the whole change is approved
- **THEN** both conditions show as met and "Archive" runs `openspec archive add-login --yes` with no further consent

#### Scenario: Gate turned off
- **WHEN** the archive gate is disabled for the project and `add-login` has open tasks
- **THEN** the confirmation still says how many tasks are not done, and "Archive" runs without Continue anyway and records no skip

### Requirement: Command result shown
The dashboard SHALL show the command's output when it finishes. When the command fails or exits with a non-zero code, the dashboard SHALL show the error output and state that the change was not archived. Stargaze SHALL NOT retry or change any file itself.

#### Scenario: Validation fails
- **WHEN** `openspec archive add-login --yes` exits non-zero because a delta spec is invalid
- **THEN** the dashboard shows the CLI's error output and "add-login was not archived", and the change stays active

### Requirement: Agent fallback after a CLI failure
After a CLI action fails, the dashboard SHALL offer to send the same action to the agent as a request, and SHALL say that this uses model tokens. The offer SHALL appear only after a failure, and the request SHALL be created only when the user clicks it.

#### Scenario: Ask the agent to archive
- **WHEN** archiving `add-login` failed and the user clicks "Ask the agent to archive"
- **THEN** an archive request for `add-login` is created and delivered like any other request, naming the OpenSpec archive workflow

#### Scenario: Successful archive
- **WHEN** archiving `add-login` succeeds
- **THEN** no agent option is shown and no request is created

### Requirement: OpenSpec CLI availability
Stargaze SHALL look for the `openspec` command in the project's `node_modules/.bin` and then on the PATH, on Windows and Linux. When it is not found, the archive action SHALL be unavailable. The dashboard SHALL explain that the OpenSpec CLI must be installed, and SHALL show the terminal command to run instead.

#### Scenario: CLI missing
- **WHEN** `openspec` is neither in `node_modules/.bin` nor on the PATH
- **THEN** the "Archive" button is disabled and the dashboard shows that the OpenSpec CLI was not found, with the command `openspec archive add-login`

### Requirement: Safe execution
CLI actions SHALL run only from a confirmed request of the dashboard page, which passes the dashboard's local-only request checks. Stargaze SHALL run the command with its arguments passed separately, never through a shell. The change name SHALL be validated as an existing active change. Only one CLI action SHALL run at a time, and each SHALL stop after 2 minutes.

#### Scenario: Unknown change name
- **WHEN** an archive request names `add-login; rm -rf /` or a change that does not exist
- **THEN** the server rejects it with status 404 and runs nothing

#### Scenario: Second action while one runs
- **WHEN** an archive is running and the user starts another archive
- **THEN** the second is rejected with a message that an action is already running

### Requirement: No tokens for deterministic actions
CLI actions SHALL NOT create agent requests or involve any AI agent, except when the user chooses the agent fallback after a failure.

#### Scenario: Archive with no agent connected
- **WHEN** no agent is connected and the user archives `add-login`
- **THEN** the archive completes and no request file is created
