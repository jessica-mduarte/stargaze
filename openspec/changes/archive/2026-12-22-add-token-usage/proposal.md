# Proposal

## Why

A user driving the agent from the dashboard has no way to see how many tokens their work used without opening the agent's terminal. Stargaze's goal is to never cost more tokens than the terminal; users should be able to check that for themselves, and the harness plan's later changes need the same numbers to measure their claims. Decision 4 of `harness-plan.md` planned to record token use with `add-change-record`; this change brings the recording forward and adds two ways to see it.

## What Changes

- **Recording:** at the end of each turn of a dashboard session, Stargaze stores the token use the agent reported:
  - what it holds: input, output, cache read and cache write tokens;
  - what it is linked to: the session, the request and the change, when the turn came from a request about a change;
  - where it goes: an append-only file in the change's `.stargaze/` folder, or in `openspec/.stargaze/` for turns without a change.
  - It records tokens only, never money.
- **Conversation panel:** a **Usage** switch in the panel header, off by default and remembered by the browser.
  - When on, each finished turn shows its tokens, and the header shows the session's totals.
  - When off, the panel shows no usage at all, as today.
- **Logs page:** a **Usage** view next to the implementation logs, with totals per change and per session (turns, input, output, cached), and the same change filter as the logs.
- **When the agent reports nothing:** an agent that does not report token use is shown as "not reported by this agent", never estimated.

## Capabilities

### New Capabilities

- `token-usage`: recording the token use each turn reports, and showing it in the conversation panel on request and on the Logs page.

### Modified Capabilities

None. The panel keeps showing no cost, and usage appears only when the user turns it on, so existing session and log requirements stay as they are.

## Impact

- **Code:**
  - drivers: `src/stargaze/drivers/claude.ts` (reads `usage` from the result message), `codex.ts` (reads the app-server's token usage notification) and `acp.ts` (reads usage only where the agent sends it);
  - session and server: `src/stargaze/session.ts` (usage on turn entries and session totals), a usage store, and `GET /api/usage`;
  - web: `web/src/components/session.tsx` (switch and readouts) and `web/src/pages/logs.tsx` (Usage view).
- **Depends on:** nothing new. Planned after `add-session-tool-allow`.
- **Affects:** `add-change-record` reuses these records instead of adding its own, and `add-change-sessions` can attribute usage to per-change conversations later.
- **Lightweightness:** no dependency or background work. A few bytes are appended per turn, only while a session runs. Web JS grows by an estimated 1 KB gzip.
- **Files in user projects:** new `usage.jsonl` files in `.stargaze/` folders.
