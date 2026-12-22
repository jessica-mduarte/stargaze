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

It SHALL be shown on the change page.

#### Scenario: Plan waiting for review
- **WHEN** `add-login` has every planning artifact and no approval
- **THEN** its next step says to review the plan and links to its documents

#### Scenario: Changes requested
- **WHEN** the latest review of `add-login` requested changes
- **THEN** its next step offers to revise the plan with the review comments
