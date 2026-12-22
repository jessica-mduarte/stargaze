# agent-requests Specification

## Purpose

Let the user ask the agent for OpenSpec work from the dashboard: requests are queued, delivered to the dashboard session or a connected Claude Code session, and tracked until the agent finishes them, with new content always written by the agent and never by Stargaze.

## Requirements

### Requirement: Request kinds
The dashboard SHALL let the user create requests of these kinds:
- propose: a new change, from the structured form
- explore: a question, optionally about a change
- revise: a plan, with a message
- implement: all tasks or up to a chosen section
- verify
- other: free text about a change or the project
- onboard: the onboarding answers

Propose and explore SHALL be on the home page, onboard on the questionnaire, project-level other on health fixes, and the rest on an active change's page.

#### Scenario: Propose from the home page
- **WHEN** the user opens "New change" on the home page, fills in the form and sends it
- **THEN** a propose request is created and shown in the request list

#### Scenario: Implement up to a section
- **WHEN** the user chooses "Implement" on `add-login`, selects "up to 2. Server" and sends it
- **THEN** an implement request for `add-login` limited to section `2. Server` is created

#### Scenario: Empty request
- **WHEN** the user sends an explore, revise or other request with no text
- **THEN** the dashboard asks for the text and creates nothing

#### Scenario: Other about the project
- **WHEN** the user presses the fix button of the health problem "spec `agent-session` has no purpose"
- **THEN** an other request with no change is created, asking the agent to write that spec's purpose

### Requirement: Connecting a Claude Code session
`stargaze connect`, run inside a Claude Code session, SHALL record that session's inbox address and token for the current OpenSpec project in a file under the user's home `.stargaze/` folder, never inside the project. It SHALL then send a short test message to that session and print one line. When the session's inbox variables are missing, `connect` SHALL say so, record nothing, and point to `stargaze request wait`.

#### Scenario: Connect from the session
- **WHEN** the user types `! stargaze connect` in a Claude Code session opened in the project
- **THEN** the connection is recorded, the session shows the test message, and the dashboard shows the agent as connected within a few seconds

#### Scenario: No inbox available
- **WHEN** `stargaze connect` runs where `CLAUDE_CODE_MESSAGING_SOCKET` is not set
- **THEN** it prints that this session cannot receive messages, suggests `stargaze request wait`, writes no file and exits with code 1

### Requirement: One connected session per project
A new `stargaze connect` for the same project SHALL replace the previous connection. `stargaze disconnect` SHALL remove it.

#### Scenario: Reconnect from a fresh session
- **WHEN** a session is connected and the user runs `connect` in a new session for the same project
- **THEN** later requests go to the new session only

#### Scenario: Disconnect
- **WHEN** the user runs `stargaze disconnect`
- **THEN** the dashboard shows "No agent connected" and new requests stay queued

### Requirement: Delivery into the connected session
When a session is connected, creating a request SHALL deliver it at once into that session's inbox as a user message. The message SHALL be one line naming the OpenSpec workflow and its parameters, the user's text unchanged, and a closing line naming the dashboard and the request id. Delivery SHALL need no tool call or output from the agent. A delivered request SHALL be marked `sent`.

#### Scenario: Revise request delivered
- **WHEN** a session is connected and the user sends "Use SQLite instead of JSON files" as a revise request for `add-login`
- **THEN** the session receives a message that asks it to update the plan of `add-login`, followed by that text, and the request shows as sent

#### Scenario: Session closed
- **WHEN** the connected session was closed and the user sends a request
- **THEN** the request stays queued, and the dashboard shows the agent as not connected, with the `connect` line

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

### Requirement: Token-light output
A request printed by `wait` SHALL be plain text with no decoration: the same message as an inbox delivery, followed by one line telling the agent to run `stargaze request wait --done <id>` when finished. The lines Stargaze adds around the user's text SHALL stay under 200 characters together. All other `stargaze connect` and `stargaze request` output SHALL be a single line.

#### Scenario: Status check
- **WHEN** an agent runs `stargaze request status`
- **THEN** one line gives the number of queued and taken requests and whether a session is connected

### Requirement: No tokens while idle
A connected session SHALL use no tokens while no request is sent. Stargaze SHALL never message the session except for a request the user sent and the `connect` test message.

#### Scenario: Quiet hour
- **WHEN** a session is connected and the user sends nothing for an hour
- **THEN** the session received no message from Stargaze during that hour

### Requirement: Live request list
The dashboard SHALL show each request with its kind, change, text, state, times and, while it is queued, its waiting reason, which takes the place of the time it was asked (the time stays available on hover). The list SHALL update in the open dashboard within a few seconds of any request file changing. A change page SHALL show that change's requests. The home page SHALL show requests that are not finished, plus the most recent finished ones.

#### Scenario: Request delivered on connect
- **WHEN** request 3 is queued and the user connects a session while the dashboard is open
- **THEN** request 3 shows as sent within a few seconds, without reloading the page

### Requirement: Agent connection status
The dashboard SHALL show whether a dashboard session is running or a terminal session is connected for this project. When neither is, it SHALL say that requests stay queued and SHALL offer to start a dashboard session. When the chosen agent is Claude Code, it SHALL also show the `connect` line to paste into Claude Code, with a copy button. A connected terminal session SHALL be shown with the name of the project it is connected to.

#### Scenario: No session connected
- **WHEN** the user opens the dashboard with Claude Code chosen, no dashboard session runs and no terminal session is connected
- **THEN** the dashboard shows "No agent connected", a "Start session" button, and `! stargaze connect` with a copy button

#### Scenario: Another agent chosen
- **WHEN** no session runs and the chosen agent is Codex
- **THEN** the dashboard shows "No agent connected" and a "Start session" button, without the `connect` line

#### Scenario: Dashboard session running
- **WHEN** a dashboard session is running
- **THEN** the dashboard shows the session state instead of "No agent connected"

### Requirement: Requests are optional
The dashboard and the OpenSpec workflow SHALL work unchanged for people who keep using the terminal. Changes created, revised or implemented outside Stargaze SHALL appear as before.

#### Scenario: Terminal-only use
- **WHEN** a user never connects a session or sends a request
- **THEN** every page works as before and no request or connection files exist

### Requirement: Structured new change form
The "New change" form SHALL ask for Problem and Scope, both required, and Out of scope and Constraints, both optional, each with a short hint. The request text SHALL be the filled-in fields as Markdown headings in that order, so the agent gets the same shape every time.

#### Scenario: Structured propose from the home page
- **WHEN** the user opens "New change" on the home page, enters the problem "Users cannot get their reports out of the app" and the scope "Export a report as CSV from the report page", and sends it
- **THEN** a propose request is created whose text has a "Problem" heading and a "Scope" heading with those answers, and it is shown in the request list

#### Scenario: Optional fields left empty
- **WHEN** the user sends a new change with Out of scope and Constraints empty
- **THEN** the request text has no heading for them

#### Scenario: Problem or scope missing
- **WHEN** the user sends a new change without a problem or without a scope
- **THEN** the dashboard asks for what is missing and creates nothing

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

### Requirement: Waiting reason
Each queued request that cannot start yet SHALL show why it waits: no lane is free, naming the requests the agents are working on; a conflict, naming the other request and what both need (the project code, a change folder or the whole project); or no agent is connected. A conflict SHALL be shown even when no lane is free. The reason SHALL update within a few seconds of the situation changing.

#### Scenario: Agent busy with a request
- **WHEN** the project has one lane, its agent is working on request 5 and request 6 is queued
- **THEN** request 6 says it waits for request 5

#### Scenario: Agent busy with a typed message
- **WHEN** the project has one lane, its agent is answering a typed message and request 6 is queued
- **THEN** request 6 says the agent is busy, and names no request

#### Scenario: Every lane busy
- **WHEN** two lanes are working on requests 4 and 5, and request 6 conflicts with neither
- **THEN** request 6 says no lane is free, and names requests 4 and 5

#### Scenario: Code change running
- **WHEN** implement request 5 is running and implement request 6 for another change is queued
- **THEN** request 6 says it waits for request 5, which is changing the project code

#### Scenario: Same change
- **WHEN** explore request 5 about `add-login` is running and revise request 6 for `add-login` is queued
- **THEN** request 6 says it waits for request 5, and names the `add-login` change folder

#### Scenario: No agent connected
- **WHEN** request 6 is queued and there is no running lane, no connected terminal session and no waiting agent
- **THEN** request 6 says no agent is connected

#### Scenario: Reason changes
- **WHEN** request 6 waits for request 5 and the user stops the only running session, with no other agent connected
- **THEN** request 6 says no agent is connected, without reloading the page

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

### Requirement: Cancel a taken request
The user SHALL be able to cancel a request that a waiting agent has taken. The dashboard SHALL say that cancelling does not stop that agent.

#### Scenario: Agent is gone
- **WHEN** implement request 6 for `add-login` is taken, its agent was closed, and the user cancels request 6
- **THEN** request 6 shows as cancelled, and a new implement request for `add-login` can be created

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
