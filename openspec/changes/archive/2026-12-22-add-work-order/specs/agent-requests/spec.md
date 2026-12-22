# Spec Delta

## MODIFIED Requirements

### Requirement: Queue stored as files
Each request SHALL be stored as one human-readable JSON file under `openspec/.stargaze/requests/`, written atomically. The file SHALL record the id, kind, change (if any), text, options, state, times and order. Request ids SHALL be increasing integers. Creating a request SHALL NOT require an agent to be running. Queued requests SHALL be delivered in the order of their `order` field when a session connects, and oldest first among requests with the same order.

#### Scenario: Request written
- **WHEN** the user sends a revise request for `add-login` with "Use SQLite"
- **THEN** a new JSON file containing kind `revise`, change `add-login` and the text appears under `openspec/.stargaze/requests/`

#### Scenario: Delivered on connect
- **WHEN** requests 3 and 4 are queued and the user connects a session
- **THEN** the session receives request 3 and then request 4, and both show as sent

#### Scenario: Moved request delivered first
- **WHEN** requests 3 and 4 are queued, the user moves request 4 to the top, and a session connects
- **THEN** the session receives request 4 and then request 3

#### Scenario: No requests used
- **WHEN** a project never creates a request
- **THEN** no `openspec/.stargaze/requests/` folder is created
