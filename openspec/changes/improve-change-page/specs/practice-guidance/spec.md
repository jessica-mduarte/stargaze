# Spec Delta

## MODIFIED Requirements

### Requirement: Primary action follows the phase
On the change page, the action of the change's next step SHALL be the primary button and SHALL carry a "Recommended" badge. At most one action SHALL be recommended. The other actions SHALL stay available under "More actions", except that Verify SHALL be shown beside Archive when the change is Ready to archive.

#### Scenario: Approved change
- **WHEN** the user opens the change page of `add-login` in phase Approved
- **THEN** Implement is the primary button with the "Recommended" badge, and "More actions" holds Revise plan, Verify, Other and Archive

#### Scenario: Ready to archive
- **WHEN** the user opens the change page of `add-login` in phase Ready to archive
- **THEN** Archive is the primary button with the "Recommended" badge, Verify is beside it, and "More actions" holds Revise plan, Implement and Other

#### Scenario: Plan waiting for review
- **WHEN** the user opens the change page of `add-login` in phase In review
- **THEN** "Review the plan" is the primary button with the "Recommended" badge and opens the plan's first document, and "More actions" holds Revise plan, Implement, Verify, Other and Archive

#### Scenario: Plan not finished
- **WHEN** `add-login` is in phase Planning without its tasks artifact, and the user clicks the recommended button
- **THEN** the revise form opens with the text asking for the missing artifact filled in, and nothing is sent until the user sends the form

#### Scenario: Another action
- **WHEN** the user opens "More actions" on a change in phase In review and chooses Implement
- **THEN** the implement gate notice is shown, as it is today

## ADDED Requirements

### Requirement: No recommendation while a request is open
While a change has a request that is queued, paused or being worked on, its change page SHALL recommend no action and SHALL say that the request comes first. Every action SHALL stay available.

#### Scenario: Implement is running
- **WHEN** the implement request #12 of `add-login` is being worked on
- **THEN** no button has the "Recommended" badge, and the page says that request #12 is in progress

#### Scenario: Implement is paused
- **WHEN** the implement request #12 of `add-login` is paused
- **THEN** no button has the "Recommended" badge, the page says that request #12 is paused, and the request offers Continue as it does today

#### Scenario: Request sent to a terminal session
- **WHEN** the last request of `add-login` was sent to a connected terminal session, which never reports that it finished
- **THEN** the page still recommends the next step of its phase

#### Scenario: Request finished
- **WHEN** request #12 finishes and no other request of `add-login` is open
- **THEN** the page recommends the next step of its phase again without a reload
