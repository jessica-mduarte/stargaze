# Tasks

## 1. Reviews store and API

- [x] 1.1 Implement the reviews store in `src/stargaze/reviews.ts` (one JSON file per round, atomic writes, LF-normalized sha256 snapshots, current-state and stale computation per scope); verify unit tests for change vs artifact scope, staleness after edit, and CRLF-only edits not being stale
- [x] 1.2 Add review API endpoints (list, decide, comment) behind the POST guard, validating that changes-requested has a message or comment and refusing archived changes; verify request tests including a 403 for a token-less POST
- [x] 1.3 Add the `reviews:<name>` row to the watcher scope table; verify an integration test that writing a review file emits one `reviews:<name>` event

## 2. Review UI

- [x] 2.1 Build the review panel in the document view: block-level comment anchors using source positions, approve / request changes, scope picker; verify component tests that a comment stores file, line range, and quote
- [x] 2.2 Build the "changes since last review" diff view; verify a component test with a revised fixture document
- [x] 2.3 Show pending/approved/stale/changes-requested badges on home and change pages; verify component tests for each badge state and for no badge on a never-reviewed change
- [x] 2.4 Show a browser notification on new pending requests when permitted; verify a component test that a new `reviews:<name>` event with a pending request triggers the notification only when permission is granted
- [x] 2.5 Show review history read-only on the archived change view; verify a component test with an archived fixture that has reviews

## 3. Agent commands

- [x] 3.1 Implement `stargaze approval wait` (create or reuse pending request, fs.watch + poll fallback, exit codes 0/1/2/3, compact output, `--timeout`) and `stargaze approval status`; verify CLI tests for approved-while-waiting, changes-requested output format, timeout then resume without duplicate, already-approved immediate exit, and unknown change
- [x] 3.2 Implement `stargaze init` (show text, confirm or `--yes`, comment-preserving YAML edit of `operations.apply.guidance`, idempotent marker); verify tests that existing comments survive, second run changes nothing, and the result parses
- [x] 3.3 Document the approval workflow and agent exit codes in `docs/approvals.md` and a README section, and verify the documented guidance text matches what `stargaze init` writes

## 4. Integration checks

- [x] 4.1 Verify review history survives archiving by running `openspec archive` on a fixture copy with reviews and checking the archived change page shows them
- [x] 4.2 Run a full agent loop on a sample project (propose → `stargaze init` → `approval wait` → request changes with comments → agent revises → approve → apply starts) and verify the dashboard shows the badge changes, the diff, and the review history

## Workflow follow-up

- Archive this change with `openspec archive add-artifact-approvals` after review.
