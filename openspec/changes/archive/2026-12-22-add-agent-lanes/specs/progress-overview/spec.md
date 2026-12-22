# Spec Delta

## ADDED Requirements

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

## MODIFIED Requirements

### Requirement: Home layout
The home page SHALL show, from top to bottom, the page title with New change, Ask and Validate, the summary line, the groups, and then the Changes window beside a narrower column with Notices above the latest agent actions. In narrow windows the order SHALL be Notices, the Changes window, the latest agent actions.

#### Scenario: Wide window
- **WHEN** the user opens the home page of a project with groups in a window 1400 px wide
- **THEN** the groups are above the Changes window, and Notices and the latest agent actions are to its right and narrower

#### Scenario: Narrow window
- **WHEN** the same page is opened in a window 640 px wide
- **THEN** Notices is above the Changes window, and the latest agent actions are below it
