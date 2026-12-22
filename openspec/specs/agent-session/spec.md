# agent-session Specification

## Purpose

Let the user run a coding agent from the dashboard, with no terminal: Stargaze starts the user's own installed agent (see agent-choice) as one session per project when asked, shows the conversation live, and lets the user send messages, answer permission prompts and questions, stop a turn and stop the session, without adding tokens to what the agent reads.

## Requirements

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

### Requirement: Session ends unexpectedly
When the agent's process exits without being asked to, or the agent refuses to open a session, the dashboard SHALL show the session as ended, with the last error the agent reported, and SHALL offer to start a new session.

#### Scenario: Not logged in
- **WHEN** the session starts but Claude Code exits because the user is not logged in
- **THEN** the dashboard shows the session as ended with Claude Code's message about logging in

#### Scenario: Agent asks to log in
- **WHEN** the session starts with OpenCode and OpenCode answers that it needs the user to log in
- **THEN** the dashboard shows the session as ended with OpenCode's message, and says to log in once in a terminal

### Requirement: Send messages
While a session runs, the dashboard SHALL let the user type a message and send it to the session as the user's own prompt, unchanged. Stargaze SHALL add nothing around a typed message. While a turn is in progress, a new message SHALL wait and be sent when the turn ends, in order.

#### Scenario: Ask a question
- **WHEN** the user types "Which tasks of add-login are still open?" and sends it
- **THEN** the message appears in the conversation and the agent's answer follows it

#### Scenario: Message during a turn
- **WHEN** the agent is working on a turn and the user sends another message
- **THEN** the message shows as waiting and is sent when the current turn ends

#### Scenario: Empty message
- **WHEN** the user sends a message with no text
- **THEN** nothing is sent

### Requirement: Live conversation
The dashboard SHALL show the conversation as it happens: the user's messages, the agent's text answers as formatted text, and each tool step as one short line naming the tool and its target. It SHALL update in every open dashboard tab within a second of the session producing output, without reloading. Reloading the page SHALL show the conversation so far.

#### Scenario: Agent edits a file
- **WHEN** the agent edits `openspec/changes/add-login/tasks.md` during a turn
- **THEN** the conversation shows one line saying it edited `tasks.md`, while the turn is still running

#### Scenario: Page reloaded
- **WHEN** the user reloads the dashboard during a session
- **THEN** the conversation so far is shown again and new output keeps arriving

### Requirement: Stop the current turn
While a turn is in progress, the dashboard SHALL offer to stop it. Stopping a turn SHALL keep the session and its conversation, so the user can continue with another message.

#### Scenario: Stop a long turn
- **WHEN** the agent is implementing tasks and the user clicks "Stop"
- **THEN** the agent stops working on the turn, the conversation says the turn was stopped, and the session accepts a new message

### Requirement: Tool permissions in the dashboard
When the agent asks to use a tool that needs the user's permission, the dashboard SHALL show the tool, what it would do (for example the file and the change, or the command), and buttons to allow or deny. The turn SHALL wait until the user answers. Stargaze SHALL NOT answer a permission prompt by itself.

#### Scenario: Allow a file edit
- **WHEN** the agent asks to write `openspec/changes/add-login/design.md` and the user clicks "Allow"
- **THEN** the agent writes the file and the turn continues

#### Scenario: Deny a command
- **WHEN** the agent asks to run a command and the user clicks "Deny"
- **THEN** the agent is told the user refused, the command does not run, and the turn continues

#### Scenario: Prompt seen in two tabs
- **WHEN** a permission prompt is open in two dashboard tabs and the user answers it in one
- **THEN** the other tab shows it as answered, and a second answer is ignored

### Requirement: Broader permission choices
When the agent offers broader choices with a permission prompt, such as accepting edits for the rest of the session or always allowing a tool, the dashboard SHALL offer each of them as its own choice. Each label SHALL say what it allows and whether it lasts for the session or is saved in a settings file, as far as the agent says.

#### Scenario: Accept edits for the session
- **WHEN** Claude Code suggests accepting edits for the session and the user chooses it
- **THEN** later file edits in that session no longer ask for permission

#### Scenario: A choice that is saved
- **WHEN** Claude Code suggests always allowing the skill `openspec-propose` in the project's local settings
- **THEN** the dashboard offers "Allow, and always allow Skill(openspec-propose) in this project (saved in .claude/settings.local.json)", and only that choice writes the rule

#### Scenario: ACP allow always
- **WHEN** Cursor asks for permission with the options "Allow once", "Always allow" and "Reject"
- **THEN** the dashboard shows "Allow" and "Deny", plus "Allow, and always allow this (the agent decides where this is kept)"

#### Scenario: Codex for the session
- **WHEN** Codex asks to run a command and offers to accept it for the session
- **THEN** the dashboard offers "Allow, and allow it for the rest of this session" besides "Allow" and "Deny"

### Requirement: Questions from the agent
When the agent asks the user a question with choices, the dashboard SHALL show the question and its choices, let the user pick one or type their own answer, and send the answer back to the agent. Only agents whose protocol carries such questions ask them; with the others, the agent asks in its reply and the user answers with a message.

#### Scenario: Choose an option
- **WHEN** the agent asks "Which storage should the plan use?" with the choices "SQLite" and "JSON files", and the user picks "SQLite"
- **THEN** the agent receives "SQLite" as the user's answer and continues

#### Scenario: Agent without questions
- **WHEN** an OpenCode session needs the user to choose between two options
- **THEN** the question appears in the agent's reply, and the user's next message answers it

### Requirement: No added tokens
A message or request sent to the dashboard session SHALL cost the same tokens as typing the same text in that agent's own terminal session. Stargaze SHALL send nothing to the session except what the user typed, a request the user sent, and the user's answers to permission prompts and questions. A running session with no message SHALL use no tokens.

#### Scenario: Quiet session
- **WHEN** a session runs and the user sends nothing for 30 minutes
- **THEN** the session used no tokens during that time

#### Scenario: Same text for every agent
- **WHEN** the user sends "Which tasks of add-login are still open?" to a Codex session
- **THEN** Codex receives exactly that text as the user's message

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

### Requirement: Local only
The session endpoints SHALL be reachable only from the local dashboard, behind the same guard as other actions. A message, a permission answer or a stop SHALL be accepted only from the dashboard page.

#### Scenario: Request from another site
- **WHEN** a page from another origin posts a message to the session endpoint
- **THEN** the server refuses it and the session receives nothing

### Requirement: Allow a tool for the session
For a Claude Code permission prompt about a tool, the dashboard SHALL offer "Allow, and always allow <tool> for this session" besides the agent's own choices, unless one of those already allows the whole tool for the session. Choosing it SHALL allow the call and ask the agent to allow that tool until the session ends, saving nothing to a settings file. It SHALL NOT be offered for agent questions or the plan-exit prompt.

#### Scenario: Trust PowerShell for the session
- **WHEN** Claude Code asks to run a PowerShell command and the user chooses "Allow, and always allow PowerShell for this session"
- **THEN** the command runs, and later PowerShell commands in that session run without a prompt

#### Scenario: Ends with the session
- **WHEN** the user chose that option, then stops the session and starts a new one
- **THEN** the first PowerShell command of the new session asks for permission again

#### Scenario: Nothing saved
- **WHEN** the user chooses "Allow, and always allow Bash for this session"
- **THEN** no settings file in the project or the user's home is created or changed

#### Scenario: Agent already offers it
- **WHEN** Claude Code's own suggestions already include always allowing PowerShell for the session
- **THEN** that choice is shown once, not twice

#### Scenario: Agent question
- **WHEN** Claude Code asks the user a question with options
- **THEN** no "allow for this session" choice is shown

#### Scenario: Other agents
- **WHEN** Codex or an ACP agent asks for permission
- **THEN** the dashboard shows the choices that agent offers, as before, with nothing added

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
