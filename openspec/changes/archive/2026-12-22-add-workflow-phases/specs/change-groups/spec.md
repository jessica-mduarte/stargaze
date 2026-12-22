# Spec Delta

## MODIFIED Requirements

### Requirement: Group progress
For each group the dashboard SHALL show the number of members that are done (ready to archive or archived) out of all members, and the combined completed/total task count of members that have tasks. Planned members SHALL count as not done.

#### Scenario: Mixed members
- **WHEN** group `v1` has an archived member with 10/10 tasks, an active member with 2/8 tasks, and one planned member
- **THEN** the group shows 1 of 3 changes done and 12/18 tasks complete

### Requirement: Current change in a group
The dashboard SHALL mark as current the first member, in the order listed, that is neither ready to archive nor archived. The order SHALL be shown but SHALL NOT be enforced.

#### Scenario: Next change
- **WHEN** group `v1` lists `add-a` (archived), `add-b` (applying), and `add-c` (planned)
- **THEN** `add-b` is marked as the current change of `v1`

### Requirement: Group page
Each group SHALL have a page showing its title, description, progress, and members in order, each with its state (planned, archived, or its phase when active), task progress, current section when active, and a link to its change page when it exists.

#### Scenario: Open a group
- **WHEN** the user clicks "Stargaze v1" on the home page
- **THEN** the group page lists its members in file order with state, task progress, and links
