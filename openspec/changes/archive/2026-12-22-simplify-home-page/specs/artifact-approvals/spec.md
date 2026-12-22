# Spec Delta

## MODIFIED Requirements

### Requirement: Review state is visible
The change page SHALL show a badge for a change with a pending request, a current approval, a stale approval, or a changes-requested decision, linking to the review view. The home page SHALL show a change's phase and no review badge.

#### Scenario: Awaiting review
- **WHEN** an agent is waiting for approval on `add-login`
- **THEN** its change page shows an "awaiting review" badge that links to the review view

#### Scenario: Approved and then edited
- **WHEN** `add-login` was approved and `proposal.md` was edited afterwards
- **THEN** its badge on the change page shows "changed since approval"
