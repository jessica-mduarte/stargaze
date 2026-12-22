# Tasks

## 1. Priorities file

- [x] 1.1 Add `src/core/priorities.ts`: read and write `openspec/.stargaze/priorities.yaml` (`order` and `dependsOn`), return an empty result when the file is missing, and verify with a unit test for missing file, a valid file and a malformed file
- [x] 1.2 Add the unknown-name check: a dependency naming no active or archived change is marked unknown, and verify with a test

## 2. Queue order

- [x] 2.1 Add an `order` field to request files in `src/stargaze/requests.ts`, set to the request id at creation, and read files without it as their id; verify with a test
- [x] 2.2 Change the dispatcher to sort queued requests by `order`, then id, and verify with a test that a moved request starts first
- [x] 2.3 Add a move endpoint for queued requests (up, down, to top) that refuses requests that are not queued; verify in `test/server/requests-api.test.ts`

## 3. Dependency gate

- [x] 3.1 Add the dependency check next to `passGate`: refuse an implement request while any declared dependency is not in `openspec/changes/archive/`, naming each one and offering no override; verify with a server test
- [x] 3.2 Return planning requests for a change with unarchived dependencies with a `warnings` list, and verify the request is created and the warning is shown

## 4. Dashboard

- [x] 4.1 Add the priority list of active changes with move up and down, saving to `priorities.yaml`; verify with a web test
- [x] 4.2 Add the dependency editor for each change (choose from active and archived names), and show unknown and satisfied dependencies; verify with a web test
- [x] 4.3 Add move controls to queued requests in the request list, and show "already started" for a request that cannot move; verify with a web test
- [x] 4.4 Show the dependency refusal and the planning warning in the gate notice text; verify with a web test
- [x] 4.5 Replace the dependency dropdown with a searchable popup, active changes first, usable with the keyboard; verify with a web test

## 5. Docs and checks

- [x] 5.1 Update `docs/actions.md` and `docs/guidance.md` for the priority list, declared dependencies and the dependency gate
- [x] 5.2 Run `npm run lint`, `npm test`, `npm run build` and `npm run size`, and verify all pass

## Workflow follow-up

- Apply after `hold-queued-requests` is archived. This change can be applied before or after `add-agent-lanes`.
- Archive `add-work-order` before applying any change that declares it as a dependency.
