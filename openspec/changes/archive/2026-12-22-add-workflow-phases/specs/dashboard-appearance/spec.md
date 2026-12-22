# Spec Delta

## MODIFIED Requirements

### Requirement: Consistent state presentation
Each state the dashboard shows (change phase, group member state, artifact status, delta operation, review state, log entry label) SHALL be presented with the same color, icon, and text label on every page, and SHALL never be conveyed by color alone.

#### Scenario: Same state on two pages
- **WHEN** the change `add-login` is in phase Applying
- **THEN** its phase badge has the same color, icon, and label on the home page and on its change page

#### Scenario: Without color
- **WHEN** the dashboard is viewed in grayscale
- **THEN** every state can still be told apart by its icon and label

### Requirement: Persistent navigation
Every page SHALL show navigation to the home page, specs, history, logs, and the project page, with the current section marked.

#### Scenario: On the specs page
- **WHEN** the user opens the specs page
- **THEN** the navigation is visible and marks Specs as the current section

#### Scenario: On the project page
- **WHEN** the user opens the project page
- **THEN** the navigation marks Project as the current section
