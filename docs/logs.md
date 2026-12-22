# Implementation logs

While the dashboard is open, Stargaze keeps a record of each task an agent finishes:
when it was checked off and which files changed for it, with line counts. It builds
this on its own from the task checkboxes and git, so the agent spends no tokens on it.

Open a change and click **Implementation log** to see its timeline, or use **Logs** in
the sidebar to search every change's log by task text, notes or file path (for example
`routes.ts`, to find each task that touched that file).

## What gets recorded

When a task in a change's tasks file turns from `[ ]` to `[x]` while the dashboard is
running, Stargaze adds an entry with:

- the task number and text, its section, and the time;
- every file added, changed, deleted or renamed since the previous entry, with lines
  added and removed (binary files are listed without line counts). New files count
  even if git does not track them yet; files your `.gitignore` excludes do not.

Some entries carry a label, shown the same way in the timeline and on the Logs page
("Reopened" only in the timeline):

| Label                                    | Meaning                                                                                                                                                              |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Checked in the same save as …            | Several tasks were checked off at once. The files changed go on the first one; the others point to it, because Stargaze cannot tell which change was for which task. |
| Completed while the dashboard was closed | The task was already checked when the dashboard started. It gets an entry, but without files.                                                                        |
| Reopened                                 | The task was unchecked after this entry. Checking it again adds a new entry with what changed since.                                                                 |
| Statistics need git                      | The project is not in a git repository, or git is not installed.                                                                                                     |

Changes inside `openspec/` (the plan itself) are not counted: the log is about the work.

## Keep the dashboard open while your agent implements

Stargaze only sees a task being checked off while it is running. Start `stargaze` before
you ask your agent to implement a change and leave it open. Tasks checked while it was
closed are caught up the next time it starts, but only as "completed while the dashboard
was closed", without files.

## Notes from the agent (optional)

An agent can add a short note to a task. It shows on that task's latest entry:

```bash
stargaze log add-login 2.1 "Used bcrypt; rate limit still to do"
```

It prints one line (`add-login: note added to 2.1`). `<task>` is the task's number, or
its text for a task without one. Logging works without notes; nothing needs to be set up
for it.

## Token usage

When a turn of a [dashboard session](actions.md) ends, Stargaze records the tokens the agent
reported for it: input, output, and tokens read from and written to the cache. It never
records or shows money, and it never estimates: a turn whose agent sent no numbers reads
"not reported by this agent". Terminal sessions connected with `stargaze connect` are not
recorded, because Stargaze does not see their turns.

There are two places to see it:

- **In the conversation:** turn on **Usage** at the top of the conversation panel. Each
  finished turn then shows its tokens, such as `12.0k in · 1.5k out · 40.0k cached`, and the
  top shows the session's totals. It is off until you turn it on, and your browser remembers
  the choice.
- **On the Logs page:** the **Usage** tab lists the totals per change and per session,
  newest first, archived changes included. Filter it by change, or pick **No change** for
  turns that were not about one, such as messages you typed.

Cached tokens have their own number and are not part of the input.

## How Stargaze uses git

Stargaze never changes your git state: no commits, branches, stash entries or staged
files. To measure what changed, it takes a snapshot of your working tree:

1. it copies git's index to a temporary file in your system's temp folder;
2. it runs `git add -A` and `git write-tree` against that copy (never against your own
   index), then deletes the copy;
3. it compares the snapshot with the previous one (`git diff-tree`).

This runs once when the dashboard starts (after the address is printed, so it never
delays opening it) and once per save that checks off a task: about four short git
commands, typically a fraction of a second. The snapshots leave unreferenced objects in
`.git/objects`, which git's normal cleanup (`git gc`) removes.

## Where logs are stored

Each change's log is one file in the change's own folder, one line per entry:

```text
openspec/changes/<change>/.stargaze/log.jsonl
```

- Entries are only ever added at the end, so the file reads well in git diffs.
- `openspec archive` moves it along with the change, and the archived change's page
  still shows its log (read-only).
- If a line gets damaged, the dashboard skips it with a warning and shows the rest.

Token use is stored the same way, one line per turn: in the change's
`.stargaze/usage.jsonl` when the turn came from a request about that change, otherwise in
`openspec/.stargaze/usage.jsonl`.

The log files show up in `git status`, so they are versioned with your project like the
plan they belong to. If you would rather not commit them, add `.stargaze/` to your
`.gitignore` (that also leaves out [review files](approvals.md)). To start over, delete
the `log.jsonl` files; nothing else depends on them.
