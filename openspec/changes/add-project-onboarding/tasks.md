# Tasks

## 1. Plan updates

- [x] 1.1 Update `openspec/config.yaml` as in the Migration Plan: add add-project-onboarding and add-practice-guidance to the v1 order before add-visual-design, and remove the "`openspec init` from the dashboard" line. In add-visual-design, change the "New project" scenario of its "Empty and warning states" delta so the home page offers the onboarding questionnaire, and add the setup page, the questionnaire and the tutorial to its screen inventory. Verify that `openspec validate --all --strict` passes

## 2. Setup mode

- [x] 2.1 Let the server run for a folder without `openspec/` (D1): add `GET /api/setup`, answer 409 on project APIs while in setup mode, and start the watcher once `openspec/` exists. Verify with server tests on an empty temporary folder: `/api/setup` reports setup with the folder and CLI availability, `/api/project` answers 409, and creating `openspec/` by hand switches to project mode and starts live updates
- [x] 2.2 Change `launch` to start in setup mode when no root is found, and to refuse the home folder and drive roots (D2). Verify with launch tests: a plain folder starts and prints the setup line without creating files, and the home folder and a drive root exit non-zero with the explanation
- [x] 2.3 Add `POST /api/setup/init` running `openspec init --tools claude --scope project --no-animation` (D3), with 409 when `openspec/` exists, 503 without a CLI, one run at a time, a 120 s timeout, and the output on failure. Verify with server tests using a fake CLI script (success, failure with output, timeout, concurrent calls), plus a test with the real CLI that is skipped when it is not installed, like the real archive test
- [x] 2.4 Add the setup page in the web app: the full folder path, the confirm button, the running state, the outcome, install guidance when no CLI is found, and navigation to `/onboarding` on success. Verify with component tests for each state

## 3. Steering and onboarding

- [x] 3.1 Report `context` from `loadProjectConfig` and add `steering` to `/api/project` (D4). Verify with unit tests: no config, the config `openspec init` writes, a blank context, a written context
- [x] 3.2 Add the `onboard` request kind with its workflow line (D5): accepted by the server with no change, delivered through the session or the inbox like the others, and labeled in the request list. Verify with unit tests of the exact message and a server test that an onboard request is created and delivered
- [x] 3.3 Add the `/onboarding` questionnaire (D6): the fields with hints, required Product and Features, the request text as Markdown headings for filled fields only, the draft kept in `sessionStorage`, and the home page offer while `steering` is false. Verify with component tests: missing required answers, only required answers, all answers in order, the draft restored after a remount, and no offer when the steering is present

## 4. Guidance in the dashboard

- [x] 4.1 Add the tutorial (D7): five steps with Next, Back, Close and "Don't show again", opened once on the home page while not dismissed, and a "Guide" button in the top bar. Verify with component tests: first visit shows step 1, dismiss persists across a remount, Guide reopens it, and nothing is posted to the server
- [x] 4.2 Replace the "New change" text box with the structured form (D8). Verify with component tests: required Problem and Scope, optional headings left out when empty, and the exact request text; and that the existing request tests pass

## 5. Docs and checks

- [x] 5.1 Update the README and `docs/actions.md`: setup from the dashboard, onboarding, the tutorial and the structured form. Verify the docs tests pass
- [x] 5.2 Run `npm run build` and `npm run size`. If web JavaScript exceeds 50 KB, ask the user to approve the exact new budget before changing `size-budget.json`. Verify `npm run size` passes
- [x] 5.3 End to end on Windows with the real CLIs: start `stargaze` in an empty folder, set it up, fill in the questionnaire with only product and features, and check that the agent writes a context without the feature list and proposes a first change whose design suggests a stack. Record the result in the design
- [ ] 5.4 Run `npm run lint`, `npm test` and `npm run size` on Windows and Linux CI (the user pushes). Verify both jobs pass

## Workflow follow-up

- Archive this change with `openspec archive add-project-onboarding` after review, before applying add-practice-guidance.
