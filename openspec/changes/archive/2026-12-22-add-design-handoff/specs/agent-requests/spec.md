# Spec Delta

## MODIFIED Requirements

### Requirement: Request states
A request SHALL be in one of these states:
- `queued`: waiting for a dashboard session, a connected session or `wait`
- `sent`: started by the dashboard session, or delivered into a session's inbox
- `taken`: printed by `stargaze request wait`
- `paused`: needs the user
- `done`: finished through `wait --done`, or its last turn in a lane ended with no task left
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
- **WHEN** request 5, which asks a question, was sent to the dashboard session and the agent finishes that turn
- **THEN** request 5 shows as done

#### Scenario: Queued between two parts
- **WHEN** the first part of delegated request 6 is finished and another part is left
- **THEN** request 6 shows as queued until that part starts

#### Scenario: Cancel between two parts
- **WHEN** the first part of delegated request 6 is finished, the second one waits for its lane, and the user cancels request 6
- **THEN** request 6 shows as cancelled, no other part is sent, and the finished tasks stay ticked

#### Scenario: Paused with tasks left
- **WHEN** implement request 5 was sent to the dashboard session and the agent finishes that turn with a task left
- **THEN** request 5 shows as paused

### Requirement: Replace a queued implement request
When the existing implement request has not started, is paused, or is a delegated one with no part running, the refusal SHALL offer "Cancel the queued request and send this one", which cancels the existing request and creates the new one in one step. A request that is being worked on SHALL NOT be cancelled by this offer.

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

#### Scenario: Paused request
- **WHEN** implement request 6 is paused with tasks left, and the user replaces it with a new implement request that has another model
- **THEN** request 6 shows as cancelled, and the new request covers the tasks still unfinished
