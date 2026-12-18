## MODIFIED Requirements

### Requirement: Clear message when no OpenSpec root exists
When no OpenSpec root is found at or above the folder, `stargaze` SHALL start the dashboard in setup mode for that folder: it prints the URL and a line saying the folder is not an OpenSpec project yet and that the dashboard can set it up. Starting in setup mode MUST NOT create any files.

#### Scenario: Plain folder
- **WHEN** the user runs `stargaze` in a folder with no `openspec/` folder at or above it
- **THEN** the dashboard starts in setup mode for that folder, the command prints the URL and that the folder can be set up from the dashboard, and the file system is unchanged

## ADDED Requirements

### Requirement: No setup mode in home folders and drive roots
When the folder has no OpenSpec root and is the user's home folder or the root of a drive, `stargaze` SHALL NOT start in setup mode. It SHALL exit with a non-zero code and a message explaining that the folder is not an OpenSpec project and that `openspec init` in the project folder sets one up.

#### Scenario: Home folder
- **WHEN** the user runs `stargaze` in their home folder, which has no `openspec/` folder
- **THEN** the command prints the explanation, exits non-zero, and leaves the file system unchanged
