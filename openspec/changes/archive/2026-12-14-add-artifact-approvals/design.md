# Design

## Context

- Builds on `add-stargaze-dashboard`: the file reader, the chokidar watcher with its scope table, the `node:http` server and its route table with SSE invalidations, the session-token + `Origin` POST guard, and the markdown document viewer (its renderer records each block's source line range).
- `openspec archive` moves the whole change directory (rename, or recursive copy as a fallback). Any dotfolder inside a change, such as `.stargaze/`, is archived along with it.
- OpenSpec passes `operations.apply.guidance` from `openspec/config.yaml` to agents in its apply workflow, which gives Stargaze a place to put agent instructions without new skills.
- spec-workflow-mcp stores approvals as JSON with snapshots and has the agent poll status through MCP calls; Stargaze keeps the first idea and replaces the polling.

## Goals / Non-Goals

**Goals:**
- One blocking command for agents, with output short enough that waiting costs almost no tokens.
- Review history that is plain, diffable files living with the change.
- No dependency on the dashboard server being up for the agent side.

**Non-Goals:**
- Multi-user review, reviewer identities, or permissions: the person at the local browser is the reviewer.
- Inline editing of plan files from the review view.
- Enforcing the gate: OpenSpec still runs without approvals; the gate is guidance the agent follows.

## Decisions

### D1. One JSON file per review round in `<change>/.stargaze/reviews/`
- **File:** `<isoTimestamp>-<shortId>.json` with these fields:
  - `{id, scope: {type: "change"|"artifact", artifact?}, status: "pending"|"approved"|"changes-requested"`
  - `requestedBy: "agent"|"user", requestedAt, decidedAt?, message?`
  - `comments: [{file, startLine, endLine, quote, text}]`
  - `files: [{path, sha256, content}]`, a snapshot taken when the decision is made
- **Writes:** atomic (write `*.tmp`, then rename). One file per round keeps history append-only and easy to read in git diffs.
- **Agent request:** creates a `pending` file (or reuses the latest pending one with the same scope). Deciding rewrites that same file. A decision made with no request present creates a new file directly.
- **Current state of a scope:** the newest file covering that scope. An `approved` state is `stale` if any covered file's current hash differs.
- **Hashing:** line endings are normalized to LF first, so git `autocrlf` checkouts do not make approvals look stale.
- **Code location:** `src/stargaze/reviews.ts` (the `src/stargaze/` folder is created by whichever of this change or `add-implementation-logs` is applied first).
- **Alternative: store everything in one `reviews.json`.** It merges badly when people work on branches.

### D2. `stargaze approval wait` works without the server
- **Waiting:** the CLI resolves the root and the change, ensures a pending request exists, then waits on `fs.watch` of the reviews folder with a 2-second stat poll as a fallback (cheap, local, no tokens).
- **Exit codes:** `0` approved (and not stale), `3` changes requested, `2` timeout (default 5 minutes, set with `--timeout 90s|10m`), `1` error.
- **Output:** plain text. Approved prints one line. Changes requested prints a header line, the message, and one line per comment: `path:line — "quote" — text`.
- **Why not wait for an hour:** agent shells often kill commands after 2–10 minutes. The recommended guidance therefore uses a short timeout and loops on exit code 2; each extra loop costs one short line of output.
- **Status:** `approval status` prints `<change>: <state>`, and for a stale approval the files that changed: `<change>: stale (changed: file, …)`.

### D3. `stargaze init` writes agent guidance into OpenSpec's own config
- **What it adds:** one marked entry under `operations.apply.guidance` in `openspec/config.yaml`:
  > `[stargaze] Before implementing, run "npx openspec-stargaze approval wait <change> --timeout 90s". Exit 0: proceed. Exit 2: still waiting — run it again. Exit 3: revise the plan using the printed comments, then run it again.`
- **Package name:** the npm package is `openspec-stargaze` (its command stays `stargaze`). The name `stargaze` on npm belongs to an unrelated package, so `npx stargaze` would download and run someone else's code. `init` takes the name from `package.json`, so the guidance follows the published name.
- **Editing:** uses the `yaml` package's Document API, so the user's comments and ordering are kept. The `[stargaze]` marker makes `init` idempotent.
- **Confirmation:** the exact text is printed before writing, and `--yes` skips the prompt.
- **Alternative: a custom OpenSpec skill.** It would need per-tool installation and maintenance, which breaks the "easy setup" rule.

### D4. Server and live updates
- **Endpoints:** `GET /api/changes/:name/reviews`, `POST …/reviews/decision`, `POST …/reviews/comment`, all POSTs behind the existing guard. The server rejects `changes-requested` without a message or comment (400).
- **Watcher scope:** a new row in the scope table maps `changes/<name>/.stargaze/reviews/**` → `reviews:<name>`, so the CLI writing a pending request reaches the open page through the existing SSE stream.
- **Archived changes:** the reader exposes reviews of archived changes read-only; decision endpoints refuse archived changes.

### D5. Review UI
- **Review panel** on the document page: approve / request changes, scope picker (whole change or this artifact), overall message.
- **Anchored comments:** a comment button on each rendered block records its source line range (from the renderer) and a short quote.
- **Diff view:** compares the `content` snapshot of the latest decided round with the current file, using a small line diff (longest common subsequence after trimming the shared start and end) written for Stargaze. Very large documents are not compared, and the view says so.
  - **Alternative: the `diff` package.** Its `diffLines` alone adds 3.3 KB gzip to the bundle, more than three times the first estimate, for documents that are small enough for a simple algorithm.
- **Badges:** home rows and the change page read the review state; badge colors come from the theme's semantic state tokens.
- **Notifications:** the browser Notification API, requested only after a user action and used only when granted.

## Risks / Trade-offs

- [Agent shells kill long-running commands] → The default timeout is 5 minutes, the guidance uses 90 seconds, and the wait resumes on the existing pending request.
- [`.stargaze/` folders show up in the user's git status] → This is intended, so review history is versioned. The docs explain how to gitignore them if unwanted.
- [Snapshots make review files large for big plans] → Plans are small markdown files; snapshots are only stored for files the round covers.
- [Two browser tabs decide the same request] → Each write is atomic; the last decision wins and both tabs refresh from the SSE event.
- [The agent ignores the guidance] → Approval is a gate by convention, not enforcement (see Non-Goals); the dashboard still shows the change as not approved.

## Migration Plan

No migration: projects without `.stargaze/reviews/` simply show "not reviewed". To stop using approvals, delete the `[stargaze]` guidance line from `openspec/config.yaml` and optionally the `.stargaze/reviews/` folders.
