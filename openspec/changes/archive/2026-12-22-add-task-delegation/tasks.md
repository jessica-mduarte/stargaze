# Tasks

## 1. Working out the parts

- [x] 1.1 Add `src/stargaze/delegation.ts`: from the tasks, the user's choices and the optional section limit, return the next part (lane, tasks, how to name them), the number of parts and lanes, and the progress; verify unit tests for every scenario of "Parts run in order", "Tasks changed while it runs" and "Up to a section with delegation"
- [x] 1.2 In the same module, say which sections and tasks can be assigned, and why delegation is not possible; verify unit tests for finished work, sub-tasks, missing and repeated numbers and headings, and more than one tasks file
- [x] 1.3 Add the message for a part to `src/stargaze/inbox.ts`, and verify unit tests for whole sections, single tasks, both together, and the user's text

## 2. Requests and scheduling

- [x] 2.1 Add `options.delegate`, `part`, `pause` and the `paused` state to `src/stargaze/requests.ts`, with cancel, continue and pruning; verify unit tests, and that existing request files read as before
- [x] 2.2 Bind a queued request to its lane in `src/stargaze/schedule.ts`, with the `lane-busy`, `lane-stopped` and `lane-missing` reasons; verify unit tests for each reason, for a conflict shown first, and that unbound requests, with and without a model, are scheduled as before
- [x] 2.3 In `src/stargaze/dispatch.ts`, send the next part to its lane, decide at the end of the turn between next part, done and paused, and keep delegated requests from terminal sessions; verify tests with fake agents for two lanes taking turns, a third lane that receives nothing, an unticked task, a stopped turn, a failed turn and an agent process that dies
- [x] 2.4 Pause delegated requests left `sent` when the server starts, and verify a server test that nothing is sent until Continue
- [x] 2.5 Make `stargaze request wait` skip delegated requests, with the `wait-agent` reason shown for them; verify CLI and dispatch tests
- [x] 2.6 Accept and validate a delegation in `POST /api/requests` (known lanes, assignable sections and tasks, two or more lanes, no model beside it and no default filled in), count paused requests as the change's implement request, allow replacing one with no part running, and add the continue endpoint; verify server tests, including that the gate runs once
- [x] 2.7 Refuse to remove a lane with unfinished delegated tasks, and verify a server test that names the request

## 3. Dashboard

- [x] 3.1 Prototype the form, a running request and a paused one; save screenshots in `C:\dev\stargaze-new-change`, measure the web JS size and raise the limit in `scripts/size-budget.json` by what is needed (already approved), and get the developer's approval of the look before 3.2
- [x] 3.2 Build the delegation part of the Implement form as approved, with inherited lanes, agent and model per lane, the number of parts and the token note; verify web tests for by section, by task, one lane, work that cannot be named, and sending without delegation unchanged
- [x] 3.3 Show the current or next part, progress, the new waiting reasons with "Start session", and the paused state with Continue and Cancel in the request list; verify a web test for each
- [x] 3.4 Show a paused request in Notices on the home page, and verify a web test
- [x] 3.5 Describe delegation, pausing and its token cost in `docs/actions.md`, and verify `test/docs.test.ts` passes

## 4. Check

- [x] 4.1 Run `npm run lint`, `npm test`, `npm run build` and `npm run size`, and verify all pass
- [x] 4.2 In a throwaway project with three real lanes, two of them delegated to and on different models, implement a small change delegated by section and by task; confirm from the conversations that each lane did only its own tasks, in order, and read no other change's plan, that the third lane got no message and used no tokens, and that a stopped turn pauses the request

## Workflow follow-up

- Apply after `add-lane-models` and `add-request-models` are archived.
- Before applying, compare "One request per lane at a time" in `specs/agent-lanes/spec.md` with the main spec: archiving replaces the whole requirement, so this version must hold everything the main one has by then.
