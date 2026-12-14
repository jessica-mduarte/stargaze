# Approvals

Approvals let you check an agent's plan before it starts building. You read the
proposal, specs, design and tasks in the dashboard, then approve them or ask for
changes, with comments on the exact lines you mean. The agent waits for your answer
with one short command, so waiting costs it almost no tokens.

Approvals are optional. If you never use them, nothing changes: no files are written,
and the dashboard shows changes as "Not reviewed".

## The loop

1. The agent writes a plan with OpenSpec (for example `/opsx:propose`).
2. Before implementing, it runs `stargaze approval wait <change>`. That opens a review
   request, and the change shows **Awaiting review** in the dashboard. If you turned
   on notifications, your browser tells you.
3. You open a document of the change. Each heading, paragraph, list item, table and
   code block has a **Comment** button (it shows when you hover or tab to the block).
   Comments are saved right away and go into your next decision.
4. In the **Review** panel above the document, you choose the scope (the whole change,
   or only the artifact this document belongs to), optionally write a message, and
   click **Approve** or **Request changes**. Requesting changes needs a message or at
   least one comment.
5. The agent's command returns:
   - **approved:** it starts implementing;
   - **changes requested:** it reads your message and comments, revises the plan, and
     runs the command again. That opens a new request.
6. After a revision, **Changes since review** on the document shows what changed since
   your last decision, line by line.

If a plan file is edited after you approved it, the approval goes **stale** ("Changed
since approval") and no longer lets an agent through. Line-ending changes alone (for
example from git's `autocrlf`) do not count as edits.

## Commands for agents

Both commands read and write the review files directly, so they work whether or not the
dashboard is running. They print plain text without decoration.

### `stargaze approval wait <change> [--artifact <id>] [--timeout <duration>]`

Returns at once if the change (or the artifact) is already approved and unchanged since.
Otherwise it opens a review request, or resumes the open one, and waits for your
decision.

| Exit code | Meaning                                                             |
| --------- | ------------------------------------------------------------------- |
| `0`       | Approved. Prints one line, such as `add-login: approved`.           |
| `1`       | Error: no such change, no OpenSpec project, or a bad option.        |
| `2`       | Still pending when the timeout ran out. Run the same command again. |
| `3`       | Changes requested. Prints the message and one line per comment.     |

With changes requested, the output looks like this:

```text
add-login: changes requested
Use SQLite instead of JSON files
openspec/changes/add-login/specs/user-auth/spec.md:5 — "Requirement: Login" — add a lockout scenario
```

- `--artifact <id>` waits for one artifact (such as `design`) instead of the whole
  change. An approval of the whole change also counts for each of its artifacts.
- `--timeout` takes values such as `90s`, `10m` or `1h`. The default is 5 minutes. Many
  agent tools stop commands after a few minutes, so the setup below uses 90 seconds
  and has the agent run the command again on exit code 2.

### `stargaze approval status <change> [--artifact <id>]`

Prints the current state in one line and returns at once, for example
`add-login: pending` or `add-login: stale (changed: design.md)`.

## Telling agents to wait: `stargaze init`

OpenSpec passes the `operations.apply.guidance` list from `openspec/config.yaml` to
agents when they implement a change. `stargaze init` adds this line to it:

```text
[stargaze] Before implementing, run "npx openspec-stargaze approval wait <change> --timeout 90s". Exit 0: proceed. Exit 2: still waiting — run it again. Exit 3: revise the plan using the printed comments, then run it again.
```

- It shows the line and asks before writing. `stargaze init --yes` skips the question.
- It keeps the rest of the file as it is, comments included.
- Running it again changes nothing: it looks for the `[stargaze]` marker.
- To stop using the gate, delete that line.

The gate is a convention, not a lock: OpenSpec does not enforce it, and an agent that
ignores the guidance can still implement. The dashboard shows the change as not
approved in that case.

## Where reviews are stored

Each review round is one JSON file in the change's own folder:

```text
openspec/changes/<change>/.stargaze/reviews/<time>-<id>.json
```

A round holds the scope, the decision, your message and comments, and a copy of each
file it covered as it was when you decided (that copy is what "Changes since review"
compares with). Because the files live in the change folder:

- they are versioned with your project, so the review history is in git;
- `openspec archive` moves them along with the change, and the archived change's page
  still shows its **Review history** (read-only).

If you would rather not commit them, add `.stargaze/` to your `.gitignore`. To remove
the history, delete the `.stargaze/reviews/` folders.

## Safety

- Only the dashboard page itself can record decisions: the server checks a per-session
  token and the request's origin, and listens on `127.0.0.1` only.
- Archived changes are read-only; the server refuses decisions on them.
- Stargaze never edits plan files, specs or code. Besides `.stargaze/` folders, the only
  file it writes is `openspec/config.yaml`, and only through `stargaze init` after you
  confirm.
