# Design

## Context

- **What the drivers capture today:**
  - The Claude driver reads `total_cost_usd` from the stream-json `result` message and passes it as `cost` through `io.info`. It is stored on the session and on `turn` entries but never shown, following the "no cost in the panel" rule of 2026-12-18.
  - The Codex driver handles `turn/completed` but no token notifications.
  - The ACP driver deliberately ignores usage updates (design D5 of `add-agent-choice`).
- **Logs:** implementation logs live in `<change>/.stargaze/log.jsonl` (append-only JSON Lines). The Logs page (`web/src/pages/logs.tsx`) searches them through `GET /api/logs`.

See proposal.md for the why and `specs/token-usage/spec.md` for the behavior.

## Goals / Non-Goals

**Goals:**
- Record the numbers the agent reports, unchanged, once per turn.
- Show them only when the user asks: the switch in the panel, or the Logs page.

**Non-Goals:**
- Money: no cost is shown or recorded. The existing in-memory `cost` stays unused.
- Estimating tokens for agents that report none.
- Usage of terminal sessions connected with `stargaze connect`: Stargaze does not see their turns.
- Per-tool or per-message breakdowns.

## Decisions

### One usage shape for all drivers

- **The shape:** `TurnUsage = { input, output, cacheRead, cacheWrite }`, numbers or null when the agent did not report a field. A driver reports it with `io.info({ usage })` before `turnEnded`. The session attaches it to the `turn` entry and adds it to session totals.
- **Claude Code:** the `result` message's `usage` object (`input_tokens`, `output_tokens`, `cache_read_input_tokens`, `cache_creation_input_tokens`) covers the whole turn.
- **Codex:** the app-server sends a token-usage notification per turn, with a per-turn ("last") and a running total. The driver reports how much the running total grew during the turn, at `turn/completed` (see Findings: "last" covers one model call, not the turn). The exact method and field names are checked against the installed `codex app-server` and pinned in `fake-codex.mjs`, as the existing driver does for other messages.
- **ACP:** use a usage block only if the agent sends one (a usage session update or usage on the prompt response). Otherwise usage is null, which the dashboard shows as "not reported by this agent".
- **Alternative considered:** reading the agent's own transcript files after the fact. Rejected: that depends on each agent's storage, and it means extra file reads.

### Where records live

- **Location:** one line per turn in a `usage.jsonl` file: `<change>/.stargaze/usage.jsonl` when the turn's request names a change, otherwise `openspec/.stargaze/usage.jsonl`. A line holds `{ at, agent, sessionId, requestId?, change?, input, output, cacheRead, cacheWrite }`.
- **Why per change:** this follows decision 4 (the change's `.stargaze/` folder) and the implementation log's format. Records move with the change on archive and merge cleanly in git.
- **Where the change comes from:** the request the session is handling (`requestId` is already on `user` entries).
- **Alternative considered:** a single project-wide file. It is simpler to write, but it loses the "travels with the change" property that `add-change-record` relies on.

### API and pages

- **API:** `GET /api/usage?change=` reads every `usage.jsonl` (active and archived changes plus the project one) and returns totals per change and per session, plus warnings for unreadable lines. The files are small and read on request: nothing is cached or watched beyond the existing watcher.
- **Panel:**
  - The switch uses `localStorage` (`stargaze.usage`), like the color mode.
  - The numbers come from the session snapshot, which already streams `turn` entries.
  - A turn line reads, for example, "12.0k in · 1.5k out · 40.0k cached". The header shows session totals.
  - Wording follows the "UI says agent" rule.
- **Logs page:** a two-tab header, "Implementation logs" and "Usage". The Usage view reuses the existing change filter and lists sessions newest first.

## Risks / Trade-offs

- [Agents change their usage fields] → Drivers read the fields defensively. A missing field becomes null and shows as not reported, never as a wrong number.
- [Cached tokens make totals look huge] → Cached tokens are shown in their own column and not added into "in", so the numbers match what the agent's own terminal reports.
- [Usage files grow in long-lived projects] → One short line per turn, a few KB per change. They move with archived changes like logs.
- [Users who chose "no cost in the panel" see numbers by accident] → Off by default, and tokens only, never money.

## Findings (2026-12-22)

- **Codex** (published `openai/codex` source, main branch; no Codex is installed here, so not checked against a running one): `thread/tokenUsage/updated` with `{ threadId, turnId, tokenUsage: { total, last, modelContextWindow } }`. `last` is the latest model call only, and a turn makes several, so the driver uses the growth of `total`. `inputTokens` includes `cachedInputTokens`; Codex's own terminal shows them apart, and so does the driver.
- **ACP** (published RFDs): the stable `usage_update` carries only the context window and cost, so it is not used. Per-call counts come in the draft `token_usage` update (cached tokens counted as input), and older agents put `usage` on the prompt response (cached tokens apart). The driver reads both.
- **Claude Code 2.1.355** (real session on a copy of this repo): the `result` message's `usage` covers one turn, and matched the sum over the turn's model calls in the agent's own transcript.
- **Archived during the turn:** a turn that archives its change is recorded in the archived folder, so the active folder does not come back.
- **"Cached"** on the page is cache read plus cache write; the files keep the two apart.

## Migration Plan

- **No migration:** existing projects simply have no `usage.jsonl` until the next session turn.
- **Rollback:** revert. The files then remain as ignored data.
