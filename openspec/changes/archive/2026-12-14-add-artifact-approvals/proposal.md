# Proposal

## Why

In spec-driven work the most important moment is the human check between planning and building: the agent should not start implementing until someone has read and accepted the plan. Today that check happens in the chat, where feedback is easy to lose and has no record. spec-workflow-mcp solves this with approvals in its dashboard, but the agent has to poll an MCP tool repeatedly, spending tokens on every check. With the read-only dashboard from `add-stargaze-dashboard` already showing the plans, Stargaze can add the review step itself and let the agent wait for it with one cheap command.

## What Changes

- **Review decisions in the browser:** approve or request changes on a whole change or on one artifact, with an overall message and comments anchored to specific blocks of a document.
- **Storage in the change folder:** each review round is a small JSON file under `<change>/.stargaze/reviews/`, so history is versioned with the project and archived with the change.
- **Stale approvals:** an approval goes stale automatically when a reviewed file changes afterwards, and the dashboard shows a diff of what changed since the last review.
- **Visible review state:** badges on the home list and change page (awaiting review, approved, changed since approval, changes requested), and a browser notification when an agent asks for review.
- **Agent commands:** `stargaze approval wait <change>` blocks until a decision (compact output, exit codes), and `stargaze approval status <change>` prints the current state in one line. Both work without the dashboard running.
- **Optional setup:** `stargaze init` adds a short approval-gate instruction to `openspec/config.yaml`, so OpenSpec's own apply instructions tell the agent to wait — no new skills or MCP servers.
- These are the first state-changing endpoints; they use the POST guard built in `add-stargaze-dashboard`.

## Capabilities

### New Capabilities
- `artifact-approvals`: Review decisions and comments on change artifacts, their on-disk storage, staleness on edit, review state in the dashboard, the agent-facing wait/status commands, and the optional `init` setup.

### Modified Capabilities
<!-- None: the dashboard capabilities keep their requirements; review state is owned by artifact-approvals. -->

## Impact

- Depends on `add-stargaze-dashboard` (reader, watcher, server, POST guard, document viewer) being implemented first. Independent of `add-implementation-logs`.
- New code in `src/stargaze/` (reviews store), `src/cli/` (`approval`, `init`), `src/server/` (review endpoints), and `web/` (review panel, diff view, badges).
- Writes into user projects: `<change>/.stargaze/reviews/*.json` when a review is requested or decided, and `openspec/config.yaml` only when the user runs `stargaze init`. Plan files, specs, and code are never modified.
- **Lightweight impact:**
  - No new dependency. The browser diff view uses a small line diff written for Stargaze (well under 1 KB gzip); the `diff` package was measured at 3.3 KB gzip for `diffLines` alone and rejected. `yaml` is already a dependency; its Document API is used for comment-preserving edits.
  - Background work: `stargaze approval wait` watches the reviews folder with `fs.watch` and a 2-second stat poll as a fallback, only while it is waiting. The dashboard adds no timers.
  - Disk: one small JSON file per review round, including a snapshot of the reviewed files.
