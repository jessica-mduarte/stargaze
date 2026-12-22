# Spec Delta

## ADDED Requirements

### Requirement: Waiting reason of a delegated request
A queued delegated request that conflicts with no other SHALL say that the lane of its next part is busy, stopped or no longer defined, naming the lane, or that a waiting agent is serving the queue. For a stopped lane, it SHALL offer to start that lane's session.

#### Scenario: Delegated lane busy
- **WHEN** the next part of request 6 belongs to lane 2, which is working on request 5, while lane 1 is ready
- **THEN** request 6 says it waits for lane 2, and names request 5

#### Scenario: Delegated lane stopped
- **WHEN** the next part of request 6 belongs to lane 2, whose session is stopped, while lane 1 is ready
- **THEN** request 6 says lane 2 is not running and offers to start its session

#### Scenario: Delegated lane gone
- **WHEN** the next part of request 6 belongs to a lane that was deleted from `lanes.yaml` by hand
- **THEN** request 6 says the lane no longer exists, and can be cancelled

#### Scenario: Waiting agent
- **WHEN** delegated request 6 is queued while `stargaze request wait` is running
- **THEN** request 6 says a waiting agent is serving the queue

### Requirement: One agent per request
A request SHALL reach only one agent. For a delegated request, this SHALL hold for each of its parts.

#### Scenario: Part sent once
- **WHEN** two lanes are ready and a part of a delegated request belongs to lane 2
- **THEN** only lane 2 receives it, once

## MODIFIED Requirements

### Requirement: Request states
A request SHALL be in one of these states:
- `queued`: waiting for a dashboard session, a connected session or `wait`
- `sent`: started by the dashboard session, or delivered into a session's inbox
- `taken`: printed by `stargaze request wait`
- `paused`: needs the user
- `done`: finished through `wait --done`, or its last turn in the dashboard session finished
- `cancelled`

The user SHALL be able to cancel a queued or paused request, and to resend a queued one unless the agent is busy.

#### Scenario: Cancel before it is delivered
- **WHEN** the user cancels queued request 4
- **THEN** request 4 shows as cancelled and no agent receives it

#### Scenario: Cancel while the agent works on another request
- **WHEN** the dashboard session is working on request 3 and the user cancels queued request 4
- **THEN** request 4 shows as cancelled, the session never receives it, and request 3 continues

#### Scenario: Two waiting agents
- **WHEN** two `stargaze request wait` commands are running and one request is queued
- **THEN** exactly one of them receives it and the other keeps waiting

#### Scenario: Done when the dashboard session finishes the turn
- **WHEN** request 5 was sent to the dashboard session and the agent finishes that turn
- **THEN** request 5 shows as done

#### Scenario: Queued between two parts
- **WHEN** the first part of delegated request 6 is finished and another part is left
- **THEN** request 6 shows as queued until that part starts

#### Scenario: Cancel between two parts
- **WHEN** the first part of delegated request 6 is finished, the second one waits for its lane, and the user cancels request 6
- **THEN** request 6 shows as cancelled, no other part is sent, and the finished tasks stay ticked

### Requirement: Wait fallback for agents without an inbox
`stargaze request wait [--done <id>] [--timeout <duration>]` SHALL first mark the given taken request done, then take the oldest queued request that is not delegated and print it, or block until one is queued. Without `--timeout` it SHALL wait indefinitely. It SHALL NOT require the dashboard server to be running. While a `wait` process is running for the project, the server SHALL leave new requests queued for it instead of delivering them to an inbox.

#### Scenario: Request already queued
- **WHEN** request 3 (implement `add-login`) is queued and the agent runs `stargaze request wait`
- **THEN** request 3 becomes `taken`, the command prints it and exits with code 0

#### Scenario: Finish one, get the next
- **WHEN** the agent runs `stargaze request wait --done 3` while request 4 is queued
- **THEN** request 3 becomes `done`, request 4 becomes `taken` and is printed

#### Scenario: Nothing before the timeout
- **WHEN** the agent runs `stargaze request wait --timeout 9m` and nothing is queued for 9 minutes
- **THEN** the command prints a single line saying no request arrived and exits with code 2

#### Scenario: Unknown request id
- **WHEN** the agent runs `stargaze request wait --done 99` and request 99 does not exist or is not taken
- **THEN** the command prints that request 99 is not taken, records nothing, and exits with code 1

#### Scenario: Delegated request in the queue
- **WHEN** delegated request 3 and explore request 4 are queued and an agent runs `stargaze request wait`
- **THEN** the command takes and prints request 4, and request 3 stays queued

### Requirement: One implement request per change
The dashboard SHALL refuse a new implement request for a change that already has one queued, paused, taken by a waiting agent, or being worked on by a dashboard session. The refusal SHALL name the existing request and SHALL create nothing. A request that was sent to a terminal session SHALL NOT cause a refusal.

#### Scenario: Duplicate refused
- **WHEN** implement request 6 for `add-login` is queued and the user sends another implement request for `add-login`
- **THEN** no request is created, and the dashboard names request 6

#### Scenario: Another change
- **WHEN** implement request 6 for `add-login` is queued and the user sends an implement request for `add-search`
- **THEN** the new request is created

#### Scenario: Already sent to a terminal session
- **WHEN** implement request 6 for `add-login` was sent to a connected terminal session and the user sends another one
- **THEN** the new request is created

#### Scenario: Refused before the plan approval gate
- **WHEN** the plan of `add-login` is not approved, implement request 6 for it is queued, and the user sends another one
- **THEN** the dashboard names request 6, and no "Continue anyway" is recorded

#### Scenario: Paused delegation
- **WHEN** delegated implement request 6 for `add-login` is paused and the user sends another implement request for `add-login`
- **THEN** no request is created, and the dashboard names request 6

### Requirement: Replace a queued implement request
When the existing implement request has not started, or is a delegated one with no part running, the refusal SHALL offer "Cancel the queued request and send this one", which cancels the existing request and creates the new one in one step. A request that is being worked on SHALL NOT be cancelled by this offer.

#### Scenario: Replace
- **WHEN** the user chooses "Cancel the queued request and send this one" for queued request 6
- **THEN** request 6 shows as cancelled, and the new implement request is created

#### Scenario: Running request
- **WHEN** the agent is working on implement request 6 and the user sends another one for the same change
- **THEN** the refusal names request 6 and offers no replacement

#### Scenario: Started in between
- **WHEN** request 6 starts after the refusal is shown, and the user then chooses to replace it
- **THEN** request 6 continues, nothing is created, and the refusal is shown again without the offer

#### Scenario: New request stopped by the gate
- **WHEN** the user chooses to replace request 6 and the plan approval gate stops the new request
- **THEN** request 6 stays queued

#### Scenario: New assignment for the rest
- **WHEN** delegated request 6 is paused after its first part, and the user replaces it with a new delegation
- **THEN** request 6 shows as cancelled, and the new request covers only the tasks still unfinished
