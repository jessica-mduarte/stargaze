# Spec Delta

## ADDED Requirements

### Requirement: Home layout
The home page SHALL show, from top to bottom, the page title with New change, Ask and Validate, the summary line, the groups, and then the Changes window beside the narrower latest agent actions. In narrow windows the Changes window SHALL be above the latest agent actions.

#### Scenario: Wide window
- **WHEN** the user opens the home page of a project with groups in a window 1400 px wide
- **THEN** the groups are above the Changes window, and the latest agent actions are to its right and narrower

#### Scenario: Narrow window
- **WHEN** the same page is opened in a window 640 px wide
- **THEN** the latest agent actions are below the Changes window

## MODIFIED Requirements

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

### Requirement: Section progress
The change page SHALL show each task section with its own progress bar and completed/total count, marking finished sections as complete and the section that contains the current task as current.

#### Scenario: Change in its second section
- **WHEN** `add-login` has `1. Setup` at 3/3 and `2. Server` at 1/4 with task 2.2 unchecked
- **THEN** the change page shows `1. Setup` as complete with a full bar and `2. Server` as current with a 25% bar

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
