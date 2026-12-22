# Spec Delta

## MODIFIED Requirements

### Requirement: Change detail page
Each change SHALL have a page showing, from top to bottom, its name and actions, its phase and progress, its plan, its tasks grouped by section with checkbox states (including in-progress markers), and its delta specs by operation. The plan SHALL list the artifacts in schema order with status and dependencies, and SHALL link to each of the change's documents.

#### Scenario: Open a change
- **WHEN** the user clicks `add-login` in the list
- **THEN** the change page shows the plan with its artifacts and a link to each document, then the grouped tasks and the delta summary

#### Scenario: Blocked artifact
- **WHEN** the tasks artifact is blocked by design
- **THEN** the plan shows tasks as blocked and names design as the missing dependency

#### Scenario: Plan found without scrolling
- **WHEN** the user opens a change with 40 tasks and no unfinished request in a window 1400 px wide and 900 px high
- **THEN** the link to its proposal is visible without scrolling

#### Scenario: Open a document from its artifact
- **WHEN** the design artifact of `add-login` is done and the user clicks it in the plan
- **THEN** the document page of its `design.md` opens

#### Scenario: Several delta specs
- **WHEN** the specs artifact of `add-login` has two delta specs
- **THEN** the plan links to each of them under the specs artifact

#### Scenario: Files outside the artifacts
- **WHEN** the change folder has a `notes.md` that no artifact accounts for
- **THEN** the plan lists it under "Other files"

## ADDED Requirements

### Requirement: Change list beside the open change
In windows at least 1280 px wide, the page of an active change SHALL show the active changes in a list beside it, in the same order as on the home page, each with its name, phase and completed and total tasks. The open change SHALL be marked. Choosing another change SHALL open its page. In narrower windows, and on the page of an archived change, the list SHALL NOT be shown.

#### Scenario: Go to the next change
- **WHEN** the user is on the page of `add-login` in a window 1400 px wide and clicks `add-search` in the list
- **THEN** the page of `add-search` opens, and the list marks `add-search` as the open change

#### Scenario: List follows the files
- **WHEN** the agent ticks a task of `add-search` while the page of `add-login` is open
- **THEN** the task count of `add-search` in the list changes without a reload

#### Scenario: Narrow window
- **WHEN** the page of `add-login` is opened in a window 640 px wide
- **THEN** the list is not shown, and the page does not scroll horizontally

### Requirement: Sub-tasks grouped under their task
On the change page, the sub-tasks of a task SHALL be shown as a group under it, joined to it by a visible line, and the task SHALL show how many of the sub-tasks below it, at every depth, are done. The task and section counts elsewhere SHALL NOT change. A task without sub-tasks SHALL look as it did before.

#### Scenario: Task with sub-tasks
- **WHEN** task 2.3 has four sub-tasks nested under it in `tasks.md` and two are ticked
- **THEN** the four are shown as a group joined to 2.3, and 2.3 shows "2 of 4 sub-tasks"

#### Scenario: Sub-task of a sub-task
- **WHEN** 2.3 has one sub-task, 2.3.1, which has two sub-tasks of its own, and none is ticked
- **THEN** 2.3 shows "0 of 3 sub-tasks", 2.3.1 shows "0 of 2 sub-tasks", and each group is joined to its own task

#### Scenario: Current sub-task
- **WHEN** the current task is sub-task 2.3.2
- **THEN** 2.3.2 is highlighted inside the group of 2.3

#### Scenario: Read by a screen reader
- **WHEN** a screen reader reads the sub-tasks of 2.3
- **THEN** they are announced as a list inside the item of 2.3
