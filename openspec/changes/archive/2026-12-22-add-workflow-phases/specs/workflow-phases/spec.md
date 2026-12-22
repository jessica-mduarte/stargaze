# Spec Delta

## Purpose

Tells the user where each active change is in the OpenSpec lifecycle, and steers toward review before implementing and finished work before archiving, through gates that explain what is missing and can always be skipped on purpose.

## ADDED Requirements

### Requirement: Phase of a change
Each active change SHALL have exactly one phase, derived from its files and review state each time the project is read and never stored. The phases, in workflow order, are Planning, In review, Approved, Applying and Ready to archive. The first rule that matches decides: Planning, then Ready to archive, then Applying, then Approved, else In review.

#### Scenario: Plan not finished
- **WHEN** `add-login` has a proposal and specs but no tasks file yet
- **THEN** its phase is Planning

#### Scenario: Changes requested before any work
- **WHEN** every planning artifact of `add-login` is done, no task is done, and its latest review requested changes
- **THEN** its phase is Planning

#### Scenario: Waiting for review
- **WHEN** every planning artifact of `add-login` is done, no task is done or in progress, and its review state is not reviewed, awaiting review, or changed since approval
- **THEN** its phase is In review

#### Scenario: Approved, not started
- **WHEN** the whole change `add-login` is approved and no task is done or in progress
- **THEN** its phase is Approved

#### Scenario: Work started
- **WHEN** 3 of 10 tasks of `add-login` are done
- **THEN** its phase is Applying, whatever its review state

#### Scenario: All tasks done
- **WHEN** all 10 tasks of `add-login` are done
- **THEN** its phase is Ready to archive

#### Scenario: Phase follows the files
- **WHEN** an agent unchecks a task of a change that was Ready to archive
- **THEN** the change shows Applying without a reload

### Requirement: Phase track
Each home row SHALL show a compact phase track: one mark per phase in workflow order, phases before the current one marked as passed, the current one marked, with "N of 5" next to it. The change page SHALL show a larger track with every phase labelled and the current label emphasized. The track SHALL carry an accessible name with the current phase.

#### Scenario: Track on the change page
- **WHEN** the user opens the change page of `add-login` in phase Applying
- **THEN** the track shows Planning, In review and Approved as passed, Applying as current, and Ready to archive as not reached

#### Scenario: Track without color
- **WHEN** the dashboard is viewed in grayscale
- **THEN** passed, current and later phases can still be told apart by shape and label

### Requirement: Gates on implement and archive
The dashboard SHALL apply two gates. The implement gate is open when the whole change is approved. The archive gate is open when every task is done and the whole change is approved. A gated action SHALL stay clickable; when its gate is closed and enabled, activating it SHALL show a gate notice instead of acting.

#### Scenario: Implement an unreviewed plan
- **WHEN** `add-login` is In review and the user clicks Implement
- **THEN** no request is sent, and a notice says the plan is not approved yet, with "Open the plan" and "Continue anyway"

#### Scenario: Implement an approved plan
- **WHEN** `add-login` is Approved and the user clicks Implement
- **THEN** the implement form opens as usual, with no notice

### Requirement: Gate notice
A gate notice SHALL list, one line each, what the gate is missing, offer a link that fixes the first missing item, and offer "Continue anyway" with an optional reason field. "Continue anyway" SHALL carry out the original action.

#### Scenario: Continue anyway with a reason
- **WHEN** the user types "small fix, reviewed in the PR" and chooses Continue anyway on the implement notice of `add-login`
- **THEN** the implement form opens, and the skip is recorded with that reason

#### Scenario: Close the notice
- **WHEN** the user closes the notice without choosing
- **THEN** nothing is sent and nothing is recorded

### Requirement: Gate skips are recorded
Each Continue anyway SHALL be recorded in the change's `.stargaze/gates/` folder with the gate, the time, what was missing and the reason if given. A change with at least one recorded skip SHALL show a "gate skipped" mark next to its phase on its home row and change page.

#### Scenario: Mark after a skip
- **WHEN** the implement gate of `add-login` was skipped once
- **THEN** its home row and change page show "gate skipped" next to its phase

#### Scenario: Record travels with the change
- **WHEN** `add-login` is archived after a skip
- **THEN** the skip record is kept in the archived change's folder

### Requirement: Server enforces gates
The server SHALL refuse an implement request, and an archive, for a change whose matching gate is enabled and closed, unless the request says to continue anyway, in which case it SHALL record the skip before acting. A refusal SHALL name what is missing.

#### Scenario: Implement request without consent
- **WHEN** a client posts an implement request for `add-login` while its plan is not approved and the implement gate is enabled
- **THEN** the server answers with an error naming the missing approval, and no request is queued

#### Scenario: Implement request with consent
- **WHEN** the same request says to continue anyway with the reason "hotfix"
- **THEN** the server records the skip with "hotfix" and queues the request

### Requirement: Project gate settings
The Project page SHALL list each gate with a switch. Both gates SHALL be enabled when no setting exists. Changing a switch SHALL write `openspec/.stargaze/gates.yaml`. A disabled gate SHALL never show a notice, never refuse, and never record a skip.

#### Scenario: Default
- **WHEN** a project has no `openspec/.stargaze/gates.yaml`
- **THEN** the Project page shows both gates enabled

#### Scenario: Turn the implement gate off
- **WHEN** the user turns off "Implement waits for an approved plan"
- **THEN** `openspec/.stargaze/gates.yaml` records it, and Implement on an unreviewed change opens the form with no notice

#### Scenario: Invalid settings file
- **WHEN** `openspec/.stargaze/gates.yaml` cannot be read as gate settings
- **THEN** both gates stay enabled and the Project page shows a warning naming the file
