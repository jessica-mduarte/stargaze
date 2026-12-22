# Spec Delta

## ADDED Requirements

### Requirement: Resizing the conversation window
The user SHALL be able to change the conversation window's width and height by dragging its top edge, its left edge or the corner between them, and with the arrow keys. A double-click on an edge or the corner SHALL restore the default size. The browser SHALL remember the size. The window SHALL NOT become smaller than its default width or too low to read and answer in, nor larger than the page. On a phone it SHALL fill the screen and offer no resizing.

#### Scenario: Drag the corner
- **WHEN** the user drags the window's top left corner up and to the left
- **THEN** the window grows in both directions, its bottom right corner stays in place, and the conversation takes the extra width

#### Scenario: Size remembered
- **WHEN** the user resizes the window, closes it and reloads the page
- **THEN** the window opens at the size the user gave it

#### Scenario: Smaller browser window
- **WHEN** the remembered size is larger than the page
- **THEN** the conversation window fits inside the page, with its header and message box reachable

#### Scenario: Keyboard
- **WHEN** the user focuses a resize handle and presses an arrow key
- **THEN** the window changes size in that direction

## MODIFIED Requirements

### Requirement: Start a session from the dashboard
The dashboard SHALL let the user start a session of the agent chosen for a lane, for the current project. It SHALL run the agent the user already has installed, in the project root, with the user's own settings, skills and login. Stargaze SHALL NOT start a session unless the user asks. Each lane SHALL have at most one running session.

#### Scenario: Start a session
- **WHEN** the user clicks "Start session" for a lane with no running session
- **THEN** a session starts in that lane, and the dashboard shows it as running and ready for a message within a few seconds

#### Scenario: Claude Code not installed
- **WHEN** the user clicks "Start session" and no `claude` executable can be found
- **THEN** the dashboard says Claude Code was not found, explains how to install it, and starts nothing

#### Scenario: Chosen agent not installed
- **WHEN** the user starts a session with Codex chosen and `codex` can no longer be found
- **THEN** the dashboard says Codex was not found, explains how to install it, and starts nothing

#### Scenario: Session already running
- **WHEN** a session is running in a lane and the dashboard is opened in a second browser tab
- **THEN** the second tab shows the same session and conversation, and does not offer to start another one in that lane

#### Scenario: Second lane started
- **WHEN** one lane has a running session and the user starts a session in another lane
- **THEN** both sessions run, each with its own conversation

### Requirement: Stop a session
The user SHALL be able to stop each lane's session from the dashboard. A session SHALL also stop when the dashboard server stops, and after 60 minutes with no message and no turn in progress. A stopped session's conversation SHALL stay readable in the dashboard until the server stops.

#### Scenario: Stop by the user
- **WHEN** the user clicks "Stop session"
- **THEN** the agent's process ends, and the dashboard shows the session as stopped with the conversation still visible

#### Scenario: Idle stop
- **WHEN** a session receives no message for 60 minutes and no turn is in progress
- **THEN** the session stops, and the dashboard says it stopped after being idle and offers to start a new one

#### Scenario: Server stops
- **WHEN** the user stops the dashboard server with Ctrl+C while sessions run in two lanes
- **THEN** both agents' processes end too, and no process is left behind

#### Scenario: Stop one lane
- **WHEN** sessions run in two lanes and the user stops one
- **THEN** that session stops, and the other continues its turn

### Requirement: Requests use the dashboard session first
When a lane has a running session, a request created from the dashboard forms SHALL be delivered to a lane, using the same first line per request kind as inbox delivery, followed by the user's text. A request delivered this way SHALL show as sent, and SHALL show as done when the agent finishes that turn. When no dashboard session is running, requests SHALL be delivered as before: to a connected terminal session, or kept in the queue.

#### Scenario: Implement request with a session running
- **WHEN** a dashboard session is running in a lane and the user sends an implement request for `add-login` limited to section `2. Server`
- **THEN** the session receives the implement message, the request shows as sent, the conversation shows the agent's work, and the request shows as done when the turn ends

#### Scenario: No dashboard session
- **WHEN** no dashboard session is running and a terminal session is connected
- **THEN** a new request is delivered to the terminal session, as in `add-dashboard-actions`

### Requirement: Session status in the dashboard
Every page SHALL show the state of the most urgent lane, a lane waiting for the user's answer before any other, with a button that opens that lane's conversation. The conversation window, which opens from every page, SHALL show whether each lane's session is running, busy, waiting for the user's answer, or stopped. For a lane with no running session, it SHALL offer "Start session". It SHALL still show a connected terminal session, if one exists.

#### Scenario: Waiting for permission while on another page
- **WHEN** the user is on a change page and the agent in one lane asks for permission
- **THEN** the button on that page says the agent is waiting for the user, and opens that lane's conversation with the prompt

#### Scenario: One lane stopped, one running
- **WHEN** one lane's session has stopped and another lane is working
- **THEN** in the conversation window the stopped lane offers "Start session" and the other shows that it is working
