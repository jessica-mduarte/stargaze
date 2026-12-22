# Asking the agent and archiving

Stargaze is a window onto OpenSpec. You can drive the OpenSpec workflow from it without
spending more tokens than you would typing in a terminal. Your requests go either to an
agent session the dashboard runs for you, or to one you already run in a terminal.

## The dashboard session

Click **Start session** in the dashboard. Stargaze runs the coding agent you already have
installed, in your project folder, with your own settings, skills and login. Nothing starts
until you click.

| Agent       | Program and protocol                                                    | Tested                         |
| ----------- | ----------------------------------------------------------------------- | ------------------------------ |
| Claude Code | `claude`, stream-json                                                   | end to end with a real account |
| Cursor      | `cursor-agent acp`, the Agent Client Protocol (ACP) version 1           | with a fake agent              |
| OpenCode    | `opencode acp`, ACP version 1                                           | with a fake agent              |
| Codex       | `codex app-server`, the Codex app-server protocol (JSON-RPC over stdio) | with a fake agent              |

Stargaze speaks these protocols itself: no SDK, no adapter to install. Pick the **Model** beside
**Start session**: the list has the models your installed agents offer, with a search field. With several agents they
are grouped by agent, and choosing a model chooses its agent too. Each agent's default comes first
and means the model from your own settings. The choice is kept in your browser for the project, or
with the project once it has more than one lane, and a running session keeps its agent and model
until it stops.

The names come from the agents themselves. When you open a stopped lane or **Add lane**, Stargaze
starts each installed agent for a moment to ask for its list. It sends no message, so this uses no
tokens, and it keeps the list until you stop the dashboard. An agent that tells its models only
once a session runs shows just its default until then. If your agent no longer accepts a model you
chose, you see its message, and Stargaze never uses another model in its place.

- **Chat:** type a message and press Enter (Shift+Enter for a new line). Answers appear as
  they arrive. Each tool step is one short line, such as "Edited tasks.md". Messages sent
  while the agent works wait for the current turn to end.
- **Approvals:** when the agent wants to edit a file or run a command that needs your
  permission, the dashboard shows what it wants to do with **Allow** and **Deny**. When
  the agent offers broader choices (Claude Code's "accept edits for the session", ACP's
  "always allow", Codex's "for the rest of this session"), each one is its own button.
  For Claude Code, Stargaze adds **Allow, and always allow <tool> for this session**, for
  example for PowerShell or Bash: the agent then stops asking for that tool until the
  session ends, and nothing is saved to a settings file.
  Questions with choices (Claude Code only) are answered there too; other agents ask in
  their reply, and you answer with a message. Nothing is answered for you.
- **Login:** log in once in a terminal with the agent's own command. When the agent says
  it needs a login, the session ends with its message.
- **Stop:** **Stop** ends the current turn and keeps the session. **Stop session** ends
  the agent. A session also stops after an hour with no message (the agent's prompt
  cache lasts an hour, so this costs nothing) and when you stop the dashboard.
- **Requests:** while the session runs, **New change**, **Ask**, **Revise**, **Implement**,
  **Verify** and **Other** go to it, and show as done when the agent finishes that turn.

To resize the conversation window, drag its top edge, its left edge or the grip in its top left
corner, or focus the grip and press the arrow keys. A double-click brings back the default size.
Your browser remembers the size; on a phone the window fills the screen.

### Lanes: more than one agent at a time

A project starts with one lane: one agent, one conversation. To let a question run beside a long
code change, open the conversation and click **+** (**Add lane**), then choose the model for the
new lane, so two lanes can run the same agent with different models. Only installed agents are
listed. Each lane has its own session and conversation, and you start and stop each one yourself. The strip beside the conversation shows every lane's number and state; open it to see
each lane's agent, model and request. A lane whose session is stopped can get another model or be
removed.

The button in the top bar shows the most urgent lane, first of all one that waits for you. On the
home page, **Notices** shows the next step for the first change in your work order that nothing is
queued or running for, and names each lane that waits for you.

You send requests as before. Stargaze starts each one in the first free lane that may take it:

| Request                             | Can run beside                                           |
| ----------------------------------- | -------------------------------------------------------- |
| New change, Ask, Revise, Verify     | anything about another change, including one code change |
| Implement, Other                    | the ones above; never another Implement or Other         |
| Archive by the agent, project setup | nothing: it runs alone                                   |

Two requests about the same change never run together, and a request never overtakes an earlier
one it conflicts with. Messages you type go straight to their lane and are not checked. All lanes
work in the same folder: Stargaze creates no git branches or worktrees. Each running lane is one
more agent process, and uses tokens only when it works.

A message costs the same tokens as typing it in a terminal: Stargaze adds nothing around
it. Slash commands and terminal-only features (`/context`, `/compact`) are not available
in the dashboard session; use a terminal for those. You still start the dashboard itself
from a terminal, once.

## Connecting an agent session from a terminal

If you prefer your own terminal, a Claude Code session can be connected instead (the other
agents have no inbox Stargaze can write to). Open Claude Code in your project, then type:

```text
! stargaze connect
```

The `!` runs the command in the session's own shell, without the model. The agent gives
that shell the address of the session's inbox. `connect` records it in `~/.stargaze/connections/`, outside
your project and readable only by you. Then it sends one short test message, so you can see
right away that delivery works. Requests that were already queued are delivered next.

- A new `connect` replaces the session that was connected before.
- `stargaze disconnect` stops sending; new requests stay queued.
- The dashboard's top bar says whether a session is connected. When none is, it offers
  **Start session** and shows the line above with a copy button.
- A running dashboard session comes first: requests go to it, not to the terminal.

This needs Claude Code 2.1.234 or later on Windows (2.1.224 elsewhere), which accepts
messages from outside a session (cross-session messaging). A session that
bypasses permission prompts holds such messages for your approval, so you would see a
dialog in that session for each request.

## Sending requests

| Where           | Button                            | What the agent is asked to do                                                                                     |
| --------------- | --------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Home page       | New change                        | Propose a change from the problem, scope, out of scope and constraints you fill in the popup (`openspec-propose`) |
| Home page       | Ask                               | Explore a question or idea (`openspec-explore`)                                                                   |
| Change page     | Revise                            | Update the plan with your message (`openspec-update-change`)                                                      |
| Change page     | Implement                         | Implement the tasks, or up to a section (`openspec-apply-change`)                                                 |
| Change page     | Verify                            | Verify the implementation (`openspec-verify-change`)                                                              |
| Change page     | Other                             | Whatever you write, about that change                                                                             |
| Onboarding      | Send to the agent                 | Write the steering in `openspec/config.yaml`, then propose the first change                                       |
| Guided setup    | Send to the agent                 | The same, with the first change you described, if you did                                                         |
| Home page       | Project health and Validate fixes | Fix that one problem: revise a change, or a project-level request with no change                                  |
| Any change      | Next                              | The next step of the cycle: revise, implement or verify that change                                               |
| Change page     | Ask how to split it               | Suggest how to split a large change (`openspec-explore`)                                                          |
| Archived change | Yes                               | Add the change's lasting decisions to the steering in `openspec/config.yaml`                                      |

**New change** sends the fields you filled in as Markdown headings (`## Problem`, `## Scope`,
then `## Out of scope` and `## Constraints` when given). The onboarding request starts with a
few sentences telling the agent what to write: constraints only in the context, no feature
list there, and the first change: the one you described under `## First change` (with
`### Problem`, `### Scope` and so on), otherwise one with the features as its specs. They are
about 140 tokens, sent once.

Each request arrives in the session as one line naming the workflow, your text unchanged,
and `(sent by the user from Stargaze, request <id>)`. A busy
terminal session reads the request between the steps of its current work, just as when you
type while it works. A dashboard session gets one request at a time: the others wait in the
queue until the current turn ends, after any message you typed.

The agent answers in its terminal, as usual. The dashboard shows what it changes: artifacts,
task checkboxes and implementation logs. The request list shows each request as **Queued**,
**Sent to agent**, **Done** or **Cancelled**. A queued request says why it waits: "Waits for
request #5", "Waits for the agent to be free" or "No agent connected". With several lanes it also
says when no lane is free, and what it shares with the request it waits for: the project code, a
change folder or the whole project. You can cancel it
until it starts. On the home page, queued requests are listed in the order they will run, and
each has buttons to move it up, down or to the top. A request that has already started cannot
be moved. **Send now** is offered unless the agent is busy, because a busy agent takes
it by itself. Queued requests stay in the queue when the session stops, and the next session
takes them.

A change has one **Implement** request at a time. While one is queued or running, a second is
refused, and the notice names the first. If that one has not started, **Cancel the queued
request and send this one** replaces it, for example to implement up to another section. A
request already sent to a terminal session does not count, because Stargaze cannot see when
that session finishes it.

A change can depend on others, declared in the **Work order** on the Project page. **Implement**
is refused until all of them are archived, and the notice names each one that is not. There is no
**Continue anyway**: archive them, or change what is declared. Explore, revise and verify requests
for that change are sent as usual, and the confirmation names what Implement still waits for. See
[guidance.md](guidance.md#work-order).

## What it costs in tokens

| Cost                       | Terminal                                                             | Stargaze                                                                        |
| -------------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Your text                  | n                                                                    | n, plus one workflow line (about 15 tokens)                                     |
| Each request               | 0                                                                    | about 150 to 200 input tokens: the notice the agent adds to every inbox message |
| An idle agent              | 0                                                                    | 0                                                                               |
| Archive                    | an agent session with the archive workflow (several thousand tokens) | 0                                                                               |
| "Where are we?" questions  | the agent reads files                                                | 0: the dashboard shows it                                                       |
| Project health, next steps | the agent reads files                                                | 0: computed from the files the dashboard already reads                          |
| Strict validation          | the agent runs `openspec validate`                                   | 0: Stargaze runs your CLI                                                       |
| Approvals                  | back and forth in the chat                                           | 0                                                                               |

Connecting costs one short turn per session, for the test message.

## Archiving

**Archive** on a change page shows what will happen first: the specs it updates, its tasks
and its review state, then the archive gate's two conditions, each marked met or missing:
every task is done, and the whole change is approved. When a condition is missing, **Continue
anyway** (with an optional reason) replaces **Archive**: it records the skip, then archives.
With the gate turned off on the Project page, the conditions are still listed and **Archive**
runs at once. See [guidance.md](guidance.md#phases-and-gates). Then
Stargaze runs `openspec archive <change> --yes --json` itself, with no shell and no agent,
and opens the archived change when it is done.

If the CLI refuses, for example because a delta spec no longer matches the main spec, you
see its message and nothing changes. You can then fix the change, or click **Ask the agent
to archive**: the agent's archive workflow merges the specs itself, which uses tokens.
When the OpenSpec CLI is not installed, the button is disabled and the dashboard shows the
command to run in a terminal.

**Implement** is gated the same way: when the plan is not approved, it shows a notice with
what is missing and **Continue anyway**, and sends nothing until you choose. The server checks
both gates too, so another tab cannot skip one silently.

## Agents without an inbox

Agent sessions that cannot receive messages from outside can serve the same queue:

```bash
stargaze request wait                 # prints the first queued request, or waits for one
stargaze request wait --done <id>     # marks <id> done, then prints the next one
stargaze request status               # one line: queued, taken, and whether a session is connected
```

Exit codes of `wait`: 0 a request was printed, 2 nothing arrived before `--timeout`, 1 error.
Run it as a background command so waiting costs nothing. While a `wait` is running, the
dashboard leaves new requests in the queue for it instead of sending them to a session.
This path costs one command and its output per request. If such an agent is gone, cancel the
request it took in the request list. Cancelling does not stop an agent that is still working.

## Files

- `openspec/.stargaze/requests/<id>.json`: one file per request. Stargaze keeps the 50 most
  recent finished ones. You may want to add this folder to `.gitignore`.
- `openspec/.stargaze/priorities.yaml`: the work order and the declared dependencies.
- `openspec/.stargaze/lanes.yaml`: each lane with its agent and model, written when you add a second lane.
- `openspec/.stargaze/requests/session.json`: a trace of the connection, without the token,
  so the open dashboard notices `connect` and `disconnect`.
- `~/.stargaze/connections/<id>.json`: the connected session's inbox address and token.
- `openspec/changes/<change>/.stargaze/gates/<time>-<gate>.json`: one file per skipped gate, with
  the time, what was missing and your reason. It moves with the change when it is archived.
