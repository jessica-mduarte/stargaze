# dashboard-launch Specification

## Purpose

Lets a user open a live dashboard for any OpenSpec project with a single command, with no configuration, while keeping the server private to the local machine.

## Requirements

### Requirement: Start dashboard with one command
Running `stargaze` (or `stargaze <path>`) SHALL locate the nearest OpenSpec root by walking up from the current directory or the given path, start the dashboard server for that root, print its URL, and open it in the default browser.

#### Scenario: Run inside an OpenSpec project
- **WHEN** the user runs `stargaze` in a subfolder of a project that has an `openspec/` folder in a parent directory
- **THEN** the dashboard starts for that project, the URL is printed, and the browser opens it

#### Scenario: Explicit project path
- **WHEN** the user runs `stargaze C:\work\my-app` from another directory
- **THEN** the dashboard starts for the OpenSpec root found at or above `C:\work\my-app`

#### Scenario: Suppress browser
- **WHEN** the user runs `stargaze --no-open`
- **THEN** the server starts and prints the URL without opening a browser

### Requirement: Clear message when no OpenSpec root exists
When no OpenSpec root is found at or above the folder, `stargaze` SHALL start the dashboard in setup mode for that folder: it prints the URL and a line saying the folder is not an OpenSpec project yet and that the dashboard can set it up. Starting in setup mode MUST NOT create any files.

#### Scenario: Plain folder
- **WHEN** the user runs `stargaze` in a folder with no `openspec/` folder at or above it
- **THEN** the dashboard starts in setup mode for that folder, the command prints the URL and that the folder can be set up from the dashboard, and the file system is unchanged

### Requirement: Unsupported store-backed projects are reported
When the project's `openspec/config.yaml` declares a `store`, `stargaze` SHALL still start but SHALL show a notice in the terminal and the dashboard that store-backed changes are not shown in this version.

#### Scenario: Project points at a store
- **WHEN** `openspec/config.yaml` contains `store: team-plans`
- **THEN** the dashboard displays a notice that store-backed projects are not yet supported, along with any local changes it can read

### Requirement: Automatic port selection
The server SHALL listen on a default port and, when that port is in use by another program, SHALL try the next ports until a free one is found. `--port <n>` SHALL request a specific port and fail with a clear message if it is taken.

#### Scenario: Default port busy
- **WHEN** another program already listens on the default port
- **THEN** Stargaze starts on the next free port and prints that URL

#### Scenario: Requested port busy
- **WHEN** the user runs `stargaze --port 8080` and port 8080 is taken
- **THEN** the command exits non-zero with a message naming the busy port

### Requirement: Reuse a running dashboard
When a Stargaze dashboard is already running for the same OpenSpec root, running `stargaze` again SHALL open the existing dashboard URL instead of starting a second server.

#### Scenario: Second launch
- **WHEN** a dashboard is running for project A and the user runs `stargaze` again in project A
- **THEN** no new server starts and the browser opens the running dashboard's URL

#### Scenario: Stale record after crash
- **WHEN** the record of a previous dashboard exists but that process is no longer running
- **THEN** `stargaze` starts a new server normally

### Requirement: Local-only access
The server SHALL bind only to the loopback interface and SHALL reject state-changing requests that do not come from the dashboard page itself (missing or foreign `Origin`, or missing the per-session token issued to the page).

#### Scenario: Network access attempt
- **WHEN** another machine on the network tries to connect to the dashboard port
- **THEN** the connection is not accepted because the server listens on loopback only

#### Scenario: Cross-site request
- **WHEN** a web page from another origin sends a POST to any dashboard endpoint
- **THEN** the request is rejected with status 403 and nothing is written

### Requirement: Clean shutdown
Pressing Ctrl+C SHALL stop the server, stop file watching, and remove the running-dashboard record.

#### Scenario: Stop with Ctrl+C
- **WHEN** the user presses Ctrl+C in the terminal running the dashboard
- **THEN** the process exits and a later `stargaze` starts a fresh server

### Requirement: No setup mode in home folders and drive roots
When the folder has no OpenSpec root and is the user's home folder or the root of a drive, `stargaze` SHALL NOT start in setup mode. It SHALL exit with a non-zero code and a message explaining that the folder is not an OpenSpec project and that `openspec init` in the project folder sets one up.

#### Scenario: Home folder
- **WHEN** the user runs `stargaze` in their home folder, which has no `openspec/` folder
- **THEN** the command prints the explanation, exits non-zero, and leaves the file system unchanged
