# progress-overview Specification

## Purpose

Gives the user an at-a-glance view of where every OpenSpec change stands — planning, implementation, and history — so progress can be followed without asking the agent.

## Requirements

### Requirement: Project summary
The home page SHALL show the project name, counts of active changes by state, overall task completion across active changes, number of main specs and requirements, and number of archived changes.

#### Scenario: Open the home page
- **WHEN** the project has 3 active changes (1 planning, 2 in progress) and 5 archived changes
- **THEN** the home page shows those counts and the combined task completion percentage of the active changes

### Requirement: Active change list
The home page SHALL list active changes, most recently modified first, each showing its name, state, task progress bar with completed/total, and artifact status chips.

#### Scenario: Change in progress
- **WHEN** `add-login` has 4 of 10 tasks complete and all artifacts done
- **THEN** its row shows "4/10", a 40% progress bar, four done artifact chips, and state in-progress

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

### Requirement: Filter and search changes
The home and history pages SHALL filter changes by name text and, on the home page, by state.

#### Scenario: Filter by state
- **WHEN** the user selects the "in progress" filter
- **THEN** only in-progress changes are listed

### Requirement: Empty and warning states
The dashboard SHALL show guidance when the project has no changes (how to start one with OpenSpec) and SHALL show reader warnings next to the affected change.

#### Scenario: New project
- **WHEN** the project has no changes and no specs
- **THEN** the home page explains how to create a first change instead of showing an empty table
