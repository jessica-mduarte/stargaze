# Spec Delta

## MODIFIED Requirements

### Requirement: Unfinished work needs explicit consent
The archive confirmation SHALL list the archive gate's conditions, each marked as met or saying what is missing: all tasks done, and the whole change approved. When the archive gate is enabled and a condition is not met, the confirm button SHALL be replaced by "Continue anyway" with an optional reason, which records the skip and then archives. When the gate is disabled, the conditions SHALL still be listed and "Archive" SHALL run directly.

#### Scenario: Incomplete tasks
- **WHEN** `add-login` has 8 of 10 tasks done and the user opens "Archive"
- **THEN** the confirmation says 2 tasks are not done and offers "Continue anyway" instead of "Archive"

#### Scenario: Not reviewed
- **WHEN** every task of `add-login` is done but its plan was never reviewed, and the user opens "Archive"
- **THEN** the confirmation says the plan is not approved and offers "Continue anyway"

#### Scenario: Everything met
- **WHEN** every task of `add-login` is done and the whole change is approved
- **THEN** both conditions show as met and "Archive" runs `openspec archive add-login --yes` with no further consent

#### Scenario: Gate turned off
- **WHEN** the archive gate is disabled for the project and `add-login` has open tasks
- **THEN** the confirmation still says how many tasks are not done, and "Archive" runs without Continue anyway and records no skip
