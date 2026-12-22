# Tasks

## 1. Claude driver

- [x] 1.1 In `src/stargaze/drivers/claude.ts`, append `{ type: 'addRules', rules: [{ toolName: <tool> }], behavior: 'allow', destination: 'session' }` to a `can_use_tool` prompt's suggestions (so it goes through the existing `updatedPermissions` path and gets its label from `suggestionLabel`), except for `AskUserQuestion` and `ExitPlanMode` and when an agent suggestion already adds that same tool-wide allow rule for the session; verify `test/stargaze/agent-drivers.test.ts` checks the added choice, the no-duplicate case, the question case, and that choosing it sends `updatedPermissions` with that rule
- [x] 1.2 Teach `test/stargaze/fake-claude.mjs` to honour a session allow rule (later calls of that tool are not prompted), and verify a session test where the second PowerShell call runs without a prompt, and a restarted session prompts again

## 2. Check

- [x] 2.1 Run `npm run lint`, `npm test` and `npm run build`, then start a real dashboard session on this repo, choose "Allow, and always allow PowerShell for this session" on the first PowerShell prompt, and confirm the next PowerShell command runs without a prompt and that no `.claude/settings*.json` file changed
- [x] 2.2 Update the permission prompts part of `docs/actions.md` with the new choice, and verify `test/docs.test.ts` passes
