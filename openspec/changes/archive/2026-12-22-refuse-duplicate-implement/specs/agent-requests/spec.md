# Spec Delta

## ADDED Requirements

### Requirement: One implement request per change
The dashboard SHALL refuse a new implement request for a change that already has one queued, taken by a waiting agent, or being worked on by a dashboard session. The refusal SHALL name the existing request and SHALL create nothing. A request that was sent to a terminal session SHALL NOT cause a refusal.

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

### Requirement: Replace a queued implement request
When the existing implement request has not started, the refusal SHALL offer "Cancel the queued request and send this one", which cancels the existing request and creates the new one in one step. A request that has started SHALL NOT be cancelled by this offer.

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

### Requirement: Cancel a taken request
The user SHALL be able to cancel a request that a waiting agent has taken. The dashboard SHALL say that cancelling does not stop that agent.

#### Scenario: Agent is gone
- **WHEN** implement request 6 for `add-login` is taken, its agent was closed, and the user cancels request 6
- **THEN** request 6 shows as cancelled, and a new implement request for `add-login` can be created
