# Spec Delta

## ADDED Requirements

### Requirement: New change popup
"New change" on the home page SHALL open the new change form in a popup over the dimmed page, with the required fields before the optional ones. The hints of the required fields SHALL stay visible while the user types; those of the optional fields SHALL be placeholder text inside the box. While it is open, keyboard focus SHALL stay inside it, and the page behind it SHALL NOT be usable. Escape, Cancel and the close button SHALL close it without sending, and focus SHALL return to "New change".

#### Scenario: Open the popup
- **WHEN** the user clicks "New change" on the home page
- **THEN** a popup titled "New change" opens over the dimmed page with Problem focused, and the page content behind it does not move

#### Scenario: Close with the keyboard
- **WHEN** the user presses Escape in the popup
- **THEN** it closes, nothing is sent, and focus is on "New change" again

#### Scenario: Click outside
- **WHEN** the user clicks the dimmed page beside the popup
- **THEN** the popup stays open with the text as it was

#### Scenario: Narrow screen
- **WHEN** the popup is open on a screen 400 pixels wide
- **THEN** all four fields are stacked, and every field and button can be reached by scrolling inside the popup

### Requirement: New change confirmation
After a new change is sent, the popup SHALL close and the home page SHALL confirm the request with its number and whether it was sent or queued. When sending fails, the popup SHALL stay open with the error and everything the user typed.

#### Scenario: Sent
- **WHEN** the user fills in Problem and Scope and sends the new change while a session runs
- **THEN** the popup closes and the home page shows "Request #12 sent to the agent."

#### Scenario: Queued
- **WHEN** the user sends a new change while no agent is connected
- **THEN** the popup closes and the home page shows "Request #12 queued."

#### Scenario: Sending fails
- **WHEN** the dashboard server cannot create the request
- **THEN** the popup stays open with the error, and every field keeps its text

### Requirement: Unsent new change kept
Text typed in the new change popup SHALL be kept in the browser tab until it is sent, including after closing the popup or reloading the page, and SHALL be cleared once it is sent.

#### Scenario: Reopen after closing
- **WHEN** the user types a problem, closes the popup and clicks "New change" again
- **THEN** the problem is still filled in

#### Scenario: After sending
- **WHEN** the user has sent a new change and clicks "New change" again
- **THEN** every field is empty
