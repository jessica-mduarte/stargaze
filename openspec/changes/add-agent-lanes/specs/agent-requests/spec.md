# Spec Delta

## MODIFIED Requirements

### Requirement: Live request list
The dashboard SHALL show each request with its kind, change, text, state, times and, for a queued request, its waiting reason. The list SHALL update in the open dashboard within a few seconds of any request file changing. A change page SHALL show that change's requests. The home page SHALL show requests that are not finished, plus the most recent finished ones.

#### Scenario: Request delivered on connect
- **WHEN** request 3 is queued and the user connects a session while the dashboard is open
- **THEN** request 3 shows as sent within a few seconds, without reloading the page

#### Scenario: Waiting reason shown
- **WHEN** request 7 is queued because explore request 6 about `add-login` is running and request 7 is a revise request for `add-login`
- **THEN** request 7 shows its waiting reason naming request 6 and the `add-login` change folder, within a few seconds
