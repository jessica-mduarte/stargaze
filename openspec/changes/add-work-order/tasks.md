# Tasks

## 1. Priorities file

- [ ] 1.1 Add `src/core/priorities.ts`: read and write `openspec/.stargaze/priorities.yaml` (`order` and `dependsOn`), return an empty result when the file is missing, and verify with a unit test for missing file, a valid file and a malformed file
- [ ] 1.2 Add the unknown-name check: a dependency naming no active or archived change is marked unknown, and verify with a test

## 2. Queue order

- [ ] 2.1 Add an `order` field to request files in `src/stargaze/requests.ts`, set to the request id at creation, and read files without it as their id; verify with a test
- [ ] 2.2 Change the dispatcher to sort queued requests by `order`, then id, and verify with a test that a moved request starts first
- [ ] 2.3 Add a move endpoint for queued requests (up, down, to top) that refuses requests that are not queued; verify in `test/server/requests-api.test.ts`

## 3. Dependency gate

- [ ] 3.1 Add the dependency check next to `passGate`: refuse an implement request while any declared dependency is not in `openspec/changes/archive/`, naming each one and offering no override; verify with a server test
- [ ] 3.2 Return planning requests for a change with unarchived dependencies with a `warnings` list, and verify the request is created and the warning is shown

## 4. Dashboard

- [ ] 4.1 Add the priority list of active changes with move up and down, saving to `priorities.yaml`; verify with a web test
- [ ] 4.2 Add the dependency editor for each change (choose from active and archived names), and show unknown and satisfied dependencies; verify with a web test
- [ ] 4.3 Add move controls to queued requests in the request list, and show "already started" for a request that cannot move; verify with a web test
- [ ] 4.4 Show the dependency refusal and the planning warning in the gate notice text; verify with a web test

## 5. Docs and checks

- [ ] 5.1 Update `docs/actions.md` and `docs/guidance.md` for the priority list, declared dependencies and the dependency gate
- [ ] 5.2 Run `npm run lint`, `npm test`, `npm run build` and `npm run size`, and verify all pass

## Workflow follow-up

- Apply after `add-agent-lanes` is archived, since the queue order is an input to the lane and scope rules.
- Archive `add-work-order` before applying any change that declares it as a dependency.
