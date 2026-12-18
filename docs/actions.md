# Asking the agent and archiving

Stargaze is a window onto OpenSpec. You can drive the OpenSpec workflow from it without
spending more tokens than you would typing in a terminal. It never starts an agent: your
requests go to the Claude Code session you already run.

## Connecting a Claude Code session

Open Claude Code in your project, then type:

```text
! npx openspec-stargaze connect
```

The `!` runs the command in the session's own shell, without the model. Claude Code gives
that shell the address of the session's inbox (`CLAUDE_CODE_MESSAGING_SOCKET` and
`CLAUDE_CODE_MESSAGING_TOKEN`). `connect` records it in `~/.stargaze/connections/`, outside
your project and readable only by you. Then it sends one short test message, so you can see
right away that delivery works. Requests that were already queued are delivered next.

- A new `connect` replaces the session that was connected before.
- `stargaze disconnect` stops sending; new requests stay queued.
- The dashboard's top bar says whether a session is connected. When none is, it shows the
  line above with a copy button.

This needs Claude Code 2.1.234 or later on Windows (2.1.224 elsewhere). Messages from
outside a session reach it through Claude Code's cross-session messaging. A session that
bypasses permission prompts holds such messages for your approval, so you would see a
dialog in that session for each request.

## Sending requests

| Where       | Button     | What the agent is asked to do                                     |
| ----------- | ---------- | ----------------------------------------------------------------- |
| Home page   | New change | Propose a change from your description (`openspec-propose`)       |
| Home page   | Ask        | Explore a question or idea (`openspec-explore`)                   |
| Change page | Revise     | Update the plan with your message (`openspec-update-change`)      |
| Change page | Implement  | Implement the tasks, or up to a section (`openspec-apply-change`) |
| Change page | Verify     | Verify the implementation (`openspec-verify-change`)              |
| Change page | Other      | Whatever you write, about that change                             |

Each request arrives in the session as one line naming the workflow, your text unchanged,
and `(sent by the user from Stargaze, request <id>)`. If the agent is busy, it reads the
request between the steps of its current work, just as when you type while it works.

The agent answers in its terminal, as usual. The dashboard shows what it changes: artifacts,
task checkboxes and implementation logs. The request list shows each request as **Queued**
(no session connected yet), **Sent to agent**, or **Cancelled**. A queued request can be
sent now or cancelled.

## What it costs in tokens

| Cost                      | Terminal                                                             | Stargaze                                                                          |
| ------------------------- | -------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Your text                 | n                                                                    | n, plus one workflow line (about 15 tokens)                                       |
| Each request              | 0                                                                    | about 150 to 200 input tokens: the notice Claude Code adds to every inbox message |
| An idle agent             | 0                                                                    | 0                                                                                 |
| Archive                   | an agent session with the archive workflow (several thousand tokens) | 0                                                                                 |
| "Where are we?" questions | the agent reads files                                                | 0: the dashboard shows it                                                         |
| Approvals                 | back and forth in the chat                                           | 0                                                                                 |

Connecting costs one short turn per session, for the test message.

## Archiving

**Archive** on a change page shows what will happen first: the specs it updates, its tasks
and its review state. Unfinished tasks or an unsettled review need **Archive anyway**. Then
Stargaze runs `openspec archive <change> --yes --json` itself, with no shell and no agent,
and opens the archived change when it is done.

If the CLI refuses, for example because a delta spec no longer matches the main spec, you
see its message and nothing changes. You can then fix the change, or click **Ask the agent
to archive**: the agent's archive workflow merges the specs itself, which uses tokens.
When the OpenSpec CLI is not installed, the button is disabled and the dashboard shows the
command to run in a terminal.

## Agents without an inbox

Other agents, or older Claude Code versions, can serve the same queue:

```bash
stargaze request wait                 # prints the oldest queued request, or waits for one
stargaze request wait --done <id>     # marks <id> done, then prints the next one
stargaze request status               # one line: queued, taken, and whether a session is connected
```

Exit codes of `wait`: 0 a request was printed, 2 nothing arrived before `--timeout`, 1 error.
Run it as a background command so waiting costs nothing. While a `wait` is running, the
dashboard leaves new requests in the queue for it instead of sending them to a session.
This path costs one command and its output per request.

## Files

- `openspec/.stargaze/requests/<id>.json`: one file per request. Stargaze keeps the 50 most
  recent finished ones. You may want to add this folder to `.gitignore`.
- `openspec/.stargaze/requests/session.json`: a trace of the connection, without the token,
  so the open dashboard notices `connect` and `disconnect`.
- `~/.stargaze/connections/<id>.json`: the connected session's inbox address and token.
