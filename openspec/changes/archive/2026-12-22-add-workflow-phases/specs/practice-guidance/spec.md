# Spec Delta

## MODIFIED Requirements

### Requirement: Next step for each change
Each active change SHALL show its next step in the OpenSpec cycle, following from its phase, with the button that does it:

| Phase | Next step |
|---|---|
| Planning, artifacts missing | finish the plan |
| Planning, changes requested | revise with the review comments |
| In review | review the plan |
| Approved or Applying | implement |
| Ready to archive | verify, then archive |

It SHALL be shown on the change page and in the home row.

#### Scenario: Plan waiting for review
- **WHEN** `add-login` has every planning artifact and no approval
- **THEN** its next step says to review the plan and links to its documents

#### Scenario: Changes requested
- **WHEN** the latest review of `add-login` requested changes
- **THEN** its next step offers to revise the plan with the review comments

## ADDED Requirements

### Requirement: Primary action follows the phase
On the change page, the action of the change's next step SHALL be the primary button of the Actions bar. The other actions SHALL stay available as secondary buttons.

#### Scenario: Approved change
- **WHEN** the user opens the change page of `add-login` in phase Approved
- **THEN** Implement is the primary button of the Actions bar, and Revise plan, Verify, Other and Archive are secondary

#### Scenario: Ready to archive
- **WHEN** the user opens the change page of `add-login` in phase Ready to archive
- **THEN** Archive is the primary button, and Implement is still available as a secondary button
