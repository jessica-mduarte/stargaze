# progress-overview Specification

## Purpose

Gives the user an at-a-glance view of where every OpenSpec change stands — planning, implementation, and history — so progress can be followed without asking the agent.

## Requirements

### Requirement: Project summary
The home page SHALL show the project name and a one-line summary: the number of active changes, overall task completion across active changes, the number of main specs and requirements, and the number of archived changes. Counts of active changes by state SHALL be shown in the heading of each state block of the change list.

#### Scenario: Open the home page
- **WHEN** the project has 3 active changes (1 planning, 2 in progress) with 5 of 16 tasks done, and 5 archived changes
- **THEN** the summary line reads "3 active changes · 5 of 16 tasks done (31%) · … · 5 archived", the "In progress" block heading shows 2 and the "Planning" block heading shows 1

#### Scenario: No tasks yet
- **WHEN** the active changes have no tasks
- **THEN** the summary line says "no tasks yet" instead of a percentage

### Requirement: Active change list
The home page SHALL list active changes in one block per state, in the order in progress, ready, planning, complete, leaving out empty blocks. Each block SHALL have a heading with the state and its count, one plain sentence explaining the state, and a table with the columns Change, Now working on, Tasks, Impact on specs and Documents. Within a block, changes SHALL be listed most recently modified first.

#### Scenario: Change in progress
- **WHEN** `add-login` has 4 of 10 tasks complete, all four artifacts done, and its current task in `2. Server`
- **THEN** its row is in the "In progress" block and shows "2. Server", "4/10", a 40% progress bar and "4 of 4 written"

#### Scenario: Block order
- **WHEN** the project has one change in each state
- **THEN** the blocks appear as in progress, ready, planning, complete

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
The change page SHALL show each task section with its own progress bar and completed/total count, marking finished sections as complete and the section that contains the current task as current. Each row in the home page change list SHALL show the name of its current section.

#### Scenario: Change in its second section
- **WHEN** `add-login` has `1. Setup` at 3/3 and `2. Server` at 1/4 with task 2.2 unchecked
- **THEN** the change page shows `1. Setup` as complete with a full bar, `2. Server` as current with a 25% bar, and the home row shows "2. Server"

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
The dashboard SHALL show guidance when the project has no changes: while the steering is missing it offers the onboarding questionnaire, otherwise it explains how to start a first change. Project-level reader warnings SHALL be listed above the change list. A change's reader warnings SHALL be collapsed behind a "⚠ N problems" button in its row, which expands them under the row.

#### Scenario: New project
- **WHEN** the project has no changes, no specs and no steering
- **THEN** the home page offers the onboarding questionnaire instead of showing an empty table

#### Scenario: Change with a warning
- **WHEN** `add-login/tasks.md` has an unreadable checkbox line
- **THEN** the `add-login` row shows "⚠ 1 problem", and pressing it shows the warning under the row; rows without warnings show no button

### Requirement: Spec impact per change
Each active change SHALL carry its impact on the specs: the number of specs its deltas touch and the number of requirements it adds, modifies, removes and renames. The home page SHALL show the impact as a size with a three-step mark and a plain detail line. The size is based on the requirements touched (added + modified + removed + renamed): 0 is None, 1–3 Small, 4–9 Medium, 10 or more Large.

#### Scenario: Medium impact
- **WHEN** `add-login` adds 3 requirements and modifies 2 in one spec
- **THEN** its row shows the size Medium with two of three marks filled, and the detail "3 added, 2 changed in 1 spec"

#### Scenario: No spec changes
- **WHEN** `add-docs` has no delta specs
- **THEN** its row shows the size None with no marks filled, and the detail "No spec changes"

### Requirement: Change row contents
Each row of the home page change list SHALL show the change name linking to its page, its review badge and group tags, the current section, a task progress bar with completed/total, its spec impact, and how many of its artifacts are written, naming any blocked artifact as waiting.

#### Scenario: Blocked artifact
- **WHEN** `add-search` has proposal and specs done, design ready and tasks blocked
- **THEN** its row shows "2 of 4 written" and "Waiting: tasks"

### Requirement: Filter changes by name
The home and history pages SHALL filter changes by name text. On the home page the state blocks take the place of a state filter.

#### Scenario: Filter by name
- **WHEN** the user types "exp" in the home page name filter
- **THEN** only changes whose names contain "exp" are listed, still grouped by state

#### Scenario: Nothing matches
- **WHEN** no active change name contains the filter text
- **THEN** the page says no changes match the filter
