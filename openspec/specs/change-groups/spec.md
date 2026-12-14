# change-groups Specification

## Purpose

Lets a project group related OpenSpec changes into a milestone or roadmap, and shows the group's combined progress and order across active, archived, and not-yet-created changes.

## Requirements

### Requirement: Optional groups file
Groups SHALL be defined in an optional `openspec/.stargaze/groups.yaml` file listing, for each group, an id, a title, an optional description, and an ordered list of change names. When the file does not exist, the dashboard SHALL show no groups and behave exactly as without this feature. Stargaze SHALL NOT write this file.

#### Scenario: No groups file
- **WHEN** the project has no `openspec/.stargaze/groups.yaml`
- **THEN** the home page shows no groups section and no change shows a group tag

#### Scenario: One group defined
- **WHEN** the file defines group `v1` titled "Stargaze v1" with changes `add-login` and `add-search`
- **THEN** the home page lists "Stargaze v1" with those two changes as members

### Requirement: Member resolution
Each change name in a group SHALL be matched first to an active change with that name, then to an archived change whose name (without its date prefix) matches, and otherwise SHALL be shown as a planned change that does not exist yet.

#### Scenario: Archived member
- **WHEN** group `v1` lists `add-signup` and only `changes/archive/2026-11-02-add-signup/` exists
- **THEN** `add-signup` is shown as an archived member of `v1`

#### Scenario: Planned member
- **WHEN** group `v1` lists `add-search` and no change with that name exists
- **THEN** `add-search` is shown as planned, with no tasks and no link

### Requirement: Group progress
For each group the dashboard SHALL show the number of members that are done (complete or archived) out of all members, and the combined completed/total task count of members that have tasks. Planned members SHALL count as not done.

#### Scenario: Mixed members
- **WHEN** group `v1` has an archived member with 10/10 tasks, an active member with 2/8 tasks, and one planned member
- **THEN** the group shows 1 of 3 changes done and 12/18 tasks complete

### Requirement: Current change in a group
The dashboard SHALL mark as current the first member, in the order listed, that is neither complete nor archived. The order SHALL be shown but SHALL NOT be enforced.

#### Scenario: Next change
- **WHEN** group `v1` lists `add-a` (archived), `add-b` (in progress), and `add-c` (planned)
- **THEN** `add-b` is marked as the current change of `v1`

### Requirement: Group page
Each group SHALL have a page showing its title, description, progress, and members in order, each with its state (planned, planning, ready, in progress, complete, or archived), task progress, current section when active, and a link to its change page when it exists.

#### Scenario: Open a group
- **WHEN** the user clicks "Stargaze v1" on the home page
- **THEN** the group page lists its members in file order with state, task progress, and links

### Requirement: Group tags on changes
Every change row on the home page and every change page SHALL show a tag for each group the change belongs to, linking to that group's page. A change MAY belong to several groups.

#### Scenario: Change in a group
- **WHEN** `add-login` is a member of group `v1`
- **THEN** its home row and change page show a `v1` tag linking to the group page

### Requirement: Tolerate an invalid groups file
An unreadable or invalid groups file, a group without an id or title, or a duplicate group id SHALL produce a warning shown in the dashboard; valid groups SHALL still be shown and the rest of the dashboard SHALL be unaffected. Unknown keys SHALL be ignored.

#### Scenario: Broken YAML
- **WHEN** `groups.yaml` is not valid YAML
- **THEN** the home page shows a warning about the groups file and no groups, and every other part of the dashboard works

### Requirement: Live group updates
Changes to the groups file, and to any member change, SHALL update group progress on open dashboard pages without a manual reload.

#### Scenario: Group edited
- **WHEN** a new change name is added to group `v1` in `groups.yaml` while the dashboard is open
- **THEN** the group shows the extra member within about one second

#### Scenario: Member archived
- **WHEN** a member of `v1` is archived with `openspec archive`
- **THEN** the group shows that member as archived and counts it as done
