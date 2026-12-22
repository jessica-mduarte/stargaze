# Spec Delta

## MODIFIED Requirements

### Requirement: Persistent navigation
Every page SHALL show navigation to the home page, specs, history, logs, and the project page, with the current section marked. In wide windows the sections SHALL be in a sidebar that stays in view while the page scrolls. In windows narrower than 1024 px they SHALL be in a menu opened from the top bar.

#### Scenario: On the specs page
- **WHEN** the user opens the specs page
- **THEN** the navigation is visible and marks Specs as the current section

#### Scenario: On the project page
- **WHEN** the user opens the project page
- **THEN** the navigation marks Project as the current section

#### Scenario: Narrow window
- **WHEN** the window is 640 px wide and the user opens the menu and chooses History
- **THEN** the history page opens and the menu closes

### Requirement: Location breadcrumbs
Change pages and document pages SHALL show a breadcrumb trail (Home › change › document, or History › change › document when archived) in which each earlier level links back to its page.

#### Scenario: Back from a document
- **WHEN** the user is reading `design.md` of `add-login` and clicks `add-login` in the breadcrumb
- **THEN** the change page of `add-login` opens
