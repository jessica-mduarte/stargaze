# progress-overview Specification

## Purpose

Gives the user an at-a-glance view of where every OpenSpec change stands — planning, implementation, and history — so progress can be followed without asking the agent.

## Requirements

### Requirement: Project summary
The home page SHALL show a one-line summary: the number of active changes, overall task completion across active changes, the number of main specs and requirements, and the number of archived changes. The project name SHALL be shown in the header of every page.

#### Scenario: Open the home page
- **WHEN** the project has 3 active changes (1 planning, 2 applying) with 5 of 16 tasks done, and 5 archived changes
- **THEN** the summary line reads "3 active changes · 5 of 16 tasks done (31%) · … · 5 archived"

#### Scenario: No tasks yet
- **WHEN** the active changes have no tasks
- **THEN** the summary line says "no tasks yet" instead of a percentage

### Requirement: Active change list
The home page SHALL list active changes in a Changes window whose heading shows how many are active. Changes SHALL be in workflow order (Planning, In review, Approved, Applying, Ready to archive), and within a phase most recently modified first. A long list SHALL scroll inside the window.

#### Scenario: Change in progress
- **WHEN** `add-login` is Applying with 4 of 10 tasks complete
- **THEN** its row shows "add-login", the Applying badge and "4 of 10 tasks done"

#### Scenario: Block order
- **WHEN** the project has one change in each phase
- **THEN** the rows appear as Planning, In review, Approved, Applying, Ready to archive

### Requirement: Change detail page
Each change SHALL have a page showing its artifacts in schema order with status and dependencies, its tasks grouped by section with checkbox states (including in-progress markers), its delta specs by operation, and links to its documents.

#### Scenario: Open a change
- **WHEN** the user clicks `add-login` in the list
- **THEN** the change page shows the artifact pipeline, grouped tasks, delta summary, and links to each document

#### Scenario: Blocked artifact
- **WHEN** the tasks artifact is blocked by design
- **THEN** the pipeline shows tasks as blocked and names design as the missing dependency

### Requirement: Current task highlight
The change page SHALL highlight the first task marked in progress, or else the first unchecked task, as the current task.

#### Scenario: Next task
- **WHEN** tasks 1.1 and 1.2 are checked and 1.3 is unchecked
- **THEN** 1.3 is highlighted as the current task

### Requirement: Section progress
The change page SHALL show each task section with its own progress bar and completed/total count, marking finished sections as complete and the section that contains the current task as current.

#### Scenario: Change in its second section
- **WHEN** `add-login` has `1. Setup` at 3/3 and `2. Server` at 1/4 with task 2.2 unchecked
- **THEN** the change page shows `1. Setup` as complete with a full bar and `2. Server` as current with a 25% bar

### Requirement: Specs list
The dashboard SHALL provide a specs page listing every main spec with its purpose and requirement count, and for each spec the active changes that touch it.

#### Scenario: Spec touched by a change
- **WHEN** active change `add-login` has a delta for `user-auth`
- **THEN** the `user-auth` row lists `add-login` as an in-flight change

### Requirement: Archived history
The dashboard SHALL provide a history page listing archived changes, newest archive date first, with name, archive date, and final task counts, and SHALL let the user open any archived change in read-only form.

#### Scenario: Revisit a shipped feature
- **WHEN** the user opens `2026-11-02-add-signup` from history
- **THEN** its documents and tasks are shown as they were archived

### Requirement: Empty and warning states
The dashboard SHALL show guidance when the project has no changes: while the steering is missing it offers the onboarding questionnaire, otherwise it explains how to start a first change. Project-level reader warnings SHALL be listed above the change list. A change with reader warnings SHALL show their number as a "⚠ N problems" badge in its row, and its change page SHALL list them.

#### Scenario: New project
- **WHEN** the project has no changes, no specs and no steering
- **THEN** the home page offers the onboarding questionnaire, and the Changes window says "No active changes."

#### Scenario: Change with a warning
- **WHEN** the `.openspec.yaml` of `add-login` has an invalid `skip_specs` value
- **THEN** the `add-login` row shows "⚠ 1 problem", opening the row shows the warning on the change page, and rows without warnings show no badge

### Requirement: Spec impact per change
Each active change SHALL carry its impact on the specs: the number of specs its deltas touch and the number of requirements it adds, modifies, removes and renames. The impact SHALL have a size based on the requirements touched (added + modified + removed + renamed): 0 is None, 1–3 Small, 4–9 Medium, 10 or more Large. The home page SHALL show the size with a three-step mark and a plain detail line.

#### Scenario: Medium impact
- **WHEN** `add-login` adds 3 requirements and modifies 2 in one spec
- **THEN** its row shows "Medium impact" with two of three marks filled, and the detail "3 added, 2 changed in 1 spec"

#### Scenario: No spec changes
- **WHEN** `add-docs` has no delta specs
- **THEN** its row shows no marks filled, and the detail "No spec changes"

### Requirement: Change row contents
Each row of the Changes window SHALL show the change's name, its phase badge, its completed and total tasks, and its spec impact, plus the problem badge when it has reader warnings. The whole row SHALL be one link to the change's page, where every other detail is shown.

#### Scenario: Open a change from its row
- **WHEN** the user clicks the `add-login` row
- **THEN** the change page of `add-login` opens

#### Scenario: Blocked artifact
- **WHEN** `add-search` has proposal and specs done, design ready and tasks blocked
- **THEN** its row does not mention the artifacts, and its change page shows tasks as blocked by design

### Requirement: Filter changes by name
The home and history pages SHALL filter changes by name text. The home page SHALL have no phase filter; the workflow order of the list takes its place.

#### Scenario: Filter by name
- **WHEN** the user types "exp" in the home page name filter
- **THEN** only changes whose names contain "exp" are listed, still in workflow order

#### Scenario: Nothing matches
- **WHEN** no active change name contains the filter text
- **THEN** the page says no changes match the filter

### Requirement: Home layout
The home page SHALL show, from top to bottom, the page title with New change, Ask and Validate, the summary line, the groups, and then the Changes window beside a narrower column with Notices above the latest agent actions. In narrow windows the order SHALL be Notices, the Changes window, the latest agent actions.

#### Scenario: Wide window
- **WHEN** the user opens the home page of a project with groups in a window 1400 px wide
- **THEN** the groups are above the Changes window, and Notices and the latest agent actions are to its right and narrower

#### Scenario: Narrow window
- **WHEN** the same page is opened in a window 640 px wide
- **THEN** Notices is above the Changes window, and the latest agent actions are below it

### Requirement: Notices
The home page SHALL show a Notices window. Its upper part SHALL recommend one next action: the next step, in the OpenSpec cycle, of the first change in the user's work order. It SHALL pass over a change that has a queued or running request, and a change that is ready to implement while a change it depends on is not archived. Its lower part SHALL name each lane whose agent waits for the user, with a button that opens that lane's conversation. Each part SHALL say so when it has nothing to show.

#### Scenario: Recommended action
- **WHEN** `add-login` is first in the work order and approved, and `add-search` is second and ready to archive
- **THEN** Notices recommends implementing `add-login`

#### Scenario: First change already requested
- **WHEN** `add-login` is first in the work order and its implement request is running
- **THEN** Notices recommends the next step of the second change

#### Scenario: Lane waiting
- **WHEN** the agent in the second lane asks for permission
- **THEN** Notices says that lane 2 is waiting for the user, and its button opens lane 2's conversation
