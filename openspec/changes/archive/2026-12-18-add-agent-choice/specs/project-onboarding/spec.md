## MODIFIED Requirements

### Requirement: Set up OpenSpec from the dashboard
In setup mode, the dashboard SHALL show the folder's full path, the agent choice, and an offer to set up OpenSpec there with the user's own `openspec` CLI for the chosen agent. It SHALL run `openspec init` only after the user confirms. While it runs, the page SHALL say so, and when it ends the page SHALL show the outcome. When it succeeds, the dashboard SHALL switch to the project without a restart and open the onboarding questionnaire.

#### Scenario: Set up a folder
- **WHEN** the user opens the dashboard for `C:\work\shop`, which has no `openspec/` folder, and confirms "Set up OpenSpec here"
- **THEN** `openspec init` runs in `C:\work\shop`, and the dashboard shows the project with the onboarding questionnaire open

#### Scenario: Set up for the chosen agent
- **WHEN** the user chooses Cursor on the setup page and confirms
- **THEN** `openspec init --tools cursor --scope project` runs, and the OpenSpec skills are created where Cursor reads them

#### Scenario: Not confirmed
- **WHEN** the user opens the setup page and leaves without confirming
- **THEN** no file is created in the folder

#### Scenario: OpenSpec CLI missing
- **WHEN** the `openspec` CLI is not installed
- **THEN** the setup page explains how to install it, and the confirm button is not offered

#### Scenario: Setup fails
- **WHEN** `openspec init` exits with an error
- **THEN** the setup page shows its message and stays in setup mode
