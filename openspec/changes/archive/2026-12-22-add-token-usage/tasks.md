# Tasks

## 1. Usage from the drivers

- [x] 1.1 Add `TurnUsage` to the driver interface (`src/stargaze/drivers/driver.ts`) and have the Claude driver report it from the `result` message's `usage`, and verify `test/stargaze/agent-drivers.test.ts` with a `fake-claude.mjs` result carrying usage, and one without
- [x] 1.2 Check the published `codex app-server` source for its token-usage notification (method and fields; Codex is not installed here, accepted 2026-12-22), pin it in `test/stargaze/fake-codex.mjs`, report the per-turn values at `turn/completed`, and verify a driver test
- [x] 1.3 In the ACP driver, report usage only when the agent sends a usage block, and verify a test with and without one in `fake-acp.mjs`
- [x] 1.4 In `src/stargaze/session.ts`, attach usage to `turn` entries and keep session totals in the snapshot, and verify `test/stargaze/session.test.ts`

## 2. Recording and API

- [x] 2.1 Add a usage store that appends one line per turn to the change's `.stargaze/usage.jsonl` (change taken from the turn's request) or to `openspec/.stargaze/usage.jsonl`, and verify tests for both destinations and a turn with no usage
- [x] 2.2 Add `GET /api/usage?change=` returning totals per change and per session, archived changes included, skipping corrupt lines with a warning, and verify `test/server/usage-api.test.ts`

## 3. Web

- [x] 3.1 Add the Usage switch to the conversation panel header (off by default, `localStorage` key `stargaze.usage`), per-turn and session token readouts with no money, and verify `web/src/components/session.test.tsx` covers off by default, on, and "not reported by this agent"
- [x] 3.2 Add the Usage view to the Logs page (tabs "Implementation logs" and "Usage", change filter, per-change and per-session totals, archived marked), and verify a page test
- [x] 3.3 Document the Usage switch and view in `docs/logs.md`, and verify `test/docs.test.ts` passes

## 4. Check

- [x] 4.1 Run `npm run lint`, `npm test`, `npm run build` and `npm run size` (main JS within budget), then run a real dashboard session on a copy of this repo: send one implement request and one typed message, and confirm the panel shows usage only after turning the switch on, the two lines land in the right `usage.jsonl` files, and the Logs Usage view matches the agent's own reported numbers
