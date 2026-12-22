# Spec Delta

## MODIFIED Requirements

### Requirement: Phase track
The change page SHALL show a phase track: one mark per phase in workflow order, phases before the current one marked as passed, the current one marked, with every phase labelled and the current label emphasized. The track SHALL carry an accessible name with the current phase.

#### Scenario: Track on the change page
- **WHEN** the user opens the change page of `add-login` in phase Applying
- **THEN** the track shows Planning, In review and Approved as passed, Applying as current, and Ready to archive as not reached

#### Scenario: Track without color
- **WHEN** the dashboard is viewed in grayscale
- **THEN** passed, current and later phases can still be told apart by shape and label

### Requirement: Gate skips are recorded
Each Continue anyway SHALL be recorded in the change's `.stargaze/gates/` folder with the gate, the time, what was missing and the reason if given. A change with at least one recorded skip SHALL show a "gate skipped" mark next to its phase on its change page.

#### Scenario: Mark after a skip
- **WHEN** the implement gate of `add-login` was skipped once
- **THEN** its change page shows "gate skipped" next to its phase

#### Scenario: Record travels with the change
- **WHEN** `add-login` is archived after a skip
- **THEN** the skip record is kept in the archived change's folder
