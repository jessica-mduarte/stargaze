# Spec Delta

## ADDED Requirements

### Requirement: One request at a time in a session
A dashboard session SHALL receive one request at a time, and only when it is ready and no typed message is waiting. While a session runs, the other requests SHALL stay queued for it, and SHALL NOT go to a connected terminal session. Requests that have not started SHALL stay queued when the session stops or ends.

#### Scenario: Request during a turn
- **WHEN** the agent is working on request 5 and the user sends request 6
- **THEN** request 6 stays queued, and the session receives it when the turn of request 5 ends

#### Scenario: Typed message goes first
- **WHEN** the agent is working, request 6 is queued, and the user sends a typed message
- **THEN** the session receives the typed message when the turn ends, and request 6 after that message's turn

#### Scenario: Session stops with requests waiting
- **WHEN** request 6 is queued behind a running turn and the user stops the session
- **THEN** request 6 stays queued, and a session started later receives it

#### Scenario: Agent refuses the session
- **WHEN** request 6 is queued, and the user starts a session that ends because the agent is not logged in
- **THEN** request 6 stays queued
