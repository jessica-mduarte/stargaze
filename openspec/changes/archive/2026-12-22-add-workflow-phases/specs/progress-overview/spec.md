# Spec Delta

## MODIFIED Requirements

### Requirement: Project summary
The home page SHALL show the project name and a one-line summary: the number of active changes, overall task completion across active changes, the number of main specs and requirements, and the number of archived changes. Counts of active changes by phase SHALL be shown in the heading of each phase block of the change list.

#### Scenario: Open the home page
- **WHEN** the project has 3 active changes (1 planning, 2 applying) with 5 of 16 tasks done, and 5 archived changes
- **THEN** the summary line reads "3 active changes · 5 of 16 tasks done (31%) · … · 5 archived", the "Applying" block heading shows 2 and the "Planning" block heading shows 1

#### Scenario: No tasks yet
- **WHEN** the active changes have no tasks
- **THEN** the summary line says "no tasks yet" instead of a percentage

### Requirement: Active change list
The home page SHALL list active changes in one block per phase, in workflow order (Planning, In review, Approved, Applying, Ready to archive), leaving out empty blocks. Each block SHALL have a heading with the phase and its count, one plain sentence explaining the phase, and a table with the columns Change, Now working on, Tasks, Impact on specs and Documents. Within a block, changes SHALL be listed most recently modified first.

#### Scenario: Change in progress
- **WHEN** `add-login` has 4 of 10 tasks complete, all four artifacts done, and its current task in `2. Server`
- **THEN** its row is in the "Applying" block and shows "2. Server", "4/10", a 40% progress bar and "4 of 4 written"

#### Scenario: Block order
- **WHEN** the project has one change in each phase
- **THEN** the blocks appear as Planning, In review, Approved, Applying, Ready to archive

### Requirement: Change row contents
Each row of the home page change list SHALL show the change name linking to its page, its review badge and group tags, its compact phase track, the current section, a task progress bar with completed/total, its spec impact, and how many of its artifacts are written, naming any blocked artifact as waiting.

#### Scenario: Blocked artifact
- **WHEN** `add-search` has proposal and specs done, design ready and tasks blocked
- **THEN** its row shows "2 of 4 written" and "Waiting: tasks"

### Requirement: Filter changes by name
The home and history pages SHALL filter changes by name text. On the home page the phase blocks take the place of a phase filter.

#### Scenario: Filter by name
- **WHEN** the user types "exp" in the home page name filter
- **THEN** only changes whose names contain "exp" are listed, still grouped by phase

#### Scenario: Nothing matches
- **WHEN** no active change name contains the filter text
- **THEN** the page says no changes match the filter
