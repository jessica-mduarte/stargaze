# Spec Delta

## ADDED Requirements

### Requirement: Decide from the change page
While a change is In review, its change page SHALL let the user approve the whole change or request changes, with an optional message, next to the links to its documents. The decision SHALL follow the same rules and be recorded in the same way as a whole-change decision made on a document page. Comments already waiting for that decision SHALL be listed and included.

#### Scenario: Approve from the change page
- **WHEN** `add-login` is In review and the user clicks "Approve" on its change page
- **THEN** a whole-change approval is recorded, and the page shows the phase Approved with Implement recommended

#### Scenario: Request changes without a reason
- **WHEN** the user clicks "Request changes" on the change page with no message and no waiting comment
- **THEN** the page asks for a message or a comment and records nothing

#### Scenario: Comments made on a document
- **WHEN** the user commented on `design.md` for the whole change, returns to the change page and clicks "Request changes"
- **THEN** the comment was listed there, and it is part of the recorded decision

#### Scenario: Not in review
- **WHEN** `add-login` is in phase Planning, Approved, Applying or Ready to archive
- **THEN** its change page shows no approval buttons, and its review badge still links to the review view
