# Tasks

## 1. Pausing and continuing

- [x] 1.1 Pause any implement request in a lane that ends with tasks left, with the agent's last message (design D1, D2); verify tests with fake agents for tasks left, all done, a section limit, a stopped and a failed turn, a server restart, and that explore, revise and terminal requests end as before
- [x] 1.2 Save the plan's hashes at the pause, with task boxes emptied, and tell whether the plan changed (design D7); verify unit tests for a ticked task, an edited, an added and a removed plan file
- [x] 1.3 On Continue, check the gate and add the line about the plan only when the plan changed; verify server tests for approved, not approved, "Continue anyway", gate off, plan unchanged and a delegated request, and that Continue waits for a running revise request
- [x] 1.4 Allow replacing a paused request, and verify a server test

## 2. Discussing and deciding

- [x] 2.1 Accept `discusses` in `POST /api/requests` and record the discussion on the paused request (design D3); verify server tests for a paused request, one that is not paused, another change, and a discussion that waits for its model
- [x] 2.2 Stop a turn that waits on a question before its discussion is created (design D4); verify with a fake agent that the request is paused first, that the discussion then starts, and that an answer given in another tab in the meantime is handled
- [x] 2.3 Send the revise request to the lane of the discussion (design D5); verify server tests for the same session, a busy lane, a new session in that lane and a removed lane

## 3. Dashboard

- [x] 3.1 Prototype the paused request in each step, the filled-in form and the popup with "Discuss"; save screenshots in `C:\dev\stargaze-new-change`, measure the web JS size, and get the developer's approval of the look and of any budget raise before 3.2
- [x] 3.2 Show the paused request with its message and actions in the request list and in Notices; verify web tests for each step, the gate notice, and the link to the discussion
- [x] 3.3 Open the question form filled in, with the planning model chosen; verify web tests for edited text, another model and no default
- [x] 3.4 Add "Discuss" to the question popup during an implement request; verify web tests for sending, closing the form, and a question outside an implement request, which does not offer it
- [x] 3.5 Replace the steps by hand in `docs/actions.md` with the new ones, add the optional guidance line for `openspec/config.yaml` (design D6) and the token cost; verify `test/docs.test.ts` passes

## 4. Check

- [x] 4.1 Run `npm run lint`, `npm test`, `npm run build` and `npm run size`, and verify all pass
- [x] 4.2 In a throwaway project with real Opus and Sonnet lanes, implement a small change whose plan leaves a structural decision open; confirm that Sonnet stops, that Opus discusses and writes the decision without writing code, and that Sonnet reads the changed plan and applies it, once from the paused request and once from a popup

## Workflow follow-up

- Apply after `add-request-models` and `add-task-delegation` are archived.
- Before applying, compare "Request states" and "Replace a queued implement request" in `specs/agent-requests/spec.md` with the main spec: archiving replaces the whole requirement, so these versions must hold everything the main ones have by then.
